/*! 轻量图片视觉插件（WhaleLife 0.1.27 / WhaleChat）。
 * vision_view 多模态工具：取出当前会话的一张暂存静态图片交给主模型。
 */
import { MAX_MEDIA_REF_LENGTH } from './store.ts';
import type { VisionLiteStore } from './store.ts';

export function createVisionViewTool(store: VisionLiteStore) {
  return {
    name: 'vision_view',
    description: '查看 vision 服务为当前会话暂存的单张静态图片（PNG、JPEG、WebP），并把原图交给当前主模型。只能在 surf_image 或其他视觉 offer 之后，用其返回的 mediaRef 调用；不接受 URL、本地路径或 base64，也不代表看过视频或音频（轻量视觉仅支持静态图片）。每个引用只能成功查看一次；过期、不属于当前会话或已被查看/释放的引用会失败，失败后请重新获取。',
    schema: {
      type: 'object',
      properties: {
        mediaRef: { type: 'string', minLength: 1, maxLength: MAX_MEDIA_REF_LENGTH },
      },
      required: ['mediaRef'],
      additionalProperties: false,
    },
    danger: 'safe' as const,
    async run(args: any, session: any) {
      // 临时工具抛异常会触发隔离插件故障；所有预期失败都以临时文字回执返回。
      const fail = (code: string, message: string) => ({
        content: [{ type: 'text' as const, text: JSON.stringify({ status: 'error', ok: false, error: { code, message } }) }],
        receipt: { action: 'vision_view', status: 'error', code },
      });
      if (session?.signal?.aborted) return fail('cancelled', '操作已取消，未查看暂存图片');
      const sessionId = session?.id;
      if (typeof sessionId !== 'string' || !sessionId.trim()) return fail('session_required', '当前会话无效，无法查看暂存图片');
      if (!args || typeof args !== 'object' || Array.isArray(args)) return fail('invalid_input', 'vision_view 参数无效：需要 mediaRef');
      const mediaRef = args.mediaRef;
      if (typeof mediaRef !== 'string' || !mediaRef.length || mediaRef.length > MAX_MEDIA_REF_LENGTH)
        return fail('invalid_input', `mediaRef 无效：需要 1–${MAX_MEDIA_REF_LENGTH} 个字符的暂存图片引用`);
      let media: { mime: 'image/png' | 'image/jpeg' | 'image/webp'; bytes: Buffer };
      try {
        media = store.takeForView(sessionId, mediaRef);
      } catch (error: any) {
        const message = typeof error?.message === 'string' && error.message ? error.message : '暂存图片不可用';
        const code = /过期/.test(message) ? 'expired'
          : /不存在|已被查看|不属于/.test(message) ? 'invalid_reference'
            : /停用/.test(message) ? 'unavailable' : 'unavailable';
        return fail(code, message);
      }
      const { mime, bytes } = media;
      return {
        content: [
          {
            type: 'text' as const,
            text: `状态：viewed；图片数：1；MIME：${mime}；字节数：${bytes.length}；仅静态图片（imageOnly），不代表看过视频或音频。`,
          },
          {
            type: 'image' as const,
            mimeType: mime,
            data: new Uint8Array(bytes),
            detail: 'auto' as const,
          },
        ],
        receipt: { action: 'vision_view', state: 'viewed', mimeType: mime, bytes: bytes.length },
      };
    },
  };
}
