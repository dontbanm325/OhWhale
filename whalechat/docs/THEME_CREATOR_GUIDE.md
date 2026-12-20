# 哦鲸鲸主题创作与兼容说明书

- 适用对象：为「哦鲸鲸 Oh Whale」Android App 创作主题的其他 DSH / 开发者
- 适用版本：Oh Whale **v11.50.0+**（主题插件接口自 v11.48.0 起；当前内置 WhaleLife 0.1.27）
- 载体：Android 手机 WebView（只针对手机竖屏；**不需要 PC 端适配，也不需要平板适配**）
- 配套文档：`docs/THEME_PLUGIN.md`（接口细节/变量表）、`whalechat/README.md`、`HANDOFF.md`

> 一句话：把主题做成一个普通的 WhaleLife 插件 ZIP，根目录有 `plugin.yaml`、`index.ts` 和
> `theme/theme.json`；样式放 `theme/theme.css`；需要动态行为时再加 `theme/theme.js`。
> 用户升级到 v11.50.0 后，在 App 右侧「我的」→「主题风格」→「添加主题」直接选 ZIP 即可安装。
> **不要直接改 App 的 `qq.js`/`qq.css`/核心源码来做主题**；只交付主题插件资源。

---

## 1. 宿主与注入层怎么工作

1. APK 启动内置 WhaleLife 0.1.27，本地控制台 `http://127.0.0.1:9270/` 提供页面/API；
   `MainActivity` 在页面加载时注入 `assets/qq.css`（`<style id="whale-qq-style">`）和 `assets/qq.js`。
2. App 右侧「我的」抽屉的「主题风格」面板调用 `GET /api/themes` 列出可用主题：
   - 内置 `default`（当前是「虎鲸 Orca / Orca Glass」，极地白昼/深海夜航随系统 `prefers-color-scheme` 自动切换，
     也可在「虎鲸外观设置」中强制白昼/夜航）；
   - 已启用（`active`）且非 builtin 的 WhaleLife 插件，其目录下 `theme/theme.json` 通过校验时，
     以插件 id 作为主题 id 列出（旧的 `liuli-night` 夜琉璃插件已在 v11.51.0 删除）。
3. 用户点某个主题时，App 先 `POST /api/theme {id}` 保存到 `config/theme.json`（`default` 也走同一接口），
   然后前端立即应用：在 `qq.css` 后注入主题 CSS（`<style id="whale-theme-style">`）、应用 `theme.json`
   的 `vars`、设置 `html[data-ohwhale-theme="<id>"]` / `data-ohwhale-mode="light|dark"`、加载可选
   `theme.js`，最后调用原生 `setThemeChrome(statusBar, coverBackground, coverAccent)` 更新状态栏与
   加载封面。
4. 插件停用、卸载或 manifest 损坏时，`/api/themes` 自动移除该主题；如果它是当前 active 主题，
   前端/后端回退到 `default`。主题 CSS 与 JS 不会影响 `config/`、`memory/` 里的模型和聊天数据。

**不要假设能替换 App 的静态 `qq.js`/`qq.css`**；主题层只能提供 `theme/` 下的 CSS/JS 与
`theme.json` 的元数据/chrome。若确实需要宿主增加能力（例如新 API），请单独提需求给 App 维护者，
不要用主题 JS 去 monkey-patch 核心逻辑。

---

## 2. 交付物目录（插件 ZIP 根目录）

```
my-theme/                       ← 建议目录名/插件 id 相同
├── plugin.yaml                 # WhaleLife 插件清单（必需）
├── index.ts                    # 插件入口，导出 apply（必需）
├── package.json                # 推荐；type: module，可无依赖
├── src/
│   └── plugin.ts               # 极简 apply（可选，推荐）
├── README.md                   # 主题说明、色板、截图、许可（建议）
└── theme/
    ├── theme.json              # 主题清单（必需，≤64KB）
    ├── theme.css               # 样式（默认 theme.css；manifest 的 css 可改名）
    ├── theme.js                # 可选；按 manifest.js 加载，同源外部脚本
    ├── preview.png             # 可选；主题卡片缩略图（manifest.preview）
    └── ...                     # 可选资源（CSS 里可用 /api/themes/<id>/<file>）
```

- ZIP 必须是普通 ZIP；**`plugin.yaml`/`index.ts` 在 ZIP 根目录**（不能多包一层文件夹），
  这样 App 的「添加主题 / 安装本地插件」和「安装本地插件」都能识别。
- **不要把 `data/`（用户数据）、API Key、Cookie、聊天记录打进包**；插件安装/卸载会保留本地
  `plugins/<id>/data/`，发行包不要覆盖。
- 保留许可证/第三方声明（若使用他人代码/素材，遵守其许可）。
- 插件 id 必须为 `^[a-z][a-z0-9-]{0,39}$`，也是主题 id；不要在 id 里加 `/`、空格、中文。
- 主题资源总大小建议 < 5MB（图片压缩后作 preview）；`theme.json` 硬限制 64KB。

### 2.1 `plugin.yaml` 模板

```yaml
id: my-theme
name: 我的主题
version: 0.1.0
description: 一句中文简介；仅提供主题资源，不改聊天、不注册工具、无依赖。
apiVersion: "1.0.0"
```

### 2.2 `index.ts` / `package.json` 模板（极简、无依赖）

`index.ts`：

```ts
/*! 我的主题插件：只作为主题资源容器，不注册工具、不改聊天。 */
export { apply } from "./src/plugin.ts";
```

`src/plugin.ts`：

```ts
export async function apply(ctx: any): Promise<void> {
  try {
    ctx?.logger?.info?.("我的主题插件已加载（主题 id: my-theme）");
  } catch {
    // 日志失败不影响主题加载。
  }
}
```

`package.json`：

```json
{
  "name": "whalechat-plugin-my-theme",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "engines": { "node": ">=24" }
}
```

不要用插件 `apply()` 去改聊天请求、注册 context provider 或写模型配置；主题只做视觉/前端行为，
聊天与设置由宿主负责。主题只有在插件 `status === "active"` 时才会被 `/api/themes` 列出。

---

## 3. `theme/theme.json` 规格

```json
{
  "name": "夜航极光",
  "version": "0.1.0",
  "description": "深海夜航玻璃风格（默认虎鲸 Orca 之外的第三方主题示例）",
  "author": "作者名",
  "mode": "dark",
  "css": "theme.css",
  "js": "theme.js",
  "preview": "preview.png",
  "vars": {
    "--ow-blue": "#7ed7ff",
    "--ow-ink": "#eaf7ff"
  },
  "chrome": {
    "statusBar": "#071826",
    "coverBackground": "#0B2233",
    "coverAccent": "#7ED7FF"
  }
}
```

| 字段 | 类型 | 必需 | 说明 |
| --- | --- | --- | --- |
| `name` | string，≤120 | 是 | 主题显示名称；非空 |
| `version` | string | 否 | 主题版本，显示在列表 |
| `description` | string，≤4000 | 否 | 列表里的简介 |
| `author` | string，≤4000 | 否 | 作者 |
| `mode` | `"light"` / `"dark"` | 否 | 声明明暗标签；缺省 `light`。不会自动帮你切 CSS，明暗视觉由你的 CSS 实现 |
| `css` | 相对 `theme/` 路径 | 否 | 默认 `theme.css`；文件不存在则主题不显示 |
| `js` | 相对 `theme/` 路径 | 否 | 可选；文件需存在，否则不设置 `jsUrl`（不会执行缺失脚本） |
| `preview` | 相对 `theme/` 路径 | 否 | 可选；主题卡片预览图 |
| `vars` | object | 否 | 内联到 `document.documentElement.style` 的 CSS 变量；键必须以 `--` 开头（建议 `--ow-*`），值非空字符串 |
| `chrome` | object | 否 | 原生状态栏/加载封面颜色；`statusBar`、`coverBackground`、`coverAccent` 仅接受 `#RRGGBB` / `#AARRGGBB`；非法值回落默认 |

- 路径只能相对 `theme/`，拒绝 `..`、绝对路径、反斜杠、空段、符号链接逃逸；
  资源由 `GET /api/themes/<pluginId>/<asset>` 提供（只服务 active 插件的 `theme/`）。
- `mode` 只是标签/属性；如你的主题只做深色，请把所有颜色写成深色并把 `mode` 设 `dark`。
- **获取当前系统明暗**：CSS 可用 `@media (prefers-color-scheme: dark)`；`theme.js` 可用
  `matchMedia('(prefers-color-scheme: dark)')`。如果要用户手动切换明暗，推荐做成两个主题插件
  （light / dark 各一个 id），或由主题 JS 注入自己的界面并调用 `OhWhaleTheme.setVar()` 动态改色。

---

## 4. 样式约定与兼容红线

### 4.1 推荐写法

- 所有自定义规则**必须**限定在 `html[data-ohwhale-theme="<你的主题id>"]` 下，避免切回其他主题后残留：

```css
html[data-ohwhale-theme="my-theme"] {
  --ow-blue: #7ed7ff;
}
html[data-ohwhale-theme="my-theme"] body.qq-mode .composer {
  /* 你的视觉覆写 */
}
```

- 优先覆盖 CSS 变量；确需覆盖组件时，尽量只改 `background`、`color`、`border-color`、`box-shadow`、
  `border-radius` 等视觉属性，不要改布局/定位/尺寸导致控件被遮挡或不可点。
- 用 `theme.json` 的 `vars` 设置基础色，CSS 只处理材质/组件细节也可以。
- 颜色同时考虑**白昼与夜系统**（或按你自己的 `mode`）；不要只写死一个背景，导致字体不可读。
- 移动端宽度按 **360 / 390 / 412 CSS px** 实测；安全区用 `env(safe-area-inset-*)`；不要加横向滚动。
- 动画遵守 `@media (prefers-reduced-motion: reduce)`；不要用无限动画抢占输入/滚动。
- 不要依赖 PC 端 hover/右键/宽屏布局；只保证手机竖屏体验。

### 4.2 不要触碰的宿主结构

主题层**不要**：

- 移动、删除或隐藏聊天/设置的关键交互控件：发送按钮 `#send`、输入框 `#chat-input`、
  图片 `#image-input`、右侧「我的」头像/抽屉、主题面板、长按菜单项、模型/记忆/插件管理页面；
- 拦截全局点击/长按/滚动/键盘事件、改 `fetch`/`WebSocket`/localStorage 协议、改 `/api/*` 请求体；
- 修改 `qq.js`/`qq.css`/`core/**` 源码或加载外部脚本/字体（无网络字体；主题资源也不能引用外站资源）；
- 使用没有命名空间的全局样式（如 `body { ... }`、`#content { ... }` 未限定主题）——会污染默认主题与
  控制台页面；
- 通过 `!important` 在 `:root`/`html` 上强行覆盖所有变量而不顾 `data-ohwhale-theme`；
- 在 `theme.js` 里移除宿主元素后不恢复（切回默认主题时宿主不会自动重载 DOM；请监听
  `ohwhale:themechange` 清理自己加的 class/属性/节点）。

### 4.3 与默认琉璃皮肤兼容

默认主题已改为「虎鲸 Orca」（极地白昼/深海夜航），旧琉璃/蓝白主题不存在了。第三方主题只在自己的
`html[data-ohwhale-theme="<id>"]` 下工作即可，不要求兼容旧白色/蓝色硬编码值。常用的基础变量
（完整列表见 `qq.css` 的 `:root` 与暗色块）：

- `--ow-ink` / `--ow-ink-soft` / `--ow-muted`：正文/次级/弱化文字
- `--ow-blue` / `--ow-blue-deep` / `--ow-blue-light` / `--ow-cyan` / `--ow-tertiary`：主色/语气色
- `--ow-line` / `--ow-glass` / `--ow-glass-strong` / `--ow-shadow`：分隔/玻璃/阴影
- `--ow-page-bg` / `--ow-wall` / `--ow-drawer-bg` / `--ow-sidebar-bg` / `--ow-topbar-bg`：背景/壁纸/抽屉
- `--ow-glass-bg` / `--ow-card-bg` / `--ow-soft-bg` / `--ow-glass-line` / `--ow-glass-shadow`：琉璃材质 token
- `--ow-bubble-me-from/to/ink`、`--ow-bubble-other-from/to/ink`：自身/对方气泡
- `--ow-send-from/to/ink`、`--ow-chip-on-bg/ink/line`、`--ow-active-bg/line`：输入区/胶囊/选中态
- `--ow-primary-grad`、`--ow-primary-container`、`--ow-on-primary`：按钮渐变/主色容器

### 4.4 可用的稳定 DOM / 主题钩子（可能会增，不要依赖内部细节）

- 根：`html[data-ohwhale-theme="<id>"]`、`html[data-ohwhale-mode="light|dark"]`
- 页面状态：`body.qq-mode`（聊天页）、`body.ow-console-mode`（控制台页）、`body.ow-extension-page`
  （插件设置 iframe 页）
- 输入区：`#chat-form.composer`、`#chat-input`、`#composer-images`、`.composer-footer`、
  `#ow-composer-chips`、`#ow-deepthinking-toggle`、`#ow-websearch-toggle`、`.attach`、`#send`
- 消息：`#messages .message`、`.message.user`、`.message .bubble`、`.chat-answer`、`.mini-avatar`
- 右侧入口：`#ow-chat-me`、`#ow-profile-sheet`、`#ow-theme-panel`、`#ow-theme-list .ow-theme-option`
- 长按菜单：`#ow-sheet`、`#ow-action-grid`、`#ow-forward-panel`
- 扩展页：`.extension-panel`、`.extension-frame`
- 不要在 CSS 中删除/隐藏这些节点；只改它们的视觉。输入区的 `#send` 原有文字仍保留在 DOM 中
  （用于忙碌态判断），不要移除文本节点。

---

## 5. `theme.js` 能力、CSP 与生命周期

### 5.1 加载方式（v11.50.0 起）

- 服务端主题（你的插件）的 `theme.js` 由 App 以 **同源 `<script src="/api/themes/<id>/theme.js">`**
  加载，符合控制台 CSP（`script-src 'self'`）；不要指望内联脚本/`eval`/外站脚本。
- 每个页面生命周期内，**每个主题 id 只执行一次**（切走再切回不会重复执行）；页面刷新后重新执行。
- 只在主题激活后执行；不要在脚本里假设自己一定比 `DOMContentLoaded` 晚/早；用 `window.OhWhaleTheme`
  与 DOM 查询防御性处理。
- 主题 CSS 先应用、随后 JS 执行；脚本抛错不会回退主题，但请自行 `try/catch`。
- 关闭/切换主题时宿主不会卸载你的脚本或自动撤销你注入的节点；请监听 `ohwhale:themechange`：

```js
(function () {
  var themeId = 'my-theme';
  function root() { return document.documentElement; }
  function active() { return root().getAttribute('data-ohwhale-theme') === themeId; }
  function ensure() {
    if (!active()) return;
    // 只做样式/非破坏性的增强；示例：根据系统暗色设置一个变量
    if (window.matchMedia('(prefers-color-scheme: dark)').matches) {
      window.OhWhaleTheme.setVar('--ow-blue', '#7ed7ff');
    }
  }
  function onChange(event) {
    if (event && event.detail && event.detail.id === themeId) ensure();
    else {
      // 清理你自己注入的节点/class/监听器（不要动宿主控件）
    }
  }
  document.addEventListener('ohwhale:themechange', onChange);
  ensure();
})();
```

### 5.2 `window.OhWhaleTheme` 接口

页面加载后即可用（`version === 1`）：

| 方法 | 说明 |
| --- | --- |
| `list()` | 全部主题对象数组（含 `default`、服务端主题、运行时主题） |
| `active()` | 当前生效主题 id |
| `refresh()` | 重新请求 `GET /api/themes`，返回 Promise |
| `apply(id)` | 切换主题（服务端主题会 `POST /api/theme` 后应用；运行时主题仅本页；返回 Promise） |
| `getTheme(id)` | 获取主题对象或 `null` |
| `register(theme)` | 运行时注册临时主题，返回卸载函数；`js` 推荐传 **function**（不要传字符串，CSP 下不可靠） |
| `unregister(id)` | 卸载运行时主题，返回 boolean |
| `setVar(name, value)` | 设置本页 CSS 变量覆盖（`name` 以 `--` 开头），返回撤销函数 |
| `clearLocal()` | 清除本页 `setVar` 覆盖和运行时注册主题；当前若是运行时主题则退回服务端主题 |
| `onChange(fn)` | 订阅主题变化，返回取消函数 |

切换后派发 `document` 上的 `ohwhale:themechange`（冒泡到 `window`），`event.detail` 是当前主题对象。

### 5.3 动态取色/可调材质的可行方式

当前主题接口是「CSS + 可选 JS」，没有宿主内置的壁纸取色/滑块面板。要做动态取色、模糊度/不透明度
可调等高级主题，可在 `theme.js` 中：

1. 让用户自己提供设置界面（可以放在主题 JS 打开的覆盖层/面板里），把选项存 `localStorage`
   （建议 key 用 `ohwhale.theme.<id>.*`）。
2. 用 Canvas 读取用户选取的本地壁纸图片，调用自己的色板算法，把结果通过
   `window.OhWhaleTheme.setVar('--ow-blue', '#...')` 等写入当前页面；CSS 中通过 `var(--ow-*)` 或
   主题自己的 `--<id>-*` 变量消费。
3. 在 `ohwhale:themechange`/`matchMedia` 变化时更新；不要刷新整个页面，不要改宿主 DOM 结构，
   不要上传壁纸/任何数据（图片只在 WebView 本地处理，不离开设备）。
4. 性能：壁纸取色用离屏 canvas + 降采样（例如 64×64）并缓存结果；避免长任务阻塞输入；动画遵守
   `prefers-reduced-motion`。
5. 若要做消息成组/级联动画/Markdown 渲染等视觉增强，优先使用**纯 CSS**作用于现有 DOM；
   如果必须由 JS 调整展示 DOM，只能做**非破坏性、可逆、仅本主题**的增强，并在切换主题时恢复原状。
   不要拦截发送/长按/滚动/图片选择等宿主事件；不要改历史记录/消息数据。高级改动建议先和 App
   维护者确认宿主钩子，而不是在主题里硬改。

---

## 6. 安装、启用与验收

### 6.1 用户安装流程

1. 把主题插件目录打成 ZIP（根目录有 `plugin.yaml`、`index.ts`、`theme/theme.json`）。
2. 打开 Oh Whale App → 右侧「我的」→「主题风格」→「**添加主题**」，选择 ZIP（等价于「我的」→
   「安装本地插件」）；首次安装新插件会重启本地服务/重新加载页面；更新同一 id 会重载插件。
3. 重新打开「主题风格」→ 找到你的主题 → 点击即应用并持久化到 `config/theme.json`。
4. 停用/卸载插件：插件管理停止/卸载后主题自动消失；如果它当前 active，回退默认琉璃。
5. 也可以让维护者把目录放进 `whalechat/plugins/<id>/`（或 `_work/research/deploy-latest/plugins/<id>/`）
   随 APK bundle 内置；内置前需要 `plugin.yaml` + `index.ts` 且目录名等于插件 id。

### 6.2 交付前自测清单（手机竖屏 360/390/412 + 亮/暗）

- [ ] ZIP 根目录结构正确；`GET /api/status` 中 `<id>` 为 active；`GET /api/themes` 包含它。
- [ ] 主题面板能看到名称/描述/模式/预览图（可选）；点击立即切换；刷新/重开 App 后保持。
- [ ] 亮色与暗色系统、切换其他主题再切回：自己的样式只在本主题生效，不污染默认虎鲸 Orca（白昼/夜航）。
- [ ] 聊天页：菜单/头像/长按菜单/转发/TTS/文生图入口/深度思考/智能搜索/+ /发送 按钮全部可点；
      输入框宽度不横向溢出；键盘弹起不遮输入；底部安全区正常。
- [ ] 控制台页面（概览、模型、使用配置、记忆、插件管理）和插件设置 iframe 页均可读、无横向滚动；
      不要把 `body.ow-extension-page` 的布局搞坏。
- [ ] 主题 JS 只在主题激活时执行、异常不阻断页面；切换主题后清理自己的节点/监听；不发送网络请求。
- [ ] 无外部字体/图片/脚本依赖；图片体积控制；`theme.json` ≤64KB、总包合理；没有 `data/`/密钥/用户数据。
- [ ] 旧主题接口兼容：不要求修改宿主即可安装；如需要在 App 壳层增加按钮/功能，先提交说明。

### 6.3 常见失败

| 现象 | 排查 |
| --- | --- |
| 主题列表不显示 | 插件未 active / 目录不在 `plugins/<id>` / `plugin.yaml` 的 id 与目录不一致 / `theme/theme.json` 无效或缺失 `css` 文件 / 清单 >64KB / 符号链接或路径越界（看日志 warn） |
| 点击主题无反应 | `POST /api/theme` 失败（主题不在 items）；JS 抛错只影响脚本，不会阻止 CSS；查看页面控制台/日志 |
| `theme.js` 不生效 | 是否在 `theme.json` 写了 `js` 且文件确实存在；是否依赖内联/eval/外站脚本（被 CSP 拒绝）；建议用单独外部文件，监听 `ohwhale:themechange` |
| 切换后残留样式 | CSS 没有限定 `html[data-ohwhale-theme="<id>"]`；JS 注入的节点/class/监听未在变化时清理 |
| 亮/暗难读 | 检查硬编码颜色在两种系统模式下的对比度，优先用 CSS 变量；为深色模式补规则 |
| 添加主题按钮 | 仅 App 内 WebView 提供原生 ZIP 选择器；普通浏览器打开时提示不支持；桌面端不需要适配 |

---

## 7. 最小完整示例（可直接改 id/name 后打包）

`plugin.yaml`、`index.ts`、`src/plugin.ts`、`package.json` 见 2.1/2.2。`theme/theme.json`：

```json
{
  "name": "我的主题",
  "version": "0.1.0",
  "description": "一个只改视觉的手机主题",
  "author": "你的名字",
  "mode": "light",
  "css": "theme.css",
  "preview": "preview.png",
  "chrome": { "statusBar": "#EAFCFF", "coverBackground": "#E6F4FF", "coverAccent": "#00658F" }
}
```

`theme/theme.css`：

```css
html[data-ohwhale-theme="my-theme"] {
  --ow-blue: #0a7fa8;
  --ow-blue-deep: #075e7e;
  --ow-blue-light: #169ac2;
  --ow-glass-bg: linear-gradient(135deg, rgba(255,255,255,.74), rgba(236,248,255,.46));
  --ow-card-bg: linear-gradient(145deg, rgba(255,255,255,.82), rgba(236,248,255,.6));
  --ow-wall: linear-gradient(165deg, #f2fdff 0%, #dff8ff 38%, #e4edff 70%, #f2e7ff 100%);
}
html[data-ohwhale-theme="my-theme"] body.qq-mode .message.user .bubble {
  background: linear-gradient(135deg, var(--ow-blue-light), var(--ow-blue));
  color: #fff;
}
```

（`preview.png` 可省略；有则主题列表显示缩略图。做深色主题时改 `mode:"dark"` 与深色 chrome / 变量，
（可参考默认 `whalechat/assets/qq.css` 顶部的 `--ow-*` 变量与 `docs/THEME_PLUGIN.md` 的变量表。）

---

## 8. 与 App 维护者的协作边界

- 你交付：主题插件 ZIP（含说明/预览图）+ 自测结果（手机截图/清单）+ 需要宿主配合的地方。
- 维护者负责：集成进 APK/bundle、版本号/更新说明、`docs/THEME_PLUGIN.md` 更新、兼容性回归。
- 需要 App 壳层新增 JS API/核心 hook（如真正的主题设置页、消息分组渲染）时，请先提供需求/预览，
  不要直接改 `qq.js`/`qq.css`/`core/*`；由维护者评审后扩展宿主并更新本说明书。
- 参考文档：`docs/THEME_PLUGIN.md`（字段与接口）、`README.md`（项目/构建/测试）、`HANDOFF.md`（交接）。
