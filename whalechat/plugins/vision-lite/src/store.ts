/*! 轻量图片视觉插件（WhaleLife 0.1.27 / WhaleChat）。
 * 静态图片的内存暂存、限额与一次性取图；不访问网络、不读写磁盘、不接触音视频。
 */
import { randomBytes } from 'node:crypto';

export type ImageMime = 'image/png' | 'image/jpeg' | 'image/webp';
export const IMAGE_MIME_TYPES: readonly ImageMime[] = ['image/png', 'image/jpeg', 'image/webp'];
export const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
export const MEDIA_TTL_MS = 10 * 60 * 1000;
export const MAX_PER_SESSION = 16;
export const MAX_GLOBAL_ENTRIES = 64;
export const MAX_GLOBAL_BYTES = 16 * 1024 * 1024;
export const MAX_MEDIA_REF_LENGTH = 200;
export const UNSUPPORTED_MEDIA_MESSAGE = '轻量视觉仅支持静态图片，不支持视频抽帧或音频';

interface OfferInput { sessionId: unknown; mime: unknown; base64: unknown }
export interface OfferResult {
  mediaRef: string;
  expiresAt: string;
  info: { mime: ImageMime; bytes: number; imageOnly: true };
}
export interface VisionStatus {
  imageOnly: true;
  videoSupported: false;
  audioSupported: false;
  imageMimeTypes: ImageMime[];
}
export interface VisionLiteOptions {
  now?: () => number;
  ttlMs?: number;
  maxImageBytes?: number;
  maxPerSession?: number;
  maxGlobalEntries?: number;
  maxGlobalBytes?: number;
}
interface StoredImage { sessionId: string; mime: ImageMime; bytes: Buffer; expiresAt: number }
type CallOptions = { signal?: AbortSignal };

const BASE64_PATTERN = /^[A-Za-z0-9+/]+={0,2}$/;
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const isNonEmptyString = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;

/** 仅根据文件头校验静态图片类型，不解码像素、不执行任何外部操作。 */
function hasImageHeader(mime: ImageMime, bytes: Buffer): boolean {
  if (mime === 'image/png') return bytes.length >= 8 && bytes.subarray(0, 8).equals(PNG_SIGNATURE);
  if (mime === 'image/jpeg') return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  return bytes.length >= 12 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP';
}

export class VisionLiteStore {
  private entries = new Map<string, StoredImage>();
  private disposed = false;
  private readonly now: () => number;
  private readonly ttlMs: number;
  private readonly maxImageBytes: number;
  private readonly maxPerSession: number;
  private readonly maxGlobalEntries: number;
  private readonly maxGlobalBytes: number;

  constructor(options: VisionLiteOptions = {}) {
    this.now = options.now ?? Date.now;
    this.ttlMs = options.ttlMs ?? MEDIA_TTL_MS;
    this.maxImageBytes = options.maxImageBytes ?? MAX_IMAGE_BYTES;
    this.maxPerSession = options.maxPerSession ?? MAX_PER_SESSION;
    this.maxGlobalEntries = options.maxGlobalEntries ?? MAX_GLOBAL_ENTRIES;
    this.maxGlobalBytes = options.maxGlobalBytes ?? MAX_GLOBAL_BYTES;
    if (!(this.ttlMs > 0) || !(this.maxImageBytes > 0) || !(this.maxPerSession > 0)
      || !(this.maxGlobalEntries > 0) || !(this.maxGlobalBytes > 0)) throw Error('视觉暂存限制配置无效');
  }

  status(): VisionStatus {
    return { imageOnly: true, videoSupported: false, audioSupported: false, imageMimeTypes: [...IMAGE_MIME_TYPES] };
  }

  dispose(): void {
    this.disposed = true;
    this.entries.clear();
  }

  /** 惰性清理过期引用；不启动后台定时器。 */
  private purge(): void {
    const now = this.now();
    for (const [mediaRef, entry] of this.entries) if (entry.expiresAt <= now) this.entries.delete(mediaRef);
  }

  async offerMedia(input: unknown, options?: CallOptions): Promise<OfferResult> {
    if (this.disposed) throw Error('轻量视觉已停用，无法暂存图片');
    if (options?.signal?.aborted) throw Error('操作已取消，未暂存图片');
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw Error('暂存图片输入无效');
    const { sessionId, mime, base64 } = input as OfferInput;
    if (!isNonEmptyString(sessionId)) throw Error('sessionId 必须是非空字符串');
    if (typeof mime !== 'string' || !(IMAGE_MIME_TYPES as readonly string[]).includes(mime))
      throw Error('不支持的图片类型：仅支持 PNG、JPEG、WebP 静态图片，不支持 GIF、视频或音频');
    const imageMime = mime as ImageMime;
    if (typeof base64 !== 'string') throw Error('图片 base64 必须是字符串');
    if (!base64.length) throw Error('图片 base64 不能为空');
    if (base64.length % 4 !== 0 || !BASE64_PATTERN.test(base64)) throw Error('图片 base64 格式无效');
    const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
    const decodedBytes = (base64.length / 4) * 3 - padding;
    if (decodedBytes <= 0) throw Error('图片内容为空');
    if (decodedBytes > this.maxImageBytes) throw Error(`图片超过单张 ${this.maxImageBytes / (1024 * 1024)} MiB 上限`);
    const bytes = Buffer.from(base64, 'base64');
    if (!bytes.length) throw Error('图片内容为空');
    if (bytes.length > this.maxImageBytes) throw Error(`图片超过单张 ${this.maxImageBytes / (1024 * 1024)} MiB 上限`);
    if (!hasImageHeader(imageMime, bytes)) throw Error('图片文件头与声明的 MIME 不一致：仅接受 PNG、JPEG、WebP 静态图片');
    if (options?.signal?.aborted) throw Error('操作已取消，未暂存图片');

    this.purge();
    let sessionCount = 0;
    let totalBytes = 0;
    for (const entry of this.entries.values()) {
      if (entry.sessionId === sessionId) sessionCount++;
      totalBytes += entry.bytes.length;
    }
    if (sessionCount >= this.maxPerSession)
      throw Error(`当前会话暂存的图片已达上限（${this.maxPerSession} 张），请先查看或释放已有引用`);
    if (this.entries.size >= this.maxGlobalEntries)
      throw Error(`视觉暂存图片已达全局上限（${this.maxGlobalEntries} 张），请先查看或释放已有引用`);
    if (totalBytes + bytes.length > this.maxGlobalBytes)
      throw Error(`视觉暂存图片总字节已达上限（${this.maxGlobalBytes / (1024 * 1024)} MiB），请先查看或释放已有引用`);

    let mediaRef: string;
    do { mediaRef = `vl_${randomBytes(18).toString('hex')}`; } while (this.entries.has(mediaRef));
    const expiresAt = this.now() + this.ttlMs;
    this.entries.set(mediaRef, { sessionId, mime: imageMime, bytes, expiresAt });
    return {
      mediaRef,
      expiresAt: new Date(expiresAt).toISOString(),
      info: { mime: imageMime, bytes: bytes.length, imageOnly: true },
    };
  }

  async release(input: unknown, options?: CallOptions): Promise<{ released: boolean }> {
    if (this.disposed || options?.signal?.aborted) return { released: false };
    if (!input || typeof input !== 'object' || Array.isArray(input)) return { released: false };
    const { sessionId, mediaRef } = input as { sessionId?: unknown; mediaRef?: unknown };
    if (!isNonEmptyString(sessionId) || typeof mediaRef !== 'string' || !mediaRef) return { released: false };
    this.purge();
    const entry = this.entries.get(mediaRef);
    if (!entry || entry.sessionId !== sessionId) return { released: false };
    this.entries.delete(mediaRef);
    return { released: true };
  }

  async prepare(_input: unknown, _options?: CallOptions): Promise<never> {
    throw Error(UNSUPPORTED_MEDIA_MESSAGE);
  }

  async understand(_input: unknown, _options?: CallOptions): Promise<never> {
    throw Error(UNSUPPORTED_MEDIA_MESSAGE);
  }

  /** 仅供 vision_view 工具使用：校验会话与 TTL，成功取出即删除引用。 */
  takeForView(sessionId: unknown, mediaRef: unknown): { mime: ImageMime; bytes: Buffer } {
    if (this.disposed) throw Error('轻量视觉已停用，暂存图片已清空');
    if (!isNonEmptyString(sessionId)) throw Error('当前会话无效，无法查看暂存图片');
    if (typeof mediaRef !== 'string' || !mediaRef.length || mediaRef.length > MAX_MEDIA_REF_LENGTH)
      throw Error(`mediaRef 无效：需要 1–${MAX_MEDIA_REF_LENGTH} 个字符的暂存图片引用`);
    const entry = this.entries.get(mediaRef);
    if (!entry || entry.sessionId !== sessionId)
      throw Error('图片引用不存在、已被查看或释放，或不属于当前会话');
    if (entry.expiresAt <= this.now()) {
      this.entries.delete(mediaRef);
      throw Error('图片引用已过期，请重新获取后查看');
    }
    this.entries.delete(mediaRef);
    this.purge();
    return { mime: entry.mime, bytes: entry.bytes };
  }
}
