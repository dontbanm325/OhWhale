/*! 轻量图片视觉插件（WhaleLife 0.1.27 / WhaleChat）。
 * 插件入口：提供 vision 可选服务并注册 vision_view 多模态工具。
 */
import { VisionLiteStore } from './store.ts';
import { createVisionViewTool } from './tool.ts';

export async function apply(ctx: any): Promise<void> {
  const store = new VisionLiteStore();
  if (ctx.signal?.aborted) {
    store.dispose();
    return;
  }

  const service = {
    status: () => store.status(),
    offerMedia: (input: unknown, options?: { signal?: AbortSignal }) => store.offerMedia(input, options),
    release: (input: unknown, options?: { signal?: AbortSignal }) => store.release(input, options),
    prepare: (input: unknown, options?: { signal?: AbortSignal }) => store.prepare(input, options),
    understand: (input: unknown, options?: { signal?: AbortSignal }) => store.understand(input, options),
  };

  ctx.provide('vision', service);

  const onAbort = () => store.dispose();
  ctx.signal?.addEventListener('abort', onAbort, { once: true });
  ctx.effect(() => () => {
    ctx.signal?.removeEventListener('abort', onAbort);
    store.dispose();
  });

  if (typeof ctx.tools?.registerMultimodal === 'function') {
    const tool = createVisionViewTool(store);
    ctx.effect(() => {
      const dispose = ctx.tools.registerMultimodal(tool);
      return () => { if (typeof dispose === 'function') dispose(); };
    });
  } else {
    ctx.logger?.warn?.('当前宿主不支持多模态工具，vision_view 未注册；vision 暂存服务仍可用');
  }

  ctx.logger?.info?.('轻量图片视觉已启动：仅支持静态图片（PNG/JPEG/WebP），不支持视频或音频');
}
