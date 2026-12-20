import { randomUUID, createHash } from 'node:crypto';
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { join, basename } from 'node:path';
import {
  MAX_FACTS_FILE_BYTES,
  factsFileBytes,
  normalizeFactText,
  sha256Hex,
} from './format.js';

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

export function normalizeWhaleLifeUrl(input) {
  const raw = String(input ?? '').trim();
  if (!raw) return '';
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new Error('WhaleLife 地址格式无效');
  }
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error('WhaleLife 地址只支持 http/https');
  if (!LOOPBACK_HOSTS.has(url.hostname)) throw new Error('WhaleLife 地址必须指向本机回环地址（127.0.0.1 / localhost / ::1）');
  if (url.username || url.password) throw new Error('WhaleLife 地址不能内嵌账号密码');
  if (url.search || url.hash) throw new Error('WhaleLife 地址不能包含查询参数或 fragment');
  return url.toString().replace(/\/$/, '');
}

export function normalizeRootSetting(input) {
  const value = String(input ?? '').trim();
  if (!value) return '';
  if (value.length > 2000 || /[\u0000-\u001f\u007f]/.test(value)) throw new Error('WhaleLife 根目录路径无效');
  return value;
}

async function readJson(file, fallback) {
  try {
    return JSON.parse((await readFile(file, 'utf8')).replace(/^\uFEFF/, ''));
  } catch (error) {
    if (error?.code === 'ENOENT') return fallback;
    if (error instanceof SyntaxError) throw new Error(`本地记忆索引损坏：${basename(file)}`);
    throw error;
  }
}

async function atomicWrite(file, data) {
  const temp = `${file}.${randomUUID()}.tmp`;
  try {
    await writeFile(temp, data, { encoding: 'utf8', mode: 0o600, flag: 'wx' });
    let lastError;
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        await rename(temp, file);
        return;
      } catch (error) {
        lastError = error;
        if (!['EPERM', 'EACCES', 'EBUSY'].includes(error?.code)) throw error;
        await new Promise((resolve) => setTimeout(resolve, 25 * (attempt + 1)));
      }
    }
    throw lastError;
  } finally {
    await unlink(temp).catch(() => {});
  }
}

export class MemoryStore {
  constructor({ dataDir, maxFacts = 100 }) {
    this.dataDir = dataDir;
    this.maxFacts = maxFacts;
    this.factsFile = join(dataDir, 'facts.json');
    this.settingsFile = join(dataDir, 'settings.json');
    this.exportsDir = join(dataDir, 'exports');
    this.exportsIndex = join(this.exportsDir, 'index.json');
    this.importsFile = join(dataDir, 'imports.json');
    this.ready = null;
    this.queue = Promise.resolve();
  }

  async init() {
    await mkdir(this.exportsDir, { recursive: true, mode: 0o700 });
    try {
      await writeFile(this.factsFile, JSON.stringify({ version: 1, items: [] }, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
    } catch (error) {
      if (error?.code !== 'EEXIST') throw error;
    }
  }

  ensureReady() {
    if (!this.ready) this.ready = this.init();
    return this.ready;
  }

  serial(task) {
    const run = this.queue.then(task, task);
    this.queue = run.catch(() => {});
    return run;
  }

  async readFacts() {
    await this.ensureReady();
    const value = await readJson(this.factsFile, { version: 1, items: [] });
    if (value?.version !== 1 || !Array.isArray(value.items)) throw new Error('本地事实文件格式无效');
    const items = value.items.map((item) => {
      if (!item || typeof item.id !== 'string' || typeof item.text !== 'string') throw new Error('本地事实记录损坏');
      return { id: item.id, text: item.text, createdAt: typeof item.createdAt === 'string' ? item.createdAt : '' };
    });
    return { items, max: this.maxFacts };
  }

  async writeFacts(items) {
    await atomicWrite(this.factsFile, JSON.stringify({ version: 1, items }, null, 2) + '\n');
  }

  addFact(input) {
    return this.serial(async () => {
      await this.ensureReady();
      const text = normalizeFactText(input);
      const { items } = await this.readFacts();
      const existing = items.find((item) => item.text === text);
      if (existing) return { added: false, duplicate: true, item: existing, count: items.length, max: this.maxFacts };
      if (items.length >= this.maxFacts) throw new Error(`共享事实最多 ${this.maxFacts} 条，请先删除旧事实`);
      const lines = [...items.map((item) => item.text), text];
      if (factsFileBytes(lines) > MAX_FACTS_FILE_BYTES) throw new Error('事实合计超过 WhaleLife 的 32 KiB 上限，请先删除旧事实');
      const id = `f_${sha256Hex(text).slice(0, 12)}`;
      const item = { id, text, createdAt: new Date().toISOString() };
      items.push(item);
      await this.writeFacts(items);
      return { added: true, duplicate: false, item, count: items.length, max: this.maxFacts };
    });
  }

  removeFact(input) {
    return this.serial(async () => {
      await this.ensureReady();
      const id = typeof input?.id === 'string' ? input.id.trim() : '';
      const rawText = typeof input?.text === 'string' ? input.text.trim() : '';
      const text = rawText ? normalizeFactText(rawText) : '';
      const { items } = await this.readFacts();
      const kept = items.filter((item) => !((id && item.id === id) || (text && item.text === text)));
      const removed = items.length - kept.length;
      if (removed) await this.writeFacts(kept);
      return { removed, count: kept.length, max: this.maxFacts };
    });
  }

  async readSettings() {
    await this.ensureReady();
    const value = await readJson(this.settingsFile, {});
    const result = {};
    if (typeof value?.whaleLifeRoot === 'string' && value.whaleLifeRoot.trim()) result.whaleLifeRoot = value.whaleLifeRoot.trim();
    if (typeof value?.whaleLifeUrl === 'string' && value.whaleLifeUrl.trim()) {
      try {
        result.whaleLifeUrl = normalizeWhaleLifeUrl(value.whaleLifeUrl);
      } catch {
        // Ignore an invalid saved URL; status will fall back to configured defaults.
      }
    }
    return result;
  }

  saveSettings(patch) {
    return this.serial(async () => {
      await this.ensureReady();
      const current = await this.readSettings();
      const next = { ...current };
      if (Object.hasOwn(patch ?? {}, 'whaleLifeRoot')) {
        const root = normalizeRootSetting(patch.whaleLifeRoot);
        if (root) next.whaleLifeRoot = root;
        else delete next.whaleLifeRoot;
      }
      if (Object.hasOwn(patch ?? {}, 'whaleLifeUrl')) {
        const url = normalizeWhaleLifeUrl(patch.whaleLifeUrl);
        if (url) next.whaleLifeUrl = url;
        else delete next.whaleLifeUrl;
      }
      await atomicWrite(this.settingsFile, JSON.stringify(next, null, 2) + '\n');
      return next;
    });
  }

  async listExports() {
    await this.ensureReady();
    const value = await readJson(this.exportsIndex, { version: 1, items: [] });
    if (value?.version !== 1 || !Array.isArray(value.items)) throw new Error('导出索引损坏');
    return value.items
      .filter((item) => item && typeof item.id === 'string' && typeof item.file === 'string')
      .sort((a, b) => String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? '')));
  }

  async latestExport() {
    const items = await this.listExports();
    return items[0] ?? null;
  }

  async writeExport({ id, meta, zip }) {
    await this.ensureReady();
    const fileName = `whalelife-memory-${id}.whalemem`;
    const filePath = join(this.exportsDir, fileName);
    const temp = `${filePath}.${randomUUID()}.tmp`;
    await writeFile(temp, zip, { mode: 0o600, flag: 'wx' });
    await rename(temp, filePath);
    return this.serial(async () => {
      const items = await this.listExports();
      const record = {
        ...meta,
        id,
        file: fileName,
        path: filePath,
        bytes: zip.length,
        sha256: createHash('sha256').update(zip).digest('hex'),
        createdAt: new Date().toISOString(),
      };
      const next = [record, ...items.filter((item) => item.id !== id)].slice(0, 100);
      await atomicWrite(this.exportsIndex, JSON.stringify({ version: 1, items: next }, null, 2) + '\n');
      return record;
    });
  }

  async readExportBytes(idOrLatest = '') {
    let record;
    if (idOrLatest) {
      const items = await this.listExports();
      record = items.find((item) => item.id === idOrLatest);
      if (!record) throw new Error('未找到指定的记忆导出文件');
    } else {
      record = await this.latestExport();
      if (!record) throw new Error('还没有生成过记忆文件，请先点击“生成记忆文件”');
    }
    if (basename(record.file) !== record.file || !/^[a-zA-Z0-9._-]+$/.test(record.file)) {
      throw new Error('导出记录文件名无效');
    }
    const bytes = await readFile(join(this.exportsDir, record.file));
    return { record, bytes };
  }

  async listImports() {
    await this.ensureReady();
    const value = await readJson(this.importsFile, { version: 1, items: [] });
    return Array.isArray(value?.items) ? value.items.slice(0, 50) : [];
  }

  async recordImport(entry) {
    await this.ensureReady();
    const items = await this.listImports();
    const record = { ...entry, at: new Date().toISOString() };
    const next = [record, ...items].slice(0, 50);
    await atomicWrite(this.importsFile, JSON.stringify({ version: 1, items: next }, null, 2) + '\n');
    return record;
  }
}
