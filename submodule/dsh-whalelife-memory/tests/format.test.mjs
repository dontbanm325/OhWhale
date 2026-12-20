import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BACKUP_ID_RE,
  BRIDGE_FORMAT,
  cleanFactLines,
  extractDshSession,
  extractMessageText,
  normalizeFactText,
  buildWhaleLifeBackup,
  newBackupId,
  parseFactsFile,
} from '../lib/format.js';
import { packMemoryArchive, readMemoryArchive } from '../lib/whalelife.js';

const exportedAt = new Date('2026-12-18T02:30:00.123Z');

test('builds a native WhaleLife backup tree with normalized facts and episodes', async () => {
  const session = extractDshSession({
    header: { id: 'session-abc', createdAt: Date.parse('2026-12-17T08:00:00Z') },
  }, {
    events: [
      { seq: 0, time: Date.parse('2026-12-17T08:00:01Z'), type: 'user/message', data: { role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: '请记住我喜欢乌龙茶。' }] } },
      { seq: 1, time: Date.parse('2026-12-17T08:00:02Z'), type: 'assistant/message', data: { message: { role: 'assistant', source: { kind: 'model' }, content: [{ type: 'reasoning', text: '内部思考不导出' }, { type: 'text', text: '好的，我记住了。' }] } } },
      { seq: 2, time: Date.parse('2026-12-17T08:00:03Z'), type: 'tool/call', data: { name: 'noop' } },
      { seq: 3, time: Date.parse('2026-12-17T08:00:04Z'), type: 'user/message', data: { role: 'user', source: { kind: 'system-prompt' }, content: [{ type: 'text', text: '运行时注入，不属于对话' }] } },
      { seq: 4, time: Date.parse('2026-12-17T08:00:05Z'), type: 'assistant/message', data: { message: { role: 'assistant', source: { kind: 'model' }, content: [{ type: 'tool-call', id: 'x', name: 't', arguments: '{}' }] } } },
    ],
  }, '乌龙茶约定', { exportedAt });

  assert.equal(session.rows.length, 2);
  assert.equal(session.name, '[DSH] 乌龙茶约定');
  assert.equal(session.rows[0].text, '请记住我喜欢乌龙茶。');
  assert.equal(session.rows[1].text, '好的，我记住了。');
  assert.ok(session.rows.every((row) => row.session === session.wlId));
  assert.ok(session.rows.every((row) => row.origin.platform === 'DeepSeek Harness'));

  const backup = buildWhaleLifeBackup({
    sessions: [session],
    facts: ['用户喜欢乌龙茶', '用户喜欢乌龙茶', '偏好中文交流'],
    exportedAt,
    source: { profile: 'desktop' },
  });
  assert.match(backup.manifest.id, BACKUP_ID_RE);
  assert.equal(backup.manifest.kind, 'manual');
  assert.equal(backup.manifest.includes_personas, false);
  assert.equal(backup.bridge.format, BRIDGE_FORMAT);
  assert.deepEqual(backup.bridge.counts, { sessions: 1, messages: 2, facts: 2 });
  assert.equal(backup.bridge.sessions[0].dshSessionId, 'session-abc');

  const index = JSON.parse(backup.dataFiles.get('index.json').toString('utf8'));
  assert.equal(index.current_session, session.wlId);
  assert.equal(index.sessions[session.wlId].name, '[DSH] 乌龙茶约定');
  assert.equal(index.sessions[session.wlId].format, 2);
  assert.ok(backup.dataFiles.has(`sessions/${session.wlId}/episodes/2026-12.jsonl`));
  assert.ok(backup.dataFiles.has(`sessions/${session.wlId}/knowledge/state.json`));
  assert.equal(backup.dataFiles.get('facts.md').toString('utf8'), '# facts\n用户喜欢乌龙茶\n偏好中文交流\n');
  const episodeLines = backup.dataFiles.get(`sessions/${session.wlId}/episodes/2026-12.jsonl`).toString('utf8').trim().split('\n').map(JSON.parse);
  assert.equal(episodeLines.length, 2);
  assert.ok(episodeLines[0].id.startsWith('dsh-'));
  assert.ok(backup.dataFiles.size >= 5);

  const zip = await packMemoryArchive(backup);
  const reread = await readMemoryArchive(zip);
  assert.deepEqual(reread.manifest, backup.manifest);
  assert.deepEqual(reread.bridge, backup.bridge);
  assert.equal(reread.dataFiles.get('facts.md').toString('utf8'), '# facts\n用户喜欢乌龙茶\n偏好中文交流\n');
});

test('fact handling matches WhaleLife single-line constraints', () => {
  assert.equal(normalizeFactText('  第一行\r\n第二行\t  '), '第一行 第二行');
  assert.throws(() => normalizeFactText(''), /不能为空/);
  assert.throws(() => normalizeFactText('# 注释'), /不能以 #/);
  assert.throws(() => normalizeFactText('x'.repeat(2001)), /不能超过/);
  const cleaned = cleanFactLines(['a', 'a', 'b'], { maxLines: 1 });
  assert.deepEqual(cleaned.accepted, ['a']);
  assert.equal(cleaned.skipped.length, 1);
  assert.deepEqual(parseFactsFile('# facts\na\n# c\nb\n'), ['a', 'b']);
  assert.match(newBackupId(exportedAt), /^memory-20261218T023000123Z-[a-f0-9]{12}$/);
});

test('extracts message text from strings and text blocks only', () => {
  assert.equal(extractMessageText('hello'), 'hello');
  assert.equal(extractMessageText({ content: [{ type: 'text', text: 'a' }, { type: 'reasoning', text: 'hidden' }, { type: 'text', text: 'b' }] }), 'a\nb');
  assert.equal(extractMessageText([{ type: 'image' }]), '');
});
