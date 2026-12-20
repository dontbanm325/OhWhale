# 极简对话（minimal-chat）

让对话回复采用极简输出：结论先行，删去客套与重复，保留必要信息。

- 插件 id：`minimal-chat`
- 版本：`0.1.0`
- 入口：`index.ts` → `src/plugin.ts` 的 `apply(ctx)`
- 行为：通过 `ctx.sessions.registerContextProvider` 注册一条极简输出规则（不含 Web 端专用标记），由宿主在每轮对话上下文中自动附带；插件停用或卸载后自动失效。
- 依赖：无 npm 依赖，需要 Node.js ≥ 24。

在 WhaleLife「插件管理」中可停用、启用、重载或卸载。
