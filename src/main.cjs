const { app, BrowserWindow, ipcMain, screen } = require("electron");
const { execFile } = require("node:child_process");
const path = require("node:path");
const { promisify } = require("node:util");
const exec = promisify(execFile);
const root = path.join(__dirname, "..");
const placeholder = process.argv.includes("--placeholder");
const simulate = process.argv
  .find((arg) => arg.startsWith("--simulate="))
  ?.split("=")[1];
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let window,
  target,
  generation = 0,
  fading = false;
app.setName("JARVIS Launcher");
if (!app.commandLine.hasSwitch("user-data-dir"))
  app.setPath("userData", path.join(app.getPath("appData"), "JARVIS Launcher"));

async function desktop(action, handle = 0, timeout = 28000) {
  const { stdout } = await exec(
    "powershell.exe",
    [
      "-NoProfile",
      "-NonInteractive",
      "-ExecutionPolicy",
      "Bypass",
      "-File",
      path.join(__dirname, "bridge.ps1"),
      "-Action",
      action,
      "-Handle",
      String(handle),
    ],
    { windowsHide: true, timeout },
  );
  return JSON.parse(stdout.trim().split(/\r?\n/).at(-1));
}
function report(data) {
  console.log(JSON.stringify(data));
  if (window && !window.isDestroyed())
    window.webContents.send("bridge-state", data);
}
function discover() {
  const current = ++generation;
  target = { status: "loading" };
  report(target);
  void (async () => {
    try {
      if (simulate === "slow") await delay(6500);
      const result =
        simulate === "timeout"
          ? (await delay(3000), { status: "timeout" })
          : await desktop("watch");
      if (generation === current) {
        target = result;
        report(result);
      }
      return result;
    } catch (error) {
      if (generation === current) {
        target = { status: "error" };
        report(target);
        console.error(error.message);
      }
      return { status: "error" };
    }
  })();
}
ipcMain.handle("bridge-state", () => target);
ipcMain.handle("bridge-retry", () => {
  discover();
  return target;
});
ipcMain.handle("bridge-exit", () => app.quit());
ipcMain.handle("bridge-measure-logo", async () => {
  const ready = target;
  if (ready?.status !== "ready") return;
  try {
    const { logoRect } = await desktop("measure", ready.handle, 3200);
    if (target !== ready || !window || window.isDestroyed() || !logoRect)
      return;
    const icon = screen.screenToDipRect(null, {
      x: Math.round(logoRect.x),
      y: Math.round(logoRect.y),
      width: Math.round(logoRect.width),
      height: Math.round(logoRect.height),
    });
    const content = window.getContentBounds();
    const x = (icon.x + icon.width / 2 - content.x) / content.width;
    const y = (icon.y + icon.height / 2 - content.y) / content.height;
    if (x > 0 && x < 1 && y > 0 && y < 1) {
      report({
        ...ready,
        logo: {
          x,
          y,
          diameter: Math.max(icon.width, icon.height) / content.height,
        },
      });
    }
  } catch {
    // The handoff can proceed without a measurable workspace logo.
  }
});
ipcMain.handle("bridge-handoff", async () => {
  if (fading || target?.status !== "ready") return false;
  fading = true;
  const handle = target.handle;
  try {
    const prepared = await desktop("prepare", handle);
    if (prepared.status !== "ready") {
      discover();
      return false;
    }
    const start = performance.now();
    while (window && !window.isDestroyed()) {
      const p = Math.min((performance.now() - start) / 880, 1);
      window.setOpacity(1 - p * p * (3 - 2 * p));
      if (p === 1) break;
      await delay(16);
    }
    window.setAlwaysOnTop(false);
    window.hide();
    const focused = await desktop("focus", handle);
    report(focused);
    if (focused.status === "focused") app.quit();
    else {
      window.setOpacity(1);
      window.setAlwaysOnTop(true, "screen-saver");
      window.show();
      target = { status: "focus-denied" };
      report(target);
    }
    return focused.status === "focused";
  } catch (error) {
    console.error(error.message);
    if (!window.isDestroyed()) {
      window.setOpacity(1);
      window.setAlwaysOnTop(true, "screen-saver");
      window.show();
    }
    target = { status: "error" };
    report(target);
    return false;
  } finally {
    fading = false;
  }
});

if (!app.requestSingleInstanceLock()) app.quit();
else
  app.whenReady().then(() => {
    const display = screen.getDisplayNearestPoint(
      screen.getCursorScreenPoint(),
    );
    window = new BrowserWindow({
      ...display.bounds,
      show: false,
      frame: false,
      skipTaskbar: true,
      resizable: false,
      backgroundColor: "#030708",
      webPreferences: {
        preload: path.join(__dirname, "preload.cjs"),
        contextIsolation: true,
        sandbox: true,
        autoplayPolicy: "no-user-gesture-required",
        backgroundThrottling: false,
      },
    });
    window.setAlwaysOnTop(true, "screen-saver");
    window.setMenu(null);
    window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    window.once("ready-to-show", () => {
      window.show();
      window.focus();
    });
    window.loadFile(
      path.join(root, placeholder ? "placeholder.html" : "preview.html"),
      { query: placeholder ? {} : { launcher: "1" } },
    );
    discover();
  });
app.on("window-all-closed", () => app.quit());
