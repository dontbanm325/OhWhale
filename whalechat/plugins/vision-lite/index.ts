/*! 轻量图片视觉插件（WhaleLife 0.1.27 / WhaleChat）。
 * 入口：宿主在隔离进程中动态 import 本文件并调用 apply(ctx)。
 * 仅提供静态图片的 vision 服务与 vision_view 多模态工具，不支持视频抽帧或音频。
 */
export { apply } from './src/plugin.ts';
