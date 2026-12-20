// Regression test for the DeepSeek account plugin against a strict mock Platform/API.
// - auth_exchange rejects requests without x-client-platform (HTTP 422), like the real Platform.
// - /anthropic/v1/messages returns an empty HTTP 400 without x-client-platform/version,
//   and streams SSE only when both headers are present, like the real account route.
import { createServer } from "node:http";
import assert from "node:assert/strict";
import { AccountService, ProxyServer, readOptions } from "../../_work/research/deploy-latest/core/deepseek-account/index.ts";

const listen = (server) => new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server.address().port)));

let authInitBody = null;
let authExchangeBody = null;
let authExchangeHeaders = null;
let inferenceHeaders = null;
let inferenceBody = null;
let modelsHeaders = null;
let profileHeaders = null;

function json(res, status, value) {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(value));
}

const platform = createServer(async (req, res) => {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const text = Buffer.concat(chunks).toString("utf8");
  const body = text ? JSON.parse(text) : undefined;
  if (req.url === "/auth-api/v0/dsh/auth_init") {
    authInitBody = body;
    json(res, 200, { code: 0, data: { biz_code: 0, biz_data: {
      authorize_url: `http://127.0.0.1:${platform.address().port}/dsh/authorize?authorize_id=abc`,
      authorize_id: "abc", expires_in: 600,
    } } });
    return;
  }
  if (req.url === "/auth-api/v0/dsh/auth_exchange") {
    authExchangeBody = body;
    authExchangeHeaders = req.headers;
    if (!req.headers["x-client-platform"]) {
      json(res, 422, { detail: [{ loc: ["header", "x-client-platform"] }] });
      return;
    }
    json(res, 200, { code: 0, data: { biz_code: 0, biz_data: {
      token: "tok-test-123", authorized_url: `http://127.0.0.1:${platform.address().port}/dsh/authorized`,
      user: { id: "u1", email: "a@example.com", id_profile: { name: "Test", picture: null } },
    } } });
    return;
  }
  if (req.url === "/auth-api/v0/users/current") {
    profileHeaders = req.headers;
    json(res, 200, { code: 0, data: { biz_code: 0, biz_data: { id: "u1", email: "a@example.com", id_profile: { name: "Test", picture: null } } } });
    return;
  }
  if (req.url === "/api/v0/users/get_user_summary") {
    json(res, 200, { code: 0, data: { biz_code: 0, biz_data: { normal_wallets: [{ currency: "CNY", balance: "1.00" }], bonus_wallets: [] } } });
    return;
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
      // Declares only non-Anthropic capability: must be hidden like the official client does.
      { id: "deepseek-v4.1-flash", name: "Unsupported", api_capabilities: { openai_chat_completions: {} } },
      { id: "deepseek-flash", name: "DeepSeek-V4.1-Flash", api_capabilities: { anthropic_messages: {} } },
      // Older/simple listing without capability metadata stays usable.
      { id: "deepseek-v4-pro", name: "DeepSeek-V4-Pro" },
    ] });
  }
  if (req.url === "/anthropic/v1/messages") {
    inferenceHeaders = req.headers;
    inferenceBody = text ? JSON.parse(text) : undefined;
    if (!req.headers["x-client-platform"] || !req.headers["x-client-version"]) {
      res.writeHead(400, { "content-type": "application/json" });
      res.end();
      return;
    }
    res.writeHead(200, { "content-type": "text/event-stream" });
    const events = [
      ["message_start", { type: "message_start", message: { id: "msg_1", model: inferenceBody.model, usage: { input_tokens: 10, output_tokens: 1 } } }],
      ["content_block_start", { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } }],
      ["content_block_delta", { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "OK" } }],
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

const platformPort = await listen(platform);
const apiPort = await listen(api);
const options = readOptions({
  OHWHALE_DEEPSEEK_PLATFORM_ORIGIN: `http://127.0.0.1:${platformPort}`,
  OHWHALE_DEEPSEEK_API_ORIGIN: `http://127.0.0.1:${apiPort}`,
  OHWHALE_DEEPSEEK_PROXY_PORT: "19379",
});
const saved = {};
const store = {
  read: async (file = "account.json") => saved[file] ?? {},
  save: async (file, value) => { saved[file] = value; },
};
const problems = [];
const logger = { info() {}, warn(message, extra) { problems.push([message, extra]); }, error(message, extra) { problems.push([message, extra]); } };
const account = new AccountService(store, logger, options);
await account.init();
account.setProxyPort(19379);

const started = await account.startAuth();
assert.equal(authInitBody.locale, "zh_CN");
const authUrl = new URL(started.authorizeUrl);
assert.equal(authUrl.pathname, "/dsh/authorize");
const state = authInitBody.state;
const result = await account.exchangeAuthorization("code-test", state);
assert.deepEqual(result, { ok: true }, `exchange should succeed, got ${JSON.stringify(result)}`);
assert.equal(authExchangeBody.code, "code-test");
assert.equal(authExchangeBody.code_verifier.length > 20, true);
assert.equal(authExchangeBody.device_model, `${process.platform}-${process.arch}`);
assert.ok(authExchangeHeaders["x-client-platform"] === "web");
assert.ok(authExchangeHeaders["x-client-version"]);
assert.equal(account.isSignedIn(), true);
assert.equal(saved["account.json"].token, "tok-test-123");

const proxy = new ProxyServer(options, account, logger);
const proxyPort = await proxy.start();
assert.equal(proxyPort, 19379, "preferred proxy port should be available in this test");
await account.refresh(true);
const status = account.status();
assert.equal(status.signedIn, true);
assert.equal(status.user?.name, "Test");
assert.equal(status.balance.normal[0]?.balance, "1.00");
assert.deepEqual(status.models, [
  { id: "deepseek-flash", name: "DeepSeek-V4.1-Flash" },
  { id: "deepseek-v4-pro", name: "DeepSeek-V4-Pro" },
]);
assert.equal(profileHeaders["x-client-platform"], "web");
assert.equal(modelsHeaders["x-client-platform"], "web");
assert.equal(modelsHeaders["x-client-version"], "0.3.0-rc.2");

const response = await fetch(`http://127.0.0.1:${proxyPort}/v1/chat/completions`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ model: "deepseek-flash", messages: [{ role: "user", content: "hi" }], stream: false }),
});
assert.equal(response.status, 200, `chat should succeed, got ${response.status} ${await response.clone().text()}`);
const completion = await response.json();
assert.equal(completion.choices[0].message.content, "OK");
assert.equal(inferenceHeaders["x-client-platform"], "web");
assert.equal(inferenceHeaders["x-client-version"], "0.3.0-rc.2");
assert.equal(inferenceHeaders["x-dsh-auth-token"], "tok-test-123");
assert.equal(inferenceBody.model, "deepseek-flash");
assert.equal(inferenceBody.stream, true);
assert.deepEqual(inferenceBody.thinking, { type: "enabled" });
assert.deepEqual(inferenceBody.output_config, { effort: "high" });

const streamResponse = await fetch(`http://127.0.0.1:${proxyPort}/v1/chat/completions`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ model: "deepseek-flash", messages: [{ role: "user", content: "hi" }], stream: true }),
});
assert.equal(streamResponse.status, 200);
const sse = await streamResponse.text();
assert.match(sse, /"content":"OK"/);
assert.match(sse, /data: \[DONE\]/);

const modelsResponse = await fetch(`http://127.0.0.1:${proxyPort}/v1/models`);
assert.equal(modelsResponse.status, 200);
const modelList = await modelsResponse.json();
assert.equal(modelList.data[0].id, "deepseek-flash");

// A legacy config that stored the display name instead of the wire id must still work.
const aliasResponse = await fetch(`http://127.0.0.1:${proxyPort}/v1/chat/completions`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ model: "DeepSeek-V4.1-Flash", messages: [{ role: "user", content: "hi" }], stream: false }),
});
assert.equal(aliasResponse.status, 200);
assert.equal(inferenceBody.model, "deepseek-flash", "display-name alias should map to the listed wire id");
// Unknown custom ids are passed through unchanged.
const customResponse = await fetch(`http://127.0.0.1:${proxyPort}/v1/chat/completions`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ model: "my-custom-model", messages: [{ role: "user", content: "hi" }], stream: false }),
});
assert.equal(customResponse.status, 200);
assert.equal(inferenceBody.model, "my-custom-model");

proxy.close();
platform.close();
api.close();
if (problems.length) console.log("logger warnings:", JSON.stringify(problems));
console.log("deepseek-account regression passed");
