import * as THREE from "three";
import { buildParticles, iconMask, random } from "./shape.js";
import codexImage from "../media/codex.png";

const vertex = `
attribute vec4 seed;
attribute vec3 target;
uniform float time, energy, opening, disperse, logoOnly, px, amount, logoScale;
uniform vec2 logoCenter;
varying vec3 color;
varying float alpha;
float wave(float x){return sin(x)*.5+.5;}
void main(){
  vec3 q=position;
  float phase=6.283*seed.x;
  float rare=step(.992,seed.y);
  float flicker=.72+.28*wave(time*(.8+seed.z*1.6)+phase);
  if(seed.w<1.5){
    float angle=atan(q.y,q.x);
    float drift = time*.76 + angle*2.1 + length(q.xy)*1.6;
    q.xy += vec2(-sin(angle),cos(angle))*sin(drift+seed.x*.4)*(.06+.032*seed.z);
    q.z += sin(drift+q.z*2.)*.083;
    q.xy *= 1.+(.17+.11*seed.w)*energy+(.08+.24*seed.w)*opening;
    q.z *= 1.+energy*.71;
    q += normalize(q+vec3(.0001))*disperse*(.27+seed.z*4.9)*seed.z;
    float limb = .46+.54*pow(wave(angle*2.7+q.z*.8+time*.54), 1.9);
    float face=.37+.63*smoothstep(-1.1,.9,q.z);
    float rim=smoothstep(.36,.83,seed.w);
    color=mix(vec3(.12,.28,.51),vec3(.36,.79,.91),seed.z*.78+rim*.21);
    color=mix(color,vec3(.80,.94,1.),rare*.73+rim*.27+logoOnly*.10);
    alpha=(.18+seed.w*1.11+rim*.66)*flicker*limb*face*(.46+seed.z*.54);
    alpha*=1.+energy*1.42+rare*.55;
    float retained=step(seed.x,.46);
    q=mix(q,(target-vec3(logoCenter,0.))*logoScale,logoOnly);
    alpha=mix(alpha,retained*(.33+seed.z*.55),logoOnly);
    alpha*=(1.-disperse*.56)*amount;
  }else{
    color=mix(vec3(.16,.43,.83),vec3(.63,.87,1.),seed.z);
    alpha=(.08+rare*.34+seed.y*.10)*flicker*(1.-logoOnly)*amount;
  }
  vec4 p=modelViewMatrix*vec4(q,1.);
  gl_Position=projectionMatrix*p;
  float size=(1.34+seed.z*.90+rare*2.28+energy*.42);
  if(seed.w>1.5) size*=.82;
  gl_PointSize=clamp(size*px*8.7/max(4.,-p.z),px*.55,px*7.5);
}`;
const crossingVertex = `
attribute vec4 seed;
uniform float transit, px;
varying vec3 color;
varying float alpha;
varying vec2 radial;
varying float tail;
void main(){
  float travel=pow(transit,1.23);
  float z=position.z+travel*(3.+seed.y*16.);
  vec2 xy=position.xy*(.34+pow(travel+.04,1.9)*(2.4+seed.y*9.));
  vec4 p=modelViewMatrix*vec4(xy,z,1.);
  gl_Position=projectionMatrix*p;
  color=mix(vec3(.45,.73,1.),vec3(.92,.99,1.),seed.z);
  alpha=smoothstep(seed.x*.34,seed.x*.34+.16,transit)*(1.-smoothstep(.78,1.,transit))*(.28+seed.z*.72);
  radial=normalize(xy+vec2(.0001));
  tail=smoothstep(0.,4.9,z)*(seed.z*.72+.28);
  gl_PointSize=clamp((1.4+seed.z*2.9)*px*8./max(2.,-p.z)+tail*px*19.,px*.7,px*24.);
}`;
const fragment = `
varying vec3 color;
varying float alpha;
void main(){
  float d=length(gl_PointCoord-.5)*2.;
  float p=exp(-d*d*3.4)*(1.-smoothstep(.71,1.,d));
  if(p<.008) discard;
  gl_FragColor=vec4(color,alpha*p);
}`;
const crossingFragment = `
varying vec3 color;
varying float alpha;
varying vec2 radial;
varying float tail;
void main(){
  vec2 p=vec2(gl_PointCoord.x-.5,.5-gl_PointCoord.y);
  vec2 axes=vec2(dot(radial,p),dot(vec2(-radial.y,radial.x),p));
  axes.y*=1.+tail*9.;
  float glow=exp(-dot(axes,axes)*26.);
  gl_FragColor=vec4(color,alpha*glow);
}`;

export class Nebula {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: false,
      powerPreference: "high-performance",
    });
    this.renderer.setClearColor(0, 0);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(38, 16 / 9, 0.1, 80);
    this.camera.position.z = 8.7;
    this.rotation = new THREE.Vector2(-0.18, 0.27);
    this.speed = new THREE.Vector2();
    this.zoom = 1;
    this.zoomGoal = 1;
    this.pointer = null;
    this.ready = this.init();
    this.bind();
  }
  async init() {
    const mask = await iconMask(codexImage);
    const particles = buildParticles(mask);
    this.targetExtent = particles.targetExtent;
    this.targetCenter = new THREE.Vector2(...particles.targetCenter);
    this.logo = this.make(particles, vertex, {
      time: 0,
      energy: 0,
      opening: 0,
      disperse: 0,
      logoOnly: 0,
      logoScale: 1,
      logoCenter: new THREE.Vector2(),
      amount: 1,
      px: 1,
    });
    const rand = random(591);
    const count = 280;
    const positions = new Float32Array(count * 3),
      seeds = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      const r = 0.15 + Math.pow(rand(), 1.8) * 2.35,
        a = rand() * Math.PI * 2;
      positions.set([r * Math.cos(a), r * Math.sin(a), -rand() * 19], i * 3);
      seeds.set([rand(), rand(), rand(), 0], i * 4);
    }
    this.crossing = this.make(
      { positions, seeds },
      crossingVertex,
      {
        transit: 0,
        px: 1,
      },
      crossingFragment,
    );
  }
  make(data, source, params, pixels = fragment) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
      "position",
      new THREE.BufferAttribute(data.positions, 3),
    );
    geometry.setAttribute("seed", new THREE.BufferAttribute(data.seeds, 4));
    if (data.targets)
      geometry.setAttribute(
        "target",
        new THREE.BufferAttribute(data.targets, 3),
      );
    const uniforms = Object.fromEntries(
      Object.entries(params).map(([key, value]) => [key, { value }]),
    );
    const material = new THREE.ShaderMaterial({
      vertexShader: source,
      fragmentShader: pixels,
      uniforms,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: false,
    });
    const points = new THREE.Points(geometry, material);
    points.frustumCulled = false;
    this.scene.add(points);
    return points;
  }
  bind() {
    const canvas = this.canvas;
    canvas.addEventListener("pointerdown", (event) => {
      if (!this.interactive || event.button !== 0) return;
      canvas.setPointerCapture(event.pointerId);
      this.pointer = {
        id: event.pointerId,
        x: event.clientX,
        y: event.clientY,
      };
      this.speed.set(0, 0);
    });
    canvas.addEventListener("pointermove", (event) => {
      if (this.pointer?.id !== event.pointerId) return;
      const dx = (event.clientX - this.pointer.x) * 0.0056,
        dy = (event.clientY - this.pointer.y) * 0.0056;
      this.rotation.x += dy;
      this.rotation.y += dx;
      this.speed.set(dy, dx).clampScalar(-0.16, 0.16);
      this.pointer = {
        id: event.pointerId,
        x: event.clientX,
        y: event.clientY,
      };
    });
    canvas.addEventListener("lostpointercapture", () => {
      this.pointer = null;
    });
    canvas.addEventListener(
      "wheel",
      (event) => {
        if (!this.interactive) return;
        event.preventDefault();
        this.zoomGoal = THREE.MathUtils.clamp(
          this.zoomGoal * Math.exp(-event.deltaY * 0.0011),
          0.64,
          1.68,
        );
      },
      { passive: false },
    );
  }
  resize() {
    const w = this.canvas.clientWidth,
      h = this.canvas.clientHeight;
    this.px = Math.max(0.7, Math.min(3, h / 880));
    this.renderer.setPixelRatio(Math.min(1.5, devicePixelRatio || 1));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }
  draw(state) {
    if (!this.logo) return;
    const {
      t,
      dt,
      interactive,
      energy,
      opening,
      disperse,
      logoOnly,
      transit,
      visible,
      exact,
      amount,
      handoffLogo,
    } = state;
    this.interactive = interactive;
    this.logo.visible = visible;
    this.crossing.visible = transit >= 0 && transit <= 1;
    if (!exact && interactive && !this.pointer) {
      this.rotation.addScaledVector(this.speed, Math.min(dt * 60, 3));
      this.speed.multiplyScalar(Math.pow(0.91, dt * 60));
    }
    this.zoom += (this.zoomGoal - this.zoom) * (1 - Math.exp(-dt * 12));
    const orbit = logoOnly > 0.05 ? 1 - logoOnly : 1;
    this.logo.rotation.set(
      ((exact ? -0.18 : this.rotation.x) + Math.sin(t * 0.27) * 0.14) * orbit,
      ((exact ? 0.27 : this.rotation.y) + Math.sin(t * 0.31) * 0.31) * orbit,
      0,
    );
    const zoom = interactive && !exact ? this.zoom : 1;
    this.camera.position.z = 8.7 / zoom + (this.camera.aspect < 0.88 ? 3.1 : 0);
    const baseY = this.camera.aspect < 0.88 ? 1.46 : 0;
    let logoScale = 1;
    this.logo.position.set(0, baseY, 0);
    const logoCenter = this.logo.material.uniforms.logoCenter.value;
    logoCenter.set(0, 0);
    if (handoffLogo) {
      const height =
        2 *
        this.camera.position.z *
        Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
      this.logo.position.x =
        (handoffLogo.x - 0.5) * height * this.camera.aspect * logoOnly;
      this.logo.position.y = THREE.MathUtils.lerp(
        baseY,
        (0.5 - handoffLogo.y) * height,
        logoOnly,
      );
      logoScale = (handoffLogo.diameter * height) / this.targetExtent;
      logoCenter.copy(this.targetCenter);
    }
    for (const [key, value] of Object.entries({
      time: t,
      energy,
      opening,
      disperse,
      logoOnly,
      logoScale,
      amount,
      px: this.px * this.renderer.getPixelRatio(),
    }))
      this.logo.material.uniforms[key].value = value;
    this.crossing.material.uniforms.transit.value = transit;
    this.crossing.material.uniforms.px.value =
      this.px * this.renderer.getPixelRatio();
    this.renderer.render(this.scene, this.camera);
  }
}
