# 哦鲸鲸（Oh Whale）v11.58.0

一个真正「装好就能用」的 Android 一体化 APP：APK 内置 PRoot Ubuntu 24.04 + Node.js 24 +
[WhaleLife](https://github.com/iinukami/whalelife) 主干 `0.1.27`，首次启动自动解开运行环境并启动本地服务，
**不再需要另装 Termux**。页面由 WhaleLife 本机控制台（`http://127.0.0.1:9270/#chat`）提供，
「哦鲸鲸」通过注入的 `assets/qq.js` / `assets/qq.css` 与 `assets/orca-*.js` 接管界面；模型、人格、会话、记忆、插件数据
全部留在本机 WhaleLife 项目目录里，与网页版共用同一套数据。

本版（`versionCode=115800`）：
- **修复多段表达实时分段**：流式阶段不再从 DOM 删除 `[[OW_SEG]]`，改用不可见占位符保护；`done`
  去掉 `data-streaming` 后还原标记并立即拆成多条气泡，**不再需要手动刷新才分**。
- **赞助页文案**：由「请作者喝杯饮料」改为「**给作者的大肥鱼喂点token**」。
- **APP 封面/图标**：用用户提供的新图替换桌面应用图标（自适应/旧式/圆形）、原生 loading cover
  封面和启动/离线页顶部 logo；其余页面的 DeepSeek 鲸鱼标识/头像/主题不变。
- 继续保留 v11.57.0 的首屏路由（未登录→DeepSeek 登录账号界面，已登录→人格选择页）、「我的→赞助作者」
  支付宝/微信收款码，以及此前 v11.54–v11.56 的 TTS/日记/气泡/嵌套插件/6 用途模型入口等全部功能。

此前 v11.57.0 修正启动后的首屏路由并加入赞助作者入口：
**未登录账号（首次启动或无有效登录态）加载完成后优先显示 DeepSeek 账号登录界面；已登录账号加载完成后
进入人格选择页**（不再默认直接进对话页）。「我的」抽屉 DeepSeek 账号下方新增「赞助作者」入口，点击
打开赞助页，展示作者的支付宝、微信收款码（图片作为本地 `/ui/` 静态资源随 App 提供，不联网上传）。
此前 v11.56.0：补齐「使用配置 → 模型服务」的全部模型用途入口：使用配置 6 个模型
字段（对话/嵌入/重排序/图像生成/语音识别/语音合成）各自带「管理 X 模型」按钮，可进入模型服务
对应用途页；模型服务支持 6 种用途的新增/编辑/保存/删除，非对话/嵌入用途采用 OpenAI 兼容
自定义服务并填写连接与模型参数（TTS 参数可填 `voice`），保存时可直接「选为 X 模型」；
此前 v11.55.0：概览页更新卡的「查看更新」改为直接打开
【开摆是核心理念的个人空间-哔哩哔哩】`https://b23.tv/zXGKhqt`；删除「插件管理」页底部的
「社区插件免责声明」整段文字；删除启动加载页底部「首次启动需要解压 Ubuntu + Node 运行环境…
不需要安装 Termux」开屏提示。并保留/复核交接笔记两项必修：`surf 0.1.3 / bilibili 0.2.12`
嵌套内置插件递归升级、插件工具普通 reject 不再杀插件进程。
此前 v11.54.0 的云端**语音合成（TTS）**：在「使用配置 → 更多模型用途 → 语音合成」选择
OpenAI 兼容的 TTS 模型后，长按消息点「转语音」会合成语音并在消息句尾显示可点击的喇叭小气泡；未配置或
合成失败时保留原本 Android 手机引擎朗读；音频只作 WebView 内存缓存，不进记忆库、清除数据即丢失。
启动加载页改为可点击的 B 站个人空间广告（`https://b23.tv/zXGKhqt`），取代原先的进入 App 装饰动画，
加载完成后优先进入对话页；**自动整理日记默认开启**（旧配置一次性迁移，可在上下文设置关闭；达到触发比例
会后台调用模型产生 token 费用）；并按独立审核结论修复加载/流式/完成时气泡重绘与入场动画闪烁。
此前 v11.53.0 的轻量图片视觉 `vision-lite 0.1.0`、聊天页思考过程/人格名字默认隐藏与虎鲸外观开关、
人格删除按钮，v11.52.0 的 **QQ 官方机器人 `qqbot` 0.0.8**，v11.51.0 的虎鲸 Orca 默认主题与消息增强、
B 站子插件入口、深度思考/智能搜索、长按菜单、原生 DeepSeek 账号、记忆库导入导出等全部保留。

## v11.58.0 更新

### 多段表达：完成即分条，不再要求刷新

- 根因：`qq.js` 在流式阶段把 `[[OW_SEG]]` 从文本节点中删掉来隐藏标记；v11.54 气泡修复后，核心
  `done` 改为原地定稿、不再整列重建，导致最终拆分时 DOM 中已经没有标记，只能刷新重新加载历史
  后才拆开。
- 修复：流式阶段把完整分隔标记替换成不可见分隔占位符（保留在 DOM，不显示、不影响文案），仍继续
  隐藏末尾半截前缀；`done`/移除 `data-streaming` 后，在分段逻辑开头把占位符还原为 `[[OW_SEG]]` 再
  走原有拆分、清理、保护 code/列表等流程。流式期间不复制/不拆分节点，最终按原规则拆成多条气泡；
  历史原文仍保存真实标记，刷新后结果一致。
- 复现验证（真实 `qq.js` + 假流式 DOM）：流式阶段 `innerText` 不出现 `[[OW_SEG]]`、占位符保留 2 个；
  `removeAttribute('data-streaming')` 后无需刷新立即拆成 3 条，文本与顺序正确、无标记/占位符残留。

### 赞助页文案与 APP 封面

- 赞助页主标题改为「给作者的大肥鱼喂点token 感谢支持」。
- 新封面图（1007×1007，白底蓝发角色）用于：
  - 桌面应用图标：`mipmap-*` 旧式方形/圆形、`drawable-*` 自适应背景+前景
    （背景纯白，前景角色居中，`mipmap-anydpi-v26` 引用不变）；
  - 原生 loading cover 顶部徽标：由「鲸」字圆徽改为圆角封面图（`drawable-nodpi/ohwhale_cover.jpg`，
    92dp，圆角 26dp）；
  - `Pages.boot` / `Pages.offline` 顶部 logo：嵌入 280px JPEG data URI 显示同一封面图
    （启动/离线页共用 CSS `.logo img`）。
- 其它界面（顶栏/聊天气泡头像、DeepSeek 鲸鱼 logo、深色主题）不改。

## v11.57.0 更新

### 启动首屏：未登录先登录，已登录进人格选择页

- 加载首屏不再无条件进入对话页：`qq.js` 状态默认 `picker`；正常启动（无切换人格标记）加载完成后：
  - 账号状态为**未登录/登录失效**：在人格选择页之上自动打开 **DeepSeek 账号登录界面**
    （「用 DeepSeek 账号一键开始」、登录按钮、已有 API Key 的模型管理入口）；可点返回关闭后用
    手机本地模型/手动 API Key，不会死锁；登录成功后自动关闭登录层并回到人格选择页。
  - 账号状态为**已登录**：直接显示人格选择页，不自动打开账号面板。
  - 切换人格/会话触发的页面内部刷新（`SWITCH_KEY`）仍按原逻辑进入对应对话页。
- 登录 gate 只在应用启动时的 `#chat` 主界面执行一次，且等待账号状态首次返回后才显示，避免已登录
  用户先闪一下登录界面；状态读取失败时仍可返回人格页，不改变原有账号面板手动打开/关闭/查询逻辑。
- 首屏读取账号状态、登录完成后自动关闭、已登录直达 picker 均由临时 Playwright 实测（见验证）。

### 我的 → 赞助作者

- 「我的」侧抽屉的 ACCOUNT 区域下方新增 `SUPPORT` / **赞助作者** 行（心形图标、副标题
  「支付宝 / 微信收款码」）；点击打开全屏赞助页，返回后仍回到「我的」抽屉。
- 赞助页含自愿赞助说明与两张收款码：支付宝（`/ui/sponsor-alipay.jpg`）、微信支付
  （`/ui/sponsor-wechat.webp`），原图保留、无外链/上传/追踪；提示可打开对应 App 扫一扫或截图后识别，
  并提示核对收款人、自愿赞助/不提供付费功能。图片放在 `submodule/whalelife/core/ui/`，
  由本地 `/ui/` 白名单静态路由提供（增加 image/jpeg、image/webp 的 Content-Type）。

### 多段表达

- 本轮未改动多段表达插件/分段渲染逻辑；用户反馈「依然有问题」但尚未说明具体现象（分错/泄漏/
  不拆分/设置无效等），需补充复现步骤或截图后再定位，避免误改。

## v11.56.0 更新

### 使用配置 → 全部模型用途都有管理/新增入口

- `core/ui/views.js`：使用配置 6 个模型字段（`chat`、`embedding`、`rerank`、`image`、`stt`、`tts`）
  的标题右侧新增「管理对话/嵌入/重排序/图像生成/语音识别/语音合成模型」按钮；点击设置
  `app.state.modelFilter` 并导航 `#models`，进入对应模型用途页面。TTS 无可用模型提示更新为按该入口操作。
- `core/ui/models.js`：模型服务页新增“模型用途”选择器（默认对话），支持 6 种用途的列表/计数/空态/
  错误修复/新增/编辑/保存/删除，仍不恢复旧的多用途工具栏。新增时可用「自定义 · OpenAI 兼容」
  （或插件自定义协议）模板；非 chat/embedding 用途在 `openai-compatible` 下可保存并勾选
  「选为 X 模型」，正确写入 `model_bindings[role]`；隐藏聊天/嵌入专属字段与连通探测（当前核心
  probe 仅支持 chat/embedding），保留模型 ID、连接、API Key、普通用途与高级请求参数（TTS 可填
  `{"voice":"..."}`）；OpenAI 兼容的“获取模型列表”保留。
- 使用配置的模型下拉仍然只选择已存在、启用且配置有效的模型；不会被直接用来填写 API Key。
  新增/编辑模型统一在模型服务对应用途页操作，保存后回使用配置下拉选择即可（TTS 保存时勾选
  「选为语音合成模型」或回使用配置选择；未选仍用手机引擎）。

## v11.55.0 更新

### 概览更新卡与插件管理页文字

- 概览「WhaleLife … 可更新」卡片的「查看更新」由本地更新确认按钮改为普通外链
  `<a href="https://b23.tv/zXGKhqt" rel="noopener noreferrer">查看更新</a>`，点击离开本地控制台、
  由 Android WebView 外壳交给系统浏览器打开；仍保留「检查更新」「发行说明/GitHub 正式发行版」与
  后台更新/回滚逻辑，无更新或读取中按原规则隐藏/保留链接。`确认更新并重启` 不再有生产界面入口。
- 「插件管理」页删除整块社区插件免责声明（标题「社区插件免责声明」、两段说明文字及对应
  `.community-plugin-notice` 样式），只保留插件列表、状态、检查更新/管理按钮等。

### 启动加载页开屏提示

- `Pages.boot` 删除加载页底部提示：`首次启动需要解压 Ubuntu + Node 运行环境，请保持 App 在前台并
  耐心等待。所有数据都保存在手机本地，不需要安装 Termux。`；保留品牌、广告卡片、进度条、4 步进度、
  错误日志/重试/重新初始化错误页提示及广告外链。

### 交接笔记两项必修（复核保留）

- `surf 0.1.3` + 子插件 `surf/sub/bilibili 0.2.12`；`AppArchive` 按含 `plugin.yaml` 的目录递归比较
  嵌套插件版本，父版本相同/更高也会独立检查子插件，各级 `data/`、额外文件、回滚与已卸载不复活保持。
- `core/plugin-worker.ts` 普通/临时/多模态工具 Promise reject 只返回工具失败（临时/多模态脱敏），
  不再 `fault/SIGKILL` 整个插件；`uncaughtException`、`unhandledRejection`、超时、进程退出仍隔离。

## v11.54.0 更新

### 云端 TTS 与消息喇叭气泡

- 「使用配置 → 更多模型用途 → 语音合成」选择类型为 `tts`、`openai-compatible` 的模型后，点击长按菜单
  **转语音** → `POST /api/tts/synthesize` → 使用所选模型连接的 `base_url/api_key/model` 调用
  `/audio/speech`（OpenAI 兼容格式：`{model,input,voice,response_format}`；默认 `alloy`，可在模型
  参数 JSON 的 `voice` 填写音色，支持 mp3/wav）。后端校验 1–4096 字符、请求 32KiB、响应 ≤15MiB；
  API Key 不返回前端、不写日志正文/音频；音频只在内存返回、不落盘。
- 合成成功后在该消息 `.bubble` 句尾出现喇叭小按钮（不进入文本/复制/转发/记忆）；点击播放/暂停/继续/重播；
  同一时间只播一个；消息列表重建后按稳定消息键自动补回按钮；切换会话/离开聊天页停止并释放 Blob URL。
- 未配置语音合成模型继续使用 **Android 手机自带 TTS 引擎**（原 `OhWhaleNative.speakText` 行为保留）；
  云端合成失败时 toast 说明并回退手机引擎；语音文件只存 WebView 内存，**不写入记忆库/聊天历史/
  localStorage/IndexedDB**，清除 App 数据或刷新后即不可恢复。手机引擎与云端选择由「是否绑定 tts 模型」决定。

### 启动加载页广告与首屏对话

- `Pages.boot` 加载页与原生 loading cover 移除原来的进入 App 装饰动画（徽标呼吸/浮动、光环扩散、
  卡片入场、进度流光等），广告卡片 `https://b23.tv/zXGKhqt`（「开摆是核心理念的个人空间-哔哩哔哩」）
  在启动页和加载遮罩上可点击，用系统浏览器打开；仍保留进度、步骤、失败重试和重新初始化功能。
- 运行时就绪后仍跳转 `/#chat`；`qq.js` 首屏默认由人格 picker 改为**直接进入对话页面**（人格选择/切换
  入口保留在聊天顶栏与菜单），不再先显示 picker。

### 默认开启自动整理日记

- `contextPolicy` 在没有任何显式选择时默认 `memory_mode="diary"` / `diary_enabled=true`；
  `config.example.json` 默认开启并带 `diary_default_v2` 标记；升级首次启动对旧的默认关闭配置执行一次性
  迁移（保留其他字段）；之后用户在上下文设置关闭不会被重新打开；显式 `full`/legacy 语义不变。
- 记忆上下文设置文案更新为「默认开启，可随时关闭」；只在达到触发比例时后台整理（默认 80% 触发、
  50% 目标、每日 50 万 token 默认额度），会产生模型 token 费用；已有有效日记/历史/记忆数据不改。

### 气泡闪烁 / 加载重绘修复（按审核结论）

- `ConsoleApp`：流式回复创建即分配稳定 `clientKey`，`keyOf` 不再依赖 reasoning 可见性/临时 index；
  done 无论有无 reasoning 都回填 messageId；`syncSession` 用 key 别名把服务端保存行贴回同一身份；
  去掉 `ws.onmessage` 末尾无条件 `renderMessages()`；首 chunk/首 reasoning 原地挂载单气泡；done 原地
  定稿；done 后异步 `syncView` 加序号/页面/会话/chatBusy 校验，加载后若消息等价只刷新上下文/控件，
  不等价（改写/回滚/工具消息/附件变化）才重建纠正；滚动锚定统一由 `app.js` 控制。
- `orca-messages.js`：MutationObserver 回调内同步定入场类，避免 rAF 前画一帧后从 0 淡入的 1→0→1；
  历史/换会话/整列重绘/流式消息一律 `settled` 不重播；克隆节点缺所有权标记时直接 settled；
  `batchIndex` 每轮归零、最多 3 档；无稳定 key 不使用易变文本/序号；移除 Orca 的 scrollTop 写入。
- `qq.js` 分段克隆：为每个分片写稳定派生 `data-detail-key`（`<base>#seg:<index>`）并预置
  `ow-orca-cascade-settled` / `__owOrcaCascadeOwned`，防止 `cloneNode(true)` 重播动画；仍保留
  `[[OW_SEG]]` 查看/分段逻辑，历史原文不改。

### 嵌套插件升级与工具异常隔离（交接笔记两项必修）

- `surf` 插件升到 **0.1.3**、子插件 `surf/sub/bilibili` 升到 **0.2.12**；`AppArchive` 的覆盖升级
  改为按“每个含 `plugin.yaml` 的目录都是独立插件单元”递归比较版本：父/子版本各自判断，父版本
  不变仅子版本更新也能覆盖；任意层级 `data/` 都保留，用户额外文件不删除，本地更高版本不降级，
  已卸载顶层插件（`removed-plugins.json`）不复活。
- `core/plugin-worker.ts`：普通工具 `run()` 的业务 Promise reject 不再触发插件进程 `fault/SIGKILL`，
  而是作为 RPC 失败返回宿主 `{ok:false}`（临时/多模态工具继续脱敏为「临时工具执行异常；原始错误
  未记录，请核对插件回执」）；`uncaughtException`、`unhandledRejection`、心跳/调用超时、同步死循环、
  永不结束 Promise、进程退出仍会切割该插件并隔离故障。`qqbot_send_*` 发送失败/非法 peer 不会再
  杀整个 QQ 插件进程（未改 qqbot 0.0.8 核心行为/版本）。

## v11.53.0 更新

### 轻量图片视觉插件（`vision-lite` 0.1.0）

- 新增内置插件 `whalechat/plugins/vision-lite/`（id `vision-lite`，提供可选服务 `vision` 及多模态工具
  `vision_view`）：只处理静态图片 PNG/JPEG/WebP，不下载、不解码像素、不联网、不落盘。
- B 站插件适配：绑定到轻量视觉时，设置页显示 **「视觉已连接（仅图片，暂不支持视频）」**，并且不注册
  需要视频解码的 `bilibili_watch`（避免提供不可用工具）；`surf_image → vision_view` 可用于网页图片、
  封面等静态图片；`surf` 的状态文案保持「视觉已连接」。
- 限制：单张 ≤4 MiB；引用存内存 10 分钟；单会话最多 16 张、全局最多 64 张/16 MiB；`vision_view` 只能
  由当前会话一次性取图；GIF、视频、音频一律明确拒绝（`prepare`/`understand` 返回不支持）。
- **主模型必须支持图片输入**（`image_url`）；本 App 的 DeepSeek 账号默认模型不保证支持看图，若主模型
  拒绝图片会明确报「当前模型或接口不支持图片输入…」，不会自动切换模型。QQ 入站图片本来走宿主图片输入
  链路，也不依赖这个插件；同理需要主模型支持图片。
- 视频画面/声音仍需完整的 ARM64 视听插件（FFmpeg/ASR），本次不打包、不声称支持。

### 分段式表达渲染修复

- `qq.js` 增加聊天区 DOM 观察器，在核心整页重绘后于微任务内重新挂消息观察器并恢复分段、头像、输入区
  胶囊与发送箭头，不再等 420ms 轮询；保留 420ms 仅作兜底。
- 流式回复（`data-streaming="1"`）不再克隆/拆分节点，只隐藏完整 `[[OW_SEG]]` 及末尾半截前缀；回复结束后
  再拆成多气泡；支持开头/结尾/连续标记、跨节点标记清理与空段过滤，纯标记气泡直接移除，不改历史原文。
- 核心 `done` 后的聊天刷新改用 `syncView({preserveChat:true})` → `refreshChatInPlace()`：只刷新消息、
  上下文和发送控件，不重建 `#messages`/`#chat-form`，消除旧样式闪现与重排抖动。

### 聊天页默认隐藏项与外观开关

- 聊天气泡里的 **思考过程**（`.chat-reasoning`）与 **对话人格名字**（`鲸鲸 · DEEPSEEK` / `你`）默认隐藏；
  `orca-appearance.js` 在外观设置新增「聊天显示」卡片，可分别开启「思考过程」「对话人格名字」，
  即时预览并「应用外观」保存到本机 `localStorage`；默认关闭、旧设置自动按关闭处理，不改聊天历史/模型上下文。

### 人格配置删除按钮

- 人格配置编辑区（非新建）新增「删除人格」危险按钮；只剩一个人格时禁用；删除当前聊天人格需确认并写明
  将自动切换到剩余列表第一个；确认弹窗说明不会删除聊天历史/记忆库。
- 后端新增 `POST /api/persona/delete` 与 `ModelConfig.deletePersona`：校验 `configRevision`（冲突 409）、
  至少保留一个人格、原子更新配置；配置写成功后才尝试删除 `memory/personas/` 目录内的提示词文件
  （外部路径/符号链接逃逸/仍被其他人格引用时保留并记录警告），聊天历史、记忆库、其他文件不删除。

## v11.52.0 更新

### 内置 QQ 官方机器人插件（`qqbot` 0.0.8）

- 安装来源：社区插件 **YlovexLN/whalelife-plugin-qqbot v0.0.8**（官方商店当前已审核收录的最新版，
  `sha256 4b1daf5654055dcbd7a0eeecd6da32f0e305d15b4f1089f354bd9776ba105b7c`，Zero dependency）。
- 入口：聊天页左上角菜单 → 插件页面 → **QQ 官方机器人**（扩展页在 App 内以 368×约691px iframe 打开）；
  也可在插件管理设置中进入。设置页含 AppID、AppSecret（password 类型、不回显）、权限档位、单聊/群聊开关、
  群会话模式、白名单、主动消息/插话/分段参数、状态刷新与「测试连接」。
- 功能：接收 QQ 官方机器人单聊与群内 @ 消息 → 当前人格（大肥鱼）生成回复 → 经 QQ 开放平台发回；
  复用 WhaleLife 的模型、人格、会话与记忆，支持白名单、分段发送、被动回复窗口与逐段投递账本。
- **源码审查结论**：插件只访问 `https://api.bot.qq.com`（由接口返回的 QQ 网关地址建立 WSS），无第三方
  域名/遥测；AppSecret 只写插件 `data/config.json`、页面只显示「已保存」不回显；入站图片只下载
  QQ 官方媒体域名、校验 PNG/JPEG/WebP 魔数与大小（4MiB/16 张）；设置页 HTML 均转义、请求体 256KB 上限；
  自身 128 项单测全部通过（假 fetch/WebSocket，不联网）。不包含本地文件读取/命令执行。
- **已知限制/安全约定**：
  - QQ 开放平台需创建机器人并申请 `GROUP_AND_C2C_EVENT`（群/C2C 消息事件）权限；未获批会以 4013/4014
    断开。被动回复窗口 60 分钟（单聊 4 条、群 5 条；分段每段计一条）；主动消息频控/千条每日上限按平台规则。
  - **本 App 的 WhaleLife 0.1.27 没有审批弹窗**：`permission=ask` 时普通聊天/安全工具正常、`danger=ask`
    工具会被直接拒绝（不会弹确认）；要使用工具/发送图片等需选 `完整`，并务必先填用户或群白名单。
    `qqbot` 默认 `ask`，消息不会自动执行危险工具调用。
  - 联网核对：QQ 插件仓库当天发布了 **0.0.9**（2026-12-19 03:53 UTC），商店清单仍只收录 0.0.8。0.0.9
    仅新增 `qqbot_send_image` 的本地 `path`/`file_data` 上传（≤10MiB）；结合本 App 无审批流，若用户设
    `full` 且白名单为空，存在通过 QQ 消息诱导读取本机文件的滥用风险，因此本版采用已验证的 0.0.8，
    待商店复审/后续加白名单强制或移除本地文件能力后再升级。
  - 用户提供的 `qqbot-kit`（独立 QQ 官方机器人框架/CLI，MIT，基于 `@tencent-connect/qqbot-nodejs`）未打包：
    它是独立进程/框架，不含 WhaleLife 渠道接入，无法直接复用大肥鱼的人格/会话/记忆；后续如需菜单/面板/
    定时任务等高级能力可另行桥接。本插件仍用零依赖、直接集成 `ctx.channels` 的 qqbot 0.0.8。
  - 需要用户自己的 QQ 开放平台 AppID/AppSecret；本机没有真实凭证，未做真实 QQ 收发联调。
  - 本插件仅供 QQ 官方机器人单聊/群内 @，不含频道（guild）、QQ 空间、好友/群成员列表、主动加好友。

## v11.51.0 更新

### 虎鲸 Orca 默认主题（极地白昼 / 深海夜航）

- 默认皮肤整体替换为 **虎鲸 Orca / Orca Glass**：白昼极地冰海（冰白/雾蓝玻璃 + DeepSeek 蓝/冰青），
  深海夜航（`#04131E/#082332` 深底 + 冰青/冰白/极光紫），强化多层磨砂玻璃、高光与折射描边；
  支持 `prefers-color-scheme` 自动明暗，也支持外观设置强制白昼/夜航。
- 应用内品牌鲸鱼、聊天头像、启动页/离线页 logo 改为 **DeepSeek 官方 `FISH_LOGO_PATH`**
  （`viewBox 0 0 23.16 17.04`）；侧栏/空状态等使用统一官方标识。
- 旧的琉璃 Liuli 默认皮肤配色与在主题面板的旧名称已从默认 UI 移除；**旧 `liuli-night`
  （夜琉璃 Liuli）主题插件目录与 bundle 条目已删除**；`/api/themes` 现在默认只列出「虎鲸 Orca」。
- 新增 `assets/orca-messages.js`：连续消息自动成组、共享头像、名字进入气泡（只通过 CSS 伪元素，
  不污染复制文本）、0/70/140ms 级联弹入、剧透黑条 `||...||` 点击揭示、`@鲸鲸`/`@全体成员`/`@用户`
  高亮；尊重 `prefers-reduced-motion`，兼容长按菜单/复制/流式重绘。
- 新增 `assets/orca-appearance.js`：主题面板内新增「虎鲸外观设置」入口；本地选择壁纸取主色并派生
  **Primary / Secondary / Tertiary / Neutral / Neutral Variant 5 行 × 12 阶**色阶；模糊度 0–60px、
  不透明度 0–100%、正文字体/代码字体、白昼/夜航/自动切换；设置保存到
  `localStorage: ohwhale.orca.appearance.v1`，不上传图片/数据；不依赖网络。

### 侧栏插件页与概览布局

- 侧栏「插件页面」中「B 站」子插件入口直接显示在「网上冲浪」下方并缩进（`#plugin:surf%2Fbilibili`）；
  父/子入口分别高亮，置顶仍按父插件排序。B 站入口也可从插件管理卡片进入。
- 概览页改为「WhaleLife 本体」长卡片 →「作者」B 站链接长卡片 → 四宫格统计（2×2）；作者卡与
  WhaleLife 本体同宽同风格，标签只显示「作者」，链接 `https://b23.tv/vh96GpX` 不变。
- 只针对手机竖屏；PC/平板不适配（按用户要求）。

## v11.50.0 更新

### 进入 App 与人格切换动画

- **进入 App**：启动/加载时的原生 loading cover 增加环形扩散、徽标呼吸与上下浮动、标题/副标题
  渐入；隐藏时先至少展示约 0.46 秒再淡出缩放（260ms），页面就绪即可淡出，不阻塞交互过久。
  内置启动页 `Pages.boot` 增加卡片入场、鲸鱼徽标悬浮与光环扩散、背景光球漂移和进度条流光；
  离线页共享相应样式的入场动画；均遵守 `prefers-reduced-motion`。
- **人格切换**：切换人格/历史会话时的全屏遮罩改为约 1 秒过渡：三重光环扩散、头像弹入、卡片
  上浮渐入、文字渐显和 1 秒进度条；遮罩至少完整播放 1000ms，再切到原生 loading cover 并刷新
  （由 `qq.js` 的 `SWITCH_VEIL_MIN_MS`/`reloadAfterSwitchVeil` 控制，覆盖列表点击与历史会话打开）。
- 仅手机竖屏；未做 PC/平板适配（按用户最新确认）。

### 主题风格「添加主题」与主题创作说明书

- 右侧「我的」→「主题风格」面板新增虚线玻璃「**添加主题**」按钮：点击关闭面板并调起系统文件选择器
  安装主题插件 ZIP（根目录 `plugin.yaml` + `index.ts` + `theme/theme.json`），复用原生
  `pickPluginZip`/现有插件安装流程；无原生桥时提示不支持；安装更新/新插件后刷新或重启本地服务，
  再打开主题面板即可看到新主题。提示文案与默认主题描述同步为琉璃。
- 新增 [`docs/THEME_CREATOR_GUIDE.md`](docs/THEME_CREATOR_GUIDE.md)：给其他 DSH 的主题创作与兼容
  说明书，含插件 ZIP 结构、`plugin.yaml`/`index.ts`/`theme.json` 模板、字段与安全限制、CSS 变量与
  稳定 DOM 钩子、主题 JS/CSP/生命周期、运行时 API、手机验收清单、常见失败与维护者协作边界。
  `docs/THEME_PLUGIN.md` 补充「添加主题」、CSP 外部脚本与指南链接；说明书同时复制到下载目录。
- 主题 `theme.js`（服务端插件）改为同源外部 `<script src="/api/themes/<id>/theme.js">` 加载，
  解决控制台 CSP `script-src 'self'` 阻止内联主题脚本的问题；已用拦截测试验证脚本执行且每主题
  每页只执行一次。

### 概览：作者哔哩哔哩链接

- 概览页的统计卡片区第二排加入作者 B 站链接卡片（与「记忆会话」「运行中的扩展插件」同排）：
  文案「我的（作者）· 开摆是核心理念的个人空间-哔哩哔哩」，带 Bilibili 图标与品牌色高亮，
  点击在系统浏览器打开 `https://b23.tv/vh96GpX`（WebView 已有外链跳转处理；桌面/普通浏览器不要求适配）。
  手机 390px 宽度下第二排三卡片等分，无横向溢出；卡片具备完整 `aria-label` 与 `target=_blank rel=noopener`。


## v11.49.0 更新

### 视觉与图标

- **应用图标**换成用户提供的图片（`IMG_20261219_021952.png`）：生成 mdpi～xxxhdpi 圆形/圆角/方形
  启动图标，以及 API 26+ 自适应图标（前景按安全区居中，背景用原图模糊扩边）；`AndroidManifest` 不变。
- **琉璃 Liuli 默认皮肤**（参考 QQNT 琉璃主题）：内联 `qq.css` 改为白昼琉璃 / 夜琉璃两套材质与配色，
  跟随系统 `prefers-color-scheme: dark` 自动切换。只改视觉（颜色、磨砂玻璃、圆角、阴影、壁纸光斑、
  状态栏/封面 chrome 色），不改 DOM/布局/入口/删除既有功能。
  - 默认主题名改为「琉璃 Liuli」（自动明暗）；状态栏/加载封面默认色同步为白昼 `#EAFCFF/#E6F4FF/#00658F`
    与夜琉璃 `#041826/#072233/#8FD3FF`，`MainActivity` 默认值与账号覆盖层配色同步。
  - 新增内置主题插件 **`liuli-night`（夜琉璃 Liuli）**：在右侧「我的」→「主题风格」可手动选择夜琉璃，
    适合系统未向 WebView 传暗色的机型；旧自定义主题插件机制仍可用（见 `docs/THEME_PLUGIN.md`）。
  - 移动端输入区按要求改为大圆角磨砂玻璃 composer：输入独占上行，底部一行左侧「深度思考」「智能搜索」
    胶囊，右侧「+」附件按钮与 **圆形向上箭头发送按钮**（46px；外层输入框宽度/左右边距保持原样；
    发送按钮文字保留在 DOM 供忙碌检测，CSS 隐藏）。设计预览见 `/sdcard/Download/DSH-Go/琉璃主题预览/`。
  - 旧蓝白默认主题被替换；旧主题仍可通过主题插件安装。

### 输入区开关与插件整合

- **深度思考**（`deep-thinking` 0.1.0 薄插件 + 宿主核心 hook + qq.js 面板）：
  - 仅当当前聊天模型是 **DeepSeek 账号（provider id `deepseek-account`）的 V4.1F**
    （`deepseek-flash` / `deepseek-v4.1-flash`，排除 V4-Pro）且插件 active 时可开启；用户自配 API/中转
    即使模型名相同也不支持（按钮置灰不可点，核心二次拒绝）。
  - 每会话开关（`localStorage ohwhale.deepThinking.<sessionId>`，默认关）：开 = 本轮请求临时
    `reasoning_effort=max`，关 = `low`；其它模型/不支持时**不加任何 reasoning_effort**，保留原参数；
    不写回模型配置；同轮工具续轮保持同等级；辅助/摘要/聊天任务不带覆盖。
  - 插件停用/卸载后核心不覆盖、按钮隐藏；宿主 `/ws/chat` 只接受布尔 `deepThinking`。
- **智能搜索 / 联网搜索**（每会话开关，默认开，`ohwhale.webSearch.<sessionId>`）：
  - 有 `surf` 或 `search-engine` active 时显示按钮；关闭时当前轮模型工具列表过滤掉 owner 为
    `surf` / `search-engine` 的工具，执行层再拦一次（工具调用返回 `web_search_disabled`），不中断整轮；
    B 站 `surf/bilibili` 工具与其它工具不受影响；缺省/true 保持旧行为。
- **内置插件（bundle）**：
  - `surf`（网上冲浪 0.1.3）父插件 + `sub/bilibili`（B 站 0.2.12，路由 id `surf/bilibili`）子插件；
  - `search-engine`（搜索引擎 0.4.3，AnySearch 默认源；含设置页与许可证）；
  - `segmented-expression`（分段式表达 0.1.0）：通过 `[[OW_SEG]]` 标记把一条回复在 App 展示层拆成多条
    聊天气泡；`qq.js` 新增幂等渲染器（跳过代码块/表格/列表内标记、保留原消息记录与头像，流式结束再拆）；
  - `deep-thinking`（深度思考 0.1.0，轻量 no-op 插件，仅作启停门控，无设置页/工具/依赖）；
  - `liuli-night`（夜琉璃 Liuli 0.1.0 主题插件，资源 `theme/theme.css` 手动夜琉璃）；
  - 原有 `autonomy`、`minimal-chat` 保留。共 7 个顶层插件（外加 B 站子插件），启动 `/api/status` 均为 active。
- **极简提示词气泡修复**：`qq.js` 不再把 `【哦鲸鲸·极简指令】…` 拼进 WebSocket 用户消息；规则只由
  `minimal-chat` context provider 注入模型上下文；旧记录仍由同步剥离逻辑在展示时隐藏，不再闪现。

### 移动端适配

- 插件设置页 iframe 高度加 `480px / calc(100vh - 230px) / calc(100dvh - 230px)` fallback（分组页 420/235），
  解决老 WebView 不识别 `dvh` 导致 150px 截断；`qq.js` 给插件页 body 加 `ow-extension-page`，在
  iframe load、路由切换、resize、内容变化时重绑 fit。
- `core/ui/styles.css` 在 `<=720px` 对 `body.ow-extension-page` 做一屏 flex：外部不滚、iframe 内滚动，
  保留顶部返回插件管理入口与底部安全区；`core/ui/index.html` viewport 加 `viewport-fit=cover`。
  宽屏桌面浏览器保持原布局。实际 Chromium 390×844 验证：iframe 约 691px 高，无横向溢出。


## v11.48.0 更新

### 长按消息：QQ 风格深色菜单

- 原来的浅色底部 sheet 改为深色浮动菜单（近黑灰圆角、指向消息的小三角，自动放在消息上方/下方并限制在屏幕内）。
- 菜单四项：**复制**、**转发**、**转语音**、**文生图（预留接口）**。
  - 转发：菜单内二级列表选择目标人格（显示头像/名字，另提供「系统分享」）；转发给其他人格会在切换后自动把原文发到该人格的对话，
    当前人格则直接发送；失败/超时清理待转发状态。系统分享走 `OhWhaleNative.shareText`（或 `navigator.share`）。
  - 转语音：调用 Android 系统 TTS（`OhWhaleNative.speakText/stopSpeaking`），长消息自动分句；初始化失败会提示。
    `window.OhWhaleTTS` 仍保留 `endpoint`/`synthesize` 作为未来云端 TTS 的替换点，并新增 `speak/stop`。
  - 文生图：暴露 `window.OhWhale.registerTextToImage(handler)` / `requestTextToImage(text)`，并派发
    `ohwhale:text-to-image` DOM 事件（detail 含消息文本、人格、会话信息）；未注册 handler 时提示接口已预留。
- 遮罩/返回/滚动关闭菜单，保留 520ms 长按、右键触发、键盘焦点循环与无障碍标签。

### 主题插件接口（插件替换整体皮肤）

- 任意已启用 **active** 的 WhaleLife 插件可在插件目录放 `theme/theme.json` + `theme.css`（可选 `theme.js`、`preview.png`），
  例：`{ "name": "海夜蓝调", "mode": "dark", "css": "theme.css", "vars": {...}, "chrome": {...} }`。
- 后端新增 `GET /api/themes`、`GET /api/theme`、`POST /api/theme` 与 `GET /api/themes/<pluginId>/<asset>`：
  只扫描活动插件；拒绝路径穿越/符号链接出界；active 保存到 `config/theme.json`，插件停用/卸载自动回退默认主题。
- 前端启动时先加载主题 CSS（在基础 `qq.css` 之后注入 `#whale-theme-style`）、`vars`、可选主题 JS，设置
  `html[data-ohwhale-theme]`/`data-ohwhale-mode`，并通过 `OhWhaleNative.setThemeChrome(statusBar, coverBackground, coverAccent)`
  同步状态栏与原生加载封面颜色（状态栏图标亮度自动适配）。`pageReady()` 会等主题应用或最多约 800ms 超时，避免默认皮肤闪烁。
- 右侧「我的」抽屉新增「主题风格」选择面板，可即时切换并持久化；无主题插件时仅显示默认蓝白。
- 预留完整 JS 接口 `window.OhWhaleTheme`：`list/active/refresh/apply/getTheme/register/unregister/setVar/clearLocal/onChange`，
  切换后派发 `ohwhale:themechange`。详细格式、CSS 变量与示例见 `docs/THEME_PLUGIN.md`。

### 记忆库导入导出适配（轻量，不改动记忆机制）

- 记忆管理页「备份与恢复」新增「记忆库文件（.whalemem）」卡片：
  - **导出记忆库文件**：`GET /api/memory/archive/export` 生成与 DSH 插件 `dsh-whalelife-memory` 相同结构的
    `.whalemem`（`manifest.json` + `bridge.json`（format `dsh-whalelife-memory/v1`）+ `data/`），额外在
    `bridge.whalechat` 记录当前人格定义/activePersona/可选 webPermission/currentSession；包含完整记忆库文件与
    `personas/` 人格文件，不导模型 API Key。
  - **导入记忆库文件**：`POST /api/memory/archive/import` 接收原始 ZIP。
    * 本端/OhWhale 导出的文件（带 `bridge.whalechat`）走完整恢复：以新备份方式恢复同一人格、会话上下文与记忆库文件
      （逐字节一致），并在失败时回滚人格配置。
    * DSH 插件导出的文件（无 `bridge.whalechat`）走合并：保留当前人格与已有会话，按稳定消息 ID 幂等合并会话并合并
      facts.md，再通过现有记忆管理器恢复。
  - 已验证与本插件 `readMemoryArchive` 兼容；DSH 侧继续使用其「生成记忆文件 / 一键导入 WhaleLife」或 CLI 即可与本端互换。
- Android 新增 `OhWhaleNative.downloadUrl(url, filename, subdir)` 本地回环下载桥：WebView 内点击导出会保存到
  `下载/DSH-Go/`；桌面/普通浏览器自动回退为普通文件下载。导入使用 WebView 已有文件选择器。

## v11.47.0 更新

### 界面清理

- 概览页移除「让鲸鲸拥有适合自己的能力」欢迎卡；「运行中的扩展插件」卡片移除「插件商店」链接。
- 模型服务页移除顶部「使用设置」按钮与整个模型类型标签栏（对话/嵌入/重排序/语音转文字/文字转语音/图像/其他），
  页面只显示「对话」分组；新增模型默认对话类型。
- 使用配置页移除右侧整块「人格配置」（当前聊天人格/编辑人格）与「时间与日期」；“更多模型用途”默认展开。
  （旧的 `activePersona` 保存兼容逻辑保留，当前人格自动沿用原值。）
- 删除「控制台设置」卡片；局域网访问改为概览页独立面板（只保留开关、地址、切换网络、重试）。
- 删除访问密码设置与进入 App 的密码登录页：服务端忽略旧 `config.web.password`，本地 `/api` 与 WebSocket
  不再需要登录 cookie/密码。旧配置文件中残留的 password 在下次保存时被清空。
- 删除插件商店入口与 `#market` 路由/商店抽屉；侧栏「哦鲸鲸」分组（部署说明、DeepSeek 账号、重复插件管理）整体移除，
  部署说明页面不再可达/存在。

### 右侧「我的」菜单与全局头像

- picker 顶部「我的」、聊天页头部「我」头像按钮、控制台顶栏头像均打开**右侧抽屉**（蓝白玻璃样式，仿左侧 WhaleLife 菜单）。
- 抽屉第一排是当前全局头像，点击可导入/更换/恢复头像；沿用原有本机头像存储与全局同步
  （picker、聊天消息、聊天头部、控制台顶栏、抽屉头像全部同步）。
- 抽屉内提供「DeepSeek 账号」入口；DeepSeek 账号不再出现在左侧菜单。
- 原生左侧菜单保留：模型服务、使用配置、人格配置、插件管理等 WhaleLife 入口（其中所需项由本版更新）。

### DeepSeek 账号：核心原生能力

- 原 `plugins/deepseek-account` 已迁入 WhaleLife `core/deepseek-account/`，不再经插件 runtime 加载，
  不出现在 `/api/status.plugins` 或插件管理中。
- 原生接口（免登录 cookie，本地回环）：
  - `GET  /api/deepseek-account/status`
  - `POST /api/deepseek-account/auth/start`
  - `POST /api/deepseek-account/auth/cancel`
  - `POST /api/deepseek-account/refresh`
  - `POST /api/deepseek-account/logout`
- 本地 OpenAI 兼容代理仍监听 `127.0.0.1:9275`（端口可顺延），提供 `/v1/chat/completions`、`/v1/models`；
  模型配置里的 provider id 仍为 `deepseek-account`，接口路径与旧配置兼容。
- 凭据保存在 `config/deepseek-account/account.json`。首次启动自动迁移旧
  `plugins/deepseek-account/data/account.json`（保留 token、deviceId、harness 用户 ID），随后清理旧插件目录；
  旧数据迁移失败时保留旧目录与凭据。
- 保留 v11.46.4 的全部修复：`x-client-platform` / `x-client-version` 客户端身份头、模型能力过滤、
  旧显示名/id 到真实目录 id 的映射、错误日志安全分类。
- 登录成功后进行一次自动更新：工作空间 `bindings.chat` 与当前人格的对话模型设为 DeepSeek V4.1F
  （优先 `deepseek-flash`，否则匹配 V4.1 Flash 变体），随后刷新页面使控制台加载新配置；
  该一次性更新通过登录状态标记触发，之后用户手动改模型不会被模型目录刷新覆盖。

### 极简对话插件与本地卸载

- 新增 bundled 插件 `whalechat/plugins/minimal-chat/`（id `minimal-chat`，v0.1.0，无 npm 依赖）：
  通过 `ctx.sessions.registerContextProvider` 注入极简输出规则；停用/卸载后自动失效。
- 插件管理页中「极简对话」可停用、启用、重载、卸载。聊天页头部极简开关同步改为插件启停开关，
  规则只经插件 context provider 进入模型上下文，不再写进用户消息文本（避免提示词落库并显示在气泡里）；
  插件被卸载后开关隐藏。
- 新增本地插件卸载接口 `POST /api/plugin-remove {"id":"..."}`：停止/禁用插件、删除 `plugins/<id>`，
  并写入 `config/removed-plugins.json` 与 `config/plugins.json` 禁用状态；内置插件（`builtin`）拒绝卸载。
- `AppArchive` 在应用升级合并 bundled 插件时读取 `config/removed-plugins.json`，跳过已卸载插件，
  其他 bundled 插件仍按版本正常更新；用户卸载后不会因覆盖安装 App 又自动装回。

### 状态栏、网页遮挡与切换

- `MainActivity` 用 WindowInsets 为根容器补足顶部安全区（状态栏/刘海，避免重复 padding），
  WebView 与 DeepSeek 登录/充值覆盖层位于状态栏下方；底栏/键盘 `adjustResize` 行为保留。
- 新增原生 loading cover（原生蓝白底+「哦鲸鲸」）：主 WebView 每次主文档加载（进入 App、刷新、切换人格/会话）
  自动显示，直到 `qq.js` 注入并完成模式切换后调用 `OhWhaleNative.pageReady()`；
  15 秒超时兜底，避免脚本异常导致永久遮挡。`qq.js` 在 `location.reload()` 前调用
  `OhWhaleNative.showLoadingCover()`，切换时原有 veil 保留。
- 进入 App 或切换人格/会话时不再闪现原始 WhaleLife 网页 UI。

## 安装与升级

1. 安装 `哦鲸鲸-v11.58.0.apk`（Android 7.0+，仅 arm64-v8a；建议保留 500MB 以上可用空间）。
   与旧版同包名、同签名，可直接覆盖安装。
2. 首次启动解压内置运行环境（约 80 多 MB 压缩包），启动页可点广告链接；加载完成后未登录账号先进入
   DeepSeek 账号登录界面，返回/关闭后可在人格选择页使用手动模型；登录后进入人格选择页。
3. 也可在右侧「我的」→「DeepSeek 账号」中登录（或在首次横幅点「登录 DeepSeek 账号」）：
   在覆盖层中完成 DeepSeek 登录，回调成功后自动配置模型。
4. 已登录旧版 DeepSeek 账号的用户无需重新登录：旧插件 token 会自动迁移到原生账号存储。
5. 已有 API Key：可在「使用配置」每个模型用途标题右侧点「管理 X 模型」（对话/嵌入/重排序/图像生成/
   语音识别/语音合成），进入模型服务对应页面「新增」→ 选「自定义 · OpenAI 兼容」（或自定义协议）→
   填连接名称、API Base URL、API Key、模型 ID，非对话用途在高级请求参数里填所需参数（TTS 可填
   `{"voice":"音色"}`）→ 勾选「选为 X 模型」→ 保存；回「使用配置」下拉选择并保存配置。
   转语音云端 TTS 同理：点「管理语音合成模型」新增并保存，不绑定则继续用手机自带引擎朗读。
6. 主题：默认即「虎鲸 Orca」（极地白昼/深海夜航随系统明暗；旧的琉璃/夜琉璃已移除）。
   右侧「我的」→「主题风格」面板有「虎鲸外观设置」（壁纸动态取色/M3 五行色阶/模糊/不透明度/字体/明暗模式）
   和「添加主题」按钮（安装主题插件 ZIP，根目录含 `plugin.yaml` + `index.ts` + `theme/theme.json`）；
   其他 DSH 创作主题请读 `docs/THEME_CREATOR_GUIDE.md`。
7. 插件：左侧「插件管理」可管理自主性、极简对话、深度思考、网上冲浪（内含 B 站子插件）、搜索引擎、
   分段式表达、QQ 官方机器人、轻量视觉等内置插件；对话页输入区显示「深度思考」「智能搜索」胶囊，
   右侧圆形按钮为发送箭头。B 站/网上冲浪的静态图片视觉由「轻量视觉」提供（B 站页面会标注仅图片）；
   视频抽帧、音频仍不支持。
   打开左侧菜单（顶栏左上角按钮）→「插件页面」可见「网上冲浪」及其下方缩进的「B 站」子插件入口。
   聊天页「思考过程」「对话人格名字」默认隐藏，可在「我的」→「主题风格」→「虎鲸外观设置」→「聊天显示」
   中按需开启。人格配置页编辑已保存人格时可看到「删除人格」按钮。
8. 记忆库：左侧「记忆管理」→「备份与恢复」可导出/导入 `.whalemem`，与 WL 本机网页端、DSH 插件互换。
9. 本版已删除访问密码页与部署说明，无需再输入控制台密码。
10. 概览页在「WhaleLife 本体」下方有整行「作者」哔哩哔哩链接卡片（「开摆是核心理念的个人空间」），
    再往下是 2×2 四宫格统计卡；点击用系统浏览器打开。
11. QQ 官方机器人：左侧菜单 →「插件页面」→「QQ 官方机器人」，填入 QQ 开放平台 AppID/AppSecret
    并保存；`权限` 默认「询问」（本 App 无审批弹窗，需确认的工具会被拒绝，普通聊天仍可用），
    要允许模型调用工具/发送图片需选「完整」**并先填用户/群白名单**，再点「测试连接」。
12. 默认自动整理日记：升级会一次性把旧默认配置切到开启，可在「上下文设置」关闭；开启后达到触发比例会
    在后台调用模型生成日记并消耗 token。启动页/加载遮罩广告仅为外部链接，不抓取 B 站内容、不上传用户数据。

## 数据与目录

- App 私有目录：`filesDir/whalelife/app`（WhaleLife 数据：`config/`、`memory/`、`plugins/` 等）。
- 账号凭据：`config/deepseek-account/account.json`（明文，依赖应用沙箱权限）。
- 已卸载插件列表：`config/removed-plugins.json`。
- 旧账号插件目录 `plugins/deepseek-account/` 在首次启动迁移后清除。
- 升级不会覆盖 `config/config.json`、`config/deepseek-account/`、`memory/`、`runtime/`、`logs/` 与用户插件数据；
  bundled 插件仅在版本严格更新时覆盖代码并保留 `data/`/额外本地文件。

## 构建

依赖：JDK 17+、Android SDK build-tools（29.0.3，含 aapt2/d8/apksigner/zipalign）、Node.js 24、Python 3、zip。
本机可用 `ANDROID_HOME=/root/workspace/android-sdk BUILD_TOOLS_VERSION=29.0.3`。
仓库整理后的布局为 `whalechat/`（Android 工程）、`submodule/`（上游 WhaleLife 基础源与上游插件 submodule，
见 `submodule/README.md`，本地修改见 `patches/`）；上游 DSH 插件参考源在 `submodule/dsh-whalelife-memory/`
（仅用于格式兼容测试，不进入 APK/WhaleLife bundle）。下文命令中的 `/root/workspace` 替换为仓库根目录即可。

```
# 1) 重新组装 app bundle（WhaleLife 基础源 + whalechat/plugins overlay）
cd /root/workspace
python3 whalechat/tools/build-app-bundle.py
# 产物：whalechat/assets/runtime/whalelife-app.zip
# 基础源插件：autonomy 0.6.3、surf 0.1.3（+ sub/bilibili 0.2.12）、search-engine 0.4.3、
#              segmented-expression 0.1.0；overlay：minimal-chat 0.1.0、deep-thinking 0.1.0、qqbot 0.0.8、
#              vision-lite 0.1.0
#              （旧 liuli-night 主题插件已删除）
# 不含 deepseek-account 插件；旧插件数据由核心启动时迁移

# 2) 构建 APK
cd /root/workspace/whalechat
ANDROID_HOME=/root/workspace/android-sdk BUILD_TOOLS_VERSION=29.0.3 bash build-pc.sh
# 产物：dist/哦鲸鲸-v11.58.0.apk
```

- WhaleLife 基础源位于 `submodule/whalelife`（WhaleLife 0.1.27 + 修改后的原生账号、免密码、
  插件卸载与心跳修复、主题接口与新核心 hook）；`build-app-bundle.py` 会 overlay `whalechat/plugins/*`，
  并跳过各插件 `data/` 目录。
- runtime 基线：Node `v24.24.0`，Ubuntu `24.04.3`，WhaleLife `0.1.27`，autonomy `0.6.3`。
- `build-pc.sh` 使用 `tools/pack.mjs` 重打包 APK（加入 `classes.dex` 与 `native-libs/arm64-v8a/*.so`），
  签名沿用 `signing/whalechat.keystore`（alias `whalechat`）。
- 新内置插件较多，bundle 约 10.7MB（含插件）；`surf`/`search-engine` 的服务器需在 Android 真机上
  可访问外网（搜索/网页/B 站接口）；插件停用/卸载遵循原有运行时规则。
- `plugins/qqbot/` 为社区插件 YlovexLN/whalelife-plugin-qqbot 0.0.8 的运行时发行文件（保留 LICENSE/
  LICENSE-ADDITIONAL/NOTICE/THIRD_PARTY_NOTICES/README），未包含 tests/.github；插件源码从官方 Release
  `.wlpkg.gz` 解包并校验 SHA-256。QQ 官方机器人需要手机可出网访问 `api.bot.qq.com`。
- `plugins/vision-lite/` 为本项目自写的轻量图片视觉插件（无第三方依赖、无二进制），提供可选服务
  `vision` 与多模态工具 `vision_view`；不联网、不读写磁盘、不支持视频/GIF/音频。它可与官方 `vision`
  （视听理解）二选一，不要同时启用两个提供方。

## 测试

已执行并通过（2026-12-19，本机构建/桌面环境；未在 Android 真机上点按验证）：

```
# 核心 hook、主题接口、记忆库导入导出、插件/账号与 UI 定向测试
cd /root/workspace/submodule/whalelife
node --test --test-concurrency=2 \
  tests/deep-thinking-web-search.test.ts \
  tests/themes.test.ts tests/memory-archive.test.ts tests/memory-archive-ui.test.ts \
  tests/deepseek-account-native.test.ts tests/plugin-remove.test.ts \
  tests/model-config.test.ts tests/memory-web.test.ts tests/web.test.ts \
  tests/model-ui.test.ts tests/bindings.test.ts tests/console-access-ui.test.ts \
  tests/console.test.ts tests/console-access-runtime.test.ts tests/official-plugin-ui.test.ts

# 注入层与全栈
cd /root/workspace/whalechat
node --check assets/qq.js
node tests/deepseek-account-regression.mjs
node tests/plugin-heartbeat.mjs
node tests/whalelife-e2e.mjs          # 解包最终 app bundle，启动真实 WhaleLife 0.1.27，
                                      # 原生账号登录→模型配置→LLM.chat() → 本地代理 → mock API
                                      # 同时验证无登录页、无密码、无 deepseek-account 插件、minimal-chat 已加载
                                      #（新 bundle 中 deep-thinking/deepseek 账号等插件同时加载）

# AppArchive bundled 插件升级 + 已卸载插件不恢复（桌面 JVM）
cd /root/workspace/whalechat
javac -encoding UTF-8 -source 8 -target 8 -cp android.jar -d /tmp/apparchive-test \
  tests/support/org/json/JSONObject.java tests/support/org/json/JSONArray.java \
  src/com/whalelife/whalechat/AppArchive.java src/com/whalelife/whalechat/ZipExtractor.java \
  tests/AppArchivePluginUpdateTest.java
java -cp /tmp/apparchive-test:android.jar AppArchivePluginUpdateTest
```

- `tests/support/org/json/` 是桌面 JVM 用的最小 JSON 实现（`android.jar` 里的 `org.json` 是运行时 stub，会抛 `Stub!`）。
- `tests/deep-thinking-web-search.test.ts` 覆盖：仅 DeepSeek 账号 V4.1F 的 provider 判定、插件 active
  门控、开=`max`/关=`low`、不支持的模型不加任何 `reasoning_effort`、不写配置、工具续轮保持等级；
  `webSearch:false` 过滤/拦截 `surf`、`search-engine` 工具但保留 B 站等其它工具；WS 字段类型校验。
- 主题测试覆盖：插件发现/激活持久化/停用回退/路径穿越与符号链接拒绝/损坏 manifest 容错。
- v11.51.0 实测（真实 bundle + Playwright/Chromium 390×844，亮/暗双系统模式）：
  - 内置插件（autonomy、surf 与 sub/bilibili、search-engine、segmented-expression、minimal-chat、
    deep-thinking）均 `/api/status` active；`/api/themes` 只列默认「虎鲸 Orca」，旧 `liuli-night`
    插件已从 bundle/源码移除；
  - 侧栏「插件页面」生成「网上冲浪」→「B 站」子入口（缩进/子级圆点，`#plugin:surf%2Fbilibili`），
    父/子激活 key 分离；概览顺序为 WhaleLife 本体 → 作者长卡 → 2×2 统计卡，作者卡宽/高与本体
    长卡相近（390px 下 362px 宽、84 vs 87px 高），无横向溢出；
  - 默认主题为 Orca（`html[data-ohwhale-theme="default"]`），品牌/头像/启动页为 DeepSeek 官方鲸鱼；
    消息增强：连续助手消息第 2 条隐藏头像并标记 group-next，名字 `鲸鲸 · DEEPSEEK`/`你` 由
    `bubble::before` 渲染，`||秘密||` 变剧透黑条可点击揭示，`@鲸鲸`/`@全体成员` 高亮，复制文本
    不包含名字/剧透提示；
  - 主题面板出现「虎鲸外观设置」入口；5×12=60 色块、模糊/不透明度滑块、白昼/夜航/自动模式、
    本地壁纸取色、字体输入、重置/应用与 `localStorage` 恢复均通过自测；内容可滚动、无横向溢出；
  - 启动页、人格切换 1 秒动画、主题 `theme.js` CSP 外部脚本加载测试继续通过。
- UI 定向测试（33 项）覆盖输入区开关/会话持久化/模型判定/分段渲染/扩展页类。
- 记忆库测试使用提供的 DSH 插件 `submodule/dsh-whalelife-memory` 的 `readMemoryArchive` 校验本端导出的
  `.whalemem`；覆盖导出→完整恢复（逐字节、人格、会话、当前会话一致）、DSH 风格合并（幂等、保留人格）、
  损坏/穿越/错误回滚，以及 UI 导出/导入交互。
- UI 定向测试还覆盖：模型页无类型标签/使用设置、使用配置无密码与人格面板、更多模型用途 `<details open>`、
  概览无欢迎卡/控制台设置/商店链接、本地插件卸载按钮与 `POST /api/plugin-remove` 交互。
- v11.50.0 实测（Playwright/Chromium 390×844 + 真实 WhaleLife bundle）：
  - 概览第二排三卡片（记忆会话 / 运行中的扩展插件 / 作者 B 站链接）同排、无横向溢出，链接为
    `https://b23.tv/vh96GpX` 且带完整 `aria-label`；
  - 主题面板显示「添加主题」按钮，点击调用原生 `pickPluginZip` 并打开隐藏安装流程（已用 mock 原生桥
    验证 picked=1、面板收起、提示 toast）；
  - 人格切换遮罩 1 秒动画：实测点击后约 64ms 出现 `ow-switch-veil is-running`（3 环+进度条+头像弹入），
    出现后 1028ms 才发生刷新；`prefers-reduced-motion` 时关闭动画；
  - 主题 `theme.js` CSP 测试：拦截 `/api/themes` 注入测试主题，`<script src="/api/themes/<id>/theme.js">`
    成功执行（`__themeJsRan=1`），切走再切回不重复执行；`data-ohwhale-theme` 与 CSS 变量同步；
  - 启动页 `Pages.boot` 实测包含 `owBootIn`/`owBootFloat`/`owBootRipple`/`owBootOrb`/`owBootSweep`
    动画且无横向溢出。
- 全栈 e2e 输出末行 `whalelife full-stack e2e passed`。
- v11.52.0 QQ 官方机器人实测：
  - 从官方 Release 下载 0.0.8 `.wlpkg.gz`，SHA-256 与商店清单一致；解包逐文件校验清单通过；
    插件自身 `node --test tests/*.test.ts` 128 项全通过（假 fetch/WebSocket）。
  - 真实 bundle 启动后 `/api/status` 显示 `qqbot 0.0.8 active`、`pluginPages` 含
    `/plugins/qqbot/settings`（title「QQ 官方机器人」）；未填凭证时网关状态为错误「尚未填写 AppID」，
    不发网络请求、不崩溃；`/plugins/qqbot/api/status` 与 `/api/test` 正常返回提示。
  - Playwright 390×844 注入最终 qq.js/qq.css/orca 脚本：左侧菜单「插件页面」自动出现「QQ 官方机器人」，
    点击进入 `extension:%2Fplugins%2Fqqbot%2Fsettings`，iframe 368×691、无横向溢出；设置页含 AppID、
    AppSecret(password)、权限/分段/白名单，点「测试连接」提示「请先填写 AppID 与 AppSecret 并保存」，
    「刷新状态」返回「错误 · 收到 0 条 · 已回复 0 条」；无页面脚本错误。
- v11.53.0 实测（真实 bundle + 390×844 Playwright，本机）：
  - `/api/status`：`vision-lite 0.1.0`、`surf/bilibili 0.2.11`、`segmented-expression 0.1.0` 等全部 active；
    插件列表无官方 `vision` 冲突；真实宿主中 `tools.list` 含 `vision_view`、`surf_image`，
    不含 `bilibili_watch`；B 站 `/state` 返回 `vision:true, visionImageOnly:true`，设置页显示
    「视觉已连接（仅图片，暂不支持视频）」。隔离插件 RPC 实测 `vision_view` 返回 text+image+receipt，
    重复/错误会话/过期返回结构化错误文字而不使插件崩溃；`app.tools.call` 单次调用返回原始 PNG。
  - `node --test whalechat/tests/vision-lite.test.mjs`：8 项通过（服务、MIME/大小/文件头、一次性取图、
    会话隔离、TTL/容量、`prepare` 拒绝视频音频、B 站 image-only 适配）。
  - 人格删除：`node --test tests/persona-delete.test.ts` 8 项 + `model-config` 等共 25 项通过；
    Playwright 实机页面点击「第二人格」→ 删除按钮 → 确认弹窗 → 删除成功，列表/提示/服务端配置与
    prompt 文件同步更新；仅剩一个人格时按钮 disabled + 至少保留一个人格提示（后端同样拒绝）。
  - 聊天显示：默认 `.chat-reasoning` computed `display:none`、气泡 `::before` `content:none`；打开
    「我的→主题风格→虎鲸外观设置→聊天显示」两项开关后预览为 `display:block` 与 `"鲸鲸 · DEEPSEEK"`，
    应用后持久化到 `ohwhale.orca.appearance.v1`（`showThinking/showNames:true`），刷新/重注入保持；
    关闭/重置后恢复隐藏。
  - 分段式表达：Node/Playwright（真实 `qq.js` + 核心 DOM 模拟）验证开头/连续/结尾/跨节点/`pre/code`
    保护、流式标记与半截前缀隐藏、结束后拆段、整页 `#content` 重绘后微任务内 rehydrate、重挂观察器、
    发送箭头/胶囊恢复、非聊天页面不被影响；本地 Playwright 回归脚本全部通过；`done` 分支验证
    传 `{preserveChat:true}`，`syncView` 默认调用者仍走 `render()`；核心 chat/UI 回归 44 项通过。
- v11.54.0 实测（真实 bundle + 390×844 Playwright/Chromium + 本机临时 model-config/UI 服务）：
  - TTS 后端：`node --test tests/tts-web.test.ts tests/bindings.test.ts` 14 项通过；覆盖未配置绑定、
    请求/方法/大小限制、mock provider 的 `/audio/speech` model/input/voice/response_format、
    mp3/wav、模型 `parameters.voice`、provider 错误/超时/空音频/非音频/超大响应、不泄露 api_key。
    临时 UI 服务真实走 `POST /api/tts/synthesize`：mock provider 收到
    `{"model":"mock-tts-1","input":"今天天气很不错，适合出门散步。","voice":"nova","response_format":"mp3"}`，
    音频字节经 mock 返回 `Content-Type: audio/wav`；页面 `#ow-action-tts` 合成成功，消息 `.bubble`
    句尾出现 `.ow-tts-bubble`（按钮文本为空、可点、不进入复制/正文），点击触发 `blob:` 音频播放并
    显示 `is-playing` / `aria-label="暂停语音"`；消息重绘后按钮自动补回且 TTS provider 请求数不增加。
  - TTS 失败/未配置回退：拦截云端 502 时 toast「云端语音合成失败…已改用手机引擎」，无坏气泡，
    原生桥 `speakText` 收到原文；未绑定 `bindings.tts` 时直接走原生桥且不请求云端、无喇叭气泡。
  - 修复 TTS 实测发现的 CSP：主页 CSP 补 `media-src 'self' blob:`，否则 WebView/Chromium 拒绝播放
    `blob:` 音频；补后 Playwright 无 CSP 报错。
  - 对话首屏：未设置 `ohwhale.screen` 的全新页面加载后 `body.ow-screen-chat`，不再先进入 picker；
    `store` 中仅原有 `whaleSession` / `ohwhale.screen.v114514`，无 TTS 音频/文本写入
    localStorage、sessionStorage 或记忆库。
  - 日记默认开启：旧 `diary_enabled:false` 无标记配置启动后一次性迁移为 `true` 并写
    `diary_default_v2:true`（保留 root/history/压缩比例/其他配置）；`tests/diary-default-migration.test.ts`
    3 项、日记/UI 相关核心定向测试共 178 项全部通过（含 console/themes/model-bindings/persona/vision；
    `tests/tts-web.test.ts`、`tests/bindings.test.ts`、`tests/ui-rich-render.test.ts` 等）。
  - 气泡/加载重绘：`/tmp/bubble-flicker-app-test.mjs`（首 chunk/reasoning 晚到/done+等价 syncView
    不整列重建、节点存活、服务端改写/error 回滚纠正、异步过期、用户上滑锚定）与
    `/tmp/orca-flicker-test.mjs`（连续 rAF 采样 opacity 无 1→0 回跳、历史/流式/克隆 settled、
    batchIndex 上限与归零）通过；`/tmp/segmented-fix-test.mjs` 全部通过，`node --check` 通过。
  - 启动加载页：重新编译 `Pages.boot("11.54.0")` 实测 HTML 含唯一广告外链
    `https://b23.tv/zXGKhqt` 及「开摆是核心理念的个人空间-哔哩哔哩」文案，无 `owBootIn/Float/Ripple/
    Orb/Sweep` 与任何动画；离线页仍保留必要等待点；`javac` 编译通过完整 `build-pc.sh`（aapt2/d8/签名）。
  - `vision-lite.test.mjs` 8 项继续通过；APK v2/v3 签名校验通过（证书 SHA-256 沿用
    `46545e40325f590c8bd7a41057250fc444adff7c983c889fae77d5b7f8d2681b`）。
  - 嵌套插件升级：`AppArchivePluginUpdateTest` 通过（顶层旧插件升级、`surf 0.1.2 + bilibili 0.2.11`
    旧安装升级到 `0.1.3/0.2.12`、父版本相同仅子版本更新、更深层子插件、本地父/子高版本不降级、
    各级 `data/` 与额外文件保留、`removed-plugins.json` 已卸载不复活）；插件 yaml 版本已进最终 bundle。
  - 工具异常隔离：`tests/qqbot-tool-isolation.test.mjs` 通过（非法 peer 让 `qqbot_send_image` 失败，
    qqbot 仍 active，`qqbot_status`/设置页/`/api/status`/其它工具可用）；`transient-tools` 12/12、
    `plugin-isolation` 的普通/临时/多模态 reject 与未捕获异常/未处理拒绝仍 fatal 用例通过、
    `node --check` 通过；`plugin-isolation` 的 OOM 子用例在本机环境仍会把内存错误时序表现成
    「插件调用超时」而断言失败（既有环境敏感问题，与工具 reject 路径无关），其余用例通过。
- v11.55.0 实测（真实最终 bundle + 390×844 Playwright/Chromium + JVM/Node 定向）：
  - 概览页 mock `/api/host-update` 显示「WhaleLife v0.1.29 可更新」时：`查看更新` 为
    `<a class="btn small primary" href="https://b23.tv/zXGKhqt" rel="noopener noreferrer">`，无
    `target="_blank"`、无 `data-host-action="open"`；点击后浏览器实际导航到
    `https://b23.tv/zXGKhqt`；同一卡片仍显示「发行说明」「检查更新」，无横向溢出、无页面脚本错误。
  - 「插件管理」页实测标题/插件卡仍正常，`community-plugin-notice`、`社区插件免责声明` 及两段正文
    均不再存在，8 张插件卡/无横向溢出。
  - 启动页 `Pages.boot("11.55.0")` HTML：不含「首次启动需要解压」「不需要安装 Termux」
    「所有数据都保存在手机本地」；仍含广告链接、进度/4 步骤、错误重试与「重新初始化…」错误页提示；
    DOM 标签/内联脚本检查通过，离线页保持正常；预览图见 `画面预览-v11.55.0/` 3 张。
  - `host-update-ui`/`console` 等 12 项通过；UI 代理跑相关 96 项通过；复核代理重跑
    `AppArchivePluginUpdateTest`（含其额外临时用例：缺失嵌套子插件解压、abort 回滚普通文件/旧文件）
    通过；`plugin-isolation` 18/19（仅既有 OOM 子用例环境断言失败）、`transient-tools` 12/12、
    `qqbot-tool-isolation` 1/1、`multimodal-tools`+`abort` 15/15 通过。
  - `build-pc.sh` 全流程成功；APK aapt2 `115500/11.55.0`、v2/v3 签名通过；APK 内 bundle 与
    `assets/runtime/whalelife-app.zip` 同 SHA-256；`/api/status` 实测 `surf 0.1.3`、
    `surf/bilibili 0.2.12`、`qqbot 0.0.8`、`vision-lite 0.1.0` 均 active。
- v11.56.0 实测（最终真实 bundle + 390×844 Playwright + 模型/绑定单测）：
  - `node --test tests/model-ui.test.ts tests/tts-web.test.ts tests/bindings.test.ts tests/model-config.test.ts`
    73 项通过；模型 UI 代理另跑 console/console-browser/model-multi/model-presets/model-reasoning-ui/
    cache-diagnostics-ui/cache-usage-ui/model-compatibility-ui/model-capacity 65 项通过。
  - 最终 bundle Playwright：使用配置页 6 个字段均出现「管理对话/嵌入/重排序/图像生成/语音识别/
    语音合成模型」按钮；逐个点击后 `#models` 的模型用途选择器值分别对应 chat/embedding/rerank/
    image/stt/tts，服务连接标题与空态正确，无横向溢出。TTS 新增编辑器实测模板 `custom`/`plugin`，
    含连接名/Base URL/API Key/模型 ID/参数 JSON 字段，不出现聊天 `context_window`、嵌入
    `dimensions` 或 probe 按钮，使用开关文案「选为语音合成模型」。临时源测试保存 TTS 模型后服务端
    `type=tts`、provider 为 `openai-compatible`、`parameters.voice=nova`、`bindings.tts` 指向新模型，
    且使用配置下拉可选并保存；非 chat/embedding 角色 probe 隐藏、模型列表仍可获取。
  - `build-pc.sh` 全流程成功；APK aapt2 `115600/11.56.0`、v2/v3 签名通过、APK 内 bundle 与磁盘一致。
- v11.57.0 实测（Playwright 390×844 + 临时账号状态 mock，源码/最终 bundle）：
  - 已登录账号（mock `signedIn:true`）：加载后 `body.ow-screen-picker`、`#ow-account-screen` 隐藏，
    不会自动打开登录面板；`#ow-my-btn` 打开我的抽屉，ACCOUNT 下方显示 `SUPPORT / 赞助作者 · 支付宝 /
    微信收款码`；点击后 `#ow-sponsor-screen` 显示，两张图片 `/ui/sponsor-alipay.jpg`（1350×2025）与
    `/ui/sponsor-wechat.webp`（1490×2030）加载成功（naturalWidth>0，显示宽 300px），无横向溢出；
    点赞助页返回关闭后回到我的抽屉（profile 仍打开）。
  - 未登录账号（mock `signedIn:false`）：加载后底层是 `ow-screen-picker`，自动显示
    `#ow-account-screen`（DeepSeek 账号未登录界面，含「登录 DeepSeek 账号」「已有 API Key？模型管理」
    和返回按钮）；模拟账号变为已登录后轮询自动关闭登录层并停在人格选择页（`ow-screen-picker`）。
  - 图片由本地 `/ui/` 路由提供（新增 jpeg/webp content-type 与白名单）；未引入任何外链或上传。
  - 多段表达插件/渲染本轮未改：用户反馈「依然有问题」但未给复现现象，仍需补充后定位
    （v11.58.0 已按用户后续截图修复流式完成需刷新才分条的问题）。
- v11.58.0 实测（最终真实 bundle + 390×844 Playwright + 假流式 DOM）：
  - 流式：`.message[data-streaming="1"]` 中含 `[[OW_SEG]]` 时，`innerText` 不出现标记，DOM 中保留
    不可见分隔占位符；移除 `data-streaming` 后无需刷新立刻拆成 3 个 `.ow-segment` 气泡，顺序与文本
    正确，标记和占位符无残留。
  - 回归：旧分段最终拆分、气泡稳定性（`bubble-flicker-app-test`）、Orca 闪烁（`orca-flicker-test`）
    通过；旧临时测试对「流式 textContent 完全无占位符」的旧断言改为新保护行为。
  - 登录/赞助回归：已登录直达 picker、未登录自动登录层→登录成功回 picker；赞助页显示新标题
    「给作者的大肥鱼喂点token / 感谢支持」，两张二维码图片加载正常，无横向溢出。
  - 新封面：`Pages.boot("11.58.0")` / `Pages.offline("11.58.0")` 各含 1 张本地 data URI 封面图
    （280×280，合法 JPEG），启动页 Playwright 截图确认新图作为顶部圆角 logo 显示；APK 内含更新后的
    `mipmap-*/ic_launcher*.png`、`drawable-*/ic_launcher_background/foreground.png` 和
    `drawable-nodpi/ohwhale_cover.jpg`。
  - `build-pc.sh` 全流程成功；APK aapt2 `115800/11.58.0`、v2/v3 签名通过，APK 内 bundle 与磁盘一致。

## 已知限制与未验证项

- **真机点按未验证**：状态栏/刘海 insets 的实际效果、原生 cover 与 `pageReady()` 时序、右侧抽屉滑动手势、
  文件选择器/头像导入、DeepSeek 登录/充值覆盖层自动关闭、系统 TTS 实际发声、系统分享、原生下载到 Downloads、
  长按菜单定位、主题面板与记忆库导入导出真实交互、应用新图标在桌面/各厂商圆形遮罩、输入区键盘弹起时的
  新 composer 布局（深度思考/智能搜索/+/发送箭头）、新旧插件设置页高度，均需在 Android 真机上确认一次。
- **进入 App 的原生 loading cover / 启动页**已改为静态加载+点击广告；广告外链只在源码/编译和
  HTML 层验证，**未在 Android 真机 WebView 点击确认**是否交给系统浏览器、B 站 App/网页能否打开，
  也未做 b23 链接联网校验；封面与启动页的最终排版需真机看一眼。人格切换 1 秒遮罩动画仍保留，需真机确认。
- **云端 TTS 未用真实语音生成 API/真实音色或 Android WebView 播放测试**：已用本地 mock
  OpenAI 兼容 provider 验证请求/返回/气泡/点击播放状态（Playwright 真实媒体元素、缓存重绘、
  原生回退、未配置走手机引擎）；真实云端音色、网络延迟、长文本、CSP 在 WebView 的兼容与手机
  蓝牙/音量键/锁屏行为需用户配置后真机确认。模型不绑定 `tts` 时仍走手机自带 TTS；输出音频仅内存
  缓存，刷新/清数据即不可恢复。
- **默认开启自动整理日记**：升级会改写一次 `config/config.json`（放行本版迁移，写前检测并发修改，
  trial 不写盘）；用户升级前若手动关过且无标记，也会按旧默认迁移为开启一次，之后主动关闭不再被
  重新打开。达到触发比例后后台会自动调用模型生成日记并消耗 token；真实模型/额度选择流程需用户
  按自己的账号确认。旧日记/原始历史与记忆数据不改。
- **嵌套插件覆盖升级/工具异常修复**：未做真机覆盖安装；已用 JVM 测试模拟旧 `surf 0.1.2 + bilibili
  0.2.11` 目录升级、子插件单独升级、高版本不降级及各级 `data/` 保留；工具 reject 用隔离 worker
  与真实 qqbot 单测验证，未做真机 QQ 发送失败联调。
- **v11.55 界面调整副作用**：概览「查看更新」已改为外部 B 站链接，不再作为本地 WhaleLife
  一键确认更新/重启的界面入口；「检查更新」、发行说明链接及后台 update/rollback API 仍保留并通过测试。
  未在真机 WebView 点击验证系统浏览器打开/B 站 App 唤起（桌面 Chromium 已确认锚点 href 与导航地址）。
  随 APK 附带的 Termux 导出包素材 `assets/deploy/ohwhale-webtoapp-0.1.27.zip` 仍是旧构建，不参与
  App 本体内核运行；本次未重新生成。
- **v11.56 模型用途入口**：非 chat/embedding 用途目前只保存 OpenAI 兼容连接/参数并在使用配置选择，
  核心 probe 连通测试仍只支持 chat/embedding（对应按钮隐藏）；各用途具体执行仍由对应插件/核心
  TTS 路由实现。模型用途选择在整页刷新后回到默认 chat（从使用配置入口点击进入会保留对应用途）。
- **v11.57 启动路由与赞助页**：未真机验证账号登录覆盖层/登录成功后由轮询自动收起的真实时序；
  「赞助作者」图片为本地收款码，未做二维码可扫性自动验证（原图直接展示），未在真机检查长截图/返回；
  多段表达具体问题未确定，待用户补充「哪一步、希望怎样、实际截图/原文」（v11.58.0 按后续截图修复
  流式完成需刷新才分条，但未在真实 Android WebView 的模型流式回复中真机验证）。
- **v11.58 多段表达实时分段与封面**：用假流式 DOM 验证了流式占位→去掉 `data-streaming` 立即拆分，
  未做真实 DeepSeek/QQ 流式回复的真机复测；流式期间不可见占位符 U+2063 仍在 `textContent` 中
  （视觉不可见、完成后清除），未验证流式期间复制文本的细节。新封面图用于桌面图标/原生 loading
  cover/启动页与离线页顶部 logo，桌面各厂商图标遮罩、原生 loading cover 真机显示效果未实测。
- 虎鲸 Orca 的外观取色/壁纸/模糊/字体与消息增强目前只在桌面 Chromium 验证，**未在 Android 真机
  WebView 上点按**；canvas 取色、壁纸压缩持久化（超 1MB 仅本次生效）、自定义字体（系统无该字体时
  回退）、剧透长按拦截、长消息级联性能需真机确认。
- 旧琉璃/夜琉璃已从默认 UI、源码及 bundle 中删除；`/sdcard/Download/DSH-Go/` 里此前版本的
  APK/源码/预览仍保留作为历史文件，若需彻底清理旧交付包可另行删除。
- 深度思考真实请求只在本机核心单测/模拟 LLM 中验证；真实 DeepSeek 账号 V4.1F 的 `max` 实际返回、
  以及 `surf`/B 站/搜索引擎插件在手机网络下的搜索/风控/登录态，需用户真机实测；搜索引擎默认 AnySearch，
  不保证外部服务永久可用；B 站匿名访问可能被平台风控。
- Orca 默认跟随 `prefers-color-scheme` 自动明暗；若 WebView 不上报系统暗色，可在「虎鲸外观设置」→
  白昼/夜航手动切换。第三方主题插件若只覆盖旧 `--ow-*` 变量，不保证覆盖 Orca 的玻璃/壁纸 token，
  需按 `docs/THEME_CREATOR_GUIDE.md` 调整。
- 插件网络请求/登录会改变用户数据目录中的插件 `data/`；升级/卸载不会打包 `data/`，安装前请按插件说明使用。
- 首次安装/升级仍受设备 ROM 的后台限制影响；极低端机型的解压时间较长。
- 密码与登录页已删除，控制台在本地回环上不再需要认证；若把控制台暴露到局域网/公网，请自行在网络层保护。
- DeepSeek 账号仍为单账号、无 refresh token，仅代理 chat/completions 与 models；
  真实账号的完整登录→推理链路本轮用严格 mock Platform/API 验证，未用真实凭据重跑。
- 插件商店 UI 入口已删除；后台保留的旧商店/官方插件安装模块为不可达代码，不影响本版功能。
- QQ 官方机器人插件未用真实 AppID/AppSecret 做真实 QQ 收发联调（待用户在 App 设置页填写后实测）；
  QQ 开放平台对群/C2C 事件的权限审批、沙箱/上线状态由用户的机器人账号决定。
- 轻量视觉仅支持静态图片（PNG/JPEG/WebP）：B 站视频画面/声音、GIF、屏幕采集、本地 Ollama/ASR 均未实现；
  要使用 B 站 `bilibili_watch` 需改为官方视听插件（当前官方发行仅 Windows x64，本 App 未打包）。
  `vision_view` 实际能否识别图片取决于主模型是否支持图片输入（DeepSeek 默认模型未验证/不保证），
  本 App 的 QQ 入站图片同样受此限制；未用真实视觉模型或真实 B 站/网页图片联网测试。

## 目录速览

```
whalechat/
  AndroidManifest.xml, build-pc.sh, build.sh, build-windows.ps1, README.md
  src/com/whalelife/whalechat/   MainActivity / RuntimeManager / TarExtractor / ZipExtractor /
                                 AppArchive / PluginInstaller / Pages / KeepAliveService
  assets/qq.js, qq.css           注入的哦鲸鲸界面（虎鲸 Orca 默认皮肤）
  assets/orca-messages.js        虎鲸消息成组/名字/级联/剧透/@ 高亮增强
  assets/orca-appearance.js      虎鲸外观设置（壁纸取色/M3 色阶/模糊/字体/模式）
  assets/runtime/                rootfs.tar.gz、whalelife-app.zip
  plugins/minimal-chat/          极简对话插件（0.1.0）
  plugins/deep-thinking/         深度思考薄插件（0.1.0，仅作开关门控）
  plugins/qqbot/                 QQ 官方机器人插件（0.0.8，社区 YlovexLN，Bot API v2）
  plugins/vision-lite/           轻量图片视觉插件（0.1.0，自写；vision 服务 + vision_view，仅静态图）
  native-libs/arm64-v8a/         PRoot 与依赖
  tools/                         pack.mjs / build-runtime.py / build-app-bundle.py
  tests/                         回归/全栈 e2e/AppArchive Java 测试
  docs/THEME_PLUGIN.md           主题插件格式与 OhWhaleTheme 接口说明
  docs/THEME_CREATOR_GUIDE.md    给其他 DSH 的主题创作/兼容/验收说明书
  signing/whalechat.keystore     与旧版相同签名
submodule/whalelife/    WhaleLife 0.1.27 基础源（含原生 DeepSeek 账号、核心 hook、
                                 plugins/autonomy、plugins/surf（+sub/bilibili）、
                                 plugins/search-engine、plugins/segmented-expression）
```

许可：WhaleLife 为 AGPL-3.0-only（含附加条款）；QQ 官方机器人插件为 AGPL-3.0-only（YlovexLN，含附加条款）；
自主性插件、极简对话插件、深度思考、虎鲸主题、
网上冲浪/B 站、搜索引擎、分段式表达与 DeepSeek 账号相关代码见各目录的 LICENSE/README 与文件头。
哦鲸鲸自有代码（`whalechat/` 下的 Android 壳、注入层、自有插件、构建脚本与文档）采用 AGPL-3.0-only，
见仓库根目录 `LICENSE` 与 `NOTICE.md`。
