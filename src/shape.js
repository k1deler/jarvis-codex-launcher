export function random(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}
export async function iconMask(url) {
  const image = new Image();
  image.src = url;
  await image.decode();
  const surface = document.createElement("canvas");
  surface.width = surface.height = 128;
  const context = surface.getContext("2d", { willReadFrequently: true });
  context.drawImage(image, 0, 0, 128, 128);
  const pixels = context.getImageData(0, 0, 128, 128).data;
  const mask = [];
  for (let y = 0; y < 128; y++)
    for (let x = 0; x < 128; x++) {
      const i = (y * 128 + x) * 4;
      if (
        pixels[i + 3] > 85 &&
        Math.max(pixels[i], pixels[i + 1], pixels[i + 2]) > 90
      )
        mask.push([x, y]);
    }
  if (!mask.length) throw new Error("图标轮廓为空");
  return mask;
}

export function buildParticles(mask, count = 34700, seed = 417) {
  const rand = random(seed),
    tau = 2 * Math.PI;
  const positions = new Float32Array(count * 3);
  const targets = new Float32Array(count * 3);
  const seeds = new Float32Array(count * 4);
  const columns = mask.map(([u]) => u);
  const rows = mask.map(([, v]) => v);
  const pixelsPerUnit = 83;
  const minU = Math.min(...columns),
    maxU = Math.max(...columns) + 1;
  const minV = Math.min(...rows),
    maxV = Math.max(...rows) + 1;
  const targetExtent = Math.max(maxU - minU, maxV - minV) / pixelsPerUnit;
  const targetCenter = [
    ((minU + maxU) / 2 - 64) / pixelsPerUnit,
    (64 - (minV + maxV) / 2) / pixelsPerUnit,
  ];
  for (let i = 0; i < count; i++) {
    const x = i * 3,
      k = i * 4,
      point = i / count;
    const [u, v] = mask[Math.floor(rand() * mask.length)];
    targets.set(
      [
        (u + rand() - 64) / pixelsPerUnit,
        (64 - v - rand()) / pixelsPerUnit,
        (rand() + rand() - 1) * 0.12,
      ],
      x,
    );
    if (point >= 0.995) {
      positions[x] = (rand() - 0.5) * 18;
      positions[x + 1] = (rand() - 0.5) * 10;
      positions[x + 2] = -3 - rand() * 12;
      seeds[k + 3] = 2;
    } else {
      const band = Math.floor(rand() * 5);
      const along = rand();
      const across = rand();
      const phi = (band * tau) / 5;
      const a =
        phi +
        (along - 0.28) * (3.22 + band * 0.065) +
        0.38 * across * Math.sin(along * Math.PI);
      const rim = Math.exp(-Math.pow((across - 0.78) / 0.096, 2));
      const taper = Math.pow(Math.sin(along * Math.PI), 0.48);
      const grain = rand() + rand() + rand() - 1.5;
      const r =
        (0.32 + 1.95 * along) * (1 - 0.44 * across * taper) + 0.053 * grain;
      const x0 = r * Math.cos(a) * 1.16 + 0.21 * Math.sin(a * 2 + phi);
      const y0 = r * Math.sin(a) * 0.91 + 0.25 * Math.cos(a * 2 - phi);
      const z0 =
        0.61 * Math.sin(a * 1.2 + phi) +
        0.47 * Math.sin(across * 3.45 + a * 1.8) * taper;
      positions.set([x0, y0, z0 + grain * 0.085], x);
      seeds[k + 3] = taper * (0.062 + rim * 0.75 + 0.14 * across * across);
    }
    seeds[k] = rand();
    seeds[k + 1] = rand();
    seeds[k + 2] = rand();
  }
  return { positions, seeds, targets, targetExtent, targetCenter };
}
