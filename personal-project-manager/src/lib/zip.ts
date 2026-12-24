/** A zip writer for the Excel and Word exports, which are both zip files inside. */
const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});
function crc32(b: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Pack files into a zip without compression: simple, fast, and Excel and Word both open it. */
export function zip(files: [name: string, content: string | Uint8Array][]): Uint8Array<ArrayBuffer> {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let at = 0;
  const record = (sig: number, size: number, crc: number, name: Uint8Array, offset: number | null) => {
    const head = offset === null ? 30 : 46;
    const b = new Uint8Array(head + name.length);
    const v = new DataView(b.buffer);
    v.setUint32(0, sig, true);
    // The central record starts with one extra field, "made by"; the rest is the same.
    const p = offset === null ? 4 : 6;
    v.setUint16(4, 20, true);
    v.setUint16(p, 20, true);
    v.setUint16(p + 2, 0x0800, true); // names are UTF-8
    v.setUint16(p + 8, 0x21, true); // 1 Jan 1980
    v.setUint32(p + 10, crc, true);
    v.setUint32(p + 14, size, true);
    v.setUint32(p + 18, size, true);
    v.setUint16(p + 22, name.length, true);
    if (offset !== null) v.setUint32(42, offset, true);
    b.set(name, head);
    return b;
  };
  for (const [name, content] of files) {
    const data = typeof content === 'string' ? enc.encode(content) : content;
    const n = enc.encode(name);
    const crc = crc32(data);
    central.push(record(0x02014b50, data.length, crc, n, at));
    const local = record(0x04034b50, data.length, crc, n, null);
    parts.push(local, data);
    at += local.length + data.length;
  }
  const size = central.reduce((a, b) => a + b.length, 0);
  const end = new Uint8Array(22);
  const v = new DataView(end.buffer);
  v.setUint32(0, 0x06054b50, true);
  v.setUint16(8, files.length, true);
  v.setUint16(10, files.length, true);
  v.setUint32(12, size, true);
  v.setUint32(16, at, true);
  const out = new Uint8Array(at + size + 22);
  let p = 0;
  for (const b of [...parts, ...central, end]) {
    out.set(b, p);
    p += b.length;
  }
  return out;
}
