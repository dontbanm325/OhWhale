import { crc32 as zlibCrc32, deflateRawSync, inflateRawSync } from 'node:zlib';

const LOCAL_SIG = 0x04034b50;
const CENTRAL_SIG = 0x02014b50;
const EOCD_SIG = 0x06054b50;
const MAX_ENTRIES = 50_000;
const MAX_UNCOMPRESSED_BYTES = 256 * 1024 * 1024;

function crc32(buffer) {
  return (zlibCrc32(buffer) >>> 0);
}

function dosDateTime(date) {
  const d = date instanceof Date && Number.isFinite(date.getTime()) ? date : new Date();
  const year = Math.min(2107, Math.max(1980, d.getFullYear()));
  return {
    time: (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2),
    date: ((year - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(),
  };
}

export function safeZipPath(input) {
  if (typeof input !== 'string' || !input || input.includes('\0')) {
    throw new Error('ZIP 条目路径无效');
  }
  const path = input.replaceAll('\\', '/');
  if (path.startsWith('/') || /^[a-zA-Z]:/.test(path)) {
    throw new Error(`ZIP 条目路径不允许绝对路径：${input}`);
  }
  const parts = path.split('/');
  if (parts.some((part) => !part || part === '.' || part === '..')) {
    throw new Error(`ZIP 条目路径不安全：${input}`);
  }
  if (parts.length > 40 || path.length > 1024) {
    throw new Error(`ZIP 条目路径过长：${input}`);
  }
  return path;
}

/**
 * Write a standard ZIP archive using UTF-8 entry names and DEFLATE (or store).
 * @param {Array<{path: string, data: Buffer|Uint8Array|string}>} entries
 * @param {{mtime?: Date}} [options]
 */
export function createZip(entries, options = {}) {
  if (!Array.isArray(entries)) throw new Error('ZIP 条目必须是数组');
  if (entries.length > MAX_ENTRIES) throw new Error('ZIP 条目数量过多');
  const { time, date } = dosDateTime(options.mtime);
  const normalized = entries.map((entry) => {
    const path = safeZipPath(entry?.path ?? entry?.name);
    const data = Buffer.isBuffer(entry?.data)
      ? entry.data
      : entry?.data instanceof Uint8Array
        ? Buffer.from(entry.data)
        : Buffer.from(String(entry?.data ?? ''), 'utf8');
    return { path, data };
  }).sort((a, b) => a.path.localeCompare(b.path));

  const seen = new Set();
  const localChunks = [];
  const centralChunks = [];
  let offset = 0;
  let totalUncompressed = 0;

  for (const entry of normalized) {
    if (seen.has(entry.path)) throw new Error(`ZIP 条目重复：${entry.path}`);
    seen.add(entry.path);
    totalUncompressed += entry.data.length;
    if (totalUncompressed > MAX_UNCOMPRESSED_BYTES) throw new Error('ZIP 未压缩内容过大');
    const name = Buffer.from(entry.path, 'utf8');
    const sum = crc32(entry.data);
    const deflated = deflateRawSync(entry.data, { level: 9 });
    const method = deflated.length < entry.data.length ? 8 : 0;
    const payload = method === 8 ? deflated : entry.data;

    const local = Buffer.alloc(30);
    local.writeUInt32LE(LOCAL_SIG, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE(time, 10);
    local.writeUInt16LE(date, 12);
    local.writeUInt32LE(sum, 14);
    local.writeUInt32LE(payload.length, 18);
    local.writeUInt32LE(entry.data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    localChunks.push(local, name, payload);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(CENTRAL_SIG, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt16LE(time, 12);
    central.writeUInt16LE(date, 14);
    central.writeUInt32LE(sum, 16);
    central.writeUInt32LE(payload.length, 20);
    central.writeUInt32LE(entry.data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    centralChunks.push(central, name);
    offset += local.length + name.length + payload.length;
  }

  const centralSize = centralChunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(EOCD_SIG, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(normalized.length, 8);
  eocd.writeUInt16LE(normalized.length, 10);
  eocd.writeUInt32LE(centralSize, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);
  return Buffer.concat([...localChunks, ...centralChunks, eocd]);
}

function findEocd(buffer) {
  const minimum = Math.max(0, buffer.length - 22 - 0xffff);
  for (let i = buffer.length - 22; i >= minimum; i--) {
    if (buffer.readUInt32LE(i) !== EOCD_SIG) continue;
    const commentLength = buffer.readUInt16LE(i + 20);
    if (i + 22 + commentLength === buffer.length) return i;
  }
  throw new Error('不是有效的 ZIP 文件（缺少目录结尾）');
}

/**
 * Read a ZIP archive into a Map<path, Buffer>, rejecting traversal, duplicates,
 * unsupported methods, oversize output, and CRC mismatches.
 * @param {Buffer|Uint8Array} input
 * @returns {Map<string, Buffer>}
 */
export function readZip(input) {
  const buffer = Buffer.isBuffer(input) ? input : Buffer.from(input);
  if (buffer.length < 22) throw new Error('ZIP 文件过短');
  const eocd = findEocd(buffer);
  const disk = buffer.readUInt16LE(eocd + 4);
  const centralDisk = buffer.readUInt16LE(eocd + 6);
  const onDisk = buffer.readUInt16LE(eocd + 8);
  const total = buffer.readUInt16LE(eocd + 10);
  if (disk !== 0 || centralDisk !== 0 || onDisk !== total) {
    throw new Error('不支持分卷 ZIP');
  }
  if (total > MAX_ENTRIES) throw new Error('ZIP 条目数量过多');
  const centralSize = buffer.readUInt32LE(eocd + 12);
  const centralOffset = buffer.readUInt32LE(eocd + 16);
  if (centralOffset + centralSize > eocd) throw new Error('ZIP 中央目录越界');

  const files = new Map();
  let cursor = centralOffset;
  let totalUncompressed = 0;
  for (let index = 0; index < total; index++) {
    if (cursor + 46 > eocd || buffer.readUInt32LE(cursor) !== CENTRAL_SIG) {
      throw new Error('ZIP 中央目录损坏');
    }
    const flags = buffer.readUInt16LE(cursor + 8);
    const method = buffer.readUInt16LE(cursor + 10);
    const crc = buffer.readUInt32LE(cursor + 16);
    const compressedSize = buffer.readUInt32LE(cursor + 20);
    const uncompressedSize = buffer.readUInt32LE(cursor + 24);
    const nameLength = buffer.readUInt16LE(cursor + 28);
    const extraLength = buffer.readUInt16LE(cursor + 30);
    const commentLength = buffer.readUInt16LE(cursor + 32);
    const localOffset = buffer.readUInt32LE(cursor + 42);
    if (flags & 0x0001) throw new Error('不支持加密 ZIP');
    if (![0, 8].includes(method)) throw new Error(`不支持的 ZIP 压缩方式：${method}`);
    const nameEnd = cursor + 46 + nameLength;
    if (nameEnd + extraLength + commentLength > eocd) throw new Error('ZIP 中央目录条目越界');
    const rawName = buffer.subarray(cursor + 46, nameEnd).toString('utf8');
    cursor = nameEnd + extraLength + commentLength;
    if (rawName.endsWith('/') && uncompressedSize === 0) continue;
    const path = safeZipPath(rawName);
    if (files.has(path)) throw new Error(`ZIP 条目重复：${path}`);
    if (localOffset + 30 > centralOffset || buffer.readUInt32LE(localOffset) !== LOCAL_SIG) {
      throw new Error(`ZIP 本地文件头损坏：${path}`);
    }
    const localNameLength = buffer.readUInt16LE(localOffset + 26);
    const localExtraLength = buffer.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLength + localExtraLength;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > centralOffset) throw new Error(`ZIP 条目内容越界：${path}`);
    totalUncompressed += uncompressedSize;
    if (totalUncompressed > MAX_UNCOMPRESSED_BYTES) throw new Error('ZIP 未压缩内容过大');
    const payload = buffer.subarray(dataStart, dataEnd);
    let data;
    try {
      data = method === 8 ? inflateRawSync(payload) : Buffer.from(payload);
    } catch {
      throw new Error(`ZIP 条目解压失败：${path}`);
    }
    if (data.length !== uncompressedSize) throw new Error(`ZIP 条目大小校验失败：${path}`);
    if (crc32(data) !== crc) throw new Error(`ZIP 条目 CRC 校验失败：${path}`);
    files.set(path, data);
  }
  return files;
}
