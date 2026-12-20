/*! 插件装配：读取配置 → 注册当轮上下文提示 → 注册设置页/API → 生命周期清理。 */

import {
  CONFIG_FILE,
  PLUGIN_ID,
  normalizeConfig,
  promptBudget,
  type SegmentedConfig,
} from "./config.ts";
import { registerWeb } from "./web.ts";

export async function apply(ctx: any): Promise<void> {
  let stored: unknown = {};
  try {
    stored = await ctx.config.read(CONFIG_FILE);
  } catch {
    stored = {};
  }
  let cfg: SegmentedConfig = normalizeConfig(stored);
  let saveChain: Promise<void> = Promise.resolve();

  registerWeb(
    ctx,
    () => cfg,
    (next: SegmentedConfig) => {
      cfg = next;
      saveChain = saveChain.catch(() => {}).then(() => ctx.config.save(CONFIG_FILE, next));
      return saveChain;
    },
  );

  if (typeof ctx.sessions?.registerContextProvider !== "function") {
    ctx.logger?.warn?.("当前 WhaleLife 不支持 registerContextProvider，分段式表达提示词不会生效");
  } else {
    ctx.effect(() => ctx.sessions.registerContextProvider(async (input: any) => {
      if (!cfg.enabled) return null;
      // 仅应用内网页对话；QQ 等渠道仍使用各自的分条工具/协议。
      if (input && input.channel && input.channel !== "web") return null;
      const budget = promptBudget(cfg);
      if (!budget.fits) {
        ctx.logger?.warn?.("分段式表达提示词超出当轮参考资料预算，已跳过", { chars: budget.chars, tokens: budget.tokens });
        return null;
      }
      return budget.prompt;
    }));
  }

  const budget = promptBudget(cfg);
  ctx.logger?.info?.("分段式表达插件已启用", {
    enabled: cfg.enabled,
    maxSegments: cfg.maxSegments,
    promptChars: budget.chars,
    promptTokens: budget.tokens,
    plugin: PLUGIN_ID,
  });
}
