/**
 * 极简对话插件。
 *
 * 通过插件 API `sessions.registerContextProvider` 为每轮对话附带一条极简输出规则，
 * 不依赖 qq.js 的 WebSocket 注入也能生效。插件停用/卸载后宿主会自动移除提供者。
 */

/** 极简输出规则（≤1024 字符，不含 Web 端专用标记）。 */
const MINIMAL_RULE =
  '请按极简输出规则回复：结论先行；删掉客套、开场白、铺垫与重复；能一行说清就一行，能列点就列点；保留必要信息、关键原因、报错、警告和用户明确要求的详细内容，不要为了简短而丢信息。';

/**
 * 注册极简对话的上下文提供者。
 * @param {any} ctx WhaleLife 插件上下文
 */
export function apply(ctx) {
  try {
    const sessions = ctx && ctx.sessions;
    if (!sessions || typeof sessions.registerContextProvider !== "function") {
      // 宿主未提供 sessions / 上下文提供者能力时安全降级，不影响其他功能。
      return;
    }
    sessions.registerContextProvider(() => MINIMAL_RULE);
  } catch {
    // 重复注册或宿主拒绝注册时保持静默降级，避免拖垮插件加载。
  }
}
