#!/usr/bin/env node
// Recolours the three licensed yoga illustrations to the configured brand palette and writes them to
// apps/mobile/assets/illustrations. Run it again after changing the brand colours:
//
//   node scripts/recolor-illustrations.mjs <welcome.jpg> <lobby.jpg> <profile.jpg>
//
// Colours come from EXPO_PUBLIC_BRAND_PRIMARY_COLOR, EXPO_PUBLIC_BRAND_TEXT_COLOR and
// EXPO_PUBLIC_BRAND_BACKGROUND_COLOR (apps/mobile/.env.local), with the Drona Yoga defaults.
// The welcome art is written white-on-transparent and tinted with the brand colour at run time.
// Uses sharp, which the web app already installs; no new dependency.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const sharp = createRequire(join(root, "apps/web/package.json"))("sharp");
const out = join(root, "apps/mobile/assets/illustrations");

function readEnv() {
  try {
    return Object.fromEntries(
      readFileSync(join(root, "apps/mobile/.env.local"), "utf8")
        .split("\n")
        .map((line) => line.match(/^\s*([A-Z_]+)\s*=\s*"?([^"\n]*)"?/))
        .filter(Boolean)
        .map((m) => [m[1], m[2]]),
    );
  } catch {
    return {};
  }
}
const env = { ...readEnv(), ...process.env };
const pick = (key, fallback) => (/^#[0-9a-f]{6}$/i.test(env[key] ?? "") ? env[key] : fallback);
const primary = pick("EXPO_PUBLIC_BRAND_PRIMARY_COLOR", "#FC8019");
const ink = pick("EXPO_PUBLIC_BRAND_TEXT_COLOR", "#242424");
const paper = pick("EXPO_PUBLIC_BRAND_BACKGROUND_COLOR", "#FFFCF8");

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const mix = (a, b, t) => rgb(a).map((v, i) => Math.round(v + (rgb(b)[i] - v) * t));
const white = "#FFFFFF";

/** A 256-entry lookup from luminance to colour, through the given stops. */
function gradientMap(stops) {
  const lut = new Uint8Array(768);
  for (let v = 0; v < 256; v++) {
    const t = v / 255;
    let k = 0;
    while (k < stops.length - 2 && t > stops[k + 1][0]) k++;
    const [t0, c0] = stops[k];
    const [t1, c1] = stops[k + 1];
    const f = Math.min(1, Math.max(0, (t - t0) / (t1 - t0)));
    for (let c = 0; c < 3; c++) lut[v * 3 + c] = Math.round(c0[c] + (c1[c] - c0[c]) * f);
  }
  return lut;
}

async function mapped(src, dest, crop, stops) {
  const { width: W, height: H } = await sharp(src).metadata();
  const region = crop(W, H);
  const { data, info } = await sharp(src)
    .extract(region)
    .resize({ width: 1170 })
    .raw()
    .toBuffer({ resolveWithObject: true });
  const lut = gradientMap(stops);
  const pixels = Buffer.alloc(info.width * info.height * 3);
  for (let p = 0, q = 0; p < data.length; p += info.channels, q += 3) {
    const y = Math.min(
      255,
      Math.round(0.2126 * data[p] + 0.7152 * data[p + 1] + 0.0722 * data[p + 2]),
    );
    pixels[q] = lut[y * 3];
    pixels[q + 1] = lut[y * 3 + 1];
    pixels[q + 2] = lut[y * 3 + 2];
  }
  await sharp(pixels, { raw: { width: info.width, height: info.height, channels: 3 } })
    .jpeg({ quality: 80, mozjpeg: true })
    .toFile(join(out, dest));
  console.log("wrote", dest, `${info.width}x${info.height}`);
}

/**
 * The welcome poster is flat navy, a darker mandala and a gold figure. Navy becomes transparent,
 * the mandala a faint wash and the figure solid, all white, so the app can tint it. The poster's
 * caption below the figure is cut off.
 */
async function welcome(src) {
  const B = [12, 34, 58];
  const M = [10, 58, 90];
  const Y = [253, 177, 10];
  const WASH = 0.16;
  const seg = (p, a, b) => {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const len = d[0] ** 2 + d[1] ** 2 + d[2] ** 2;
    const t = Math.max(
      0,
      Math.min(1, ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1] + (p[2] - a[2]) * d[2]) / len),
    );
    const dist = [0, 1, 2].reduce((s, i) => s + (p[i] - (a[i] + d[i] * t)) ** 2, 0);
    return { t, dist };
  };
  const { data, info } = await sharp(src).raw().toBuffer({ resolveWithObject: true });
  const { width: W, height: H, channels: C } = info;
  let cut = H;
  for (let y = Math.floor(H * 0.7), run = 0; y < H; y++) {
    let gold = 0;
    for (let x = 0; x < W; x += 2) {
      const i = (y * W + x) * C;
      if (data[i] > 180 && data[i + 1] > 120 && data[i + 2] < 90) gold++;
    }
    run = gold === 0 ? run + 1 : 0;
    if (run === 20) {
      cut = y - 10;
      break;
    }
  }
  const px = Buffer.alloc(W * H * 4);
  for (let y = 0; y < cut; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * C;
      const o = (y * W + x) * 4;
      const p = [data[i], data[i + 1], data[i + 2]];
      const s = [seg(p, B, M), seg(p, B, Y), seg(p, M, Y)];
      const k =
        s[0].dist <= s[1].dist && s[0].dist <= s[2].dist ? 0 : s[1].dist <= s[2].dist ? 1 : 2;
      const t = s[k].t;
      const alpha = k === 0 ? t * WASH : k === 1 ? t : WASH + (1 - WASH) * t;
      px[o] = px[o + 1] = px[o + 2] = 255;
      px[o + 3] = Math.round(alpha * 255);
    }
  }
  const size = Math.min(W, cut);
  await sharp(px, { raw: { width: W, height: H, channels: 4 } })
    .extract({ left: Math.round((W - size) / 2), top: cut - size, width: size, height: size })
    .trim({ threshold: 1 })
    .resize({ width: 900, height: 900, fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png({ compressionLevel: 9 })
    .toFile(join(out, "welcome-meditation.png"));
  console.log("wrote welcome-meditation.png 900x900");
  // The native splash gets the same art already flattened onto the brand colour: Expo's prebuild
  // premultiplies alpha when it resizes splash images, which turns the faint white wash grey.
  await sharp(join(out, "welcome-meditation.png"))
    .flatten({ background: primary })
    .png({ compressionLevel: 9 })
    .toFile(join(out, "splash-meditation.png"));
  console.log("wrote splash-meditation.png 900x900");
}

const [welcomeSrc, lobbySrc, profileSrc] = process.argv.slice(2);
if (!welcomeSrc || !lobbySrc || !profileSrc) {
  console.error("Usage: node scripts/recolor-illustrations.mjs <welcome> <lobby> <profile>");
  process.exit(1);
}

await welcome(welcomeSrc);
// Tree pose at sunset: dark silhouettes in ink, the sky from deep brand colour to pale paper.
await mapped(
  lobbySrc,
  "lobby-sunset.jpg",
  (W, H) => {
    const width = Math.round(W * 0.7);
    const height = Math.round(width / 1.22);
    return { left: Math.round(W * 0.15), top: Math.round(H * 0.95) - height, width, height };
  },
  [
    [0, rgb(ink)],
    [0.3, mix(ink, primary, 0.3)],
    [0.5, mix(primary, ink, 0.3)],
    [0.6, mix(primary, ink, 0.1)],
    [0.7, mix(primary, white, 0.1)],
    [0.8, mix(primary, white, 0.45)],
    [0.9, mix(primary, white, 0.78)],
    [1, rgb(paper)],
  ],
);
// Shoulder bridge in front of a mandala: the figure stays ink, the red ground becomes the brand.
await mapped(
  profileSrc,
  "profile-cover.jpg",
  (W, H) => {
    const top = Math.round(H * 0.04);
    const height = Math.round(H * 0.86);
    const width = Math.min(W, Math.round((height * 390) / 230));
    return { left: Math.round((W - width) / 2), top, width, height };
  },
  [
    [0, rgb(ink)],
    [0.07, rgb(ink)],
    [0.16, mix(primary, ink, 0.25)],
    [0.28, rgb(primary)],
    [0.5, mix(primary, white, 0.45)],
    [0.75, mix(primary, white, 0.78)],
    [1, rgb(paper)],
  ],
);
