// Script determinista con supermuestreo 4x4 para generar iconos PNG nitidos (16, 32, 48, 128 px) de Klaveo
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.resolve(__dirname, "../public/icon");
fs.mkdirSync(outDir, { recursive: true });

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function roundedBoxSdf(px, py, halfW, halfH, radius) {
  const qx = Math.abs(px) - halfW + radius;
  const qy = Math.abs(py) - halfH + radius;
  return (
    Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) +
    Math.min(Math.max(qx, qy), 0) -
    radius
  );
}

function distToSegment(px, py, ax, ay, bx, by) {
  const pax = px - ax;
  const pay = py - ay;
  const bax = bx - ax;
  const bay = by - ay;
  const h = Math.max(0, Math.min(1, (pax * bax + pay * bay) / (bax * bax + bay * bay)));
  return Math.hypot(pax - bax * h, pay - bay * h);
}

function samplePixel(nx, ny) {
  // Coordenadas centradas [-0.5, 0.5]
  const cx = nx - 0.5;
  const cy = ny - 0.5;
  const outerSdf = roundedBoxSdf(cx, cy, 0.48, 0.48, 0.14);
  if (outerSdf > 0) {
    return [0, 0, 0, 0];
  }

  // Borde esmeralda (#2E8B62) y fondo bosque (#15271F)
  let r = 0x15;
  let g = 0x27;
  let b = 0x1f;
  if (outerSdf > -0.055) {
    r = 0x2e;
    g = 0x8b;
    b = 0x62;
  }

  // Monograma K dorado (#FFD400) nitido con trazos geometricos
  const dStem = distToSegment(nx, ny, 0.30, 0.22, 0.30, 0.78);
  const dUpper = distToSegment(nx, ny, 0.35, 0.52, 0.72, 0.22);
  const dLower = distToSegment(nx, ny, 0.44, 0.48, 0.73, 0.78);
  const strokeHalf = 0.068;

  if (dStem <= strokeHalf || dUpper <= strokeHalf || dLower <= strokeHalf) {
    r = 0xff;
    g = 0xd4;
    b = 0x00;
  }

  return [r, g, b, 255];
}

function renderKlaveoIcon(size) {
  const samples = 4;
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0;
    for (let x = 0; x < size; x++) {
      let rAcc = 0;
      let gAcc = 0;
      let bAcc = 0;
      let aAcc = 0;
      for (let sy = 0; sy < samples; sy++) {
        for (let sx = 0; sx < samples; sx++) {
          const nx = (x + (sx + 0.5) / samples) / size;
          const ny = (y + (sy + 0.5) / samples) / size;
          const [sr, sg, sb, sa] = samplePixel(nx, ny);
          const alpha = sa / 255;
          rAcc += sr * alpha;
          gAcc += sg * alpha;
          bAcc += sb * alpha;
          aAcc += sa;
        }
      }
      const total = samples * samples;
      const a = Math.round(aAcc / total);
      const alphaSum = aAcc / 255;
      const r = alphaSum > 0 ? Math.round(rAcc / alphaSum) : 0;
      const g = alphaSum > 0 ? Math.round(gAcc / alphaSum) : 0;
      const b = alphaSum > 0 ? Math.round(bAcc / alphaSum) : 0;

      const p = rowStart + 1 + x * 4;
      raw[p] = r;
      raw[p + 1] = g;
      raw[p + 2] = b;
      raw[p + 3] = a;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    sig,
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", zlib.deflateSync(raw)),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

for (const size of [16, 32, 48, 128]) {
  fs.writeFileSync(path.join(outDir, `${size}.png`), renderKlaveoIcon(size));
}
console.info("Iconos PNG anti-aliased generados en", outDir);
