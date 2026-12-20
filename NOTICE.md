# 哦鲸鲸（Oh Whale）— 许可与来源

哦鲸鲸是基于 [WhaleLife](https://github.com/iinukami/whalelife) 的修改版 / 衍生项目，不是原作者官方发行版。
本仓库保留并注明上游来源；对上游的本地修改记录见根目录 [`patches/`](patches/README.md)。

## 本仓库自有代码

除另有说明外，本仓库中哦鲸鲸自有部分——`whalechat/` 下的 Android 壳源码（`src/`、`res/`、`AndroidManifest.xml`、
`build-*.sh`、`build-windows.ps1`）、注入层（`assets/qq.js`、`assets/qq.css`、`assets/orca-*.js`）、
自有插件（`whalechat/plugins/{minimal-chat,deep-thinking,vision-lite,segmented-expression}`）、
`whalechat/tools/`、`whalechat/tests/`、`whalechat/docs/`、`.github/` 以及根目录文档——按
**AGPL-3.0-only** 授权，许可证全文见根目录 [`LICENSE`](LICENSE)。

## 对上游的修改

`patches/whalelife/*.patch` 是上游 WhaleLife 的衍生作品，`patches/plugins/bilibili/*.patch` 是上游 B 站插件的
衍生作品，`patches/plugins/surf/*.patch` 是上游网上冲浪插件的衍生作品；均按 **AGPL-3.0-only** 授权，并继续适用
对应上游的 `LICENSE-ADDITIONAL`（保留原作者署名与源码地址、不得歪曲来源、修改版需合理标明修改）。

## 上游组件

以下上游项目通过 `submodule/` 引入，其版权与许可归各自作者所有（各目录内保留原始 `LICENSE` /
`LICENSE-ADDITIONAL` / `NOTICE.md`）：

| 路径 | 上游项目 | 版权 / 作者 | 许可 |
|---|---|---|---|
| `submodule/whalelife` | https://github.com/iinukami/whalelife | Copyright (c) 2026 iinukami and contributors | AGPL-3.0-only + `LICENSE-ADDITIONAL` |
| `submodule/autonomy` | https://github.com/iinukami/whalelife-plugin-autonomy | iinukami and contributors | AGPL-3.0-only + `LICENSE-ADDITIONAL` |
| `submodule/search-engine` | https://github.com/SSSSmallSlimeSmile/whalelife-plugin-search-engine | SSSSmallSlimeSmile | AGPL-3.0-only + `LICENSE-ADDITIONAL` |
| `submodule/surf` | https://github.com/iinukami/whalelife-plugin-surf | iinukami and contributors | AGPL-3.0-only + `LICENSE-ADDITIONAL` |
| `submodule/bilibili` | https://github.com/iinukami/whalelife-plugin-bilibili | iinukami and contributors | AGPL-3.0-only + `LICENSE-ADDITIONAL` |
| `submodule/qqbot` | https://github.com/YlovexLN/whalelife-plugin-qqbot | YlovexLN | AGPL-3.0-only + `LICENSE-ADDITIONAL` |
| `submodule/dsh-whalelife-memory` | DSH 记忆插件参考源码（无公开上游地址） | 见其 `README.md` | MIT（见其 `LICENSE`） |

## 随 APK 分发的其他第三方物

- `whalechat/assets/runtime/rootfs.tar.gz`（构建产物）：Ubuntu 24.04 各软件包与 Node.js 24，各自按其自身许可证分发；
- `whalechat/native-libs/arm64-v8a/*.so`：PRoot 等第三方二进制（各自许可证见上游项目）；
- `submodule/*/node_modules` 与 `submodule/whalelife/node_modules`：各 npm 包按其包内 `LICENSE` 分发
  （如 `@cordisjs/core`、`undici`、`ws` 为 MIT，`yaml` 为 ISC）。

分发 APK 或部署网络服务时，请一并遵守 AGPL-3.0-only 的对应源码提供义务，并保留上述声明与许可证。
