# 本地修改记录（patches）

仓库里的上游代码以 **submodule** 形式固定在各自的官方提交上（见 `.gitmodules` 与 `git submodule status`）。
哦鲸鲸对上游做的所有本地修改，都以补丁的形式记录在本目录，并由主仓库跟踪、提交。

工作区里这些补丁**已经应用**到对应 submodule 的工作树上（所以 `git status` 会看到 submodule 的
`modified content`，这是预期行为——主仓库记录的 gitlink 仍指向上游提交）。
重新初始化 submodule 或升级上游后，执行：

```bash
bash patches/apply.sh
```

即可把补丁重新打上（脚本可重复执行，已应用的会跳过）。恢复干净的上游状态：

```bash
git -C _work/research/deploy-latest reset --hard HEAD && git -C _work/research/deploy-latest clean -fd   # 保留 node_modules 时把 -fd 换成 -fdx 反而会删掉 ignored 文件，慎用
```

> 行尾提示：本机全局 `core.autocrlf=true` 会把上游源码检出为 CRLF，导致补丁无法匹配。
> 本仓库的所有 submodule 均已设置本地 `core.autocrlf=false`；重新 clone 时请用
> `git -c core.autocrlf=false clone --recurse-submodules ...`，或在 clone 后执行
> `git submodule foreach 'git config core.autocrlf false && git reset --hard'`。

## 子模块与上游对应关系

| 路径 | 上游仓库 | 固定提交 | 版本 | 本地补丁 |
|---|---|---|---|---|
| `_work/research/deploy-latest` | https://github.com/iinukami/whalelife | `eb4095d867c08dd04c46bc4c9fef937b3ab404a9` | 0.1.27 之后（见 `DEPLOY-INFO.json`） | `whalelife/0001`–`0005` |
| `whalechat/plugins/autonomy` | https://github.com/iinukami/whalelife-plugin-autonomy | `e9c29f4e903c58cec5e1c309db06a328e0d65f84` | v0.6.3 | 无 |
| `whalechat/plugins/search-engine` | https://github.com/SSSSmallSlimeSmile/whalelife-plugin-search-engine | `dc54f1e001057d0cef26fcb5f87892c3941b8577` | v0.4.3 | 无（仅 CRLF→LF 对齐） |
| `whalechat/plugins/surf` | https://github.com/iinukami/whalelife-plugin-surf | `9ef6af466025e626a8efde44152eb0a177b9f80e` | v0.1.2 + 补丁 | `plugins/surf/0001` |
| `whalechat/plugins/bilibili` | https://github.com/iinukami/whalelife-plugin-bilibili | `aa8b2a5a95ebb45689b1ad2d18dfef0693a60b8f` | v0.2.11 + 补丁 | `plugins/bilibili/0001` |
| `whalechat/plugins/qqbot` | https://github.com/YlovexLN/whalelife-plugin-qqbot | `e704fbf57e9bd29537f7affa453299382b78b3b4` | v0.0.8 | 无 |

未做成 submodule 的部分：`whalechat/plugins/{minimal-chat,deep-thinking,vision-lite,segmented-expression}` 为
本仓库自有插件，直接随主仓库跟踪；`_work/research/dsh-whalelife-memory-1.0.0` 为无公开上游地址的参考源码。

## `patches/whalelife/`（对 WhaleLife 主干的修改）

| 补丁 | 涉及范围 | 内容概要 |
|---|---|---|
| `0001-core-and-config.patch` | `config.example.json`、`core/*.ts` 共 16 个文件（含新增 `chat-hooks.ts`、`memory-archive.ts`、`plugin-remove.ts`、`themes.ts`、`tts.ts`） | 原生 DeepSeek 账号接入与免密码本地控制台（`console-access.ts`）、核心 hook（deep-thinking / webSearch 过滤）、云端 TTS 路由（`tts.ts`）、主题插件接口（`themes.ts`）、记忆库 `.whalemem` 导入导出（`memory-archive.ts`）、本地插件卸载（`plugin-remove.ts`）、日志脱敏/模型多用途绑定、插件工具 reject 隔离与心跳宽限（`plugin-process.ts` / `plugin-worker.ts`，即原 `whalechat/patches/whalelife-plugin-process-heartbeat.patch` 的内容）、日记默认开启迁移等 |
| `0002-deepseek-account.patch` | 新增 `core/deepseek-account/*` 8 个文件 | 原生 DeepSeek 账号模块：OAuth 登录/续期、凭据存储、本地 `127.0.0.1:9275` OpenAI 兼容代理与模型翻译 |
| `0003-core-ui.patch` | `core/ui/*`（15 个文件 + `sponsor-alipay.jpg`、`sponsor-wechat.webp`） | 控制台前端适配：模型 6 用途入口、插件卸载、主题选择、赞助页、概览/设置页调整等 |
| `0004-tests.patch` | `tests/*`（32 个修改 + 9 个新增测试） | 对应上述改动的核心测试，含 `deep-thinking-web-search`、`deepseek-account-native`、`diary-default-migration`、`memory-archive*`、`persona-delete`、`plugin-remove`、`themes`、`tts-web` 等 |
| `0005-packaging-metadata.patch` | `DEPLOY-INFO.json`、`DEPLOY-TERMUX.md`、`OHWHALE-BUNDLE.json`、`start-ohwhale.sh` | 哦鲸鲸打包/部署用元数据与入口脚本 |

## `patches/plugins/`（对上游插件的修改）

| 补丁 | 目标 | 内容概要 |
|---|---|---|
| `plugins/bilibili/0001-vision-lite-image-only.patch` | `whalechat/plugins/bilibili`（基于 v0.2.11） | 适配仅图片视觉服务（`vision-lite`）：可选服务回调等待 `status()`，识别 `imageOnly` / `videoSupported:false` 时不注册 `bilibili_watch`，设置页显示「视觉已连接（仅图片，暂不支持视频）」，版本升至 0.2.12 |
| `plugins/surf/0001-bump-version-0.1.3.patch` | `whalechat/plugins/surf`（基于 v0.1.2） | `plugin.yaml` 版本号 0.1.2 → 0.1.3（与子插件 bilibili 0.2.12 配套；代码无改动） |
