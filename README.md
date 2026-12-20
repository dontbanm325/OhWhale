# 哦鲸鲸（Oh Whale）v11.58.0

哦鲸鲸（Oh Whale） 是一个面向 Android 手机的本地一体化养鱼软件：APK 内置 PRoot Ubuntu 24.04、Node.js 24 和 WhaleLife 控制台，首次启动自动解压并运行本地服务，不需要另装 Termux 或连接电脑。应用通过 WebView 呈现并注入「虎鲸 Orca」界面，支持 DeepSeek 账号、模型配置、人格、会话、记忆库、插件、云端/手机 TTS、静态图片视觉、QQ 官方机器人等能力；模型配置、聊天记录、记忆和插件数据都保存在手机本地。仅支持手机竖屏与 arm64-v8a。

> 本地服务地址：`http://127.0.0.1:9270`。完整功能说明、逐版本更新记录与验证结果见 [`whalechat/README.md`](whalechat/README.md)
> （该文件是交付时的原始文档，其中旧的 `_work/research/...` 路径即现在的 `submodule/...`）。

本仓库由官方交付的 `ohwhale-v11.58.0` 源码快照整理而来：去掉外层打包目录、把交付二进制移到 `release/`、
清理临时产物；上游源代码快照与上游插件统一以 **git submodule** 形式放在 [`submodule/`](submodule/README.md) 并固定在
各自的官方提交上，哦鲸鲸对上游做的全部修改以补丁形式记录在 [`patches/`](patches/README.md) 并由主仓库跟踪
（补丁已应用到工作区）。

## 目录结构

```
whalechat/                     Android 工程（哦鲸鲸自己的 APK 源码）
  src/com/whalelife/whalechat/   原生壳 Java 源码（MainActivity / RuntimeManager / AppArchive …）
  assets/qq.js, qq.css           注入的哦鲸鲸界面（虎鲸 Orca 主题）
  assets/orca-*.js               消息增强 / 外观设置
  assets/runtime/                rootfs.tar.gz、whalelife-app.zip（构建产物，见下）
  assets/deploy/                 旧 Termux 导出包（构建产物，见下）
  plugins/                       自有内置插件：minimal-chat / deep-thinking / vision-lite / segmented-expression
  tools/                         build-app-bundle.py / build-runtime.py / pack.mjs
  tests/                         回归 / 全栈 e2e / JVM 测试
  docs/                          主题插件格式与创作说明书
  res/, AndroidManifest.xml, build-pc.sh, build-windows.ps1, build.sh, signing/
submodule/                     上游依赖（见 submodule/README.md）
  whalelife/                     [submodule] WhaleLife 基础源，bundle 的 Base 层（+ patches/whalelife/*）
  autonomy/                      [submodule] 自主性插件
  search-engine/                 [submodule] 搜索引擎插件
  surf/                          [submodule] 网上冲浪插件（+ patches/plugins/surf/*）
  bilibili/                      [submodule] B 站子插件（+ patches/plugins/bilibili/*）
  qqbot/                         [submodule] QQ 官方机器人插件
  dsh-whalelife-memory/          DSH 记忆插件参考源，仅用于格式兼容测试
patches/                       哦鲸鲸对上游源码/插件的本地修改记录（补丁 + 说明 + apply.sh）
release/                       交付产物（本地保留，不入 git）
  哦鲸鲸-v11.58.0.apk
  哦鲸鲸源码-v11.58.0.tar.gz
  SHA256SUMS.txt
```

## 上游 submodule

上游代码通过 git submodule 固定在官方提交上（详见 [`.gitmodules`](.gitmodules) 与 [`submodule/README.md`](submodule/README.md)）：

| 路径 | 上游仓库 | 固定提交 | 说明 |
|---|---|---|---|
| `submodule/whalelife` | `iinukami/whalelife` | `eb4095d8` | WhaleLife 0.1.27 基础源，`+ patches/whalelife/*` |
| `submodule/autonomy` | `iinukami/whalelife-plugin-autonomy` | `e9c29f4e` (v0.6.3) | 自主性，无修改 |
| `submodule/search-engine` | `SSSSmallSlimeSmile/whalelife-plugin-search-engine` | `dc54f1e0` (v0.4.3) | 搜索引擎，无修改 |
| `submodule/surf` | `iinukami/whalelife-plugin-surf` | `9ef6af46` (v0.1.2) | 网上冲浪，`+ patches/plugins/surf/*`（版本号 0.1.3） |
| `submodule/bilibili` | `iinukami/whalelife-plugin-bilibili` | `aa8b2a5a` (v0.2.11) | B 站子插件，`+ patches/plugins/bilibili/*`（仅图片视觉适配，0.2.12） |
| `submodule/qqbot` | `YlovexLN/whalelife-plugin-qqbot` | `e704fbf5` (v0.0.8) | QQ 官方机器人，无修改 |

- 上游插件 submodule 与 `whalechat/plugins/` 下的自有插件一起由 `tools/build-app-bundle.py` 打进 app bundle。
  B 站是运行时子插件（运行时路径 `plugins/surf/sub/bilibili`），脚本里的 `PLUGIN_DEST` 负责把它放回该路径。
- 克隆后（或重置 submodule 后）执行 `git submodule update --init --recursive && bash patches/apply.sh` 还原工作区。
  行尾需为 LF：本仓库 submodule 已设 `core.autocrlf=false`，新 clone 建议用
  `git -c core.autocrlf=false clone --recurse-submodules <repo>`，详见 `patches/README.md`。

## 不入库的文件

`.gitignore` 排除了以下大二进制 / 密钥 / 依赖，但它们**仍保留在本地磁盘**，不影响本机构建：

| 路径 | 说明 |
|---|---|
| `release/` | 交付的 APK 与源码 tar 包 |
| `whalechat/android.jar` | Android 29 平台 stub；可用 `$ANDROID_HOME/platforms/android-29/android.jar` 替代 |
| `whalechat/assets/runtime/rootfs.tar.gz` | 由 `tools/build-runtime.py` 生成（Ubuntu 24.04.3 arm64 + Node 24.24.0） |
| `whalechat/assets/runtime/whalelife-app.zip` | 由 `tools/build-app-bundle.py` 从 `submodule/whalelife` + `whalechat/plugins` + `submodule/*` 插件生成 |
| `whalechat/assets/deploy/ohwhale-webtoapp-0.1.27.zip` | 旧 Termux 导出包（App 的 `exportDeployPackage` 仍引用） |
| `whalechat/signing/*.keystore` | 签名密钥（不应入库） |
| `**/node_modules/` | vendored 依赖；各目录均有 `package-lock.json`，可 `npm ci` 还原 |
| `whalechat/build/`、`build-cache/` | 构建时生成的 `app-bundle-info.json` 与 `build-runtime.py` 的下载/构建缓存 |

## 构建（概要）

依赖：JDK 17+、Android SDK build-tools 29.0.3（aapt2/d8/apksigner）与 platform 29、Node.js 24、Python 3、zip。

```bash
# 0) 首次 clone
git -c core.autocrlf=false clone --recurse-submodules <repo-url> ohwhale
cd ohwhale && bash patches/apply.sh

# 1) 重新组装 app bundle（WhaleLife 基础源 + 自有插件 + 上游插件 submodule）
python whalechat/tools/build-app-bundle.py
#    → whalechat/assets/runtime/whalelife-app.zip

# 2) 构建并签名 APK
cd whalechat
ANDROID_HOME=... BUILD_TOOLS_VERSION=29.0.3 bash build-pc.sh
#    → whalechat/dist/哦鲸鲸-v11.58.0.apk
```

`rootfs.tar.gz` 可用 `python whalechat/tools/build-runtime.py` 重建（需联网下载固定 SHA-256 的 Ubuntu / Node 包，缓存在 `build-cache/`）。

## 自动构建（GitHub Actions）

[`.github/workflows/build-apk-on-tag.yml`](.github/workflows/build-apk-on-tag.yml)：**推送 `v*` 版本 tag 时自动构建 APK**，
并把 APK 与 `SHA256SUMS.txt` 上传为工作流产物、附加到同名 GitHub Release；也支持手动 `workflow_dispatch`。

```bash
# 在要发布的提交上打 tag 并推送即可触发
git tag -a v11.58.0 -m "Oh Whale v11.58.0"
git push origin v11.58.0
```

流水线步骤：检出 + 递归拉取 submodule → `bash patches/apply.sh` → `npm ci --omit=dev`
（whalelife / search-engine / surf / bilibili）→ `build-runtime.py --skip-native` 生成 rootfs（native-libs 已随仓库跟踪）
→ `build-app-bundle.py` 组装 app bundle → 安装 Android SDK platform 29 与 build-tools 29.0.3 → `build-pc.sh` 编译签名 →
上传 artifact / 发布 Release。

**签名密钥（可选 secrets，Settings → Secrets and variables → Actions）**：

| Secret | 说明 |
|---|---|
| `SIGNING_KEYSTORE_BASE64` | `whalechat/signing/whalechat.keystore` 的 base64：`base64 -w0 whalechat/signing/whalechat.keystore` |
| `KEYSTORE_PASSWORD` | keystore 口令（本地默认 `whalechat123`） |
| `KEY_ALIAS` | key 别名（默认 `whalechat`） |
| `KEY_PASSWORD` | key 口令（未设置时同 `KEYSTORE_PASSWORD`） |

未配置这些 secrets 时，`build-pc.sh` 会自动生成一个临时 keystore，构建仍成功、APK 可安装，但**签名每次都会变**，
不能用于覆盖升级；正式发布请配置 secrets（并建议换用新密钥）。`build-pc.sh` 现在支持通过
`KEYSTORE_FILE` / `KEYSTORE_PASSWORD` / `KEY_ALIAS` / `KEY_PASSWORD` 环境变量覆盖默认签名参数。

## 测试

见 `whalechat/README.md` 的「测试」章节：`submodule/whalelife` 下 183 个 `tests/*.test.ts`、
`whalechat/tests/*.mjs`、JVM 的 `AppArchivePluginUpdateTest`，以及真实 bundle 的 `tests/whalelife-e2e.mjs`。

## 许可

本仓库自有代码采用 **AGPL-3.0-only**，许可证全文见 [`LICENSE`](LICENSE)。
上游 submodule 各自保留原许可（WhaleLife 及各官方/社区插件为 AGPL-3.0-only + `LICENSE-ADDITIONAL` 附加条款，
`dsh-whalelife-memory` 为 MIT），对上游的本地修改同样按 AGPL-3.0-only 授权；完整的来源、署名与第三方说明见
[`NOTICE.md`](NOTICE.md)。

## 安全提示

- `whalechat/signing/whalechat.keystore` 及其口令曾随源码包公开；本仓库已将该 keystore 排除在 git 之外，
  **但仍建议更换签名密钥**，且不要依赖“同签名 = 可信来源”。
- `release/SHA256SUMS.txt` 记录了本版交付 APK 与源码包的 SHA-256，可用于核验。
