// WhaleLife 0.1.27 轻量图片视觉插件（vision-lite）与 B 站 image-only 适配回归测试。
// 不联网、不使用真实模型或 B 站账号；全部使用本地 fake ctx 与内存数据。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { apply } from '../plugins/vision-lite/index.ts';
import {
  VisionLiteStore,
  IMAGE_MIME_TYPES,
  MAX_IMAGE_BYTES,
  MAX_PER_SESSION,
  MAX_GLOBAL_ENTRIES,
  MEDIA_TTL_MS,
  UNSUPPORTED_MEDIA_MESSAGE,
} from '../plugins/vision-lite/src/store.ts';
import { createVisionViewTool } from '../plugins/vision-lite/src/tool.ts';
import { toolContentSnapshot } from '../../submodule/whalelife/core/tool-content.ts';
import { applyWithDependencies as applyBilibili } from '../../submodule/bilibili/index.ts';
import { BiliRuntime } from '../../submodule/bilibili/src/runtime.ts';
import { settingsPage } from '../../submodule/bilibili/src/page.ts';

const PNG_BYTES = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jZ/gAAAAASUVORK5CYII=', 'base64');
const PNG_B64 = PNG_BYTES.toString('base64');
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const JPEG_BYTES = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
const JPEG_B64 = JPEG_BYTES.toString('base64');
const WEBP_BYTES = Buffer.concat([Buffer.from('RIFF'), Buffer.from([0x04, 0x00, 0x00, 0x00]), Buffer.from('WEBP')]);
const WEBP_B64 = WEBP_BYTES.toString('base64');
const GIF_BYTES = Buffer.from('GIF89a\x01\x00\x01\x00\x00\x00\x00;', 'binary');
const GIF_B64 = GIF_BYTES.toString('base64');

async function expectViewError(promise, pattern) {
  const result = await promise;
  assert.equal(result.content.length, 1, '失败只返回文字块');
  assert.equal(result.content[0].type, 'text');
  assert.equal(result.receipt.action, 'vision_view');
  assert.equal(result.receipt.status, 'error');
  assert.match(result.content[0].text, pattern);
  return result;
}

function fakeVisionCtx() {
  const controller = new AbortController();
  const cleanups = [];
  const provided = new Map();
  const tools = new Map();
  const logs = [];
  return {
    provided, tools, logs, controller,
    ctx: {
      signal: controller.signal,
      logger: {
        debug: (...args) => logs.push(['debug', ...args]),
        info: (...args) => logs.push(['info', ...args]),
        warn: (...args) => logs.push(['warn', ...args]),
        error: (...args) => logs.push(['error', ...args]),
        log: (...args) => logs.push(['log', ...args]),
      },
      provide(name, value) { provided.set(name, value); },
      effect(setup) {
        const resource = setup();
        const dispose = typeof resource === 'function' ? resource : () => resource?.dispose?.();
        cleanups.push(dispose);
        return resource;
      },
      tools: {
        registerMultimodal(tool) {
          if (tools.has(tool.name)) throw Error('工具重名：' + tool.name);
          tools.set(tool.name, tool);
          return () => { if (tools.get(tool.name) === tool) tools.delete(tool.name); };
        },
      },
    },
    stop() {
      controller.abort(Error('插件已停用'));
      for (const dispose of cleanups.splice(0).reverse()) dispose();
    },
  };
}

test('apply 注册 vision 服务与 vision_view 多模态工具，停用时清理工具和引用', async () => {
  const fake = fakeVisionCtx();
  await apply(fake.ctx);
  const service = fake.provided.get('vision');
  assert.ok(service, 'ctx.provide(vision) 必须被调用');
  const expectedStatus = {
    imageOnly: true, videoSupported: false, audioSupported: false,
    imageMimeTypes: ['image/png', 'image/jpeg', 'image/webp'],
  };
  assert.deepEqual(service.status(), expectedStatus);
  assert.deepEqual(service.status(), expectedStatus, 'status() 形状稳定');
  assert.equal('audiovisualApiVersion' in service, false, '不得声明 audiovisualApiVersion');
  assert.equal('audiovisualApiVersion' in service.status(), false, 'status 不得声明 audiovisualApiVersion');
  assert.deepEqual(IMAGE_MIME_TYPES, ['image/png', 'image/jpeg', 'image/webp']);
  assert.ok(fake.logs.some(([level, message]) => level === 'info' && String(message).includes('轻量图片视觉已启动')));

  const tool = fake.tools.get('vision_view');
  assert.ok(tool, 'vision_view 多模态工具必须注册');
  assert.equal(tool.danger, 'safe');
  assert.deepEqual(tool.schema, {
    type: 'object',
    properties: { mediaRef: { type: 'string', minLength: 1, maxLength: 200 } },
    required: ['mediaRef'],
    additionalProperties: false,
  });
  for (const keyword of ['surf_image', 'URL', '本地路径', 'base64', '视频', '音频', '静态图片']) {
    assert.ok(tool.description.includes(keyword), 'description 应说明：' + keyword);
  }

  const beforeOffer = Date.now();
  const offered = await service.offerMedia({ sessionId: 'session-a', mime: 'image/png', base64: PNG_B64 });
  const afterOffer = Date.now();
  assert.match(offered.mediaRef, /^vl_[0-9a-f]+$/);
  assert.ok(offered.mediaRef.length <= 200);
  const expiresAt = Date.parse(offered.expiresAt);
  assert.ok(expiresAt >= beforeOffer + MEDIA_TTL_MS && expiresAt <= afterOffer + MEDIA_TTL_MS, '默认 TTL 10 分钟');
  assert.deepEqual(offered.info, { mime: 'image/png', bytes: PNG_BYTES.length, imageOnly: true });

  await expectViewError(tool.run({ mediaRef: offered.mediaRef }, { id: 'session-b' }), /不属于当前会话/);
  const result = await tool.run({ mediaRef: offered.mediaRef }, { id: 'session-a' });
  assert.equal(result.content.length, 2);
  assert.equal(result.content[0].type, 'text');
  assert.match(result.content[0].text, /状态：viewed/);
  assert.match(result.content[0].text, /图片数：1/);
  assert.match(result.content[0].text, /image\/png/);
  assert.match(result.content[0].text, new RegExp(String(PNG_BYTES.length)));
  assert.match(result.content[0].text, /仅静态图片/);
  assert.ok(!result.content[0].text.includes(PNG_B64), '文字块不得包含 base64');
  assert.ok(!result.content[0].text.includes(offered.mediaRef), '文字块不应包含已消费引用');
  assert.equal(result.content[1].type, 'image');
  assert.equal(result.content[1].mimeType, 'image/png');
  assert.equal(result.content[1].detail, 'auto');
  assert.ok(result.content[1].data instanceof Uint8Array);
  assert.equal(Buffer.compare(Buffer.from(result.content[1].data), PNG_BYTES), 0, '图片块必须是原始字节');
  assert.deepEqual(result.receipt, { action: 'vision_view', state: 'viewed', mimeType: 'image/png', bytes: PNG_BYTES.length });
  assert.ok(!JSON.stringify(result.receipt).includes(PNG_B64), '回执不得包含 base64');
  // 用宿主真实多模态内容校验器验证返回结构。
  const validated = toolContentSnapshot(result.content);
  assert.equal(validated.length, 2);
  assert.equal(validated[1].type, 'image');
  assert.equal(Buffer.compare(Buffer.from(validated[1].data), PNG_BYTES), 0);

  await expectViewError(tool.run({ mediaRef: offered.mediaRef }, { id: 'session-a' }), /已被查看|不存在/);

  const kept = await service.offerMedia({ sessionId: 'session-a', mime: 'image/webp', base64: WEBP_B64 });
  fake.stop();
  assert.equal(fake.tools.has('vision_view'), false, '停用后工具必须移除');
  await assert.rejects(() => service.offerMedia({ sessionId: 'session-a', mime: 'image/png', base64: PNG_B64 }), /已停用/);
  assert.deepEqual(await service.release({ sessionId: 'session-a', mediaRef: kept.mediaRef }), { released: false });
  await expectViewError(tool.run({ mediaRef: kept.mediaRef }, { id: 'session-a' }), /已停用|清空/);
});

test('offerMedia 校验 sessionId、MIME、base64、文件头与 4 MiB 上限', async () => {
  const store = new VisionLiteStore();
  const offer = (mime, base64, sessionId = 's') => store.offerMedia({ sessionId, mime, base64 });

  await assert.rejects(() => store.offerMedia(null), /输入无效/);
  await assert.rejects(() => store.offerMedia([]), /输入无效/);
  await assert.rejects(() => offer('image/png', PNG_B64, ''), /sessionId/);
  await assert.rejects(() => offer('image/png', PNG_B64, '   '), /sessionId/);
  await assert.rejects(() => offer('image/png', PNG_B64, 123), /sessionId/);

  for (const mime of ['image/gif', 'image/bmp', 'image/jpg', 'video/mp4', 'audio/mpeg', 'IMAGE/PNG', '', null]) {
    await assert.rejects(() => offer(mime, PNG_B64), /不支持的图片类型/);
  }
  await assert.rejects(() => offer('image/png', GIF_B64), /文件头/);
  await assert.rejects(() => offer('image/png', JPEG_B64), /文件头/);
  await assert.rejects(() => offer('image/jpeg', PNG_B64), /文件头/);
  await assert.rejects(() => offer('image/webp', PNG_B64), /文件头/);
  await assert.rejects(() => offer('image/png', Buffer.from(PNG_BYTES.subarray(0, 4)).toString('base64')), /文件头/);
  await assert.rejects(() => offer('image/png', ''), /不能为空/);
  await assert.rejects(() => offer('image/png', 'not-base64!!!'), /base64 格式无效/);
  await assert.rejects(() => offer('image/png', PNG_B64.slice(1)), /base64 格式无效/);
  await assert.rejects(() => offer('image/png', ' ' + PNG_B64), /base64 格式无效/);
  await assert.rejects(() => offer('image/png', 'data:image/png;base64,' + PNG_B64), /base64 格式无效/);
  await assert.rejects(() => offer('image/png', 123), /必须是字符串/);

  const jpeg = await offer('image/jpeg', JPEG_B64);
  assert.deepEqual(jpeg.info, { mime: 'image/jpeg', bytes: JPEG_BYTES.length, imageOnly: true });
  const webp = await offer('image/webp', WEBP_B64);
  assert.deepEqual(webp.info, { mime: 'image/webp', bytes: WEBP_BYTES.length, imageOnly: true });

  const oversized = Buffer.alloc(MAX_IMAGE_BYTES + 1);
  PNG_SIGNATURE.copy(oversized);
  await assert.rejects(() => offer('image/png', oversized.toString('base64')), /4 MiB/);
  const exact = Buffer.alloc(MAX_IMAGE_BYTES);
  PNG_SIGNATURE.copy(exact);
  const accepted = await offer('image/png', exact.toString('base64'), 'max');
  assert.equal(accepted.info.bytes, MAX_IMAGE_BYTES);
  assert.deepEqual(await store.release({ sessionId: 'max', mediaRef: accepted.mediaRef }), { released: true });

  const controller = new AbortController();
  controller.abort(Error('stop'));
  await assert.rejects(() => store.offerMedia({ sessionId: 's', mime: 'image/png', base64: PNG_B64 }, { signal: controller.signal }), /取消/);
});

test('release 仅删除匹配会话的引用；vision_view 会话隔离且一次性消费', async () => {
  const store = new VisionLiteStore();
  const tool = createVisionViewTool(store);
  const a = await store.offerMedia({ sessionId: 'A', mime: 'image/png', base64: PNG_B64 });
  const b = await store.offerMedia({ sessionId: 'B', mime: 'image/jpeg', base64: JPEG_B64 });

  assert.deepEqual(await store.release({ sessionId: 'B', mediaRef: a.mediaRef }), { released: false });
  assert.deepEqual(await store.release({ sessionId: 'A', mediaRef: 'missing' }), { released: false });
  assert.deepEqual(await store.release({ sessionId: '', mediaRef: a.mediaRef }), { released: false });
  assert.deepEqual(await store.release(null), { released: false });

  await expectViewError(tool.run({ mediaRef: a.mediaRef }, { id: 'B' }), /不属于当前会话/);
  const viewedA = await tool.run({ mediaRef: a.mediaRef }, { id: 'A' });
  assert.equal(viewedA.receipt.mimeType, 'image/png');
  assert.equal(Buffer.compare(Buffer.from(viewedA.content[1].data), PNG_BYTES), 0);
  await expectViewError(tool.run({ mediaRef: a.mediaRef }, { id: 'A' }), /已被查看|不存在/);

  const viewedB = await tool.run({ mediaRef: b.mediaRef }, { id: 'B' });
  assert.equal(viewedB.receipt.mimeType, 'image/jpeg');
  assert.equal(Buffer.compare(Buffer.from(viewedB.content[1].data), JPEG_BYTES), 0);

  const c = await store.offerMedia({ sessionId: 'A', mime: 'image/webp', base64: WEBP_B64 });
  assert.deepEqual(await store.release({ sessionId: 'A', mediaRef: c.mediaRef }), { released: true });
  assert.deepEqual(await store.release({ sessionId: 'A', mediaRef: c.mediaRef }), { released: false });
  await expectViewError(tool.run({ mediaRef: c.mediaRef }, { id: 'A' }), /不存在/);

  const d = await store.offerMedia({ sessionId: 'A', mime: 'image/png', base64: PNG_B64 });
  for (const mediaRef of ['', 'x'.repeat(201), 'https://example.com/a.png', '/tmp/a.png', PNG_B64, 123, null, undefined]) {
    await expectViewError(tool.run({ mediaRef }, { id: 'A' }), /mediaRef 无效|不存在/);
  }
  await expectViewError(tool.run({ mediaRef: d.mediaRef }, {}), /当前会话无效/);
  await expectViewError(tool.run({ mediaRef: d.mediaRef }, { id: '   ' }), /当前会话无效/);
  await expectViewError(tool.run(null, { id: 'A' }), /参数无效/);
  await expectViewError(tool.run({ mediaRef: d.mediaRef }, { id: 'A', signal: AbortSignal.abort(Error('x')) }), /取消/);
  // 取消的调用不消费引用。
  const viewedD = await tool.run({ mediaRef: d.mediaRef }, { id: 'A' });
  assert.equal(viewedD.receipt.state, 'viewed');
});

test('TTL 过期、单会话/全局容量限制与惰性清理', async () => {
  let clock = 0;
  const timed = new VisionLiteStore({ now: () => clock, ttlMs: 60_000 });
  const timedTool = createVisionViewTool(timed);
  const first = await timed.offerMedia({ sessionId: 's', mime: 'image/png', base64: PNG_B64 });
  assert.equal(first.expiresAt, new Date(60_000).toISOString());
  clock = 60_000;
  await expectViewError(timedTool.run({ mediaRef: first.mediaRef }, { id: 's' }), /已过期/);
  assert.deepEqual(await timed.release({ sessionId: 's', mediaRef: first.mediaRef }), { released: false });
  const second = await timed.offerMedia({ sessionId: 's', mime: 'image/png', base64: PNG_B64 });
  assert.equal(second.expiresAt, new Date(120_000).toISOString());
  assert.equal(second.info.mime, 'image/png');

  // 单会话 16 张上限。
  const perSession = new VisionLiteStore();
  const refs = [];
  for (let i = 0; i < MAX_PER_SESSION; i++) {
    refs.push(await perSession.offerMedia({ sessionId: 's1', mime: 'image/png', base64: PNG_B64 }));
  }
  await assert.rejects(() => perSession.offerMedia({ sessionId: 's1', mime: 'image/png', base64: PNG_B64 }), /16 张/);
  const otherSession = await perSession.offerMedia({ sessionId: 's2', mime: 'image/png', base64: PNG_B64 });
  assert.ok(otherSession.mediaRef);
  assert.deepEqual(await perSession.release({ sessionId: 's1', mediaRef: refs[0].mediaRef }), { released: true });
  assert.ok((await perSession.offerMedia({ sessionId: 's1', mime: 'image/png', base64: PNG_B64 })).mediaRef);

  // 全局 64 张上限。
  const globalEntries = new VisionLiteStore();
  for (let i = 0; i < MAX_GLOBAL_ENTRIES; i++) {
    const sessionId = 'g' + Math.floor(i / MAX_PER_SESSION);
    await globalEntries.offerMedia({ sessionId, mime: 'image/png', base64: PNG_B64 });
  }
  await assert.rejects(() => globalEntries.offerMedia({ sessionId: 'g-new', mime: 'image/png', base64: PNG_B64 }), /全局上限（64 张）/);

  // 全局 16 MiB 上限（4 张 4 MiB）。
  const globalBytes = new VisionLiteStore();
  const maxImage = Buffer.alloc(MAX_IMAGE_BYTES);
  PNG_SIGNATURE.copy(maxImage);
  const maxBase64 = maxImage.toString('base64');
  for (let i = 0; i < 4; i++) {
    const offered = await globalBytes.offerMedia({ sessionId: 'b' + i, mime: 'image/png', base64: maxBase64 });
    assert.equal(offered.info.bytes, MAX_IMAGE_BYTES);
  }
  await assert.rejects(() => globalBytes.offerMedia({ sessionId: 'b4', mime: 'image/png', base64: PNG_B64 }), /16 MiB/);

  // 过期引用在下次 offer 时惰性清理并释放容量。
  let smallClock = 0;
  const small = new VisionLiteStore({
    now: () => smallClock, ttlMs: 1000,
    maxPerSession: 2, maxGlobalEntries: 2, maxGlobalBytes: 1024,
  });
  await small.offerMedia({ sessionId: 'x', mime: 'image/png', base64: PNG_B64 });
  await small.offerMedia({ sessionId: 'x', mime: 'image/png', base64: PNG_B64 });
  await assert.rejects(() => small.offerMedia({ sessionId: 'x', mime: 'image/png', base64: PNG_B64 }), /上限/);
  smallClock = 1001;
  const afterExpiry = await small.offerMedia({ sessionId: 'x', mime: 'image/png', base64: PNG_B64 });
  assert.ok(afterExpiry.mediaRef);
});

test('prepare/understand 明确拒绝音视频，dispose 清空引用', async () => {
  const store = new VisionLiteStore();
  await assert.rejects(() => store.prepare({ sessionId: 's', mediaRef: 'vl_x', layout: 'frames' }), { message: UNSUPPORTED_MEDIA_MESSAGE });
  await assert.rejects(() => store.understand({ sessionId: 's', mediaRef: 'vl_x', visual: true, audio: ['speech'] }), { message: UNSUPPORTED_MEDIA_MESSAGE });
  assert.equal(UNSUPPORTED_MEDIA_MESSAGE, '轻量视觉仅支持静态图片，不支持视频抽帧或音频');

  const offered = await store.offerMedia({ sessionId: 's', mime: 'image/png', base64: PNG_B64 });
  store.dispose();
  store.dispose();
  await assert.rejects(() => store.offerMedia({ sessionId: 's', mime: 'image/png', base64: PNG_B64 }), /已停用/);
  assert.deepEqual(await store.release({ sessionId: 's', mediaRef: offered.mediaRef }), { released: false });
  assert.throws(() => store.takeForView('s', offered.mediaRef), /已停用/);
  const tool = createVisionViewTool(store);
  await expectViewError(tool.run({ mediaRef: offered.mediaRef }, { id: 's' }), /已停用/);
});

function bilibiliCtx() {
  const controller = new AbortController();
  const cleanups = [];
  const provided = new Map();
  const optionalListeners = new Map();
  const ordinary = new Map();
  const transient = new Map();
  const multimodal = new Map();
  const register = (map) => (tool) => {
    if (map.has(tool.name)) throw Error('工具重名：' + tool.name);
    map.set(tool.name, tool);
    return () => { if (map.get(tool.name) === tool) map.delete(tool.name); };
  };
  return {
    provided, optionalListeners, ordinary, transient, multimodal,
    ctx: {
      signal: controller.signal,
      apiVersion: '1.0.0',
      logger: { debug() {}, info() {}, warn() {}, error() {}, log() {} },
      config: { read: async () => ({}), save: async () => {} },
      memory: { recordExperience: async () => {} },
      effect(setup) {
        const resource = setup();
        const dispose = typeof resource === 'function' ? resource : () => resource?.dispose?.();
        cleanups.push(dispose);
        return resource;
      },
      provide(name, value) { provided.set(name, value); },
      get(name) {
        if (name === 'surf') return { status: () => ({}), settings: () => ({}), selectAddress: () => null };
        return provided.get(name);
      },
      optional(name, listener) { optionalListeners.set(name, listener); return () => optionalListeners.delete(name); },
      tools: {
        register: register(ordinary),
        registerTransient: register(transient),
        registerMultimodal: register(multimodal),
        list: () => [],
      },
      web: { page() {}, api() {} },
    },
    stop() { controller.abort(Error('bilibili stopped')); for (const dispose of cleanups.splice(0).reverse()) dispose(); },
  };
}

function fakeBinding(service) {
  const controller = new AbortController();
  const cleanups = [];
  return {
    service,
    signal: controller.signal,
    effect(setup) {
      if (controller.signal.aborted) throw controller.signal.reason;
      const resource = setup();
      const dispose = typeof resource === 'function' ? resource : () => resource?.dispose?.();
      cleanups.push(dispose);
      return resource;
    },
    abort() {
      controller.abort(Error('vision provider stopped'));
      for (const dispose of cleanups.splice(0).reverse()) dispose();
    },
  };
}

test('B 站 runtime.status 识别 image-only，且不破坏未声明字段的官方视觉', () => {
  const makeRuntime = () => new BiliRuntime({}, { status: () => ({}), settings: () => ({}), selectAddress: () => null }, {
    signal: new AbortController().signal,
    transient: true,
    config: () => ({
      audioEnabled: false, historySyncEnabled: false, danmakuEnabled: false, autoRefreshEnabled: false,
      shareToQQEnabled: false, interactions: { like: false, favorite: false, follow: false, comment: false, reply: false },
      favoriteFolderId: '', maxMediaBytes: 64 * 1024 * 1024, referenceTtlSeconds: 600,
    }),
    account: () => undefined,
    readLedger: async () => ({}),
    saveLedger: async () => {},
  });

  const runtime = makeRuntime();
  assert.equal(runtime.status().vision, false);
  assert.equal(runtime.status().visionImageOnly, false);

  const full = fakeBinding({ status: () => ({ audiovisualApiVersion: '1.0.0' }) });
  runtime.setVision(full);
  assert.equal(runtime.status().vision, true);
  assert.equal(runtime.status().visionImageOnly, false);

  const imageOnly = fakeBinding({ status: () => ({ imageOnly: true, videoSupported: false, audioSupported: false }) });
  runtime.setVision(imageOnly);
  assert.equal(runtime.status().vision, true);
  assert.equal(runtime.status().visionImageOnly, true);

  const videoUnsupported = fakeBinding({ status: () => ({ videoSupported: false }) });
  runtime.setVision(videoUnsupported);
  assert.equal(runtime.status().visionImageOnly, true);

  const throwing = fakeBinding({ status: () => { throw Error('status failed'); } });
  runtime.setVision(throwing);
  assert.equal(runtime.status().vision, true);
  assert.equal(runtime.status().visionImageOnly, true, '状态异常时按仅图片保守处理');

  runtime.setVision(undefined);
  assert.equal(runtime.status().vision, false);
  assert.equal(runtime.status().visionImageOnly, false);
});

test('B 站 index 对 image-only 视觉不注册 bilibili_watch，非 image-only 保持原行为', async () => {
  const fake = bilibiliCtx();
  await applyBilibili(fake.ctx, { client: { dispose() {} } });
  const listener = fake.optionalListeners.get('vision');
  assert.equal(typeof listener, 'function', 'B 站必须订阅 optional vision');
  assert.equal(fake.multimodal.has('bilibili_watch'), false);
  const bilibili = fake.provided.get('bilibili');
  assert.equal(bilibili.status().vision, false);
  assert.equal(bilibili.status().visionImageOnly, false);

  const imageOnly = fakeBinding({ status: () => ({ imageOnly: true, videoSupported: false, audioSupported: false }) });
  await listener(imageOnly);
  assert.equal(fake.multimodal.has('bilibili_watch'), false, 'image-only 不注册视频观看工具');
  assert.equal(bilibili.status().vision, true);
  assert.equal(bilibili.status().visionImageOnly, true);

  await listener(undefined);
  assert.equal(bilibili.status().vision, false);
  const full = fakeBinding({ status: () => ({ audiovisualApiVersion: '1.0.0' }) });
  await listener(full);
  assert.equal(fake.multimodal.has('bilibili_watch'), true, '非 image-only 保持注册视频观看工具');
  assert.equal(bilibili.status().visionImageOnly, false);
  full.abort();
  assert.equal(fake.multimodal.has('bilibili_watch'), false, 'provider 停止后工具随 binding 清理');
  await listener(undefined);
  fake.stop();
});

test('B 站设置页状态文案区分仅图片视觉与普通视觉', () => {
  assert.ok(settingsPage.includes("s.vision?(s.visionImageOnly?'视觉已连接（仅图片，暂不支持视频）':'视觉已连接'):'视觉未连接，仍可浏览文字'"));
});
