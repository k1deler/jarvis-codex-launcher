import lines from "./lines.json";
import timing from "./voice-data.json";
import timeline from "./timeline.json";

export const boot = timeline;
export const reveal = boot.awake + timing.awake.seconds + 0.37;
export const duration = (id) => timing[id].seconds;
export const clamp = (x) => Math.max(0, Math.min(1, x));
export function ease(a, b, t) {
  const p = clamp((t - a) / (b - a));
  return p * p * (3 - 2 * p);
}
export function envelope(id, time) {
  const data = timing[id].envelope;
  const frame = Math.max(0, time * 60);
  const i = Math.floor(frame);
  return (data[i] ?? 0) * (1 - frame + i) + (data[i + 1] ?? 0) * (frame - i);
}
export class Playback {
  constructor(subtitle) {
    this.subtitle = subtitle;
    this.audio = {};
    this.active = null;
    this.score = new Audio("media/crossing-score.wav");
    this.score.preload = "auto";
    for (const key of Object.keys(lines)) {
      const voice = new Audio(`media/${key}.wav`);
      voice.preload = "auto";
      this.audio[key] = voice;
    }
  }
  async unlock() {
    if (!this.context) {
      this.context = new AudioContext();
      this.humGain = this.context.createGain();
      this.humGain.gain.value = 0;
      this.humGain.connect(this.context.destination);
      [46, 92, 138].forEach((hz, i) => {
        const oscillator = this.context.createOscillator();
        const gain = this.context.createGain();
        oscillator.type = i === 0 ? "sine" : "triangle";
        oscillator.frequency.value = hz;
        gain.gain.value = [1, 0.16, 0.04][i];
        oscillator.connect(gain).connect(this.humGain);
        oscillator.start();
      });
    }
    try {
      await this.context.resume();
    } catch {}
  }
  hum(value) {
    if (this.context)
      this.humGain.gain.setTargetAtTime(
        0.085 * value,
        this.context.currentTime,
        0.11,
      );
  }
  startScore() {
    this.stopScore();
    this.score.play().catch(() => {});
  }
  stopScore() {
    this.score.pause();
    this.score.currentTime = 0;
  }
  play(id, t) {
    this.stop();
    this.active = { id, start: t };
    this.audio[id].play().catch(() => {});
  }
  stop() {
    if (this.active) {
      const audio = this.audio[this.active.id];
      audio.pause();
      audio.currentTime = 0;
    }
    this.active = null;
  }
  draw(t, renderCue = this.active) {
    if (!renderCue) {
      this.subtitle.classList.remove("on");
      return 0;
    }
    const { id, start } = renderCue;
    const age = t - start;
    if (age < 0 || age > duration(id) + 0.2) {
      this.subtitle.classList.remove("on");
      return 0;
    }
    const [first, second] = lines[id];
    if (!first && !second) {
      this.subtitle.classList.remove("on");
      return envelope(id, age);
    }
    this.subtitle.firstElementChild.textContent = first ?? "";
    this.subtitle.lastElementChild.textContent = second ?? "";
    this.subtitle.lastElementChild.hidden = !second;
    this.subtitle.classList.add("on");
    this.subtitle.style.setProperty(
      "--sub-opacity",
      Math.max(
        0.02,
        ease(0, 0.12, age) *
          (1 - ease(duration(id) + 0.02, duration(id) + 0.2, age)),
      ),
    );
    return envelope(id, age);
  }
}
