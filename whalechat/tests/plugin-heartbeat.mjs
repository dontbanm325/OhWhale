// Regression test for the plugin heartbeat after the host process is frozen.
// Android can stop the whole app/stdout host (freezer) while its plugin children are
// stopped with it; on resume the host's timers are overdue even though the workers
// pulsed normally. A healthy plugin must survive; a genuinely frozen worker must not.
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";
import assert from "node:assert/strict";
// The heartbeats live in the bundled WhaleLife base (tools/build-app-bundle.py pulls
// it from _work/research/deploy-latest), so point at that checkout in the build tree.
import { PluginProcess } from "../../_work/research/deploy-latest/core/plugin-process.ts";

const root = await mkdtemp(join(tmpdir(), "heartbeat-test-"));
const pluginDir = join(root, "heartbeat-test");
await mkdir(pluginDir, { recursive: true });
await writeFile(join(pluginDir, "plugin.yaml"), "id: heartbeat-test\nname: Heartbeat Test\nversion: 0.0.1\napiVersion: \"1.0.0\"\n");
await writeFile(join(pluginDir, "index.ts"), "export function apply(ctx) {}\n");

const logger = { info() {}, warn() {}, error() {}, debug() {} };
const ctx = {
  logger,
  signal: new AbortController().signal,
  get() { return undefined; },
  optional() { return () => {}; },
  web: {},
};
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };

let faults = [];
const process1 = new PluginProcess("heartbeat-test", ctx, { heartbeatTimeoutMs: 3000, startupTimeoutMs: 10000 }, (error) => {
  faults.push(error);
});
await process1.start(pluginDir);
await sleep(400);
assert.equal(faults.length, 0, "plugin starts healthy");

// Freeze this host process for longer than the heartbeat timeout from a sibling
// helper process. The plugin worker keeps pulsing; the host cannot read it until
// resumed, then its overdue timer must not cut the healthy worker.
const helper = spawn(process.execPath, ["-e",
  `setTimeout(()=>process.kill(${process.pid},'SIGSTOP'),300);`
  + `setTimeout(()=>process.kill(${process.pid},'SIGCONT'),6300);`
  + "setTimeout(()=>process.exit(0),6500);",
], { stdio: "ignore" });
await new Promise((resolve) => helper.on("exit", resolve));
await sleep(1500);
assert.equal(faults.length, 0, `healthy plugin was cut after host freeze: ${faults[0]?.message}`);
assert.ok(alive(process1.pid), "plugin process should stay alive");
await process1.close();

// A worker that truly stops answering (frozen process) must still be cut.
let stoppedFault = null;
const process2 = new PluginProcess("heartbeat-test", ctx, { heartbeatTimeoutMs: 3000, startupTimeoutMs: 10000 }, (error) => {
  stoppedFault = error;
});
await process2.start(pluginDir);
await sleep(400);
process.kill(process2.pid, "SIGSTOP");
await sleep(5200);
assert.ok(stoppedFault, "a frozen plugin should be cut");
assert.match(stoppedFault.message, /插件执行无响应/);
try { process.kill(process2.pid, "SIGCONT"); } catch {}
await process2.close().catch(() => {});
await rm(root, { recursive: true, force: true });
console.log("plugin heartbeat regression passed");
