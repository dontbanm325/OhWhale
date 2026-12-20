// Real qqbot tools in an isolated plugin process: an invalid recipient rejects inside
// the tool (no network or credentials), and the plugin must stay active with its other
// tools and settings/status endpoints usable instead of being faulted and SIGKILLed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cp, mkdir, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { boot } from "../../_work/research/deploy-latest/core/index.ts";
import { temporaryDirectory } from "../../_work/research/deploy-latest/tests/temporary-directory.ts";

const here = dirname(fileURLToPath(import.meta.url));
const qqbotPlugin = resolve(here, "../plugins/qqbot");
const session = { id: "qqbot-isolation-test", permission: "full" };
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test("qqbot peer rejection fails only the tool call and keeps the plugin, tools and status page usable", { timeout: 20000 }, async (t) => {
  const root = await temporaryDirectory("whale-qqbot-tool-isolation-");
  await mkdir(join(root, "config"));
  await mkdir(join(root, "plugins"), { recursive: true });
  await cp(qqbotPlugin, join(root, "plugins", "qqbot"), { recursive: true });
  await writeFile(join(root, "config", "config.json"), JSON.stringify({
    log: { level: "error" }, web: { port: 0 },
    providers: [], models: [], model_bindings: {},
    personas: { a: { name: "A", file: "a.md", permission: "full" } },
    channels: { web: { persona: "a", permission: "full" } }, memory: { root: "memory", budget_tokens: 6000 },
  }));
  const app = await boot(root);
  t.after(async () => { await app.close(); });
  assert.equal(app.runtime.records.get("qqbot")?.status, "active");

  const url = `http://127.0.0.1:${app.web.server.address().port}`;
  const login = await fetch(url + "/api/login", { method: "POST", body: "{}", signal: AbortSignal.timeout(2500) });
  assert.equal(login.status, 200);
  const cookie = login.headers.get("set-cookie").split(";")[0];
  const page = await fetch(url + "/plugins/qqbot/settings", { headers: { Cookie: cookie }, signal: AbortSignal.timeout(2500) });
  assert.equal(page.status, 200);
  assert.match(await page.text(), /QQ 官方机器人/);

  const statusBefore = await app.tools.call("qqbot_status", {}, session);
  assert.equal(statusBefore.ok, true);
  assert.equal(statusBefore.result.configured, false);

  const invalidPeer = await app.tools.call("qqbot_send", { peer: "not-a-peer", text: "你好" }, session);
  assert.equal(invalidPeer.ok, false);
  assert.match(String(invalidPeer.result), /peer 格式无效/);
  assert.equal(app.runtime.records.get("qqbot")?.status, "active");

  const invalidImage = await app.tools.call("qqbot_send_image", { peer: "bad", url: "https://example.invalid/a.png" }, session);
  assert.equal(invalidImage.ok, false);
  assert.match(String(invalidImage.result), /peer 格式无效/);
  assert.equal(app.runtime.records.get("qqbot")?.status, "active");

  await delay(150);
  assert.equal(app.runtime.records.get("qqbot")?.status, "active");

  const statusAfter = await app.tools.call("qqbot_status", {}, session);
  assert.equal(statusAfter.ok, true);
  assert.equal(statusAfter.result.configured, false);

  const apiStatus = await fetch(url + "/plugins/qqbot/api/status", {
    method: "POST", headers: { Cookie: cookie, "Content-Type": "application/json" }, body: "{}", signal: AbortSignal.timeout(2500),
  });
  assert.equal(apiStatus.status, 200);
  const payload = await apiStatus.json();
  assert.equal(payload.ok, true);
  assert.equal(payload.status.configured, false);

  const globalStatus = await fetch(url + "/api/status", { headers: { Cookie: cookie }, signal: AbortSignal.timeout(2500) });
  assert.equal(globalStatus.status, 200);
  const body = await globalStatus.json();
  assert.equal(body.plugins.find((plugin) => plugin.id === "qqbot")?.status, "active");
  assert.ok(body.pluginPages.some((entry) => entry.owner === "qqbot"));
});
