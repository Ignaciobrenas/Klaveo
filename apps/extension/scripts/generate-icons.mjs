// Script determinista para generar los iconos PNG (16, 32, 48, 128 px) de la extension Klaveo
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

function renderKlaveoIcon(size) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0;
    for (let x = 0; x < size; x++) {
      const nx = x / size;
      const ny = y / size;
      // Fondo Abeto (#0F1D17), marco Bosque (#264236) y monograma K dorado (#FFD400)
      let r = 0x0f;
      let g = 0x1d;
      let b = 0x17;
      const a = 0xff;
      if (nx < 0.08 || nx > 0.92 || ny < 0.08 || ny > 0.92) {
        r = 0x26;
        g = 0x42;
        b = 0x36;
      }
      const inStem = nx >= 0.22 && nx <= 0.38 && ny >= 0.16 && ny <= 0.84;
      const inUpperArm =
        nx >= 0.36 && nx <= 0.78 && Math.abs(ny - 0.5 + (nx - 0.36) * 0.85) < 0.11;
      const inLowerArm =
        nx >= 0.36 && nx <= 0.78 && Math.abs(ny - 0.5 - (nx - 0.36) * 0.85) < 0.11;
      if (inStem || inUpperArm || inLowerArm) {
        r = 0xff;
        g = 0xd4;
        b = 0x00;
      }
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
console.info("Iconos PNG generados en", outDir);
