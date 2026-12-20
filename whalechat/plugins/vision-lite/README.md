# 轻量视觉（vision-lite）

为 WhaleLife 0.1.27 提供可选的 `vision` 服务与 `vision_view` 多模态工具。它只处理**静态图片**：网页图片经 `surf_image` 等视觉 offer 暂存到本插件内存后，再由当前主模型调用 `vision_view(mediaRef)` 查看原图。

- 插件 id：`vision-lite`；版本：`0.1.0`；入口：`index.ts` → `src/plugin.ts` 的 `apply(ctx)`。
- 无 npm 第三方依赖，需要 Node.js ≥ 24；不读取配置文件，不写磁盘，不访问网络。
- **明确不支持**视频抽帧、音频/语音、GIF、动画或任何流媒体；`prepare` / `understand` 会直接报错「轻量视觉仅支持静态图片，不支持视频抽帧或音频」。服务对象和 `status()` 都不声明 `audiovisualApiVersion`。

## 提供的服务与工具

`ctx.provide('vision', service)` 提供以下契约：

- `status()`：固定返回 `{ imageOnly: true, videoSupported: false, audioSupported: false, imageMimeTypes: ['image/png','image/jpeg','image/webp'] }`。
- `offerMedia({ sessionId, mime, base64 }, { signal })`：校验 `sessionId`、MIME（仅 PNG/JPEG/WebP）、严格 base64、解码后非空且 ≤ 4 MiB、文件头与 MIME 一致（拒绝 GIF、视频、音频或其他文件）。成功后返回 `{ mediaRef, expiresAt, info: { mime, bytes, imageOnly: true } }`；`mediaRef` 为随机不透明引用 `vl_<36位hex>`（≤ 200 字符）。
- `release({ sessionId, mediaRef }, { signal })`：只删除属于该 `sessionId` 的引用，返回 `{ released: boolean }`；会话不匹配、过期或不存在时返回 `false`。
- `prepare()` / `understand()`：始终拒绝，提示「轻量视觉仅支持静态图片，不支持视频抽帧或音频」。

`vision_view`（多模态工具，`danger: 'safe'`）：

- 参数仅 `{ mediaRef: string }`，引用必须在当前可信工具会话中通过 offer 得到；不接受 URL、本地路径或 base64。
- 成功时返回一个文字块（仅状态、MIME、字节数、图片数与仅静态图片提示）和一个原始图片块（`detail: 'auto'`）；`receipt` 只含 `{ action: 'vision_view', state: 'viewed', mimeType, bytes }`，不含图片字节、base64 或路径。
- **一次性消费**：成功取出即删除引用；重复查看、过期、已释放或不属于当前会话的引用都会明确失败。工具注册随插件停用/`ctx.signal` 中止自动移除。

## 限制与生命周期

- 全部暂存只在内存中，默认 TTL 10 分钟；无后台定时器，在 offer/release/查看时惰性清理过期项。
- 单会话最多 16 张，全局最多 64 张且总字节不超过 16 MiB；达到上限会拒绝并提示先查看或释放已有引用。单张上限 4 MiB（与宿主多模态工具单图上限一致）。
- 插件停用、`ctx.signal` 中止或宿主卸载/重载时清空全部内存引用并移除 `vision_view` 工具。
- 不记录图片正文、base64 或路径；错误信息只说明校验失败原因。
- 主模型必须支持图片输入；如果所选模型不接受图片，宿主会明确报错，本插件不会转码、换模型或回退为文字猜测。

## 与官方视觉插件的关系

本插件是为「仅网页静态图片」准备的轻量替代，**不提供**官方视觉/视听插件的视频采样、声音识别等能力。启用本插件时 B 站插件会显示「视觉已连接（仅图片，暂不支持视频）」且不注册 `bilibili_watch`；网页图片/封面可走 `surf_image -> vision_view`。需要视频观看或音频时请改用官方视觉/视听插件，不要同时提供同名 `vision` 服务（宿主会拒绝重名服务）。本插件不依赖、也不修改任何其他插件或核心文件。

## 验证

在 `/root/workspace/whalechat` 下运行：

```bash
node --test tests/vision-lite.test.mjs
```
