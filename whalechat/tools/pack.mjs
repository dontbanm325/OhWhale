// Rebuild the APK from aapt2's output and one classes.dex.
// Every entry is stored uncompressed and aligned to 4 bytes, which keeps
// resources.arsc installable on Android 11+ without needing zipalign.
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const [, , inputApk, dexPath, outputApk] = process.argv;
if (!inputApk || !dexPath || !outputApk) {
  console.error("usage: node tools/pack.mjs <aapt2-apk> <classes.dex> <out.apk>");
  process.exit(1);
}

const source = fs.readFileSync(inputApk);
const entries = [];

function findEocd(buf) {
  const min = Math.max(0, buf.length - 22 - 65535);
  for (let i = buf.length - 22; i >= min; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) return i;
  }
  throw new Error("EOCD not found");
}

const eocd = findEocd(source);
const total = source.readUInt16LE(eocd + 10);
const cdSize = source.readUInt32LE(eocd + 12);
const cdOffset = source.readUInt32LE(eocd + 16);
if (total === 0xffff || cdOffset === 0xffffffff) throw new Error("ZIP64 unsupported");

let cursor = cdOffset;
for (let n = 0; n < total; n++) {
  if (source.readUInt32LE(cursor) !== 0x02014b50) throw new Error("Invalid central directory");
  const flags = source.readUInt16LE(cursor + 8);
  const method = source.readUInt16LE(cursor + 10);
  const time = source.readUInt16LE(cursor + 12);
  const date = source.readUInt16LE(cursor + 14);
  const crc = source.readUInt32LE(cursor + 16);
  const compSize = source.readUInt32LE(cursor + 20);
  const size = source.readUInt32LE(cursor + 24);
  const nameLen = source.readUInt16LE(cursor + 28);
  const extraLen = source.readUInt16LE(cursor + 30);
  const commentLen = source.readUInt16LE(cursor + 32);
  const localOffset = source.readUInt32LE(cursor + 42);
  const name = source.subarray(cursor + 46, cursor + 46 + nameLen).toString("utf8").replace(/\\/g, "/");
  cursor += 46 + nameLen + extraLen + commentLen;

  if (name.endsWith("/")) continue;
  if (source.readUInt32LE(localOffset) !== 0x04034b50) throw new Error("Invalid local header: " + name);
  const localNameLen = source.readUInt16LE(localOffset + 26);
  const localExtraLen = source.readUInt16LE(localOffset + 28);
  const dataStart = localOffset + 30 + localNameLen + localExtraLen;
  const raw = source.subarray(dataStart, dataStart + compSize);
  let data;
  if (method === 0) {
    data = Buffer.from(raw);
  } else if (method === 8) {
    data = zlib.inflateRawSync(raw);
  } else {
    throw new Error("Unsupported compression method " + method + " for " + name);
  }
  if (data.length !== size) throw new Error("Size mismatch for " + name);
  entries.push({ name, data, time, date });
}

entries.push({
  name: "classes.dex",
  data: fs.readFileSync(dexPath),
  time: 0,
  date: 0,
});

// Native PRoot libraries live outside aapt2's asset tree. Add them as regular
// APK lib entries so Android extracts them into nativeLibraryDir (extractNativeLibs=true).
const here = path.dirname(fileURLToPath(import.meta.url));
const nativeLibsDir = path.resolve(here, "..", "native-libs", "arm64-v8a");
if (fs.existsSync(nativeLibsDir)) {
  for (const file of fs.readdirSync(nativeLibsDir).filter((name) => name.endsWith(".so")).sort()) {
    entries.push({
      name: "lib/arm64-v8a/" + file,
      data: fs.readFileSync(path.join(nativeLibsDir, file)),
      time: 0,
      date: 0,
    });
  }
}

const crcTable = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  crcTable[i] = c >>> 0;
}
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function dosNow() {
  const d = new Date();
  return {
    time: ((d.getHours() & 31) << 11) | ((d.getMinutes() & 63) << 5) | ((d.getSeconds() >> 1) & 31),
    date: (((d.getFullYear() - 1980) & 127) << 9) | (((d.getMonth() + 1) & 15) << 5) | (d.getDate() & 31),
  };
}

const now = dosNow();
for (const entry of entries) {
  entry.time = now.time;
  entry.date = now.date;
  entry.crc = crc32(entry.data);
  entry.nameBuf = Buffer.from(entry.name, "utf8");
}

const chunks = [];
let offset = 0;
function push(chunk) {
  chunks.push(chunk);
  offset += chunk.length;
}

for (const entry of entries) {
  const headerOffset = offset;
  let extraLen = (4 - ((headerOffset + 30 + entry.nameBuf.length) % 4)) % 4;
  if (extraLen > 0) extraLen += 4;
  const extra = Buffer.alloc(extraLen);
  if (extraLen > 0) {
    extra.writeUInt16LE(0xd935, 0);
    extra.writeUInt16LE(extraLen - 4, 2);
  }
  const header = Buffer.alloc(30);
  header.writeUInt32LE(0x04034b50, 0);
  header.writeUInt16LE(20, 4);
  header.writeUInt16LE(0x0800, 6);
  header.writeUInt16LE(0, 8);
  header.writeUInt16LE(entry.time, 10);
  header.writeUInt16LE(entry.date, 12);
  header.writeUInt32LE(entry.crc, 14);
  header.writeUInt32LE(entry.data.length, 18);
  header.writeUInt32LE(entry.data.length, 22);
  header.writeUInt16LE(entry.nameBuf.length, 26);
  header.writeUInt16LE(extraLen, 28);
  entry.localOffset = headerOffset;
  push(header);
  push(entry.nameBuf);
  if (extraLen > 0) push(extra);
  const dataStart = offset;
  if ((dataStart % 4) !== 0) throw new Error("Unaligned entry " + entry.name);
  push(entry.data);
}

const cdStart = offset;
for (const entry of entries) {
  const header = Buffer.alloc(46);
  header.writeUInt32LE(0x02014b50, 0);
  header.writeUInt16LE(0x0314, 4);
  header.writeUInt16LE(20, 6);
  header.writeUInt16LE(0x0800, 8);
  header.writeUInt16LE(0, 10);
  header.writeUInt16LE(entry.time, 12);
  header.writeUInt16LE(entry.date, 14);
  header.writeUInt32LE(entry.crc, 16);
  header.writeUInt32LE(entry.data.length, 20);
  header.writeUInt32LE(entry.data.length, 24);
  header.writeUInt16LE(entry.nameBuf.length, 28);
  header.writeUInt16LE(0, 30);
  header.writeUInt16LE(0, 32);
  header.writeUInt16LE(0, 34);
  header.writeUInt16LE(0, 36);
  header.writeUInt32LE(0, 38);
  header.writeUInt32LE(entry.localOffset, 42);
  push(header);
  push(entry.nameBuf);
}

const cdSizeOut = offset - cdStart;
const end = Buffer.alloc(22);
end.writeUInt32LE(0x06054b50, 0);
end.writeUInt16LE(0, 4);
end.writeUInt16LE(0, 6);
end.writeUInt16LE(entries.length, 8);
end.writeUInt16LE(entries.length, 10);
end.writeUInt32LE(cdSizeOut, 12);
end.writeUInt32LE(cdStart, 16);
end.writeUInt16LE(0, 20);
push(end);

fs.writeFileSync(outputApk, Buffer.concat(chunks));
console.log(`packed ${entries.length} entries, ${offset} bytes, all 4-byte aligned`);
