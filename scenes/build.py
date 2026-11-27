"""Build editable Blender scenes and render the plates used by the launcher."""
import bpy
import math
import sys
from mathutils import Vector
from pathlib import Path

ROOT = Path(__file__).resolve().parent
TAU = math.tau


def setup(name, scale):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.name = name
    scene.render.engine = 'BLENDER_EEVEE_NEXT'
    scene.render.resolution_x, scene.render.resolution_y = 3840, 2160
    scene.render.resolution_percentage = 100
    scene.render.fps = 60
    scene.eevee.taa_samples = 12
    scene.eevee.taa_render_samples = 32
    scene.view_settings.view_transform = 'AgX'
    world = bpy.data.worlds.new('Near black')
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs[0].default_value = (0.004, 0.012, 0.022, 1)
    world.node_tree.nodes['Background'].inputs[1].default_value = 0.25
    scene.world = world
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.object.camera_add(location=(0, 0, 16))
    camera = bpy.context.object
    camera.data.type = 'ORTHO'
    camera.data.ortho_scale = scale
    scene.camera = camera
    scene.use_nodes = True
    nodes = scene.node_tree.nodes
    nodes.clear()
    source = nodes.new('CompositorNodeRLayers')
    glare = nodes.new('CompositorNodeGlare')
    glare.glare_type = 'FOG_GLOW'
    glare.quality = 'HIGH'
    glare.inputs['Threshold'].default_value = 1.7
    glare.inputs['Strength'].default_value = 0.12
    glare.size = 7
    output = nodes.new('CompositorNodeComposite')
    scene.node_tree.links.new(source.outputs['Image'], glare.inputs['Image'])
    scene.node_tree.links.new(glare.outputs['Image'], output.inputs['Image'])
    return scene


def material(name, color, metallic=0.0, strength=0.0):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*color, 1)
    mat.use_nodes = True
    base = mat.node_tree.nodes.get('Principled BSDF')
    base.inputs['Base Color'].default_value = (*color, 1)
    base.inputs['Metallic'].default_value = metallic
    base.inputs['Roughness'].default_value = 0.31
    base.inputs['Emission Color'].default_value = (*color, 1)
    base.inputs['Emission Strength'].default_value = strength
    return mat


def animate(mat, start, finish, strength):
    value = mat.node_tree.nodes.get('Principled BSDF').inputs['Emission Strength']
    for frame, n in [(1, 0.0), (start, 0.0), (finish, strength)]:
        value.default_value = n
        value.keyframe_insert('default_value', frame=frame)


def solid(name, points, z, depth, mat, bevel=0):
    n = len(points)
    vertices = [(x, y, plane) for plane in (z - depth, z) for x, y in points]
    faces = [tuple(reversed(range(n))), tuple(range(n, 2*n))]
    faces.extend((i, (i+1)%n, (i+1)%n+n, i+n) for i in range(n))
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    if bevel:
        mod = obj.modifiers.new('Machined edges', 'BEVEL')
        mod.width, mod.segments = bevel, 2
        obj.modifiers.new('Surface normals', 'WEIGHTED_NORMAL')
    return obj


def circle(radius, angle):
    return radius*math.cos(angle), radius*math.sin(angle)


def annulus(name, inside, outside, start, length, z, depth, mat, bevel=0):
    steps = max(2, math.ceil(length*34))
    arc = [start+length*i/steps for i in range(steps+1)]
    outer = [circle(outside, a) for a in arc]
    inner = [circle(inside, a) for a in reversed(arc)]
    return solid(name, outer+inner, z, depth, mat, bevel)


def stroke(name, points, mat, width=0.009, loop=False):
    data = bpy.data.curves.new(name, 'CURVE')
    data.dimensions, data.bevel_depth, data.bevel_resolution = '3D', width, 1
    spl = data.splines.new('POLY')
    spl.points.add(len(points)-1)
    for point, xyz in zip(spl.points, points):
        point.co = (*xyz, 1)
    spl.use_cyclic_u = loop
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    return obj


def arc_line(name, radius, angle, span, z, mat, width=0.008):
    steps = max(2, int(span*50))
    return stroke(name, [(*circle(radius, angle+span*i/steps), z) for i in range(steps+1)], mat, width)


def area(location, energy, color, size, target=(0, 0, 0)):
    bpy.ops.object.light_add(type='AREA', location=location)
    obj = bpy.context.object
    obj.rotation_euler = (Vector(target)-obj.location).to_track_quat('-Z', 'Y').to_euler()
    obj.data.energy, obj.data.color, obj.data.shape, obj.data.size = energy, color, 'DISK', size


def save_and_render(scene, filename, plates):
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGB'
    scene.render.image_settings.compression = 18
    scene.frame_set(1)
    scene.render.filepath = '//../media/'+filename
    bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/(filename+'.blend')))
    for frame, file in plates:
        scene.frame_set(frame)
        scene.render.filepath = str(ROOT.parent/'media'/f'{file}.png')
        bpy.ops.render.render(write_still=True)


def reactor():
    scene = setup('Arc reactor / frontal ignition', 12.8)
    scene.frame_end = 266
    obsidian = material('Oxidized steel', (0.007, 0.016, 0.032), 0.74)
    steel = material('Machined titanium', (0.024, 0.049, 0.078), 0.78)
    edge = material('Trim / brushed aluminum', (0.071, 0.15, 0.23), 0.66)
    dark = material('Black ceramic', (0.002, 0.007, 0.014), 0.52)
    white = material('01 / Triangle ignition', (0.55, 0.95, 1.0))
    blue = material('02 / Etched sapphire field', (0.015, 0.20, 0.55))
    cells = material('03 / Capacitor cells', (0.41, 0.83, 1.0))
    rings = material('04 / Mechanical commutator', (0.23, 0.65, 1.0))
    for mat, start, stop, power in [(white, 12, 38, 13), (blue, 40, 74, 1.14), (cells, 71, 115, 9), (rings, 108, 155, 3.8)]:
        animate(mat,start,stop,power)
    textured = blue.node_tree
    emitter = textured.nodes.get('Principled BSDF')
    grain = textured.nodes.new('ShaderNodeTexNoise')
    grain.inputs['Scale'].default_value = 8
    grain.inputs['Detail'].default_value = 3
    tonal = textured.nodes.new('ShaderNodeValToRGB')
    tonal.color_ramp.elements[0].position = .24
    tonal.color_ramp.elements[0].color = (.003,.022,.11,1)
    tonal.color_ramp.elements[1].position = .81
    tonal.color_ramp.elements[1].color = (.024,.22,.7,1)
    textured.links.new(grain.outputs['Fac'],tonal.inputs['Fac'])
    textured.links.new(tonal.outputs['Color'],emitter.inputs['Base Color'])
    textured.links.new(tonal.outputs['Color'],emitter.inputs['Emission Color'])
    area((-3, 4, 4), 440, (0.18,0.47,1), 3)
    area((3, -3, 3), 155, (0.09,0.25,1), 3)
    area((0, 3, 8), 110, (0.74,0.86,1), 5)
    for i in range(9):
        step = TAU/9
        a = i*step+math.pi/2-step/2
        annulus('Backplate', .12, 3.29, a+.001, step-.002, -.37, .16, dark)
        annulus('Stepped housing', 2.83, 3.29, a+.017, step-.036, .045, .28, steel, .029)
        annulus('Housing edge', 3.16, 3.21, a+.007, step-.014, .085, .065, edge, .008)
        annulus('Housing inner edge', 2.75, 2.80, a+.05, step-.10, .125, .09, steel, .009)
        annulus('Outside tracer', 3.34, 3.36, a+.11, step-.275, .02, .02, edge)
        annulus('Insulation well', 1.08, 2.72, a+.023, step-.044, .08, .21, obsidian, .021)
        annulus('Brace to core', 1.13, 2.19, a+.297, .104, .18, .22, steel, .020)
        annulus('Capacitor socket', 1.88, 2.41, a+.107, .483, .22, .25, steel, .019)
        annulus('Capacitor lamp', 2.04, 2.29, a+.197, .302, .265, .043, cells, .012)
        annulus('Capacitor inset', 2.17, 2.29, a+.234, .040, .278, .03, rings, .004)
        annulus('Ring conductor', 2.47, 2.49, a+.012, step-.024, .22, .035, rings, .005)
        for j in range(12):
            f = a+(j+.45)*step/12
            annulus('Timing marks', 2.345, 2.424, f, .012, .244, .012, cells, .003)
            annulus('Radial heat sink', 1.70+(j%3)*.038, 2.02, f, .021, .155, .078, edge, .005)
            if j%3 == 0:
                annulus('Housing serial index', 2.90, 2.983, f, .012, .112, .014, edge)
    tri = lambda r: [Vector(circle(r, -math.pi/2 + i*TAU/3)) for i in range(3)]
    solid('Brushed triangular frame', tri(2.0), .41, .29, steel, .07)
    solid('Triangular recess', tri(1.79), .47, .13, dark, .045)
    outer, inner = tri(1.65), tri(1.05)
    for side in range(3):
        for segment in range(5):
            a, b = (segment+.048)/5, (segment+.952)/5
            n = (side+1)%3
            solid('Etched field tile', [outer[side].lerp(outer[n],a),outer[side].lerp(outer[n],b),inner[side].lerp(inner[n],b),inner[side].lerp(inner[n],a)], .52,.11,blue,.018)
    solid('Insulated core', tri(1.015), 0.55, 0.13, dark, 0.047)
    solid('White core', tri(0.63), 0.58, 0.13, white, 0.052)
    for i, frame in enumerate([1, 38, 74, 115, 155, 215, 266]):
        scene.timeline_markers.new(['Blackout','White core','Triangle field','Capacitors','Commutator','Axis approach','Crossing'][i], frame=frame)
    cam = scene.camera.data
    for f, scale in [(1, 12.8), (210, 12.8), (266, 2.5)]:
        cam.ortho_scale = scale
        cam.keyframe_insert('ortho_scale', frame=f)
    save_and_render(scene, 'reactor', [(1,'reactor-0'),(38,'reactor-1'),(74,'reactor-2'),(115,'reactor-3'),(155,'reactor-4')])


def hud():
    scene = setup('Armour / pilot view', 15.7)
    scene.frame_end = 360
    shell = material('Black armour', (0.004,0.012,0.021), 0.62)
    gunmetal = material('Powered suit frame', (0.011,0.032,0.048), 0.72)
    rim = material('Visor inner trim', (0.056,0.19,0.26), 0.68, 0.14)
    teal = material('Optical HUD', (0.07,0.44,0.62), 0, 1.37)
    dim = material('Instrument traces', (0.019,0.14,0.23), 0, 0.7)
    dimmer = material('Screen lattice', (0.012,0.063,0.115), 0, 0.36)
    bright = material('Readout highlights', (0.23,0.64,0.87), 0, 2.15)
    suit_fill = material('Armour tomography', (.035,.16,.25), .1, .82)
    area((-3,3,7), 380, (0.35,0.64,1), 7)
    for side in [-1, 1]:
        def mirror(points): return [(side*x,y) for x,y in points]
        def wire(name, points, mat=teal, width=0.009, close=False):
            return stroke(name, [(side*x,y,0.32+0.04*x) for x,y in points], mat, width, close)
        solid('Visor brow',mirror([(0,4.52),(8.1,4.52),(8.1,3.2),(5.05,3.54),(2.57,4.01),(0,4.18)]),0.31,0.32,shell,0.052)
        solid('Jaw rim',mirror([(0,-4.55),(8.2,-4.55),(8.2,-2.4),(6.7,-2.84),(5.9,-3.32),(3.2,-4.05),(0,-4.28)]),0.20,0.24,gunmetal,0.033)
        solid('Helmet inner cheek',mirror([(7.9,-3.32),(6.2,-3.15),(5.40,-1.71),(5.78,1.65),(7.9,2.76)]),0.11,0.35,shell,0.065)
        wire('Brow edge',[(0.94,3.46),(2.30,3.46),(2.62,3.76),(5.89,3.76),(6.66,3.03)],teal,0.015)
        wire('Upper lens edge',[(5.66,4.33),(6.83,3.95),(7.91,3.22)],rim,0.035)
        wire('Lower optical rail',[(1.42,-3.43),(2.51,-3.43),(2.86,-3.76),(5.69,-3.76),(6.50,-3.16)],teal,0.012)
        for i in range(23):
            x = .48+i*.111
            wire('Heading index',[(x,2.79),(x,2.64 if i%5==0 else 2.72)], dim if i%5 else teal,0.006)

    def line(name, points, mat=dim, width=.009, close=False):
        return stroke(name, [(x,y,.73) for x,y in points], mat, width, close)

    def box(name,x,y,w,h,skew=0):
        points = [(x,y-.27),(x+.26,y),(x+w+skew,y),(x+w+skew,y-h+.25),(x+w-.26,y-h),(x,y-h)]
        solid(name+' optical glass',points,.61,.012,shell)
        line(name+' outline',points,dim,.010,True)
        line(name+' lead',points[:2]+[(x+w*.43,y)],teal,.013)
        line(name+' return',points[3:5],teal,.009)
        for i in range(1,4):
            yy=y-.18-i*(h-.26)/4
            line(name+' guide',[(x+.17,yy),(x+w-.13,yy)],dimmer,.004)

    for name,x,y,w,h,skew in [
        ('Armour projection',-6.88,3.00,2.7,3.30,-.24),('Suit bus',-3.90,1.90,1.49,2.16,0),
        ('Arc output',3.11,2.61,3.86,1.34,.13),('Spectrum',3.75,1.15,3.22,.93,.10),
        ('Echo register',2.53,.15,2.23,1.05,-.13),('Phase',4.80,.03,2.50,.93,.16),
        ('Terrain',3.83,-1.31,3.82,1.74,.10),('Coolant',-4.35,-2.31,2.12,1.04,.12),
    ]:
        box(name,x,y,w,h,skew)

    def graph(name,x,y,w,h,phase):
        for i in range(11):
            xx=x+w*i/10
            line(name+' grid',[(xx,y-h),(xx,y)],dimmer,.004)
        profile=lambda u: .47+.22*math.sin(u*20+phase)+.14*math.cos(u*42-2*phase)+.045*math.sin(u*70)
        line(name+' trace',[(x+w*i/96,y-h*profile(i/96)) for i in range(97)],teal,.011)

    graph('Communications',4.01,.73,1.77,.43,.7)
    graph('Phase response',5.04,-.40,1.30,.36,1.5)
    graph('Coolant flow',-4.12,-2.77,1.48,.34,2.2)
    for i in range(5):
        y=2.20-i*.16
        for j in range(14):
            x=3.78+j*.079
            line('Distribution cell',[(x,y),(x+.043,y)],teal if j<12-i else dim,.008)
    for k in range(2):
        x=5.64+k*.83
        for i in range(17):
            a=.16+i*.166
            line('Dial index',[(x+.30*math.cos(a),1.74+.30*math.sin(a)),(x+.34*math.cos(a),1.74+.34*math.sin(a))],dim if i%3 else teal,.006)
    for k in range(9):
        line('Terrain contour',[(4.60+(.23+.075*k+.12*math.cos(a*3))*math.cos(a),-2.22+(.19+.051*k+.09*math.sin(a*3))*math.sin(a)) for a in [i*.064 for i in range(99)]],dim,.006,True)

    radar_center = Vector((-6.65,-2.90))
    def scope(r,angle):
        return radar_center+Vector((r*math.cos(angle),r*.52*math.sin(angle)+r*.21*math.cos(angle)))
    for r,m,segments in [(2.63,bright,3),(2.50,dim,1),(2.22,teal,3),(1.98,dim,1),(1.77,dim,1),(1.48,teal,4),(1.12,dim,1),(.64,dim,1)]:
        for s in range(segments):
            line('Slanted orbital range', [scope(r,(s+(i/88)*(.91 if segments>1 else 1))*TAU/segments) for i in range(89)],m,.012 if r>2.2 else .008)
    for j in range(108):
        a=j*TAU/108
        line('Orbital bearing mark',[scope(2.25,a),scope(2.34,a)],bright if j%9==0 else dim,.007)
    for a in [j*TAU/12 for j in range(12)]:
        line('Orbital bearing',[scope(.17,a),scope(1.68,a)],dimmer,.007)
    line('Orbital sweep',[radar_center,scope(2.45,1.08)],teal,.010)
    for i in range(7):
        r=.47+1.75*((i*.29)%1)
        p=scope(r,i*1.74)
        line('Range return',[(p.x-.037,p.y),(p.x+.037,p.y)],bright,.012)

    for radii, offset, span in [(1.00,.13,.38),(1.25,.35,.23)]:
        for i in range(4): arc_line('Projected reticle',radii,i*TAU/4+offset,span,0.5,dimmer,.005)
    outline=[(0,1.67),(.25,1.58),(.37,1.22),(.31,.99),(.67,.88),(.94,.58),(1.02,.13),(.95,-.53),(.78,-.79),(.62,-.69),(.65,-.20),(.48,-.01),(.46,-.56),(.51,-1.27),(.41,-1.9),(.12,-1.91),(.07,-1.33),(0,-.93)]
    suit = lambda x,y:(-5.61+x*.66+y*.061,1.15+y*.67,.76)
    blade = outline + [(-x,y) for x,y in reversed(outline[1:-1])]
    solid('Armour x-ray fill', [suit(x,y)[:2] for x,y in blade], .727, .003, suit_fill)
    for i in range(22):
        y = 2.67-i*.126
        line('Tomography grid', [(-6.65,y),(-4.81,y)],dimmer,.005)
    for i in range(15):
        x=-6.63+i*.127
        line('Tomography grid',[(x,.06),(x,2.73)],dimmer,.004)
    for side in [-1,1]:
        stroke('Armour cross section',[suit(side*x,y) for x,y in outline],bright,0.014)
        for pts in [[(.31,1.4),(.09,1.26),(0,1.30)],[(.33,1.10),(.19,1.17),(.07,1.15)],[(.68,.84),(.52,.53),(.27,.48),(0,.61)],[(.71,.79),(.85,.51),(.65,.33),(.51,.55)],[(.47,.35),(.29,.13),(.39,-.19),(.19,-.45),(0,-.48)],[(.46,-.54),(.24,-.72),(.18,-1.04),(.48,-1.21)],[(.12,-1.43),(.41,-1.53),(.46,-1.24)]]:
            stroke('Armour joints',[suit(side*x,y) for x,y in pts],teal,0.011)
        for i in range(9):
            y=.37-i*.086
            stroke('Armour torso contour',[suit(side*x,y+.075*x) for x in (0,.11,.27,.37)],teal,.009)
    for i in range(22):
        y = 1.86-i*.176
        stroke('Armour scan ruler',[suit(-1.35,y),suit(-1.15 if i%4==0 else -1.25,y)],dim,0.006)
    scanner = stroke('Vertical armour scan',[suit(-1.11,1.85),suit(1.11,1.85)],bright,0.014)
    for frame,y in [(1,0),(120,-2.50),(121,0),(240,-2.50),(241,0),(360,-2.50)]:
        scanner.location.y=y
        scanner.keyframe_insert('location',frame=frame)
    scanner.hide_render=True
    save_and_render(scene,'hud',[(1,'hud')])
    scanner.hide_render=False
    scene.render.filepath = '//../media/hud'
    bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/'hud.blend'))


if __name__ == '__main__':
    args = sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
    if not args or 'reactor' in args: reactor()
    if not args or 'hud' in args: hud()
