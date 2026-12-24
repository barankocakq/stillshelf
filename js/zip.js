// A plain ZIP, stored without compression (PDFs are compressed already). Reading also accepts re-zipped, deflated files.
const T = new Uint32Array(256).map((_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ n >>> 1 : n >>> 1; return n; });
const crc = u => { let c = -1; for (let i = 0; i < u.length; i++) c = T[(c ^ u[i]) & 255] ^ c >>> 8; return ~c >>> 0; };
const enc = new TextEncoder();
function head(sig, f, extra) {
  const n = enc.encode(f.name), len = extra ? 46 : 30, v = new DataView(new ArrayBuffer(len)), o = extra ? 2 : 0;
  v.setUint32(0, sig, true); if (extra) v.setUint16(4, 20, true); v.setUint16(4 + o, 20, true); v.setUint16(6 + o, 0x800, true); v.setUint32(12 + o - 2, 0x5a210000, true);
  v.setUint32(14 + o, f.crc, true); v.setUint32(18 + o, f.size, true); v.setUint32(22 + o, f.size, true); v.setUint16(26 + o, n.length, true);
  if (extra) v.setUint32(42, f.at, true);
  return [v.buffer, n];
}
export async function zip(files) {
  const parts = [], dir = []; let at = 0, dl = 0;
  for (const f of files) {
    const blob = f.data instanceof Blob ? f.data : new Blob([f.data]), e = { name: f.name, size: blob.size, crc: crc(new Uint8Array(await blob.arrayBuffer())), at };
    const [a, n] = head(0x04034b50, e); parts.push(a, n, blob); at += 30 + n.length + blob.size;
    const [b, m] = head(0x02014b50, e, true); dir.push(b, m); dl += 46 + m.length;
  }
  const v = new DataView(new ArrayBuffer(22)); v.setUint32(0, 0x06054b50, true); v.setUint16(8, files.length, true); v.setUint16(10, files.length, true); v.setUint32(12, dl, true); v.setUint32(16, at, true);
  return new Blob([...parts, ...dir, v.buffer], { type: 'application/zip' });
}
export async function unzip(blob) {
  const bytes = async (a, n) => new DataView(await blob.slice(a, a + n).arrayBuffer());
  const tl = Math.min(blob.size, 66000), tail = await bytes(blob.size - tl, tl); let e = tl - 22;
  while (e >= 0 && tail.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('not a zip');
  const count = tail.getUint16(e + 10, true), dl = tail.getUint32(e + 12, true), da = tail.getUint32(e + 16, true), d = await bytes(da, dl), out = new Map();
  for (let i = 0, p = 0; i < count; i++) {
    const m = d.getUint16(p + 10, true), size = d.getUint32(p + 20, true), nl = d.getUint16(p + 28, true), xl = d.getUint16(p + 30, true), cl = d.getUint16(p + 32, true), at = d.getUint32(p + 42, true);
    const name = new TextDecoder().decode(new Uint8Array(d.buffer, p + 46, nl)); p += 46 + nl + xl + cl;
    out.set(name.replace(/^.*?(library\.json|(pdf|covers)\/[^/]+)$/, '$1'), async () => {
      const l = await bytes(at, 30), s = at + 30 + l.getUint16(26, true) + l.getUint16(28, true), b = blob.slice(s, s + size);
      return m === 0 ? b : new Response(b.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob();
    });
  }
  return out;
}
