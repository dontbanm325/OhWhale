import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { temporaryDirectory } from './helpers.mjs';
import { buildWhaleLifeBackup, extractDshSession } from '../lib/format.js';
import {
  callWhaleLifeRestore,
  inspectWhaleLifeRoot,
  mergeArchiveIntoWhaleLife,
  packMemoryArchive,
  readMemoryArchive,
} from '../lib/whalelife.js';

const repo = resolve(process.env.WHALELIFE_REPO || join(process.cwd(), '..', '_work', 'whalelife'));
const integration = existsSync(join(repo, 'core', 'index.ts')) ? test : test.skip;

integration('imports a DSH archive into a live WhaleLife memory manager, preserves existing data, and re-imports idempotently', async () => {
  const { boot } = await import(pathToFileURL(join(repo, 'core', 'index.ts')).href);
  const temp = await temporaryDirectory('dsh-wl-integration-');
  let app;
  try {
    const root = temp.path;
    await mkdir(join(root, 'config'), { recursive: true });
    const configPath = join(root, 'config', 'config.json');
    const config = {
      web: { host: '127.0.0.1', port: 0, open_browser_on_start: false, lan_enabled: false, password: '' },
      log: { level: 'error' },
      providers: [],
      models: [],
      model_bindings: { chat: null, embedding: null, rerank: null, image: null, stt: null, tts: null },
      personas: { whale: { name: '鲸鲸', file: 'memory/personas/whale.md', model: null, permission: 'ask' } },
      channels: { web: { persona: 'whale', permission: 'full' } },
      memory: { root: 'memory', history_enabled: true, diary_enabled: false, facts_max_lines: 100 },
    };
    await writeFile(configPath, JSON.stringify(config, null, 2));
    app = await boot(root);
    const address = app.web.server.address();
    assert.ok(address && typeof address === 'object');
    config.web.port = address.port;
    await writeFile(configPath, JSON.stringify(config, null, 2));
    const base = `http://127.0.0.1:${address.port}`;

    await app.memory.addFact('WhaleLife 原有事实');
    await app.memory.appendEvent({ session: 'existing', type: 'message', role: 'user', text: 'WhaleLife 原有对话' });
    await app.memory.appendEvent({ session: 'existing', type: 'message', role: 'assistant', text: '原有回复' });
    await app.memory.saveSessionMeta('existing', { name: '原有会话' });
    const personaPath = join(root, 'memory', 'personas', 'whale.md');
    const personaBefore = await readFile(personaPath, 'utf8');

    const exportedAt = new Date('2026-12-18T02:30:00.123Z');
    const session = extractDshSession({
      header: { id: 'dsh-session-1', createdAt: Date.parse('2026-12-17T08:00:00Z') },
    }, {
      events: [
        { seq: 0, time: Date.parse('2026-12-17T08:00:01Z'), type: 'user/message', data: { role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: '你好，记住我喜欢喝乌龙茶。' }] } },
        { seq: 1, time: Date.parse('2026-12-17T08:00:02Z'), type: 'assistant/message', data: { message: { role: 'assistant', source: { kind: 'model' }, content: [{ type: 'text', text: '好的，我记住了。' }] } } },
      ],
    }, '乌龙茶约定', { exportedAt });
    const backup = buildWhaleLifeBackup({
      sessions: [session],
      facts: ['用户喜欢喝乌龙茶', '偏好中文交流'],
      exportedAt,
      source: { profile: 'desktop' },
    });
    const zip = await packMemoryArchive(backup);
    const archive = await readMemoryArchive(zip);
    assert.equal(archive.bridge.counts.messages, 2);

    const target = await inspectWhaleLifeRoot(root);
    assert.equal(target.consoleUrl, `${base}/#memory`);
    const merged = await mergeArchiveIntoWhaleLife({ archive, whaleLifeRoot: root, now: new Date('2026-12-18T03:00:00.000Z') });
    assert.equal(merged.stats.sessionsCreated, 1);
    assert.equal(merged.stats.messagesAdded, 2);
    assert.equal(merged.stats.factsAdded, 2);
    assert.equal(merged.includesPersonas, true);
    assert.ok(merged.backupId.startsWith('memory-'));

    const restored = await callWhaleLifeRestore(base, { password: '', backupId: merged.backupId });
    assert.equal(restored.ok, true);
    assert.equal(restored.restored_from, merged.backupId);
    assert.equal(restored.personas_restored, true);
    assert.ok(restored.safety_backup?.id);

    const facts = await readFile(join(root, 'memory', 'facts.md'), 'utf8');
    assert.match(facts, /WhaleLife 原有事实/);
    assert.match(facts, /用户喜欢喝乌龙茶/);
    assert.match(facts, /偏好中文交流/);
    assert.equal(await readFile(personaPath, 'utf8'), personaBefore);
    const index = JSON.parse(await readFile(join(root, 'memory', 'index.json'), 'utf8'));
    assert.equal(index.sessions.existing.name, '原有会话');
    assert.equal(index.sessions[session.wlId].name, '[DSH] 乌龙茶约定');
    const importedRows = await app.memory.readSession(session.wlId);
    assert.deepEqual(importedRows.map((row) => row.text), ['你好，记住我喜欢喝乌龙茶。', '好的，我记住了。']);
    assert.deepEqual((await app.memory.readSession('existing')).map((row) => row.text), ['WhaleLife 原有对话', '原有回复']);
    const catalog = await app.memoryAdmin.catalog();
    assert.equal(catalog.facts.count, 3);
    assert.equal(catalog.sessions.total, 2);

    // Add a native WhaleLife message inside the imported session, then import again.
    await app.memory.appendEvent({ session: session.wlId, type: 'message', role: 'user', text: '这是之后在 WhaleLife 里续聊的一句' });
    const second = await mergeArchiveIntoWhaleLife({ archive, whaleLifeRoot: root, now: new Date('2026-12-18T03:05:00.000Z') });
    assert.equal(second.stats.sessionsMerged, 1);
    assert.equal(second.stats.sessionsCreated, 0);
    assert.equal(second.stats.messagesAdded, 0);
    assert.equal(second.stats.messagesExisting, 2);
    assert.equal(second.stats.factsAdded, 0);
    const secondRestore = await callWhaleLifeRestore(base, { password: '', backupId: second.backupId });
    assert.equal(secondRestore.ok, true);
    const rowsAfterSecond = await app.memory.readSession(session.wlId);
    assert.deepEqual(rowsAfterSecond.map((row) => row.text), ['你好，记住我喜欢喝乌龙茶。', '好的，我记住了。', '这是之后在 WhaleLife 里续聊的一句']);
    const factsAfterSecond = await readFile(join(root, 'memory', 'facts.md'), 'utf8');
    assert.equal((factsAfterSecond.match(/用户喜欢喝乌龙茶/g) ?? []).length, 1);
  } finally {
    if (app) await app.close().catch(() => {});
    await temp.cleanup();
  }
});
