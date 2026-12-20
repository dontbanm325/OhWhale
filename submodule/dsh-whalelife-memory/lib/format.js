import { createHash, randomBytes } from 'node:crypto';

export const BRIDGE_FORMAT = 'dsh-whalelife-memory/v1';
export const BACKUP_ID_RE = /^memory-\d{8}T\d{9}Z-[a-f0-9]{12}$/;
export const MAX_FACT_CHARS = 2000;
export const MAX_FACTS_FILE_BYTES = 32 * 1024;
export const MAX_FACT_LINES = 10_000;
export const MAX_MESSAGE_CHARS = 200_000;
export const FORMAT_WARNINGS_LIMIT = 50;

const CONTROL_CHARS = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/;
const MESSAGE_CONTROL_CHARS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;

export function sha256Hex(value) {
  return createHash('sha256').update(value).digest('hex');
}

export function shortHash(value, length = 16) {
  return sha256Hex(String(value)).slice(0, length);
}

export function compactIso(date) {
  return date.toISOString().replace(/[-:.]/g, '');
}

export function newBackupId(date = new Date(), suffix = randomBytes(6).toString('hex')) {
  const id = `memory-${compactIso(date)}-${suffix}`;
  if (!BACKUP_ID_RE.test(id)) throw new Error('生成的备份 ID 不符合 WhaleLife 格式');
  return id;
}

export function normalizeFactText(input) {
  if (typeof input !== 'string') throw new Error('事实必须是文本');
  const text = input
    .replace(/\r\n?/g, '\n')
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .join(' ');
  if (!text) throw new Error('事实不能为空');
  if (CONTROL_CHARS.test(text)) throw new Error('事实不能包含控制字符或隐藏换行');
  if (text.startsWith('#')) throw new Error('事实不能以 # 开头（WhaleLife 将 # 行视为注释）');
  if (Array.from(text).length > MAX_FACT_CHARS) {
    throw new Error(`单条事实不能超过 ${MAX_FACT_CHARS} 个字符`);
  }
  return text;
}

export function factsFileText(lines) {
  return '# facts\n' + (lines.length ? lines.join('\n') + '\n' : '');
}

export function factsFileBytes(lines) {
  return Buffer.byteLength(factsFileText(lines), 'utf8');
}

export function parseFactsFile(raw) {
  return String(raw ?? '')
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .filter((line) => line.trim() && !line.trimStart().startsWith('#'));
}

export function cleanFactLines(input, options = {}) {
  const accepted = [];
  const skipped = [];
  const seen = new Set();
  const maxLines = options.maxLines ?? MAX_FACT_LINES;
  const byteLimit = options.byteLimit ?? MAX_FACTS_FILE_BYTES;
  for (const value of Array.isArray(input) ? input : []) {
    let text;
    try {
      text = normalizeFactText(value);
    } catch (error) {
      skipped.push({ reason: String(error?.message ?? error), value: String(value).slice(0, 120) });
      continue;
    }
    if (seen.has(text)) continue;
    if (accepted.length >= maxLines) {
      skipped.push({ reason: '事实条数超过上限', value: text.slice(0, 120) });
      continue;
    }
    const next = [...accepted, text];
    if (factsFileBytes(next) > byteLimit) {
      skipped.push({ reason: '事实文件超过 32 KiB 上限', value: text.slice(0, 120) });
      continue;
    }
    seen.add(text);
    accepted.push(text);
  }
  return { accepted, skipped };
}

export function extractMessageText(messageOrContent) {
  const content = messageOrContent && typeof messageOrContent === 'object'
    && !Array.isArray(messageOrContent) && 'content' in messageOrContent
    ? messageOrContent.content
    : messageOrContent;
  if (typeof content === 'string') return normalizeMessageBody(content);
  if (!Array.isArray(content)) return '';
  const pieces = [];
  for (const block of content) {
    if (typeof block === 'string') {
      pieces.push(block);
    } else if (block && typeof block === 'object' && block.type === 'text' && typeof block.text === 'string') {
      pieces.push(block.text);
    }
  }
  return normalizeMessageBody(pieces.join('\n'));
}

function normalizeMessageBody(text) {
  return text
    .replace(/\r\n?/g, '\n')
    .replace(MESSAGE_CONTROL_CHARS, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function isoFromValue(value) {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    const ms = value < 1e12 ? value * 1000 : value;
    const date = new Date(ms);
    if (Number.isFinite(date.getTime())) return date.toISOString();
  }
  if (typeof value === 'string' && value.trim()) {
    const date = new Date(value);
    if (Number.isFinite(date.getTime())) return date.toISOString();
  }
  return null;
}

function clipCodepoints(text, max) {
  const chars = Array.from(text);
  return chars.length <= max ? text : chars.slice(0, max).join('');
}

export function titleFromValue(value) {
  if (typeof value === 'string') return value.trim();
  if (value && typeof value === 'object' && typeof value.title === 'string') return value.title.trim();
  return '';
}

/**
 * Extract the user-visible text exchange from one DSH session snapshot.
 * Tool calls/results, reasoning, runtime context, and non-conversation events are omitted.
 */
export function extractDshSession(record, snapshot, title, options = {}) {
  const exportedAt = options.exportedAt instanceof Date ? options.exportedAt : new Date(options.exportedAt ?? Date.now());
  const maxChars = options.maxMessageChars ?? MAX_MESSAGE_CHARS;
  const header = record?.header ?? snapshot?.session ?? {};
  const dshSessionId = String(header.id ?? record?.id ?? '');
  if (!dshSessionId) throw new Error('DSH 会话缺少 ID');
  const wlId = `dsh_${shortHash(dshSessionId, 16)}`;
  const warnings = [];
  const createdFallback = isoFromValue(header.createdAt) ?? exportedAt.toISOString();
  const events = Array.isArray(snapshot?.events) ? snapshot.events : [];
  const rows = [];
  let order = 0;
  for (const event of events) {
    if (!event || typeof event !== 'object') continue;
    let role;
    let message;
    if (event.type === 'user/message') {
      message = event.data?.message ?? event.data;
      role = 'user';
      const roleValue = message?.role ?? event.data?.role;
      const sourceKind = message?.source?.kind ?? event.data?.source?.kind;
      if (roleValue && roleValue !== 'user') continue;
      if (sourceKind && sourceKind !== 'user') continue;
    } else if (event.type === 'assistant/message') {
      message = event.data?.message;
      role = 'assistant';
      const roleValue = message?.role;
      const sourceKind = message?.source?.kind;
      if (roleValue && roleValue !== 'assistant') continue;
      if (sourceKind && sourceKind !== 'model') continue;
    } else {
      continue;
    }
    let text = extractMessageText(message);
    if (!text) continue;
    const ts = isoFromValue(event.time) ?? createdFallback;
    const seq = Number.isSafeInteger(event.seq) ? event.seq : order;
    let truncated = false;
    if (Array.from(text).length > maxChars) {
      text = clipCodepoints(text, maxChars) + `\n\n[DSH 导出截断：原消息超过 ${maxChars} 字符]`;
      truncated = true;
    }
    const id = `dsh-${wlId.slice(4)}-${String(seq).padStart(6, '0')}-${role === 'user' ? 'u' : 'a'}`;
    rows.push({
      id,
      type: 'message',
      session: wlId,
      role,
      text,
      ts,
      channel: 'dsh',
      origin: { channel: 'dsh', platform: 'DeepSeek Harness', action: '对话' },
      seq,
      order: order++,
      ...(truncated ? { dsh_truncated: true } : {}),
    });
    if (truncated) warnings.push(`DSH 会话 ${dshSessionId} 的 ${role} 消息 seq=${seq} 超过 ${maxChars} 字符，已截断`);
  }
  rows.sort((a, b) => (Date.parse(a.ts) || 0) - (Date.parse(b.ts) || 0) || a.order - b.order);
  const firstUser = rows.find((row) => row.role === 'user');
  const rawTitle = titleFromValue(title);
  const fallbackTitle = firstUser
    ? firstUser.text.split(/\s+/).filter(Boolean).join(' ')
    : rows[0]?.text.split(/\s+/).filter(Boolean).join(' ') ?? '';
  const display = clipCodepoints(rawTitle || fallbackTitle || dshSessionId, 72);
  const name = clipCodepoints(`[DSH] ${display}`, 80);
  const createdAt = createdFallback <= rows[0]?.ts ? createdFallback : rows[0]?.ts ?? createdFallback;
  const updatedAt = rows.length ? rows[rows.length - 1].ts : createdAt;
  return { dshSessionId, wlId, name, createdAt, updatedAt, rows, warnings };
}

export function defaultKnowledgeState() {
  return {
    version: 1,
    facts: { text: '', revision: sha256Hex(''), updated_by: 'user', updated_at: '' },
    history: [],
    records: [],
    memberships: [],
    settings: {
      enabled: true,
      half_life_days: 30,
      recall_tokens: 800,
      daily_memory_tokens: 500000,
    },
    daily: { day: '', reserved: 0 },
    usage: {
      chat: { input_tokens: 0, output_tokens: 0, requests: 0, unknown_requests: 0 },
      memory: { input_tokens: 0, output_tokens: 0, requests: 0, unknown_requests: 0 },
    },
    summaries: {},
    diaries: [],
    diary_failures: {},
    trace: { query: '', selected: [], estimated_tokens: 0 },
  };
}

export function directoriesForFiles(paths) {
  const directories = new Set();
  for (const path of paths) {
    const parts = path.split('/');
    for (let i = 1; i < parts.length; i++) directories.add(parts.slice(0, i).join('/'));
  }
  return [...directories].sort();
}

export function manifestForDataFiles(dataFiles, options = {}) {
  const createdAt = (options.createdAt instanceof Date ? options.createdAt : new Date(options.createdAt ?? Date.now())).toISOString();
  const files = [...dataFiles.entries()]
    .filter(([, data]) => data !== undefined)
    .map(([path, data]) => {
      const bytes = Buffer.isBuffer(data) ? data : Buffer.from(data);
      return { path, bytes: bytes.length, sha256: sha256Hex(bytes) };
    })
    .sort((a, b) => a.path.localeCompare(b.path));
  const directories = directoriesForFiles(files.map((file) => file.path));
  if (files.length + directories.length > 20000) throw new Error('导出内容超过 WhaleLife 备份文件数量上限');
  return {
    version: 1,
    id: options.id ?? newBackupId(options.createdAt instanceof Date ? options.createdAt : new Date(options.createdAt ?? Date.now())),
    created_at: createdAt,
    kind: options.kind ?? 'manual',
    files,
    directories,
    bytes: files.reduce((sum, file) => sum + file.bytes, 0),
    includes_personas: files.some((file) => file.path.startsWith('personas/')),
  };
}

/**
 * Build all native WhaleLife memory-tree files from extracted DSH sessions and facts.
 * @param {{sessions: any[], facts: string[], exportedAt: Date, source?: any, warnings?: string[]}} input
 */
export function buildWhaleLifeBackup(input) {
  const exportedAt = input.exportedAt instanceof Date ? input.exportedAt : new Date(input.exportedAt ?? Date.now());
  const dataFiles = new Map();
  const facts = cleanFactLines(input.facts ?? [], { maxLines: MAX_FACT_LINES, byteLimit: MAX_FACTS_FILE_BYTES });
  const warnings = [...(input.warnings ?? []), ...facts.skipped.map((item) => `事实已跳过：${item.reason}`)];
  const sessions = [...(input.sessions ?? [])].sort((a, b) =>
    String(b.updatedAt).localeCompare(String(a.updatedAt)) || a.wlId.localeCompare(b.wlId));
  const index = { version: 1, sessions: {} };
  const bridgeSessions = [];

  for (const session of sessions) {
    if (!/^[a-zA-Z0-9_-]{1,100}$/.test(session.wlId)) throw new Error(`WhaleLife 会话 ID 无效：${session.wlId}`);
    const months = new Map();
    for (const row of session.rows) {
      const month = /^\d{4}-\d{2}/.test(String(row.ts)) ? String(row.ts).slice(0, 7) : exportedAt.toISOString().slice(0, 7);
      if (!months.has(month)) months.set(month, []);
      months.get(month).push(row);
    }
    const monthNames = [...months.keys()].sort();
    for (const month of monthNames) {
      const rows = months.get(month);
      const text = rows.map((row) => JSON.stringify(row)).join('\n') + '\n';
      dataFiles.set(`sessions/${session.wlId}/episodes/${month}.jsonl`, Buffer.from(text, 'utf8'));
    }
    const lastMonth = monthNames.at(-1) ?? exportedAt.toISOString().slice(0, 7);
    const meta = {
      createdAt: session.createdAt ?? exportedAt.toISOString(),
      updatedAt: session.updatedAt ?? exportedAt.toISOString(),
      file: `sessions/${session.wlId}/episodes/${lastMonth}.jsonl`,
      format: 2,
      name: session.name,
    };
    dataFiles.set(`sessions/${session.wlId}/session.json`, Buffer.from(JSON.stringify(meta, null, 2) + '\n', 'utf8'));
    dataFiles.set(`sessions/${session.wlId}/knowledge/state.json`, Buffer.from(JSON.stringify(defaultKnowledgeState(), null, 2) + '\n', 'utf8'));
    index.sessions[session.wlId] = meta;
    bridgeSessions.push({
      dshSessionId: session.dshSessionId,
      whalelifeSessionId: session.wlId,
      name: session.name,
      messages: session.rows.length,
      createdAt: meta.createdAt,
      updatedAt: meta.updatedAt,
    });
    warnings.push(...(session.warnings ?? []));
  }
  if (sessions.length) index.current_session = sessions[0].wlId;
  dataFiles.set('index.json', Buffer.from(JSON.stringify(index, null, 2) + '\n', 'utf8'));
  dataFiles.set('facts.md', Buffer.from(factsFileText(facts.accepted), 'utf8'));
  const manifest = manifestForDataFiles(dataFiles, { createdAt: exportedAt, kind: 'manual' });
  const bridge = {
    format: BRIDGE_FORMAT,
    version: 1,
    exportedAt: exportedAt.toISOString(),
    archiveId: manifest.id,
    source: {
      app: 'DeepSeek Harness',
      plugin: 'dsh-whalelife-memory',
      pluginVersion: input.source?.pluginVersion ?? '1.0.0',
      ...(input.source?.profile ? { profile: input.source.profile } : {}),
      ...(input.source?.dshVersion ? { dshVersion: input.source.dshVersion } : {}),
    },
    sessions: bridgeSessions,
    counts: {
      sessions: sessions.length,
      messages: sessions.reduce((sum, session) => sum + session.rows.length, 0),
      facts: facts.accepted.length,
    },
    warnings: warnings.slice(0, FORMAT_WARNINGS_LIMIT),
  };
  return { manifest, bridge, dataFiles };
}
