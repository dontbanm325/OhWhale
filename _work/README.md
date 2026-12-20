# _work — 开发工作区

这里放的是开发/打包流程使用的工作材料，**不是哦鲸鲸（whalechat）自己的产品代码**。
`whalechat/` 中的脚本与测试按相对路径引用本目录：

- `whalechat/tools/build-app-bundle.py` → `_work/research/deploy-latest`（WhaleLife 基础源）
- `whalechat/tests/*.mjs` → `../../_work/research/deploy-latest/core/...`
- `whalechat/tools/build-runtime.py` → `_work/runtime-build/`（下载缓存）、`_work/agents/runtime-builder/`（构建清单）

因此 `_work/` 必须与 `whalechat/` 保持平级，不要单独移动。

## 本仓库包含

| 路径 | 说明 |
|---|---|
| `research/deploy-latest/` | **[git submodule]** `https://github.com/iinukami/whalelife.git` @ `eb4095d8…`，上游 WhaleLife 0.1.27 之后的提交。哦鲸鲸的本地修改以补丁形式存放在主仓库 `patches/whalelife/` 并已应用到工作区；`node_modules/` 为本地依赖（不入库） |
| `research/dsh-whalelife-memory-1.0.0/` | 外部 DSH 插件参考源码，仅用于 `.whalemem` 记忆库格式兼容测试，不进入 APK（无公开上游地址，随主仓库跟踪） |

上游插件（autonomy / search-engine / surf / bilibili / qqbot）的 submodule 位于 `whalechat/plugins/` 下，见根目录 `README.md`。

## 本仓库不包含（原开发机上的工作材料）

- `_work/agents/runtime-builder/build-manifest.json`
- `_work/runtime-build/downloads/`、`_work/runtime-build/termux-debs/`
- `_work/app-bundle-info.json`（由 `build-app-bundle.py` 重新生成，已 gitignore）

`node_modules/` 与 `.artifacts/` 被仓库根 `.gitignore` 排除；依赖可通过各目录的 `package-lock.json` 用 `npm ci` 还原。
