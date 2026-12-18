import zlib from 'node:zlib';

/**
 * Rasterizador mínimo de íconos (SDF + antialiasing) que genera PNG en memoria.
 * Evita depender de archivos binarios para el ícono de bandeja/ventana y permite
 * dibujar el badge de "pendientes" dinámicamente.
 */

type RGBA = [number, number, number, number];

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function encodePng(width: number, height: number, rgba: Uint8ClampedArray): Buffer {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    for (let x = 0; x < width * 4; x++) {
      raw[y * (width * 4 + 1) + 1 + x] = rgba[y * width * 4 + x]!;
    }
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([signature, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function sdRoundRect(px: number, py: number, cx: number, cy: number, hw: number, hh: number, r: number): number {
  const qx = Math.abs(px - cx) - hw + r;
  const qy = Math.abs(py - cy) - hh + r;
  const ox = Math.max(qx, 0);
  const oy = Math.max(qy, 0);
  return Math.hypot(ox, oy) + Math.min(Math.max(qx, qy), 0) - r;
}

function sdSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const pax = px - ax;
  const pay = py - ay;
  const bax = bx - ax;
  const bay = by - ay;
  const h = clamp01((pax * bax + pay * bay) / (bax * bax + bay * bay));
  return Math.hypot(pax - bax * h, pay - bay * h);
}

function blend(dst: RGBA, src: RGBA, coverage: number): RGBA {
  const a = (src[3] / 255) * coverage;
  if (a <= 0) return dst;
  const da = dst[3] / 255;
  const outA = a + da * (1 - a);
  if (outA <= 0) return [0, 0, 0, 0];
  const mix = (s: number, d: number) => (s * a + d * da * (1 - a)) / outA;
  return [mix(src[0], dst[0]), mix(src[1], dst[1]), mix(src[2], dst[2]), outA * 255];
}

export interface IconOptions {
  /** Punto de aviso (tareas vencidas / para hoy). */
  badge?: 'none' | 'overdue' | 'today';
  /** Muestra un anillo verde indicando timer activo. */
  timer?: boolean;
}

export function renderIconPng(size: number, options: IconOptions = {}): Buffer {
  const badge = options.badge ?? 'none';
  const ss = 4; // supersampling
  const out = new Uint8ClampedArray(size * size * 4);
  const top: RGBA = [124, 92, 255, 255];
  const bottom: RGBA = [88, 60, 224, 255];
  const white: RGBA = [255, 255, 255, 255];
  const badgeColor: RGBA = badge === 'overdue' ? [244, 63, 94, 255] : [245, 158, 11, 255];
  const ringColor: RGBA = [52, 211, 153, 255];

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let acc: [number, number, number, number] = [0, 0, 0, 0];
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const u = (x + (sx + 0.5) / ss) / size;
          const v = (y + (sy + 0.5) / ss) / size;
          const px = 1 / size; // tamaño de un pixel en unidades normalizadas
          let c: RGBA = [0, 0, 0, 0];

          // Fondo redondeado con degradado vertical
          const dBg = sdRoundRect(u, v, 0.5, 0.5, 0.46, 0.46, 0.2);
          if (dBg < px) {
            const t = clamp01(v);
            const bg: RGBA = [
              top[0] + (bottom[0] - top[0]) * t,
              top[1] + (bottom[1] - top[1]) * t,
              top[2] + (bottom[2] - top[2]) * t,
              255,
            ];
            c = blend(c, bg, clamp01(0.5 - dBg / px));
          }

          // Anillo (diana de foco)
          const ringR = 0.27;
          const dRing = Math.abs(Math.hypot(u - 0.5, v - 0.5) - ringR) - 0.045;
          c = blend(c, options.timer ? ringColor : white, clamp01(0.5 - dRing / px) * (options.timer ? 1 : 0.35));

          // Check central
          const w = 0.055;
          const d1 = sdSegment(u, v, 0.37, 0.51, 0.46, 0.6) - w;
          const d2 = sdSegment(u, v, 0.46, 0.6, 0.64, 0.4) - w;
          c = blend(c, white, clamp01(0.5 - Math.min(d1, d2) / px));

          // Badge
          if (badge !== 'none') {
            const dOuter = Math.hypot(u - 0.8, v - 0.2) - 0.2;
            c = blend(c, [20, 20, 26, 255], clamp01(0.5 - dOuter / px));
            const dInner = Math.hypot(u - 0.8, v - 0.2) - 0.15;
            c = blend(c, badgeColor, clamp01(0.5 - dInner / px));
          }

          acc = [acc[0] + c[0] * (c[3] / 255), acc[1] + c[1] * (c[3] / 255), acc[2] + c[2] * (c[3] / 255), acc[3] + c[3]];
        }
      }
      const n = ss * ss;
      const a = acc[3] / n;
      const i = (y * size + x) * 4;
      if (a > 0) {
        out[i] = acc[0] / n / (a / 255);
        out[i + 1] = acc[1] / n / (a / 255);
        out[i + 2] = acc[2] / n / (a / 255);
      }
      out[i + 3] = a;
    }
  }
  return encodePng(size, size, out);
}
