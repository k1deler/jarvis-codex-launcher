import * as THREE from "three";

export const modules = [
  {
    id: "stark",
    title: "STARK INDUSTRIES",
    label: "史塔克工业简报",
    code: "SI / 01",
    key: "BRIEFING",
    value: "AVAILABLE",
  },
  {
    id: "reactor",
    title: "ARC REACTOR / SECTION A–A",
    label: "反应堆",
    code: "AR / 02",
    key: "CORE OUTPUT",
    value: "98.0%",
  },
  {
    id: "thermal",
    title: "THERMAL / COOLANT CIRCUIT",
    label: "温度遥测",
    code: "TT / 03",
    key: "COOLANT",
    value: "36.8 °C",
  },
  {
    id: "log",
    title: "BOOT LOG",
    label: "启动日志",
    code: "BL / 04",
    key: "SYSTEM CHECKS",
    value: "08 / 08",
  },
  {
    id: "radar",
    title: "PROXIMITY RADAR / TRACKING",
    label: "近距雷达",
    code: "PR / 05",
    key: "SCAN RANGE",
    value: "024 M",
  },
  {
    id: "heading",
    title: "HEADING REFERENCE",
    label: "航向",
    code: "HD / 06",
    key: "INERTIAL REF.",
    value: "072° E",
  },
  {
    id: "comms",
    title: "COMMUNICATIONS",
    label: "通信",
    code: "CM / 07",
    key: "VOICE CHANNEL",
    value: "CLEAR",
  },
  {
    id: "link",
    title: "WORKSPACE LINK",
    label: "工作台连接",
    code: "CX / 08",
    key: "CODEX",
    value: "STANDBY",
  },
];

const metrics = [
  [
    ["FACILITY", "LAB 01"],
    ["OPTICAL", "ACTIVE"],
    ["ARCHIVE", "LOCAL"],
  ],
  [
    ["COIL ARRAY", "09 / 09"],
    ["ARC BUS", "04"],
    ["RIPPLE", "0.7%"],
  ],
  [
    ["CORE", "38.6 °C"],
    ["RETURN", "36.8 °C"],
    ["LOOP B", "32.2 °C"],
  ],
  [
    ["KERNEL", "PASS"],
    ["OPTICS", "PASS"],
    ["LINK", "PASS"],
  ],
  [
    ["A01", "024 M"],
    ["A02", "053 M"],
    ["A03", "071 M"],
  ],
  [
    ["AZIMUTH", "072°"],
    ["PITCH", "00.4°"],
    ["IMU", "LOCK"],
  ],
  [
    ["CH 01", "OPTICAL"],
    ["CODEC", "48 kHz"],
    ["GAIN", "-03 dB"],
  ],
  [
    ["HOST", "LOCAL"],
    ["CLIENT", "CODEX"],
    ["LINK", "STANDBY"],
  ],
];

export function panelButtons(left, right, onClick) {
  return modules.map((module, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "panel";
    button.dataset.id = module.id;
    button.setAttribute("aria-label", module.label);
    button.setAttribute("aria-pressed", "false");
    const detail = metrics[index]
      .map(([label, value]) => `<span>${label}</span><b>${value}</b>`)
      .join("");
    button.innerHTML = `<span class="panel-head"><span><i></i>${module.title}</span><span class="panel-code">${module.code}</span></span><span class="panel-instruments" aria-hidden="true"><span class="chart"></span><span class="panel-metrics">${detail}</span></span><span class="panel-foot"><span>${module.key}</span><strong>${module.value}</strong></span>`;
    button.addEventListener("click", () => onClick(module.id));
    (index < 4 ? left : right).append(button);
    return button;
  });
}

const shader = `
varying vec2 uv2;
uniform float time, state, style, aspect, fade;
float aa(float d,float w){return 1.-smoothstep(w,w*2.2,abs(d));}
float tick(float x,float n,float w){return aa(fract(x*n)-.5,w);}
void main(){
  vec2 uv=uv2;
  vec2 p=vec2((uv.x-.5)*aspect,uv.y-.5);
  float r=length(p);
  float a=atan(p.y,p.x);
  float g=0.;
  vec3 hue=vec3(.28,.78,.84);
  if(style==0.){
    float row=uv.x*7., id=floor(row);
    float y=mix(.40+.30*sin(id*2.04)+.034*id,.40+.30*sin((id+1.)*2.04)+.034*(id+1.),fract(row));
    g=aa(uv.y-y,.008)*.72;
    g+=aa(fract(row)-.018,.017)*step(.13,uv.y)*step(uv.y,y)*.4;
    g+=aa(uv.y-.12,.008)*.38;
  }else if(style==1.){
    vec2 p0=vec2((uv.x-.27)*aspect,uv.y-.52);
    float triangle=max(p0.y,max(-.5*p0.y+.866*p0.x,-.5*p0.y-.866*p0.x));
    g=(aa(triangle-.27,.009)+aa(triangle-.17,.009)*.67+aa(triangle-.074,.007)*.47)*step(uv.x,.55);
    g+=aa(p0.y,.008)*step(abs(p0.x),.59)*.35;
    float f=.44+.105*sin(uv.x*31.-time*.9)+.041*cos(uv.x*68.);
    g+=(aa(uv.y-f,.010)*.85+step(uv.y,f)*uv.y*.18)*step(.57,uv.x);
    g+=aa(uv.x-.548,.003)*.34;
  }else if(style==2.){
    float f=.23+uv.x*.52+.083*sin(uv.x*16.-time*.27)+.020*cos(uv.x*72.);
    g=aa(uv.y-f,.012)*.76+step(uv.y,f)*uv.y*.21;
    g+=aa(uv.y-.74,.005)*tick(uv.x,27.,.25)*.38;
    hue=mix(hue,vec3(.59,.83,.64),.41);
  }else if(style==3.){
    float row=floor(uv.y*4.);
    float line=aa(fract(uv.y*4.)-.5,.12);
    g=step(.055,uv.x)*step(uv.x,.54+.16*sin(row*1.4))*line*.27;
    g+=step(.81,uv.x)*step(uv.x,.95)*line*.49;
    g+=aa(uv.x-.022,.008)*aa(fract(uv.y*4.)-.5,.21)*.40;
  }else if(style==4.){
    p.x+=aspect*.09; r=length(p); a=atan(p.y,p.x);
    float rings=(aa(r-.15,.009)+aa(r-.29,.009)+aa(r-.44,.011))*.62;
    float sweep=fract(a/6.283-time*.14+.5);
    float blip=aa(length(p-vec2(.13,.21)),.025)+aa(length(p+vec2(.21,.07)),.019);
    g=rings + (aa(p.x,.007)+aa(p.y,.008)+aa(p.x-p.y,.006))*step(r,.44)*.32;
    g+=aa(r-.464,.012)*tick(a/6.283,31.,.09)*.59;
    g+=max(0.,1.-sweep*6.)*step(r,.43)*.52+blip*.67;
    g+=step(.61,uv.x)*tick(uv.x,32.,.19)*step(.17,uv.y)*step(uv.y,.26+.26*pow(abs(sin(floor(uv.x*31.)*1.67)),1.1))*.54;
  }else if(style==5.){
    float ruler=step(.19,uv.y)*step(uv.y,.64)*tick(uv.x,29.,.043);
    g=ruler*.47+aa(uv.y-.19,.006)*.49;
    g+=step(.62,uv.y)*aa(uv.x-.57,.060*(1.-uv.y)+.006)*.55;
  }else if(style==6.){
    float pulse=.5+.42*sin(uv.x*74.-time*4.)*pow(abs(sin(uv.x*12.5+time*.6)),2.)*sin(uv.x*3.14);
    g=aa(uv.y-pulse,.014)*.88+aa(uv.y-.5,.008)*.26;
  }else{
    g=step(.22,uv.y)*step(uv.y,.74)*step(uv.x,.86)*step(.12,uv.x)*tick(uv.x,24.,.34)*(.30+.45*step(.6,uv.x));
    g+=aa(uv.y-.11,.007)*.41;
  }
  g*=smoothstep(0.,.025,uv.x)*smoothstep(0.,.025,1.-uv.x);
  gl_FragColor=vec4(hue*(.80+state*.38),clamp(g*(.75+state*.45)*fade,0.,1.));
}`;

export class Charts {
  constructor(canvas, buttons) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: false,
    });
    this.renderer.setClearColor(0, 0);
    this.renderer.autoClear = false;
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2);
    this.camera.position.z = 1;
    this.scene = new THREE.Scene();
    this.buttons = buttons;
    this.material = new THREE.ShaderMaterial({
      vertexShader:
        "varying vec2 uv2;void main(){uv2=uv;gl_Position=vec4(position.xy,0.,1.);}",
      fragmentShader: shader,
      transparent: true,
      depthTest: false,
      uniforms: {
        time: { value: 0 },
        state: { value: 0 },
        style: { value: 0 },
        aspect: { value: 1 },
        fade: { value: 1 },
      },
    });
    this.scene.add(
      new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material),
    );
  }
  resize() {
    this.w = this.canvas.clientWidth;
    this.h = this.canvas.clientHeight;
    this.renderer.setPixelRatio(Math.min(1.5, devicePixelRatio || 1));
    this.renderer.setSize(this.w, this.h, false);
    this.boxes = this.buttons.map((button) =>
      button.querySelector(".chart").getBoundingClientRect(),
    );
  }
  draw(t, alpha, active) {
    const renderer = this.renderer,
      uniforms = this.material.uniforms;
    if (!this.boxes) return;
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, this.w, this.h);
    renderer.clear();
    if (!alpha.some((value) => value > 0.01)) return;
    renderer.setScissorTest(true);
    uniforms.time.value = t;
    for (let i = 0; i < this.boxes.length; i++) {
      if (alpha[i] < 0.01) continue;
      const rect = this.boxes[i];
      const y = Math.round(this.h - rect.bottom);
      const x = Math.round(rect.left),
        w = Math.round(rect.width),
        h = Math.round(rect.height);
      renderer.setViewport(x, y, w, h);
      renderer.setScissor(x, y, w, h);
      uniforms.aspect.value = w / Math.max(1, h);
      uniforms.state.value = modules[i].id === active ? 1 : 0;
      uniforms.style.value = i;
      uniforms.fade.value = alpha[i] * (i % 4 === 0 || i % 4 === 3 ? 0.68 : 1);
      renderer.render(this.scene, this.camera);
    }
    renderer.setScissorTest(false);
  }
}
