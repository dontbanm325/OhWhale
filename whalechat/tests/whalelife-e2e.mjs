// Full-stack regression: the real WhaleLife 0.1.27 host from the built app bundle
// (native DeepSeek account + patched heartbeat + minimal-chat plugin) logs in against
// a strict mock Platform/API without any password/login, saves the model config, and
// completes a real LLM.chat() through WhaleLife -> native account proxy -> mock API.
import { mkdtemp, mkdir, writeFile, rm, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import assert from "node:assert/strict";

const here = dirname(fileURLToPath(import.meta.url));
const bundle = resolve(here, "..", "assets", "runtime", "whalelife-app.zip");
const root = await mkdtemp(join(tmpdir(), "whalelife-e2e-"));
execFileSync("unzip", ["-q", "-o", bundle, "-d", root]);

const WEB_PORT = 19370;
const PROXY_PORT = 19375;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const json = (res, status, value, headers = {}) => {
  res.writeHead(status, { "content-type": "application/json", ...headers });
  res.end(JSON.stringify(value));
};
let state = null;
let exchangeRequests = [];
let inferenceRequests = [];
let modelsHeaders = null;

const platform = createServer(async (req, res) => {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const text = Buffer.concat(chunks).toString("utf8");
  const body = text ? JSON.parse(text) : undefined;
  if (req.url === "/auth-api/v0/dsh/auth_init") {
    state = body.state;
    return json(res, 200, { code: 0, data: { biz_code: 0, biz_data: {
      authorize_url: `http://127.0.0.1:${platform.address().port}/dsh/authorize?authorize_id=e2e`,
      authorize_id: "e2e", expires_in: 600,
    } } });
  }
  if (req.url === "/auth-api/v0/dsh/auth_exchange") {
    exchangeRequests.push({ headers: req.headers, body });
    if (!req.headers["x-client-platform"]) return json(res, 422, { detail: [{ loc: ["header", "x-client-platform"] }] });
    return json(res, 200, { code: 0, data: { biz_code: 0, biz_data: {
      token: "tok-e2e", authorized_url: `http://127.0.0.1:${platform.address().port}/dsh/authorized`,
      user: { id: "u1", email: "e2e@example.com", id_profile: { name: "E2E", picture: null } },
    } } });
  }
  if (req.url === "/auth-api/v0/users/current") {
    return json(res, 200, { code: 0, data: { biz_code: 0, biz_data: { id: "u1", email: "e2e@example.com", id_profile: { name: "E2E", picture: null } } } });
  }
  if (req.url === "/api/v0/users/get_user_summary") {
    return json(res, 200, { code: 0, data: { biz_code: 0, biz_data: { normal_wallets: [{ currency: "CNY", balance: "2.00" }], bonus_wallets: [] } } });
  }
  json(res, 404, { code: 404 });
});

const api = createServer(async (req, res) => {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const text = Buffer.concat(chunks).toString("utf8");
  if (req.url === "/models") {
    modelsHeaders = req.headers;
    if (!req.headers["x-dsh-auth-token"]) return json(res, 401, { error: { message: "no token" } });
    return json(res, 200, { data: [
      { id: "deepseek-v4.1-flash", name: "Unsupported", api_capabilities: { openai_chat_completions: {} } },
      { id: "deepseek-flash", name: "DeepSeek-V4.1-Flash", api_capabilities: { anthropic_messages: {} } },
    ] });
  }
  if (req.url === "/anthropic/v1/messages") {
    const body = text ? JSON.parse(text) : undefined;
    inferenceRequests.push({ headers: req.headers, body });
    if (!req.headers["x-client-platform"] || !req.headers["x-client-version"] || !req.headers["x-dsh-auth-token"]) {
      res.writeHead(400, { "content-type": "application/json" });
      res.end();
      return;
    }
    res.writeHead(200, { "content-type": "text/event-stream" });
    const events = [
      ["message_start", { type: "message_start", message: { id: "msg_1", model: body.model, usage: { input_tokens: 10, output_tokens: 1 } } }],
      ["content_block_start", { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } }],
      ["content_block_delta", { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "你好" } }],
      ["content_block_stop", { type: "content_block_stop", index: 0 }],
      ["message_delta", { type: "message_delta", delta: { stop_reason: "end_turn" }, usage: { output_tokens: 3 } }],
      ["message_stop", { type: "message_stop" }],
    ];
    for (const [name, data] of events) res.write(`event: ${name}\ndata: ${JSON.stringify(data)}\n\n`);
    res.end();
    return;
  }
  json(res, 404, { error: { message: "not found" } });
});

const listen = (server) => new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server.address().port)));
const platformPort = await listen(platform);
const apiPort = await listen(api);

const config = JSON.parse(await readFile(join(root, "config.example.json"), "utf8"));
config.web = { ...config.web, port: WEB_PORT, open_browser_on_start: false, password: "" };
config.log = { level: "info", keep_days: 14, max_web_lines: 1000 };
await mkdir(join(root, "config"), { recursive: true });
await writeFile(join(root, "config", "config.json"), JSON.stringify(config, null, 2));

process.env.OHWHALE_DEEPSEEK_PLATFORM_ORIGIN = `http://127.0.0.1:${platformPort}`;
process.env.OHWHALE_DEEPSEEK_API_ORIGIN = `http://127.0.0.1:${apiPort}`;
process.env.OHWHALE_DEEPSEEK_PROXY_PORT = String(PROXY_PORT);

const { boot } = await import(pathToFileURL(join(root, "core", "index.ts")).href);
let app;
try {
  app = await boot(root);
  const base = `http://127.0.0.1:${WEB_PORT}`;
  // No login page / password: every local API is usable without a cookie.
  const headers = () => ({ "content-type": "application/json" });
  let status;
  for (let i = 0; i < 60; i++) {
    const res = await fetch(`${base}/api/status`);
    assert.equal(res.status, 200);
    status = await res.json();
    if ((status.plugins || []).some((item) => item.id === "minimal-chat" && item.status === "active")) break;
    await sleep(250);
  }
  assert.equal(status.plugins.some((item) => item.id === "deepseek-account"), false, "account must not be a plugin");
  assert.ok(status.plugins.some((item) => item.id === "minimal-chat" && item.status === "active"), "minimal-chat plugin should be active");
  for (const id of ["deep-thinking", "search-engine", "segmented-expression", "surf", "surf/bilibili"]) {
    assert.ok(status.plugins.some((item) => item.id === id && item.status === "active"), `${id} plugin should be active`);
  }
  const themes = await (await fetch(`${base}/api/themes`)).json();
  assert.ok(themes.items.some((item) => item.id === "default" && item.name === "虎鲸 Orca"));
  assert.equal(themes.items.some((item) => item.id === "liuli-night"), false, "old liuli-night theme should be removed");
  const home = await (await fetch(`${base}/`)).text();
  assert.equal(/id=["']login["']/.test(home), false, "old password login page must be gone");

  const started = await fetch(`${base}/api/deepseek-account/auth/start`, {
    method: "POST", headers: headers(), body: "{}",
  });
  assert.equal(started.status, 200, `auth start: ${await started.clone().text()}`);
  const startedJson = await started.json();
  assert.match(startedJson.authorizeUrl, /\/dsh\/authorize/);
  const callback = await fetch(`http://127.0.0.1:${PROXY_PORT}/oauth/callback?code=e2e-code&state=${encodeURIComponent(state)}`);
  const callbackText = await callback.text();
  assert.equal(callback.status, 200, `callback: ${callbackText}`);
  assert.match(callbackText, /登录成功/);
  assert.equal(exchangeRequests[0]?.headers["x-client-platform"], "web");

  for (let i = 0; i < 40; i++) {
    const res = await fetch(`${base}/api/deepseek-account/status`);
    const data = await res.json();
    if (data.signedIn) break;
    await sleep(200);
  }
  const account = await (await fetch(`${base}/api/deepseek-account/status`)).json();
  assert.equal(account.signedIn, true);
  assert.deepEqual(account.models.map((model) => model.id), ["deepseek-flash"], "capability filter");
  assert.equal(modelsHeaders["x-client-platform"], "web");
  assert.equal(modelsHeaders["x-client-version"], "0.3.0-rc.2");

  const snapshot = await (await fetch(`${base}/api/model-config`)).json();
  const payload = {
    revision: snapshot.revision,
    providers: [...snapshot.providers, {
      id: "deepseek-account", name: "DeepSeek 账号", protocol: "openai-compatible",
      base_url: `http://127.0.0.1:${PROXY_PORT}/v1`, api_key: "deepseek-account-local",
      enabled: true, timeout_seconds: 180, proxy_url: "",
    }],
    models: [...snapshot.models, {
      // Legacy/incorrect id: the proxy should map the display-ish id to deepseek-flash.
      id: "dsa-deepseek-v4.1-flash", name: "DeepSeek-V4.1-Flash", provider: "deepseek-account",
      model: "deepseek-v4.1-flash", type: "chat", enabled: true,
      parameters: {}, dimensions: null, context_window: 1000000,
    }],
    bindings: { ...snapshot.bindings, chat: "dsa-deepseek-v4.1-flash" },
    personaModels: Object.fromEntries(snapshot.personas.map((persona) => [persona.id, null])),
    personaNames: Object.fromEntries(snapshot.personas.map((persona) => [persona.id, persona.name])),
    timezone: snapshot.timezone,
  };
  if (snapshot.activePersona) payload.activePersona = snapshot.activePersona;
  const saved = await fetch(`${base}/api/model-config`, {
    method: "POST", headers: headers(), body: JSON.stringify(payload),
  });
  assert.equal(saved.status, 200, `save model config: ${await saved.clone().text()}`);

  const connection = app.modelConfig.connection("dsa-deepseek-v4.1-flash");
  const result = await app.llm.chat({
    provider: connection,
    messages: [{ role: "user", content: "你好" }],
    onChunk() {},
  });
  assert.equal(result.text, "你好");
  assert.equal(inferenceRequests.at(-1).body.model, "deepseek-flash", "legacy model id remapped to the listed wire id");
  assert.equal(inferenceRequests.at(-1).headers["x-client-platform"], "web");
  assert.equal(inferenceRequests.at(-1).headers["x-client-version"], "0.3.0-rc.2");
  assert.equal(inferenceRequests.at(-1).headers["x-dsh-auth-token"], "tok-e2e");
  console.log("whalelife full-stack e2e passed");
} catch (error) {
  process.exitCode = 1;
  console.error(error);
} finally {
  try { await app?.close(); } catch (error) { console.error("close failed", error); }
  platform.close();
  api.close();
  await rm(root, { recursive: true, force: true });
}
