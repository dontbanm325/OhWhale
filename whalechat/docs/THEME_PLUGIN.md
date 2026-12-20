# 哦鲸鲸主题插件指南

哦鲸鲸（Oh Whale）支持由 WhaleLife 插件提供主题皮肤。主题可以覆盖内置的 `--ow-*` 颜色变量，也可以直接覆盖任意选择器（包括控制台页面 `body.ow-console-mode` 下的样式）。

本文档对应：

- 前端加载与选择：`whalechat/assets/qq.js`、`whalechat/assets/qq.css`
- 主题文件约定：插件目录下的 `theme/theme.json` 及同目录资源
- 后端接口：`GET /api/themes`、`GET /api/themes/<pluginId>/<file>`、`POST /api/theme`（以及可选的 `GET /api/theme`）
- 原生桥：`window.OhWhaleNative.setThemeChrome(statusBarColor, coverBackground, coverAccent)`

> 想从头制作一个可交付的主题插件（ZIP、兼容红线、手机验收与动态能力），优先阅读
> [`THEME_CREATOR_GUIDE.md`](THEME_CREATOR_GUIDE.md)（源码包路径
> `whalechat/docs/THEME_CREATOR_GUIDE.md`）。本文档偏接口字段速查。

## 1. 插件目录与 theme.json

任意已安装且处于 `active` 状态的 WhaleLife 插件，都可以在自己的插件目录提供 `theme/` 子目录：

```text
<插件目录>/
  theme/
    theme.json       # 主题声明（必需）
    theme.css        # 样式（可选，默认 theme.css）
    theme.js         # 可选脚本，在主题生效时执行
    preview.png      # 可选预览图
```

主题 id 固定等于插件 id。`theme/theme.json` 示例：

```json
{
  "name": "海夜蓝调",
  "version": "1.0.0",
  "description": "深蓝夜色主题",
  "author": "作者",
  "mode": "dark",
  "css": "theme.css",
  "js": "theme.js",
  "preview": "preview.png",
  "vars": {
    "--ow-ink": "#eaf2ff",
    "--ow-ink-soft": "#b9cdf0",
    "--ow-blue": "#5fa8ff"
  },
  "chrome": {
    "statusBar": "#0F1B33",
    "coverBackground": "#0F1B33",
    "coverAccent": "#5FA8FF"
  }
}
```

字段说明：

| 字段 | 类型 | 必需 | 说明 |
| --- | --- | --- | --- |
| `name` | string | 是 | 主题显示名称 |
| `version` | string | 否 | 主题版本 |
| `description` | string | 否 | 主题简介，显示在主题选择列表 |
| `author` | string | 否 | 作者 |
| `mode` | `"dark"` / `"light"` | 否 | 明暗标记，显示在主题列表的小标中 |
| `css` | string | 否 | `theme/` 下的 CSS 文件名，默认 `theme.css`；文件存在才使用 |
| `js` | string | 否 | `theme/` 下的脚本文件名，可选；主题生效时加载并执行 |
| `preview` | string | 否 | `theme/` 下的预览图文件名，可选 |
| `vars` | object | 否 | 要设置的 CSS 自定义属性，键必须形如 `--ow-*`；在 CSS 之外以内联变量应用 |
| `chrome` | object | 否 | 原生界面颜色：`statusBar`（状态栏）、`coverBackground`（加载封面背景）、`coverAccent`（封面强调色） |

说明：

- `theme/` 下所有文件都受后端安全校验：拒绝 `..`、非法斜杠、符号链接逃逸出插件 `theme/` 目录。
- 没有 `theme/theme.json`、manifest 损坏或插件未启用的插件不会出现在主题列表中，也不会让页面报错。
- `chrome` 颜色只接受 `#RRGGBB` / `#AARRGGBB`；缺省或非法时回落到原生默认值：
  极地白昼 `#EFFAFF` / `#DFF5FC` / `#0C6F8C`，深海夜航 `#04131E` / `#082332` / `#8BE2F8`
  （`qq.js` 会根据 `prefers-color-scheme` 选择）。

## 2. 后端接口约定

### `GET /api/themes`

返回当前可用主题和当前生效主题：

```json
{
  "active": "default",
  "items": [
    { "id": "default", "name": "虎鲸 Orca", "builtin": true, "mode": "light" },
    {
      "id": "my-theme-plugin-id",
      "pluginId": "my-theme-plugin-id",
      "name": "海夜蓝调",
      "version": "1.0.0",
      "description": "深蓝夜色主题",
      "author": "作者",
      "mode": "dark",
      "cssUrl": "/api/themes/my-theme-plugin-id/theme.css",
      "jsUrl": "/api/themes/my-theme-plugin-id/theme.js",
      "previewUrl": "/api/themes/my-theme-plugin-id/preview.png",
      "vars": { "--ow-blue": "#5fa8ff" },
      "chrome": { "statusBar": "#0F1B33", "coverBackground": "#0F1B33", "coverAccent": "#5FA8FF" }
    }
  ]
}
```

- 只扫描运行时中 `status === "active"` 且非 builtin 的插件。
- 保存的 active 插件不存在/已停用时，`active` 返回 `"default"`。
- 损坏的 manifest 会被跳过，不会导致接口报错。
- 旧的内置 `liuli-night` 主题插件已随 v11.51.0 删除；目前默认主题是「虎鲸 Orca」，
  不再自带手动夜琉璃插件。第三方主题仍按同样协议提供 `theme/theme.css`。

### `GET /api/themes/<pluginId>/<relative asset>`

读取已激活主题插件 `theme/` 目录下的文件（CSS、JS、预览图等）。后端按扩展名返回对应 content-type，并拒绝路径穿越和越界符号链接。

### `POST /api/theme`

持久化主题选择：

```json
{ "id": "default" }
```

返回 `{ "ok": true, "active": "default" }`；无效 id 返回 400。保存位置为服务端 `config/theme.json`，所以页面刷新或下次启动仍会生效。

### `GET /api/theme`（可选）

返回 `{ "active": "<id>" }`。

## 3. 前端加载时序

每次主页面加载时，`qq.js` 会：

1. 请求 `GET /api/themes`。
2. 若当前服务端 active 不是 `default`：
   - 读取该主题的 CSS 文本，注入 `<style id="whale-theme-style">`。该 `<style>` 位于基础 `qq.css`（`#whale-qq-style`）之后，因此可以覆盖 `--ow-*` 变量和任意选择器。
   - 把 `theme.json` 的 `vars` 写为 `document.documentElement.style` 上的 CSS 变量。
   - 若存在可选 JS，读取并执行一次（每个页面生命周期内每个主题只执行一次）。
   - 设置 `<html data-ohwhale-theme="<id>">`；有 `mode` 时同时设置 `data-ohwhale-mode="dark|light"`。
   - 调用 `OhWhaleNative.setThemeChrome(statusBar, coverBackground, coverAccent)`。
3. 若当前是 `default`：清空 `#whale-theme-style`，恢复 `data-ohwhale-theme="default"`，并按当前
   `prefers-color-scheme` 调用 `setThemeChrome`（白昼 `#EAFCFF/#E6F4FF/#00658F`；暗色 `#041826/#072233/#8FD3FF`）。
   监听系统配色变化会即时更新默认主题的 `data-ohwhale-mode`、chrome 与主题面板标签。

### pageReady 时序

为了避免先显示默认皮肤再闪成主题，前端的 `pageReady()` 原生调用会等待主题初始化完成，最多等待约 **800ms**：

- 主题应用完成后立即调用 `pageReady()`；
- 主题接口失败、本地异常或超时 800ms 时也会继续调用 `pageReady()`，不会无限阻塞页面。

### 主题选择界面

右侧「我的」抽屉中新增了「主题风格」入口。打开后会列出：

- 虎鲸 Orca（始终存在；默认跟随系统白昼/夜航；另有「虎鲸外观设置」入口）
- `GET /api/themes` 返回的主题（名称、简介、深色/浅色小标，有预览图则显示）
- 通过 `OhWhaleTheme.register()` 注册的运行时主题

点击某项会调用 `OhWhaleTheme.apply(id)`：先 `POST /api/theme` 保存，成功后不刷新页面立即换肤；失败会 toast 提示。没有发现任何主题插件时只显示默认主题，不会报错。

主题面板顶部还有「**添加主题**」按钮：点击后关闭面板并调起系统文件选择器，选择主题插件 ZIP
（根目录含 `plugin.yaml`、`index.ts`、`theme/theme.json`）；安装/更新后刷新或重启本地服务，
再重新打开「主题风格」即可看到新主题。按钮复用 App 的插件安装桥 `pickPluginZip`；普通浏览器
（无原生桥）点击会提示当前环境不支持，不影响已有主题。

## 4. `theme.css` 与 `theme.js`

### theme.css

`theme.css` 在基础 `qq.css` 之后注入，可覆盖任意内容，例如：

```css
html[data-ohwhale-theme="my-theme-plugin-id"] {
  --ow-blue: #5fa8ff;
  --ow-ink: #eaf2ff;
}

/* 也可以直接覆盖控制台页面 */
body.ow-console-mode {
  background: #0f1b33 !important;
  color: #eaf2ff;
}
```

### theme.js

`theme.js` 可选，在主题生效时执行一次，可调用 `window.OhWhaleTheme` 做动态调整：

```js
(function () {
  if (!window.OhWhaleTheme) return;
  // 示例：按时间自动微调强调色
  var hour = new Date().getHours();
  window.OhWhaleTheme.setVar('--ow-blue', hour >= 19 || hour < 6 ? '#4a7dff' : '#3d78f5');
})();
```

注意：

- 服务端主题（插件 `theme.js`）在 v11.50.0 起以**同源外部脚本**
  `<script src="/api/themes/<id>/theme.js">` 加载，适配控制台 CSP（`script-src 'self'`）；
  不要依赖内联脚本、`eval` 或外站脚本。
- 主题 JS 在当前页面内按主题 id 只执行一次；切换主题不会主动卸载旧主题脚本产生的副作用。
- 主题 JS 的异常不会阻断页面加载。
- 运行时注册的主题如果传函数作为 `js`，会在主题生效时调用 `js(theme)`。

## 5. 内置 CSS 变量（`qq.css` 的 `:root`）

基础皮肤为虎鲸 Orca（极地白昼默认值；`prefers-color-scheme: dark` 下自动切深海夜航一套；也支持外观设置的 `data-ow-orca-mode="day"|"night"` 强制模式）。
以下为常用的 `:root` 变量（完整 token 见 `qq.css` 顶部 `:root` 与 dark media 块）：

| 变量 | 默认值 | 用途 |
| --- | --- | --- |
| `--ow-ink` | `#0f3443` | 主文字颜色 |
| `--ow-ink-soft` | `#426372` | 次级文字 |
| `--ow-muted` | `#72909c` | 弱化文字/提示 |
| `--ow-blue` | `#00658f` | 主强调青蓝 |
| `--ow-blue-deep` | `#004e70` | 深强调色 |
| `--ow-blue-light` | `#0b86b8` | 浅强调色 |
| `--ow-cyan` | `#76c7e8` | 青色点缀 |
| `--ow-line` | `rgba(0, 101, 143, 0.16)` | 分割线/描边 |
| `--ow-glass-bg` | `linear-gradient(135deg, rgba(255,255,255,.68), rgba(255,255,255,.38))` | 琉璃磨砂玻璃背景（主题可覆盖） |
| `--ow-wall` | Orca 极地冰海/深海极光多层渐变（可由虎鲸外观设置的壁纸覆盖） | 页面壁纸底（暗色有对应深海夜航版本） |
| `--ow-glass` | `rgba(255, 255, 255, 0.62)` | 玻璃背景 |
| `--ow-glass-strong` | `rgba(255, 255, 255, 0.82)` | 强玻璃背景 |
| `--ow-shadow` | `0 12px 34px rgba(35, 80, 168, 0.14)` | 阴影 |
| `--ow-font` | `"MiSans", "HarmonyOS Sans SC", "PingFang SC", "Noto Sans SC", "Microsoft YaHei", system-ui, -apple-system, sans-serif` | 字体族 |

同时会设置：

- `html[data-ohwhale-theme="<id>"]`：当前主题 id，默认主题为 `default`
- `html[data-ohwhale-mode="dark|light"]`：主题声明的 mode（未声明时移除该属性）
- `#whale-theme-style`：主题 CSS 注入点
- `#whale-theme-js-<id>`：主题 JS 注入点（可选）

## 6. `window.OhWhaleTheme` 接口

页面加载后即可使用：

```js
window.OhWhaleTheme.version; // 1
```

| 方法 | 说明 |
| --- | --- |
| `list()` | 返回当前全部主题对象数组，第一项固定是 `default`，包含服务端主题和运行时注册主题 |
| `active()` | 返回当前生效主题 id |
| `refresh()` | 重新请求 `GET /api/themes` 更新主题列表，返回 Promise |
| `apply(id)` | 切换到主题。服务端主题会先 `POST /api/theme`，成功后立即应用；运行时主题只在本页应用。返回 Promise，失败时 reject |
| `getTheme(id)` | 返回指定主题对象，不存在返回 `null` |
| `register(theme)` | 运行时注册临时主题，返回卸载函数 |
| `unregister(id)` | 卸载运行时主题，返回 boolean |
| `setVar(name, value)` | 设置本地 CSS 变量覆盖（`name` 必须以 `--` 开头）；返回撤消本次覆盖的函数 |
| `clearLocal()` | 清除本页的 `setVar` 变量覆盖和所有运行时注册主题；若当前激活的是运行时主题，会回退到服务端主题或默认主题 |
| `onChange(fn)` | 订阅主题切换，返回取消订阅函数 |

主题切换成功后会派发：

```js
document.addEventListener('ohwhale:themechange', function (event) {
  console.log(event.detail); // 当前主题对象
});
```

也可以直接监听 `window`（事件从 `document` 冒泡到 `window`）。

### 运行时注册主题

运行时主题适合插件或动态主题生成器：

```js
const uninstall = window.OhWhaleTheme.register({
  id: 'live-blue',
  name: '实时蓝调',
  description: '运行时临时主题',
  mode: 'dark',
  css: ':root { --ow-blue: #4a7dff; }',
  vars: { '--ow-ink': '#eaf2ff' },
  js: function (theme) {
    console.log('theme applied:', theme.id);
  }
});

// 出现在主题列表，可直接应用：
window.OhWhaleTheme.apply('live-blue').then(() => {
  console.log('active:', window.OhWhaleTheme.active());
});

// 卸载并移除：
uninstall(); // 或 window.OhWhaleTheme.unregister('live-blue')
```

运行时主题约定：

- `{ id, name, mode?, description?, css?, vars?, js?, preview? }`。
- `css` 可以是 CSS 文本，也可以是同源/绝对 URL；`js` 可以是函数或脚本文本/URL。
- **运行时注册的主题只在当前页面有效，不会保存到服务端**；页面刷新后会重新按 `GET /api/themes` 的 `active` 加载，运行时主题需要插件在页面加载后重新 `register`。
- 对运行时主题调用 `apply(id)` 不会 `POST /api/theme`。
- 运行时主题的 `setVar` 变量覆盖同样只在当前页面有效，不会持久化。

### 本地变量示例

```js
const undo = window.OhWhaleTheme.setVar('--ow-blue', '#ff6b6b');
undo(); // 撤销这一个变量覆盖
window.OhWhaleTheme.clearLocal(); // 清除全部本地覆盖与运行时主题
```

## 7. 安装、启用、停用主题插件

1. 在 WhaleLife 插件目录建立插件包，确保插件根目录包含 `plugin.yaml`、`index.ts` 与 `theme/theme.json`（以及 `theme.css` 等文件）。
2. 在哦鲸鲸 App 右侧「我的」→「安装本地插件」选择该插件 ZIP（原生桥 `pickPluginZip`），或把插件目录放入 `plugins/`；安装后在插件管理里启用（`status = active`）。主题 id 使用插件 id，不需要另外注册。
3. 重新加载聊天页面，或点右上角「我的」→「主题风格」→ 刷新按钮，再选择主题。
4. 停用插件或删除插件后，`GET /api/themes` 会将其从列表移除；若它正是当前 active 主题，服务端将返回默认，前端刷新/下次启动会回落默认虎鲸 Orca（白昼/夜航随系统）。
5. 默认虎鲸 Orca 皮肤始终可用，不会被插件覆盖；旧内置「夜琉璃 Liuli」已移除。

## 8. 注意事项

- 主题只允许修改视觉样式和原生 chrome 颜色，不改变核心会话/消息逻辑。
- `theme.css` 加载失败时，启动阶段会回落到默认主题；手动切换失败时会有 toast 提示。
- 主题 JS 不会随主题切换卸载；如需动态清理，请在脚本里自行监听 `ohwhale:themechange`。
- `setVar`、`register` 和 `clearLocal` 的本地状态均在当前页面生命周期内，刷新页面即失效；服务端 `active` 主题通过 `POST /api/theme` 持久化。


## 7. 虎鲸 Orca 宿主外观接口（v11.51.0+）

- 默认主题为 `default`（虎鲸 Orca / Orca Glass），注入 `assets/qq.css`、`assets/qq.js`，
  并在其后加载 `assets/orca-messages.js`（消息体验增强）与 `assets/orca-appearance.js`（外观设置）。
- 外观设置面板位于「我的」→「主题风格」→「虎鲸外观设置」，只对默认主题生效；它用
  `document.documentElement.style.setProperty()` 写入 `--ow-orca-blur`、`--ow-orca-opacity`、
  `--ow-orca-font`、`--ow-orca-code-font`、`--ow-wall`、`--ow-orca-wallpaper` 及 `--ow-blue` 等主色变量，
  并设置 `html[data-ow-orca-mode="day"|"night"]`（自动时移除该属性）；配置保存于
  `localStorage: ohwhale.orca.appearance.v1`。
- 第三方主题不应假设这些变量/属性一定存在；自己的主题 CSS 必须限定在 `html[data-ohwhale-theme="<id>"]`，
  不要依赖 Orca 外观设置的本地状态。Orca 的第三方插件会出现在主题列表里，添加/切换方式不变。
- 旧的默认琉璃 Liuli 和 `liuli-night` 插件已删除；从旧版升级到 v11.51.0 时，若 `config/theme.json`
  仍指向 `liuli-night`，服务端会回退到默认虎鲸 Orca。
