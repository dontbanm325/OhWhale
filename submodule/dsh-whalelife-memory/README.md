# DSH × WhaleLife 记忆

`dsh-whalelife-memory` 是给 DeepSeek Harness（DSH）用的本地记忆插件，并把 DSH 里的共享事实与对话记忆桥接到 [github.com/iinukami/whalelife](https://github.com/iinukami/whalelife) 的记忆管理器中。

它做了两件事：

1. **像记忆插件一样工作**：维护长期共享事实，提供 `wl_memory` 工具和 `/wlmem` 命令，可检索共享事实与 DSH 历史对话，并把共享事实作为背景资料注入当前对话。数据只保存在本机，不调用额外模型。
2. **生成记忆文件并一键导入 WhaleLife**：把所有 DSH 会话中的用户/助手正文和共享事实，打包成一份 `.whalemem` 单文件。该文件内部就是 WhaleLife 的原生备份布局（`manifest.json` + `data/`），另外带一份 `bridge.json` 说明来源与计数。点击“一键导入 WhaleLife”后，插件会：
   - 读取目标 WhaleLife 当前记忆目录（包括 `personas/` 人格文件与已有会话），完整复制进新的备份快照；
   - 按稳定的消息 ID 合并 DSH 会话（重复导入不会重复追加），按行去重合并共享事实；
   - 生成完整的 WhaleLife v1 备份目录并发布到 `<WhaleLife 根目录>/backups/memory/<备份ID>/`；
   - 登录目标 WhaleLife 控制台，调用其记忆管理器自己的 `POST /api/memory/restore` 恢复该备份。WhaleLife 在恢复前还会自动再备份一次当前数据（`before-restore`）。
   - 如果 WhaleLife 控制台没在运行或暂时不可恢复，备份仍会留在它的备份目录中，页面会显示链接，可在 WhaleLife 的“记忆管理 → 备份与恢复”里点“恢复此备份”完成。

> 生成的 `.whalemem` 有意不携带发送方的人格文件；直接解压覆盖一个正在使用的 WhaleLife 实例可能缺少它当前配置的人格文件。请用本插件的“一键导入”完成合并与恢复。

## 使用

### 1. 在 DSH 中打开

插件启用后，左侧边栏出现 **WhaleLife 记忆** 入口。打开后：

1. 打开页面会自动读取当前状态；右上角 **刷新** 用于重新检查。
2. 在“WhaleLife 连接”里填入 WhaleLife 实例根目录（该目录下应有 `config/config.json` 和 `memory/index.json`；先启动一次 WhaleLife 即可完成初始化），需要时填写控制台地址（只接受 `127.0.0.1` / `localhost` / `::1`），点 **保存连接设置**。未保存的路径/地址不会用于导入；路径无效时页面会给出黄色提示。
3. 在“共享事实”里一条一条添加长期资料：单条最多 2000 字（固定上限），粘贴的多行会合并为空格；条数上限由 `maxFacts` 配置（默认 100）。
4. 点 **生成记忆文件** 可随时生成并下载一份当时状态的 `.whalemem` 快照（页面“最新记忆文件”会列出导出提示/截断警告）。
5. 点 **一键导入 WhaleLife**。它会**先生成一份包含当前全部共享事实和 DSH 会话的最新 `.whalemem`**，再合并目标 WhaleLife 现有记忆与人格并调用其记忆管理器恢复；无需提前手动生成。成功后页面会显示新增消息/事实数、WhaleLife 备份 ID 和“打开 WhaleLife 记忆管理”链接。全新会话下直接点一键导入也可用。
6. 如果 WhaleLife 控制台未运行，导入仍会把合并备份安装到目标的 `backups/memory/`，但不会改动当前 WhaleLife 记忆；页面会显示备份 ID 与恢复方法，启动 WhaleLife 后在“记忆管理 → 备份与恢复”恢复即可，无需重新生成。

### 2. 命令与工具

- 斜杠命令：`/wlmem status | export | import [导出ID] | fact <内容> | forget <内容或id> | search <关键词>`
- Agent 工具：`wl_memory`，`action` 取 `status`、`remember`、`forget`、`search`、`export`、`import`。
- 未指定导出 ID 的 `import`（包括 `/wlmem import` 与网页的一键导入）会先重新导出最新记忆；指定 `export_id` 时才导入已有快照。

### 3. CLI（可选）

安装后的包带有 `whalelife-memory-import` 命令，也可以直接：

```powershell
node bin/whalelife-import.mjs "记忆文件.whalemem" --root "D:\whalelife"
```

可选参数：`--url <控制台地址>`、`--password <访问密码>`（或环境变量 `WHALELIFE_PASSWORD`）、`--no-restore`（只安装合并备份，不调用恢复）。

## 配置

插件行 id 为 `whalelife-memory`，包名为 `dsh-whalelife-memory`。默认无需配置即可生成和导出。可在 profile 的 `cordis.patch.yml` 给该行加 `config`：

| 字段 | 默认 | 说明 |
| --- | --- | --- |
| `dataDir` | `DSH_HOME/whalelife-memory/<profile>` | 插件本地数据目录（`facts.json`、`settings.json`、`exports/`、`imports.json`） |
| `whaleLifeRoot` | 空，自动探测常见位置 | WhaleLife 根目录。页面里保存的设置优先于此项，其次环境变量 `WHALELIFE_ROOT` |
| `whaleLifeUrl` | 空，取根目录配置的 `web.port` | WhaleLife 控制台本机地址 |
| `whaleLifePassword` | 空，读 `WHALELIFE_PASSWORD` | WhaleLife 控制台访问密码；不会返回给浏览器或写入导出文件。页面保存的连接设置不包含密码 |
| `includeSubagents` | `false` | 是否把 DSH 子代理会话也导入为记忆 |
| `injectFacts` | `true` | 是否把共享事实加入当前对话背景（子代理会话不注入） |
| `maxFacts` | `100` | DSH 共享事实条数上限，也受 WhaleLife `facts.md` 的 32 KiB 上限约束 |
| `maxPromptChars` | `4000` | 注入提示词的共享事实最大字符数 |

## 记忆映射与格式

实现参照 WhaleLife 上游提交 `eb4095d867c08dd04c46bc4c9fef937b3ab404a9` 的记忆代码：`core/memory-admin.ts`（备份清单、恢复校验、事实格式）、`core/memory.ts`（会话索引与 JSONL 事件）、`core/memory-engine.ts`（`knowledge/state.json` 的初始结构与校验）、`core/web.ts`（控制台登录与 `/api/memory/restore`）。

- 每个 DSH 会话映射为一个 WhaleLife 会话：ID 为 `dsh_<sha256(DSH 会话 ID) 前 16 位>`，名称形如 `[DSH] <标题或首条用户消息>`。
- 消息 ID 形如 `dsh-<会话哈希>-<DSH seq>-<u|a>`，重复导出/导入时按该 ID 去重。只导出 `user/message`（来源为真实用户）和 `assistant/message`（模型正文中的 `text` 块）；跳过工具调用/结果、思考/推理块、运行时注入消息、空消息；`includeSubagents=false` 时跳过 `origin=subagent` 会话。
- `.whalemem` 是一个 ZIP（UTF-8 文件名、DEFLATE 或 store），根目录为 `manifest.json`、`bridge.json`、`data/`。`manifest.json` 的格式、文件 SHA-256、目录清单、字节数和 `memory-YYYYMMDDTHHMMSSsssZ-<12位hex>` 备份 ID 均遵循 WhaleLife v1 备份。
- 本地共享事实存在 `dataDir/facts.json`；导出时写入 `data/facts.md`，导入时追加到目标 WhaleLife 的 `facts.md` 并按行去重。
- 导入不会替换或改写目标已有会话；只会为 `dsh_*` 会话合并/追加消息。目标会话内后来在 WhaleLife 侧新增的消息会保留。
- 导入后的 `sessions/<id>/knowledge/state.json` 使用 WhaleLife 默认初始结构；不会伪造日记/摘要。

## 边界与排查

- **需要已初始化的 WhaleLife 实例**：根目录必须包含 `config/config.json` 且其 `memory.root`（默认 `memory`）下存在合法的 `index.json`。否则会拒绝导入，不改动任何文件。
- **自动恢复需要 WhaleLife 控制台在运行且当前无进行中的对话**：WhaleLife 的 `/api/memory/restore` 在对话占用时返回 409。此时本插件会保留已经安装好的完整备份并给出提示，等 WhaleLife 空闲后在记忆管理页面恢复即可（无需重新生成）。
- **控制台未运行**：页面会显示“控制台：未运行”，但仍允许一键导入以便离线安装备份；此时当前 WhaleLife 记忆不会被修改，稍后在 WhaleLife 记忆管理页面恢复即可。
- **登录**：WhaleLife 的控制台即使在回环地址也要求 `/api/login` 换取 `whale` Cookie。多数本地实例访问密码为空；若设置了密码，请用配置 `whaleLifePassword` 或环境变量 `WHALELIFE_PASSWORD`，页面不会持久化或显示密码。
- **不会上传/联网**：除了访问配置的本机 WhaleLife 控制台（回环地址）、以及读取 DSH 本地会话，插件不做外部网络请求。
- **不调用额外模型**：导出内容是原始对话文本与共享事实，不做摘要生成或语义改写。
- **单条超长消息**：超过 200,000 字符的 DSH 消息会截断并标记 `dsh_truncated`，在导出 `warnings` 中提示；生成文件、最新文件卡片和历史记录都会显示提示数量，最新文件卡片可展开查看详情。
- **文件数量上限**：与 WhaleLife 备份一致，导出/合并后的文件与目录合计不超过 20,000 项。
- **数据目录**：默认 `DSH_HOME/whalelife-memory/<profile>`；其中 `exports/` 保存生成的历史 `.whalemem` 文件。

## 开发与验证

```powershell
node --check index.js
node --check client.js
node --test tests/*.test.mjs
```

`tests/whalelife-integration.test.mjs` 会导入 WhaleLife 源码的 `boot()`，在临时目录启动真实控制台（随机端口、假模型、不访问外网），实际执行“生成归档 → 合并 → 登录 → `/api/memory/restore` → 再次导入去重”的流程。默认从 `../whalelife`（即本仓库 `submodule/whalelife`） 找上游仓库，可用 `WHALELIFE_REPO` 指定路径；上游仓库需先执行 `npm ci`。如未找到上游源码，该用例会跳过，其余单元测试仍运行。
