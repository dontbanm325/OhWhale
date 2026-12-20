/**
 * 深度思考插件（薄层）。
 *
 * 只负责让宿主判断「深度思考功能是否启用」以及让插件管理页可见：
 * 它是一个默认启用、可停用/启用/卸载的空插件。聊天输入区的开关面板、
 * 请求级 reasoning_effort 覆盖（开=max / 关=low）由 App 注入层与宿主核心负责。
 *
 * 不注册工具、不注册 context provider、不修改 chat、不写模型配置、不引入依赖。
 *
 * @param {any} ctx WhaleLife 插件上下文
 */
export async function apply(ctx: any): Promise<void> {
  try {
    ctx?.logger?.info?.("深度思考插件已加载（仅 DeepSeek 账号 V4.1F；开=max，关=low；不写回模型配置）");
  } catch {
    // 日志失败不影响插件加载。
  }
}
