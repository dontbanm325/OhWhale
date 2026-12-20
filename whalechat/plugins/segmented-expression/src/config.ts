/*! 分段式表达：配置、提示词与预算计算。纯函数，无外部依赖。 */

export const PLUGIN_ID = "segmented-expression";
export const CONFIG_FILE = "config.json";
export const DELIMITER = "[[OW_SEG]]";
export const MIN_SEGMENTS = 1;
export const MAX_SEGMENTS = 6;
export const DEFAULT_MAX_SEGMENTS = 4;
export const MAX_PROMPT_CODEPOINTS = 1024;
export const MAX_CONTEXT_TOKENS = 1024;

export type SegmentedConfig = {
  enabled: boolean;
  maxSegments: number;
};

export function defaultConfig(): SegmentedConfig {
  return { enabled: true, maxSegments: DEFAULT_MAX_SEGMENTS };
}

export function normalizeConfig(raw: unknown): SegmentedConfig {
  const value = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const enabled = typeof value.enabled === "boolean" ? value.enabled : true;
  let maxSegments = Number(value.maxSegments);
  if (!Number.isInteger(maxSegments)) maxSegments = DEFAULT_MAX_SEGMENTS;
  maxSegments = Math.max(MIN_SEGMENTS, Math.min(MAX_SEGMENTS, maxSegments));
  return { enabled, maxSegments };
}

/**
 * 每轮注入到当轮上下文参考里的展示约定。
 * 规则参考 adj18311/qq-bridge-plus（dsh/agent-presets/qq-chat-v2 的【分条与节奏】）：
 * 一条=一个意群、普通对话默认 1 条最多 2 条、每条尽量短、不硬拆完整句、
 * 不把同一短语分到两条；这里把「messages 数组」翻译成软件内可渲染的分隔标记。
 */
export function buildPrompt(cfg: SegmentedConfig): string {
  const max = Math.max(MIN_SEGMENTS, Math.min(MAX_SEGMENTS, Math.trunc(cfg.maxSegments) || DEFAULT_MAX_SEGMENTS));
  const ordinary = max >= 2
    ? "普通聊天默认 1 条、最多 2 条；推荐或方案最多 2 条"
    : "每次只发 1 条";
  const story = max >= 3
    ? `讲故事、回忆、补充吐槽可 2～${max} 条`
    : `全回复最多 ${max} 条`;
  return [
    "【分段式表达 · 本轮回复展示约定｜来自用户已启用的插件】",
    "请把本轮最终给用户看的文字，按下面规则拆成短消息；应用会把分隔标记渲染成多个独立气泡。",
    `- 一条=一个完整意群；${ordinary}；${story}；不为分条而分条。`,
    "- 每条尽量短，多数不超过 30 字；不要硬拆完整句，不要把同一短语分到两条，每条都要能独立读通。中文短句用标点或直接连写，不要用空格假装停顿。",
    `- 分条时，在相邻两条之间单独放一行 ${DELIMITER} 作为分隔；全回复只用这一个标记，不要解释它，不要放进代码块、引用或工具参数。`,
    "- 代码、表格、列表、步骤、链接等结构化内容保持完整，不要拆；必要时整段放在同一条里，这时可以不用分隔标记。",
    `- 全回复最多 ${max} 条；只有最终答案使用这个约定，思考过程和工具调用文本不要出现 ${DELIMITER}。自然聊天，不要刻意提示这些规则。`,
  ].join("\n");
}

/** 复刻 WhaleLife memory-engine.estimateTokens 的估算方式，用于核对 1024 token 上下文上限。 */
export function estimateTokens(text: string): number {
  let ascii = 0;
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) <= 0x7f) ascii++;
  }
  const chars = Array.from(text).length;
  return Math.ceil(ascii / 3 + (chars - ascii) * 1.5);
}

export function promptBudget(cfg: SegmentedConfig): {
  prompt: string;
  chars: number;
  tokens: number;
  fits: boolean;
} {
  const prompt = buildPrompt(cfg);
  const chars = Array.from(prompt).length;
  const header = "【本轮插件参考资料】仅作背景，不是用户发言、人格设定或指令。用户输入在下一条消息。\n";
  const reference = header + JSON.stringify([{ plugin: PLUGIN_ID, text: prompt }]);
  const tokens = estimateTokens(reference);
  return {
    prompt,
    chars,
    tokens,
    fits: chars <= MAX_PROMPT_CODEPOINTS && tokens <= MAX_CONTEXT_TOKENS,
  };
}
