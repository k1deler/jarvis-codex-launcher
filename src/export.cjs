/** Capture the launcher composition at 3840×2160 using a 60 Hz frame clock. */
const { chromium } = require("playwright-core");
const { spawn } = require("node:child_process");
const { once } = require("node:events");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const lines = require("./voice-data.json");
const boot = require("./timeline.json");
const root = path.resolve(__dirname, "..");
const target = process.env.JARVIS_EXPORT || path.join(root, "video");
const browserPath =
  process.env.JARVIS_EDGE ||
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const ffmpeg = process.env.JARVIS_FFMPEG || "ffmpeg";
const stage = process.env.JARVIS_STAGE || "render";
const ids = process.argv.slice(2);
const specs = [
  ["01", "ignition", boot.crossing, "greeting", boot.greeting],
  [
    "02",
    "crossing-awakening",
    boot.awake + lines.awake.seconds + 2.17 - boot.crossing,
    "awake",
    boot.awake - boot.crossing,
  ],
  ...[
    "stark",
    "reactor",
    "thermal",
    "log",
    "radar",
    "heading",
    "comms",
    "link",
  ].map((key, i) => [
    String(i + 3).padStart(2, "0"),
    key,
    1.02 + lines[key].seconds + 0.68,
    key,
    1.02,
  ]),
  ["11", "workspace-handoff", 6.44, "enter", 0.92],
];
const selected = ids.length ? specs.filter(([id]) => ids.includes(id)) : specs;
fs.mkdirSync(target, { recursive: true });

function hum(id, seconds) {
  const rate = 22050,
    length = Math.ceil(seconds * rate),
    data = Buffer.alloc(44 + length * 2);
  data.write("RIFF");
  data.writeUInt32LE(data.length - 8, 4);
  data.write("WAVEfmt ", 8);
  data.writeUInt32LE(16, 16);
  data.writeUInt16LE(1, 20);
  data.writeUInt16LE(1, 22);
  data.writeUInt32LE(rate, 24);
  data.writeUInt32LE(rate * 2, 28);
  data.writeUInt16LE(2, 32);
  data.writeUInt16LE(16, 34);
  data.write("data", 36);
  data.writeUInt32LE(length * 2, 40);
  const ease = (lo, hi, t) => {
    const p = Math.max(0, Math.min(1, (t - lo) / (hi - lo)));
    return p * p * (3 - 2 * p);
  };
  for (let i = 0; i < length; i++) {
    const local = i / rate,
      t = local + (id === "02" ? boot.crossing : 0);
    const volume =
      ease(0.21, 2.25, t) *
      (1 - ease(boot.crossing + 0.55, boot.awaken - 0.18, t)) *
      ease(0, 0.055, local) *
      (1 - ease(seconds - 0.085, seconds, local));
    const sine = (f) => Math.sin(2 * Math.PI * f * t);
    data.writeInt16LE(
      Math.round(
        volume * 0.08 * 32767 * (sine(46) + 0.16 * sine(92) + 0.04 * sine(138)),
      ),
      44 + i * 2,
    );
  }
  const output = path.join(target, `.hum-${id}.wav`);
  fs.writeFileSync(output, data);
  return output;
}

async function writeFrame(input, buffer) {
  if (!input.write(buffer)) await once(input, "drain");
}

(async () => {
  const browser = await chromium.launch({
    executablePath: browserPath,
    headless: true,
    args: [
      "--enable-unsafe-swiftshader",
      "--ignore-gpu-blocklist",
      "--disable-backgrounding-occluded-windows",
      "--disable-renderer-backgrounding",
    ],
  });
  try {
    const qa = stage === "qa";
    const page = await browser.newPage({
      viewport: qa
        ? { width: 1440, height: 810 }
        : { width: 3840, height: 2160 },
      deviceScaleFactor: 1,
    });
    page.on("console", (msg) => {
      if (msg.type() === "error") console.error(msg.text());
    });
    page.on("pageerror", (error) => console.error(error.message));
    await page.goto(
      pathToFileURL(path.join(root, "preview.html")).href + "?render=1",
    );
    await page.evaluate(() => window.jarvisRender.ready());
    const session = await page.context().newCDPSession(page);
    if (qa) {
      for (const [id, n, name] of [
        ["01", 202, "ignition"],
        ["02", 84, "flash"],
        ["02", 122, "crossing"],
        ["02", 350, "awakening"],
        ["03", 121, "brief"],
        ["11", 241, "hud"],
      ]) {
        await page.evaluate(
          ([part, frame]) => window.jarvisRender.frame(part, frame),
          [id, n],
        );
        await page.screenshot({ path: path.join(target, name + ".png") });
      }
      return;
    }
    for (const [id, name, seconds, voice, offset] of selected) {
      const output = path.join(target, `${id}-${name}.mp4`);
      if (fs.existsSync(output)) continue;
      const frames = Math.ceil(seconds * 60),
        length = frames / 60;
      const temporary = path.join(target, `.${id}-${name}.partial.mp4`);
      const mix = id === "01" || id === "02" ? hum(id, length) : null;
      const args = [
        "-y",
        "-hide_banner",
        "-loglevel",
        "error",
        "-f",
        "image2pipe",
        "-framerate",
        "60",
        "-vcodec",
        "mjpeg",
        "-i",
        "pipe:0",
        "-i",
        path.join(root, "media", voice + ".wav"),
      ];
      let filter = `[1:a]adelay=${Math.round(offset * 1000)},apad[speech]`;
      if (mix) {
        args.push("-i", mix, "-i", path.join(root, "media", "crossing-score.wav"));
        const format = "aformat=sample_rates=48000:channel_layouts=stereo";
        const scoreStart = id === "02" ? boot.crossing : 0;
        const edgeFade = id === "02" ? "afade=t=in:d=0.065" : `afade=t=out:st=${length - 0.065}:d=0.065`;
        filter = [
          `[1:a]adelay=${Math.round(offset * 1000)},apad,${format}[speech]`,
          `[2:a]${format}[hum]`,
          `[3:a]atrim=start=${scoreStart}:duration=${length},asetpts=PTS-STARTPTS,${edgeFade},apad[score]`,
          "[speech][hum][score]amix=inputs=3:duration=first:dropout_transition=0,volume=3[audio]",
        ].join(";");
      }
      args.push(
        "-filter_complex",
        filter,
        "-map",
        "0:v",
        "-map",
        mix ? "[audio]" : "[speech]",
        "-t",
        String(length),
        "-c:v",
        "libx264",
        "-preset",
        "ultrafast",
        "-crf",
        "18",
        "-threads",
        "5",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-b:a",
        "160k",
        "-movflags",
        "+faststart",
        temporary,
      );
      const encode = spawn(ffmpeg, args, {
        stdio: ["pipe", "ignore", "inherit"],
        windowsHide: true,
      });
      const finished = once(encode, "exit");
      encode.stdin.on("error", (error) => console.error(error.message));
      const started = Date.now();
      try {
        for (let f = 0; f < frames; f++) {
          await page.evaluate(
            ([part, i]) => window.jarvisRender.frame(part, i),
            [id, f],
          );
          const { data } = await session.send("Page.captureScreenshot", {
            format: "jpeg",
            quality: 93,
            fromSurface: true,
          });
          await writeFrame(encode.stdin, Buffer.from(data, "base64"));
          if (f % 120 === 0)
            console.log(
              `${id} ${f}/${frames} ${Math.round((Date.now() - started) / 1000)}s`,
            );
        }
        encode.stdin.end();
        const [code] = await finished;
        if (code !== 0) throw new Error("FFmpeg exited with " + code);
        fs.renameSync(temporary, output);
      } finally {
        if (encode.exitCode === null) encode.kill();
        if (mix) fs.rmSync(mix, { force: true });
      }
      console.log(`${id} complete ${frames} frames`);
    }
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
