// Minimal, dependency-free ZIP reader (stored + deflate), enough for .ablx packages.
import { inflateRawSync } from "node:zlib";

export interface ZipEntry { name: string; data: Buffer }

const MAX_TOTAL = 300 * 1024 * 1024; // refuse absurd archives (zip bombs)

export function readZip(buf: Buffer): ZipEntry[] {
  // End of central directory: last 22..65557 bytes.
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error("Not a zip archive (no end-of-directory record).");
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const out: ZipEntry[] = [];
  let total = 0;
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error("Corrupt zip central directory.");
    const method = buf.readUInt16LE(p + 10);
    const compSize = buf.readUInt32LE(p + 20);
    const size = buf.readUInt32LE(p + 24);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.toString("utf8", p + 46, p + 46 + nameLen).replace(/\\/g, "/");
    p += 46 + nameLen + extraLen + commentLen;
    if (name.endsWith("/")) continue; // directory entry
    if (name.startsWith("/") || /^[a-z]:/i.test(name) || name.split("/").includes("..")) {
      throw new Error(`Refusing unsafe path in archive: ${name}`);
    }
    total += size;
    if (total > MAX_TOTAL) throw new Error("Archive is unreasonably large.");
    if (buf.readUInt32LE(local) !== 0x04034b50) throw new Error(`Corrupt local header for ${name}.`);
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const raw = buf.subarray(start, start + compSize);
    const data = method === 0 ? Buffer.from(raw) : method === 8 ? inflateRawSync(raw) : null;
    if (!data) throw new Error(`Unsupported compression method ${method} for ${name}.`);
    if (data.length !== size) throw new Error(`Size mismatch for ${name}.`);
    out.push({ name, data });
  }
  return out;
}
