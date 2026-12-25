import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const outDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../public/icons");
fs.mkdirSync(outDir, { recursive: true });

const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i += 1) {
  let c = i;
  for (let k = 0; k < 8; k += 1) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[i] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const tag = Buffer.from(type, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([tag, data])), 0);
  return Buffer.concat([len, tag, data, crc]);
}

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(e0, e1, x) {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
}

function mix(a, b, t) {
  return a + (b - a) * t;
}

function renderMarbleIcon(size) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y += 1) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0;
    const ny = (y / (size - 1)) * 2 - 1;
    for (let x = 0; x < size; x += 1) {
      const nx = (x / (size - 1)) * 2 - 1;
      const off = rowStart + 1 + x * 4;

      // Sky gradient background with rounded-square friendly full bleed.
      const bgT = clamp01(y / size);
      let r = mix(24, 138, bgT);
      let g = mix(94, 200, bgT);
      let b = mix(210, 255, bgT);

      // Soft sun glow behind the marble.
      const glow = Math.exp(-((nx + 0.25) ** 2 + (ny + 0.25) ** 2) * 3.0);
      r += glow * 55;
      g += glow * 45;
      b += glow * 25;

      // Glass cobalt swirled marble matching marble.frag.glsl.
      const rr = (nx * nx + ny * ny) / (0.64 * 0.64);
      if (rr < 1.04) {
        const px = nx / 0.64;
        const py = -ny / 0.64;
        const pz = Math.sqrt(Math.max(0, 1 - px * px - py * py));
        const edge = 1 - smoothstep(0.96, 1.02, Math.sqrt(rr));

        const twist = 1.65 * Math.sin(py * 2.4 + pz * 1.3);
        const qx = px * Math.cos(twist) - pz * Math.sin(twist);
        const qy = py;
        const qz = px * Math.sin(twist) + pz * Math.cos(twist);

        const swirlBand = smoothstep(0.24, 0.14, Math.abs(qx + 0.25 * Math.sin(qy * 4.2)));
        const stripeWave = qy * 0.85 + qz * 0.52 + 0.2 * Math.sin(qx * 3.8);
        const stripeBand = smoothstep(0.16, 0.08, Math.abs(stripeWave));
        const accentLine = smoothstep(0.075, 0.03, Math.abs(stripeWave - 0.19));

        let mr = mix(10, 36, swirlBand * 0.92);
        let mg = mix(42, 199, swirlBand * 0.92);
        let mb = mix(168, 255, swirlBand * 0.92);

        mr = mix(mr, 250, stripeBand * 0.95);
        mg = mix(mg, 240, stripeBand * 0.95);
        mb = mix(mb, 209, stripeBand * 0.95);

        mr = mix(mr, 255, accentLine * 0.95);
        mg = mix(mg, 143, accentLine * 0.95);
        mb = mix(mb, 41, accentLine * 0.95);

        // Lighting + dual specular + sky Fresnel.
        const lx = -0.42, ly = 0.62, lz = 0.66;
        const ndl = Math.max(0, px * lx + py * ly + pz * lz);
        const shade = 0.48 + ndl * 0.68;
        mr *= shade; mg *= shade; mb *= shade;

        const hx = lx, hy = ly, hz = lz + 1;
        const hl = Math.hypot(hx, hy, hz);
        const ndh = Math.max(0, (px * hx + py * hy + pz * hz) / hl);
        const spec = Math.pow(ndh, 52) * 240 + Math.pow(ndh, 12) * 38;
        const fres = Math.pow(1 - pz, 2.8) * 0.35;
        mr = mix(mr + spec, 200, fres);
        mg = mix(mg + spec, 232, fres);
        mb = mix(mb + spec, 255, fres);

        r = mix(r, mr, edge);
        g = mix(g, mg, edge);
        b = mix(b, mb, edge);
      }

      raw[off] = Math.min(255, Math.max(0, Math.round(r)));
      raw[off + 1] = Math.min(255, Math.max(0, Math.round(g)));
      raw[off + 2] = Math.min(255, Math.max(0, Math.round(b)));
      raw[off + 3] = 255;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([sig, chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

for (const sz of [192, 512]) {
  const file = path.join(outDir, `icon-${sz}.png`);
  fs.writeFileSync(file, renderMarbleIcon(sz));
  console.log(`Generated ${file}`);
}
