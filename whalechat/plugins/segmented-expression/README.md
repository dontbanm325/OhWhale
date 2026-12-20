# 分段式表达（segmented-expression）0.1.0

把回复像真人聊天一样拆成多条短气泡。规则移植自
[`adj18311/qq-bridge-plus`](https://github.com/adj18311/qq-bridge-plus) 的二代仿真
【分条与节奏】（`dsh/agent-presets/qq-chat-v2/agent.cordis.yml`）：

- 一条 = 一个完整意群；
- 普通对话默认 1 条、最多 2 条；推荐/方案最多 2 条；讲故事、回忆、补充吐槽可 2～4 条；
- 单条尽量短（多数 ≤ 30 字）；不硬拆完整句，不把同一个短语/句子拆到两条；
- 中文短句用标点或直接连写，不用空格假装停顿；
- 代码、表格、列表、步骤等结构化内容保持完整，不拆。

## 它是怎么落地的

qq-bridge-plus 是在 QQ 桥接里让模型调用 `qq_send_message(messages=[...])` 发多条；
WhaleLife 的网页聊天没有多消息工具。因此这个插件在**不修改 WhaleLife 主干和人格提示词**的前提下：

1. 通过 WhaleLife 官方插件接口 `ctx.sessions.registerContextProvider`，在每轮网页对话的
   【本轮插件参考资料】里加入一段展示约定；
2. 约定模型把最终回答按意群分条，条与条之间单独放一行 `[[OW_SEG]]`；
3. App 的 `qq.js` 在渲染时把 `[[OW_SEG]]` 拆成多个 `.message` 气泡，逐条显示同一个人格头像；
   **聊天记录、模型历史里仍只保存一条原文**（包含标记），不改数据库结构。

> 需要 App 版本 **v11.46.4+** 才带分条渲染器。更旧的 App 装这个插件只会把
> `[[OW_SEG]]` 当普通文字显示。

## 安装

- 新 APK 已内置本插件并默认启用；
- 已有 v11.46.4 App：打开「哦鲸鲸」→ 插件管理 →「安装 / 更新插件包（ZIP）」→
  选择 `segmented-expression-0.1.0.zip`（插件商店 ZIP 根目录即 `plugin.yaml` + `index.ts`）。
  已有目录更新会保留 `data/` 并自动 reload。

## 设置

插件页面：「分段式表达」（侧栏入口 / 插件设置）。

- `enabled`：开关，默认开；
- `maxSegments`：单轮最多分几条，1～6，默认 4（普通对话的 1～2 条软规则仍在提示词里）。

接口：

- `GET /plugins/segmented-expression/status` → 配置、提示词、字数/token 预算；
- `POST /plugins/segmented-expression/config` → `{enabled:boolean, maxSegments:number}`；
- `GET /plugins/segmented-expression/settings` → 设置页。

配置文件：`plugins/segmented-expression/data/config.json`（由 `ctx.config` 管理）。

## 边界与已知限制

- 仅对 `channel === "web"`（应用内网页对话）注入；QQ 等其他渠道不受影响。
- 提示词走的是官方「当轮插件参考资料」通道（标注为背景资料），不是系统提示词；模型偶尔不遵守
  分隔约定时，会照常显示为一段，不会报错。可在设置页查看实际注入文本。
- 每轮注入的提示词约 409 字符 / 620 tokens（按 WhaleLife 的估算方式），低于 1024 token 的
  插件参考资料上限。
- 代码块 / 表格 / 列表内的 `[[OW_SEG]]` 不会被拆；只拆正文中的标记。
- 不改变模型思考过程（`reasoning`）与工具调用；不拆分工具参数。
- 模型看到的历史助手消息里仍带 `[[OW_SEG]]`；提示词已说明这是展示分隔标记。
- 同一套逻辑仅依赖 WhaleLife 0.1.27 公开插件 API；插件停止/重载时上下文提供者自动注销。

## 测试

```bash
node --test _work/agents/segmented-expression/unit.test.ts
```

覆盖：配置归一化、提示词关键规则与 1024 token 预算、web/qq 渠道过滤、
上下文提供者注册/注销、配置 API 保存后即时生效。
