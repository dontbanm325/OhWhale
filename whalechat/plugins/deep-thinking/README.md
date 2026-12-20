# 深度思考（deep-thinking）

仅支持 DeepSeek 账号（provider id `deepseek-account`）的 V4.1F
（`deepseek-flash` / `deepseek-v4.1-flash`，不含 V4-Pro）的「深度思考」开关。

- 插件 id：`deep-thinking`
- 版本：`0.1.0`
- 入口：`index.ts` → `src/plugin.ts` 的 `apply(ctx)`
- 依赖：无 npm 依赖，需要 Node.js ≥ 24。

## 职责

- 本插件是**薄层**：默认启用，可在 WhaleLife「插件管理」中停用、启用、重载或卸载。
- 插件本身不覆盖请求、不注册工具、不注册 context provider、不改 chat、不写回模型配置。
- 宿主核心通过本插件是否处于 active 状态判断「深度思考功能是否启用」。
- 聊天输入区上的「深度思考」开关面板由 App 注入层（`whalechat/assets/qq.js`）提供，
  不在本插件里做设置页 iframe 页面。

## 行为

- 仅 DeepSeek 账号 V4.1F：开 = 本轮 `reasoning_effort = "max"`；关（默认）= 本轮 `reasoning_effort = "low"`。
- 其它模型、用户自配 DeepSeek 官方 API、第三方中转：不发送 `reasoning_effort`，保留模型原有配置。
- 临时覆盖只作用于本轮请求，**不写回模型配置**。
- 停用本插件后，宿主不覆盖 `reasoning_effort`；启用后恢复。
