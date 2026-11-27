import { Nebula } from "./nebula.js";
import { Charts, modules, panelButtons } from "./panels.js";
import { ignitionReadouts } from "./diagnostics.js";
import { boot, reveal, duration, clamp, ease, Playback } from "./playback.js";

const $ = (id) => document.getElementById(id);
const bridge = window.codexBridge;
const query = new URLSearchParams(location.search);
const exporting = query.has("render");
const launcher = Boolean(bridge);
if (launcher) document.body.dataset.launcher = "1";
const bootWindows = [0.95, 1.78, 1.46, 2.22, 0.66, 1.18, 2.56, 2.75];
const layers = Array.from({ length: 5 }, (_, index) => {
  const layer = new Image();
  layer.src = `media/reactor-${index}.png`;
  layer.alt = "";
  $("reactor").append(layer);
  return layer;
});
const hudPlate = new Image();
hudPlate.src = "media/hud.png";
const voice = new Playback($("subtitle"));
const buttons = panelButtons($("left-panels"), $("right-panels"), brief);
const diagnostics = ignitionReadouts($("ignition-diagnostics"));
const sight = document.querySelector(".reactor-sight");
let nebula, charts;
let mode = launcher ? "boot" : "preview",
  active = null,
  start = performance.now() / 1000,
  previous = start;
let fired = new Set(),
  bridgeState = { status: "loading" },
  handoffRequest = false;
let visualError;
for (const button of [...buttons, $("enter"), $("replay")]) button.disabled = true;
if (launcher) {
  document.body.dataset.phase = "boot";
  $("shell").style.opacity = 0;
}
try {
  nebula = new Nebula($("space"));
  charts = new Charts($("charts"), buttons);
} catch (error) {
  console.error(error);
  visualError = error;
  $("state-text").textContent = "WEBGL 2 REQUIRED";
}

const size = () => {
  nebula?.resize();
  charts?.resize();
};
window.addEventListener("resize", size);
size();
if (launcher) {
  bridge.subscribe(updateBridge);
  bridge.state().then(updateBridge);
  void voice.unlock();
}

function change(next) {
  mode = next;
  active = null;
  fired = new Set();
  start = performance.now() / 1000;
  voice.stop();
  voice.hum(0);
  if (next === "boot") voice.startScore();
  else voice.stopScore();
}
function brief(id) {
  if (!["preview", "system"].includes(mode)) return;
  void voice.unlock();
  active = id;
  voice.play(id, performance.now() / 1000);
}
function skip() {
  if (launcher) {
    change("handoff");
    requestHandoff();
  } else change("preview");
}
function enter() {
  if (!["preview", "system"].includes(mode)) return;
  void voice.unlock();
  change("enter");
  voice.play("enter", 0);
}
$("replay").onclick = () => {
  void voice.unlock();
  change("boot");
};
$("enter").onclick = enter;
$("skip").onclick = skip;
$("retry").onclick = () => {
  bridge?.retry();
};
$("exit").onclick = () => {
  bridge?.exit();
};
window.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    event.preventDefault();
    skip();
  }
});
function updateBridge(value) {
  if (!value) return;
  bridgeState = value;
  if (mode === "handoff") requestHandoff();
}
function requestHandoff() {
  if (!bridge || handoffRequest || bridgeState.status !== "ready") return;
  handoffRequest = true;
  $("handoff").hidden = true;
  bridge
    .handoff()
    .catch(console.error)
    .finally(() => {
      handoffRequest = false;
    });
}
function status(text) {
  if (!visualError && $("state-text").textContent !== text)
    $("state-text").textContent = text;
}
function fade(node, value) {
  node.style.opacity = value;
}
function playOnce(id, threshold, t) {
  if (t >= threshold && !fired.has(id)) {
    fired.add(id);
    voice.play(id, t);
  }
}

function ignition(t) {
  const off = 1 - ease(boot.flashStart + 0.17, boot.flashPeak, t);
  const times = [
    [0.04, 0.46],
    [0.46, 0.96],
    [0.91, 1.64],
    [1.42, 2.05],
    [1.9, 2.69],
  ];
  layers.forEach((layer, i) => fade(layer, ease(...times[i], t)));
  fade($("reactor"), off * ease(0.05, 0.7, t));
  const zoom =
    0.85 +
    0.06 * ease(0.42, 3.4, t) +
    5.6 * ease(boot.crossing, boot.flashPeak, t);
  $("reactor").style.setProperty("--approach", zoom);
  const flash =
    ease(boot.flashStart, boot.flashPeak, t) *
    (1 - ease(boot.whiteHold, boot.flashEnd, t));
  return flash;
}

function pointerPosition(target, t, click) {
  const rect = target.getBoundingClientRect();
  const p = ease(0.17, click - 0.12, t);
  const x =
    innerWidth * 0.51 + (rect.left + rect.width * 0.49 - innerWidth * 0.51) * p;
  const y =
    innerHeight * 0.845 +
    (rect.top + rect.height * 0.48 - innerHeight * 0.845) * p -
    Math.sin(p * Math.PI) * innerHeight * 0.043;
  $("pointer").style.display = t > 0.12 && t < click + 1.05 ? "block" : "none";
  $("pointer").style.left = `${x}px`;
  $("pointer").style.top = `${y}px`;
  $("pointer").style.transform =
    `scale(${1 - 0.27 * ease(click - 0.09, click, t) * (1 - ease(click, click + 0.15, t))})`;
}
function align() {
  if (!bridgeState.rect) return { x: 0, y: 0 };
  const [left, top, right, bottom] = bridgeState.rect;
  const [anchorX, anchorY] = bridgeState.anchor ?? [
    (left + right) / 2,
    (top + bottom) / 2,
  ];
  const x = ((anchorX - window.screenX - innerWidth / 2) / innerHeight) * 5.99;
  const y =
    (-(anchorY - window.screenY - innerHeight / 2) / innerHeight) * 5.99;
  return {
    x: Math.max(-2.2, Math.min(2.2, x)),
    y: Math.max(-1.3, Math.min(1.3, y)),
  };
}

function frame(scene, t, dt = 1 / 60, exact = false, segment = "") {
  let phase = "preview",
    panels = buttons.map(() => 1),
    field = true,
    transit = -1;
  let dispersion = 0,
    lock = 0,
    opening = 0,
    flash = 0,
    hud = 0,
    reticle = 0.43,
    label = 0,
    amount = 1;
  let shell = 1;
  let opticalTime = t,
    energy = 0,
    cue,
    selection = active,
    panelReady = false,
    offset = { x: 0, y: 0 };
  fade($("reactor"), 0);
  $("pointer").style.display = "none";
  status("SYSTEM ONLINE");
  if (scene === "boot") {
    const dimOut = boot.crossing + 0.68;
    phase = t < dimOut ? "boot" : t < boot.awaken ? "transit" : "system";
    field = t >= boot.awaken;
    flash = ignition(t);
    shell =
      ease(0.66, 1.84, t) * (1 - ease(boot.crossing, boot.crossing + 0.68, t)) +
      ease(boot.awaken, boot.awaken + 0.86, t);
    if (t < dimOut) {
      panels = buttons.map(
        (_, i) =>
          ease(bootWindows[i], bootWindows[i] + 0.39, t) *
          ([1, 2, 4].includes(i) ? 0.98 : i % 2 === 0 ? 0.58 : 0.68),
      );
      label = ease(1.85, 2.57, t);
      for (const { node, start } of diagnostics)
        fade(node, ease(start, start + 0.45, t));
      fade(sight, ease(1.9, 3, t) * 0.75);
      status("CORE IGNITION");
    } else if (t < boot.awaken) {
      panels = buttons.map(() => 0);
      transit = (t - boot.stars) / 1.09;
      status("OPTICAL TRANSIT");
    } else {
      panels = buttons.map((_, i) =>
        ease(
          reveal + (i % 4) * 0.255 + (i < 4 ? 0 : 0.072),
          reveal + 0.44 + (i % 4) * 0.255 + (i < 4 ? 0 : 0.072),
          t,
        ),
      );
      reticle = ease(boot.awaken + 0.44, boot.awaken + 1.2, t) * 0.36;
      amount = ease(boot.awaken, boot.awaken + 0.5, t);
      opening = Math.sin(Math.PI * ease(boot.awaken, boot.awake, t)) * 1.18;
      dispersion = 0.24 * (1 - ease(boot.awaken, boot.awaken + 0.62, t));
    }
    if (exact) {
      cue =
        t < boot.awake
          ? { id: "greeting", start: boot.greeting }
          : { id: "awake", start: boot.awake };
    } else {
      playOnce("greeting", boot.greeting, t);
      playOnce("awake", boot.awake, t);
      voice.hum(
        ease(0.21, 2.25, t) *
          (1 - ease(boot.crossing + 0.55, boot.awaken - 0.18, t)),
      );
    }
  }
  if (scene === "preview" || scene === "system" || scene === "brief") {
    panelReady = true;
    if (scene === "brief") {
      const when = 1.02;
      const selected = modules.findIndex((item) => item.id === segment);
      opticalTime = 12 + t + selected * 0.81;
      selection = t >= when ? segment : null;
      cue = { id: segment, start: when };
      pointerPosition(buttons[selected], t, when);
    }
  }
  if (scene === "enter") {
    const click = exact ? 0.92 : 0,
      age = t - click;
    opticalTime = exact ? 21 + t : t;
    cue = exact ? { id: "enter", start: click } : undefined;
    if (exact) pointerPosition($("enter"), t, click);
    const fadeShell = 1 - ease(0.19, 1.22, age);
    shell = fadeShell;
    panels = buttons.map(() => fadeShell);
    reticle = fadeShell;
    dispersion = 0.83 * Math.sin(Math.PI * ease(0.08, 2.17, age));
    lock = ease(1.5, 3.6, age);
    const target = align();
    offset = { x: target.x * lock, y: target.y * lock };
    hud = ease(0.49, 1.49, age);
    if (exact) {
      hud *= 1 - 0.87 * ease(4.31, 5.43, age);
      amount *= 1 - 0.85 * ease(4.56, 5.43, age);
    }
    if (age > 0.92) phase = "hud";
    else if (age >= 0) phase = "system";
    status("CONTROL TRANSFER");
    $("scan").style.top =
      `${25.5 + 27.4 * ((Math.max(0, age - 0.9) % 2.02) / 2.02)}%`;
    fade($("scan"), 0.42 + 0.58 * ease(0.88, 1.65, age));
  }
  if (scene === "handoff") {
    phase = "handoff";
    panels = buttons.map(() => 0);
    field = true;
    hud = 1;
    lock = 1;
    offset = align();
    status("CONTROL TRANSFER");
  }
  if (document.body.dataset.phase !== phase) {
    document.body.dataset.phase = phase;
    charts?.resize();
  }
  fade($("shell"), shell);
  fade($("hud"), hud);
  fade($("flash"), flash);
  fade($("reticle"), reticle);
  fade($("reactor-label"), label);
  const waiting =
    bridge && scene === "handoff" && bridgeState.status !== "ready";
  $("handoff").hidden = !waiting;
  if (waiting) {
    const loading = bridgeState.status === "loading";
    const message = {
      loading: "正在等待官方 Codex 工作台…",
      timeout: "等待 Codex 超时。",
      missing: "未找到本机官方 Codex。",
      error: "连接 Codex 时出错。",
      "focus-denied": "Windows 暂未将焦点交给 Codex。",
    };
    $("message").textContent = message[bridgeState.status] || "正在连接 Codex…";
    $("retry").hidden = loading;
    $("exit").hidden = loading;
    $("handoff").firstElementChild.classList.toggle("paused", !loading);
  }
  for (let i = 0; i < buttons.length; i++) {
    const selected = selection === modules[i].id;
    buttons[i].style.setProperty("--panel-alpha", panels[i]);
    buttons[i].disabled = !panelReady || panels[i] < 0.58;
    buttons[i].classList.toggle("active", selected);
    if (buttons[i].getAttribute("aria-pressed") !== String(selected))
      buttons[i].setAttribute("aria-pressed", String(selected));
  }
  $("enter").disabled = !panelReady;
  const subtime =
    exact || scene === "enter" || scene === "boot"
      ? t
      : performance.now() / 1000;
  energy = voice.draw(subtime, exact ? cue || null : undefined);
  nebula?.draw({
    t: opticalTime,
    dt,
    interactive: panelReady && !exact,
    energy: clamp(energy * 1.06),
    opening,
    disperse: dispersion,
    logoOnly: lock,
    transit,
    visible: field,
    amount,
    exact,
    alignX: offset.x,
    alignY: offset.y,
  });
  charts?.draw(
    opticalTime,
    phase === "hud" || phase === "handoff" ? buttons.map(() => 0) : panels,
    selection,
  );
}

function tick(nowMs) {
  const now = nowMs / 1000,
    t = now - start,
    dt = clamp(now - previous);
  previous = now;
  if (mode === "boot" && t > reveal + 1.43) {
    mode = "system";
    voice.hum(0);
  } else if (mode === "enter" && t > Math.max(4.45, duration("enter") + 0.5)) {
    change(bridge ? "handoff" : "preview");
    if (bridge) requestHandoff();
  }
  frame(mode, t, dt);
  requestAnimationFrame(tick);
}

const mediaReady = Promise.allSettled([
  nebula?.ready,
  ...layers.map((image) => image.decode()),
  hudPlate.decode(),
]);
window.jarvisRender = {
  async ready() {
    await mediaReady;
    size();
    if (visualError) throw visualError;
    return true;
  },
  frame(id, index) {
    const t = index / 60;
    if (id === "01") frame("boot", t, 1 / 60, true);
    else if (id === "02") frame("boot", t + boot.crossing, 1 / 60, true);
    else if (id === "11") frame("enter", t, 1 / 60, true);
    else frame("brief", t, 1 / 60, true, modules[Number(id) - 3].id);
  },
};
mediaReady.then(() => {
  if (!exporting) {
    start = performance.now() / 1000;
    $("replay").disabled = false;
    if (launcher && mode === "boot") voice.startScore();
    requestAnimationFrame(tick);
  }
});
