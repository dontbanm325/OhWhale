import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { apply } from '../index.js';
import { readMemoryArchive } from '../lib/whalelife.js';
import { temporaryDirectory } from './helpers.mjs';

function makeResponse() {
  return {
    headersSent: false,
    statusCode: 0,
    headers: {},
    chunks: [],
    writeHead(status, headers = {}) {
      this.statusCode = status;
      for (const [name, value] of Object.entries(headers)) this.headers[name.toLowerCase()] = value;
      this.headersSent = true;
      return this;
    },
    setHeader(name, value) {
      this.headers[name.toLowerCase()] = value;
    },
    end(body) {
      this.body = Buffer.isBuffer(body) ? body : Buffer.from(String(body ?? ''), 'utf8');
      this.headersSent = true;
      return this;
    },
  };
}

function makeRequest({ method = 'GET', url = '/', headers = {}, body = '' } = {}) {
  const chunks = body ? [Buffer.from(body, 'utf8')] : [];
  return {
    method,
    url,
    headers: { host: '127.0.0.1:11299', ...headers },
    async *[Symbol.asyncIterator]() {
      for (const chunk of chunks) yield chunk;
    },
  };
}

function makeHarness({ dataDir, config = {} }) {
  const tools = new Map();
  const commands = new Map();
  const sections = [];
  const routes = new Map();
  const session = {
    header: {
      id: 'session-host-test',
      createdAt: Date.parse('2026-12-17T08:00:00Z'),
      origin: undefined,
    },
  };
  const sessionQuery = {
    async listSessions() {
      return [{ header: session.header, live: false, persisted: true, formatStatus: 'current' }];
    },
    async readSession(id) {
      assert.equal(id, 'session-host-test');
      return {
        session: session.header,
        inheritedEventCount: 0,
        events: [
          { seq: 0, time: Date.parse('2026-12-17T08:00:01Z'), type: 'user/message', data: { role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: '请记住我喜欢喝乌龙茶。' }] } },
          { seq: 1, time: Date.parse('2026-12-17T08:00:02Z'), type: 'assistant/message', data: { message: { role: 'assistant', source: { kind: 'model' }, content: [{ type: 'reasoning', text: '内部思考不导出' }, { type: 'text', text: '好的，我记住了。' }] } } },
        ],
      };
    },
    async readTitle() {
      return { title: '乌龙茶约定' };
    },
  };
  const scope = {
    effect(callback) {
      return callback();
    },
    tools: {
      register(definition) {
        tools.set(definition.name, definition);
        return () => tools.delete(definition.name);
      },
    },
    commands: {
      register(definition) {
        commands.set(definition.name, definition);
        return () => commands.delete(definition.name);
      },
    },
    systemPrompt: {
      section(section) {
        sections.push(section);
        return () => sections.splice(sections.indexOf(section), 1);
      },
    },
    webServer: {
      register(route) {
        routes.set(route.path, route);
        return () => routes.delete(route.path);
      },
    },
    connection: {
      authentication: {},
      admit(req) {
        if (req.headers['x-test-anonymous']) return { rejection: 401 };
        if (req.headers['x-test-guest']) return { peer: { principal: { kind: 'guest' } } };
        return { peer: { principal: { kind: 'owner' } } };
      },
    },
    sessionQuery,
  };
  const ctx = {
    ...scope,
    get(name) {
      return scope[name];
    },
    inject(names, callback) {
      const ready = names.every((name) => name.split('.')[0] in scope);
      if (!ready) return () => {};
      return callback(scope);
    },
    effect(callback) {
      return callback();
    },
  };
  apply(ctx, { dataDir, includeSubagents: false, ...config });
  return { tools, commands, sections, routes, sessionQuery, scope };
}

async function callRoute(harness, path, request) {
  const route = harness.routes.get(`/dsh-whalelife-memory${path.split('?')[0]}`);
  assert.ok(route, `route missing: ${path}`);
  if (request.url === '/') request.url = `/dsh-whalelife-memory${path}`;
  const res = makeResponse();
  await route.handler(request, res);
  let json = null;
  if ((res.headers['content-type'] ?? '').includes('application/json')) json = JSON.parse(res.body.toString('utf8'));
  return { res, json };
}

test('host plugin registers tool, command and facts prompt and exposes authenticated owner routes', async () => {
  const temp = await temporaryDirectory('dsh-wl-host-');
  try {
    const harness = makeHarness({ dataDir: join(temp.path, 'data') });
    assert.ok(harness.tools.has('wl_memory'));
    const tool = harness.tools.get('wl_memory');
    const status = JSON.parse((await tool.execute({ action: 'status' })).text);
    assert.equal(status.facts.count, 0);
    assert.equal(status.dsh.available, true);
    assert.equal(status.dsh.sessions, 1);
    assert.equal(status.dsh.messages, 2);

    const remember = JSON.parse((await tool.execute({ action: 'remember', text: '用户喜欢喝乌龙茶' })).text);
    assert.equal(remember.added, true);
    const duplicate = JSON.parse((await tool.execute({ action: 'remember', text: '用户喜欢喝乌龙茶' })).text);
    assert.equal(duplicate.duplicate, true);

    const section = harness.sections.find((item) => item.name === 'dsh-whalelife-memory:facts');
    assert.ok(section);
    assert.match(section.text({ session: { header: {} } }), /用户喜欢喝乌龙茶/);
    assert.equal(section.text({ session: { header: { origin: 'subagent' } } }), '');

    const search = JSON.parse((await tool.execute({ action: 'search', query: '乌龙茶' })).text);
    assert.ok(search.hits.some((hit) => hit.kind === 'fact'));
    assert.ok(search.hits.some((hit) => hit.kind === 'message'));

    const command = harness.commands.get('wlmem');
    assert.ok(command);
    const cmdStatus = await command.handler({ rawInput: 'status' });
    assert.equal(cmdStatus.kind, 'success');
    assert.match(cmdStatus.text, /共享事实：1/);
    const cmdFact = await command.handler({ rawInput: 'fact 偏好中文交流' });
    assert.equal(cmdFact.kind, 'success');
    const cmdForget = await command.handler({ rawInput: 'forget 偏好中文交流' });
    assert.equal(cmdForget.kind, 'success');
    assert.match(cmdForget.text, /已删除 1 条事实/);

    const unauthenticated = await callRoute(harness, '/status', makeRequest({ headers: { 'x-test-anonymous': '1' } }));
    assert.equal(unauthenticated.res.statusCode, 401);
    assert.equal(unauthenticated.json.ok, false);
    const guest = await callRoute(harness, '/status', makeRequest({ headers: { 'x-test-guest': '1' } }));
    assert.equal(guest.res.statusCode, 403);
    const crossSite = await callRoute(harness, '/status', makeRequest({ headers: { 'sec-fetch-site': 'cross-site' } }));
    assert.equal(crossSite.res.statusCode, 403);
    const wrongOrigin = await callRoute(harness, '/status', makeRequest({ headers: { origin: 'http://evil.invalid' } }));
    assert.equal(wrongOrigin.res.statusCode, 403);

    const statusRoute = await callRoute(harness, '/status', makeRequest());
    assert.equal(statusRoute.res.statusCode, 200);
    assert.equal(statusRoute.json.ok, true);
    assert.equal(statusRoute.json.data.facts.count, 1);
    assert.equal(statusRoute.json.data.exports.count, 0);
    assert.equal(statusRoute.json.data.target.valid, false);

    const exportRoute = await callRoute(harness, '/export', makeRequest({ method: 'POST', body: '{}' }));
    assert.equal(exportRoute.res.statusCode, 200);
    assert.equal(exportRoute.json.data.sessions, 1);
    assert.equal(exportRoute.json.data.messages, 2);
    assert.equal(exportRoute.json.data.facts, 1);
    const exportId = exportRoute.json.data.exportId;

    const downloadRoute = await callRoute(harness, `/download?id=${encodeURIComponent(exportId)}`, makeRequest());
    assert.equal(downloadRoute.res.statusCode, 200);
    assert.equal(downloadRoute.res.headers['content-type'], 'application/octet-stream');
    const archive = await readMemoryArchive(downloadRoute.res.body);
    assert.equal(archive.bridge.counts.messages, 2);
    assert.equal(archive.bridge.counts.facts, 1);
    assert.match(downloadRoute.res.headers['content-disposition'], /attachment/);

    const invalidId = await callRoute(harness, '/download?id=../facts', makeRequest());
    assert.equal(invalidId.res.statusCode, 400);
    assert.equal(invalidId.json.ok, false);

    const badSettings = await callRoute(harness, '/settings', makeRequest({
      method: 'POST',
      body: JSON.stringify({ whaleLifeUrl: 'http://example.com:9270' }),
    }));
    assert.equal(badSettings.res.statusCode, 400);
    assert.match(badSettings.json.error, /本机回环地址/);

    const factRoute = await callRoute(harness, '/facts', makeRequest({
      method: 'POST',
      body: JSON.stringify({ op: 'add', text: '第二条事实' }),
    }));
    assert.equal(factRoute.res.statusCode, 200);
    assert.equal(factRoute.json.data.facts.count, 2);

    const importWithoutTarget = await callRoute(harness, '/import', makeRequest({ method: 'POST', body: '{}' }));
    assert.equal(importWithoutTarget.res.statusCode, 400);
    assert.match(importWithoutTarget.json.error, /WhaleLife/);
  } finally {
    await temp.cleanup();
  }
});

const repo = resolve(process.env.WHALELIFE_REPO || join(process.cwd(), '..', '_work', 'whalelife'));
const integration = existsSync(join(repo, 'core', 'index.ts')) ? test : test.skip;

integration('one-click wl_memory import generates a fresh export before merging and restoring', async () => {
  const { boot } = await import(pathToFileURL(join(repo, 'core', 'index.ts')).href);
  const temp = await temporaryDirectory('dsh-wl-host-integration-');
  let app;
  try {
    const whaleRoot = join(temp.path, 'whale');
    await mkdir(join(whaleRoot, 'config'), { recursive: true });
    const configPath = join(whaleRoot, 'config', 'config.json');
    const config = {
      web: { host: '127.0.0.1', port: 0, open_browser_on_start: false, lan_enabled: false, password: '' },
      log: { level: 'error' },
      providers: [],
      models: [],
      model_bindings: { chat: null, embedding: null, rerank: null, image: null, stt: null, tts: null },
      personas: {},
      channels: { web: { persona: 'none', permission: 'full' } },
      memory: { root: 'memory', history_enabled: true, diary_enabled: false, facts_max_lines: 100 },
    };
    await writeFile(configPath, JSON.stringify(config, null, 2));
    app = await boot(whaleRoot);
    const address = app.web.server.address();
    assert.ok(address && typeof address === 'object');
    config.web.port = address.port;
    await writeFile(configPath, JSON.stringify(config, null, 2));
    await app.memory.addFact('WhaleLife 原有事实');

    const harness = makeHarness({ dataDir: join(temp.path, 'data'), config: { whaleLifeRoot: whaleRoot } });
    const tool = harness.tools.get('wl_memory');
    await tool.execute({ action: 'remember', text: '第一条 DSH 事实' });
    const firstExport = JSON.parse((await tool.execute({ action: 'export' })).text);
    assert.equal(firstExport.facts, 1);

    // Change local memory after the manual export. The next one-click import must
    // generate a fresh archive rather than restoring the stale first snapshot.
    await tool.execute({ action: 'remember', text: '第二条 DSH 事实' });
    const imported = JSON.parse((await tool.execute({ action: 'import' })).text);
    assert.equal(imported.restored, true);
    assert.notEqual(imported.exportId, firstExport.exportId);
    assert.equal(imported.stats.factsAdded, 2);
    assert.equal(imported.stats.sessionsCreated, 1);
    assert.equal(imported.stats.messagesAdded, 2);
    const facts = await readFile(join(whaleRoot, 'memory', 'facts.md'), 'utf8');
    assert.match(facts, /WhaleLife 原有事实/);
    assert.match(facts, /第一条 DSH 事实/);
    assert.match(facts, /第二条 DSH 事实/);
    const status = await callRoute(harness, '/status', makeRequest());
    assert.equal(status.json.data.exports.count, 2);
    assert.equal(status.json.data.imports[0].restored, true);

    // Importing the explicitly stale first snapshot stays supported when export_id is given.
    const explicit = JSON.parse((await tool.execute({ action: 'import', export_id: firstExport.exportId })).text);
    assert.equal(explicit.restored, true);
    assert.equal(explicit.stats.factsAdded, 0);
    assert.equal(explicit.stats.messagesAdded, 0);

    // If the WhaleLife console is offline, the fresh backup is still staged and
    // live memory stays unchanged; the connection failure is mapped to clear copy.
    await app.close();
    app = null;
    await tool.execute({ action: 'remember', text: '离线新增事实' });
    const staged = JSON.parse((await tool.execute({ action: 'import' })).text);
    assert.equal(staged.restored, false);
    assert.equal(staged.staged, true);
    assert.match(staged.apiError, /无法连接 WhaleLife 控制台/);
    assert.ok(staged.backupId);
    const liveFacts = await readFile(join(whaleRoot, 'memory', 'facts.md'), 'utf8');
    assert.doesNotMatch(liveFacts, /离线新增事实/);
    const stagedFacts = await readFile(join(staged.backupDir, 'data', 'facts.md'), 'utf8');
    assert.match(stagedFacts, /离线新增事实/);
  } finally {
    if (app) await app.close().catch(() => {});
    await temp.cleanup();
  }
});
