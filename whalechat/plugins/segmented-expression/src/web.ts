/*! 分段式表达：设置页与配置 API。 */

import type { IncomingMessage, ServerResponse } from "node:http";
import {
  DELIMITER,
  MAX_SEGMENTS,
  MIN_SEGMENTS,
  PLUGIN_ID,
  normalizeConfig,
  promptBudget,
  type SegmentedConfig,
} from "./config.ts";
import { renderSettingsPage } from "./page.ts";

const BASE = `/plugins/${PLUGIN_ID}/`;
const MAX_BODY = 8 * 1024;

function sendJson(res: ServerResponse, status: number, value: unknown): void {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.end(JSON.stringify(value));
}

function statusOf(cfg: SegmentedConfig) {
  const budget = promptBudget(cfg);
  return {
    id: PLUGIN_ID,
    enabled: cfg.enabled,
    maxSegments: cfg.maxSegments,
    delimiter: DELIMITER,
    prompt: budget.prompt,
    promptChars: budget.chars,
    promptTokens: budget.tokens,
    promptFits: budget.fits,
    minSegments: MIN_SEGMENTS,
    maxSegmentsLimit: MAX_SEGMENTS,
    appRendererAvailable: true,
  };
}

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const part = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += part.byteLength;
    if (size > MAX_BODY) throw new Error("请求体过大");
    chunks.push(part);
  }
  const text = Buffer.concat(chunks).toString("utf8").trim();
  if (!text) return {};
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error("请求体不是有效的 JSON");
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("请求体必须是 JSON 对象");
  return value as Record<string, unknown>;
}

export function registerWeb(
  ctx: any,
  getConfig: () => SegmentedConfig,
  setConfig: (next: SegmentedConfig) => Promise<void>,
): void {
  ctx.web.page(BASE + "settings", async (_req: IncomingMessage, res: ServerResponse) => {
    res.statusCode = 200;
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.end(renderSettingsPage());
  }, { title: "分段式表达", settings: true, navigation: true });

  ctx.web.page(BASE + "status", async (_req: IncomingMessage, res: ServerResponse) => {
    sendJson(res, 200, statusOf(getConfig()));
  });

  ctx.web.api(BASE + "config", async (req: IncomingMessage, res: ServerResponse) => {
    if (req.method !== "POST") {
      return sendJson(res, 405, { error: "仅支持 POST" });
    }
    let body: Record<string, unknown>;
    try {
      body = await readJsonBody(req);
    } catch (error) {
      return sendJson(res, 400, { error: error instanceof Error ? error.message : "请求格式无效" });
    }
    if (body.enabled !== undefined && typeof body.enabled !== "boolean") {
      return sendJson(res, 400, { error: "enabled 必须是布尔值" });
    }
    if (body.maxSegments !== undefined) {
      const n = Number(body.maxSegments);
      if (!Number.isInteger(n) || n < MIN_SEGMENTS || n > MAX_SEGMENTS) {
        return sendJson(res, 400, { error: `maxSegments 必须是 ${MIN_SEGMENTS}～${MAX_SEGMENTS} 的整数` });
      }
    }
    const current = getConfig();
    const next = normalizeConfig({
      enabled: body.enabled === undefined ? current.enabled : body.enabled,
      maxSegments: body.maxSegments === undefined ? current.maxSegments : body.maxSegments,
    });
    try {
      await setConfig(next);
    } catch {
      return sendJson(res, 500, { error: "保存配置失败，请稍后重试" });
    }
    return sendJson(res, 200, { ok: true, status: statusOf(next) });
  });
}
