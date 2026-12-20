# submodule — 上游依赖

本目录集中存放哦鲸鲸引用/构建所需的上游代码。`whalechat/` 的构建脚本与测试按相对路径引用这里：

- `whalechat/tools/build-app-bundle.py` → `submodule/whalelife`（WhaleLife 基础源）、`submodule/{autonomy,search-engine,surf,bilibili,qqbot}`（上游插件）
- `whalechat/tests/*.mjs` → `../../submodule/whalelife/core/...`、`../../submodule/bilibili/...`
- `whalechat/tools/build-runtime.py` → 构建缓存写在 `build-cache/`（根目录，已 gitignore）
- `whalechat/README.md` 是交付时的原始文档，其中出现的 `_work/research/deploy-latest` 即现在的 `submodule/whalelife`，
  `_work/research/dsh-whalelife-memory-1.0.0` 即现在的 `submodule/dsh-whalelife-memory`

## 目录内容

| 路径 | 类型 | 上游 | 固定提交 | 本地补丁 |
|---|---|---|---|---|
| `whalelife/` | submodule | https://github.com/iinukami/whalelife | `eb4095d8` | `patches/whalelife/*`（已应用） |
| `autonomy/` | submodule | https://github.com/iinukami/whalelife-plugin-autonomy | `e9c29f4e` (v0.6.3) | 无 |
| `search-engine/` | submodule | https://github.com/SSSSmallSlimeSmile/whalelife-plugin-search-engine | `dc54f1e0` (v0.4.3) | 无 |
| `surf/` | submodule | https://github.com/iinukami/whalelife-plugin-surf | `9ef6af46` (v0.1.2) | `patches/plugins/surf/*`（版本号 0.1.3，已应用） |
| `bilibili/` | submodule | https://github.com/iinukami/whalelife-plugin-bilibili | `aa8b2a5a` (v0.2.11) | `patches/plugins/bilibili/*`（仅图片视觉适配，0.2.12，已应用） |
| `qqbot/` | submodule | https://github.com/YlovexLN/whalelife-plugin-qqbot | `e704fbf5` (v0.0.8) | 无 |
| `dsh-whalelife-memory/` | 普通目录（随主仓库跟踪） | 无公开上游地址 | — | 仅用于 `.whalemem` 记忆库格式兼容测试，不进入 APK |

- `bilibili` 是 `surf` 的运行时子插件，`build-app-bundle.py` 的 `PLUGIN_DEST` 会把它打进 bundle 的
  `plugins/surf/sub/bilibili` 路径。
- 各 submodule 里的 `node_modules/` 是本地依赖（已 gitignore，不在 git 中）。
- 补丁与还原方法见 [`patches/README.md`](../patches/README.md)。
