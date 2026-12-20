# 哦鲸鲸 WebToApp · 手机部署说明

这个部署包把 **WhaleLife 主干（最新 main）**、运行所需的 `node_modules`、以及 **自主性（autonomy）插件** 打在了一起，通过 Termux 在本机运行。WebToApp「哦鲸鲸」会自动连接 `http://127.0.0.1:9270`。

## 版本

- WhaleLife：见 `DEPLOY-INFO.json` 中的 `whalelife.version` 与 `whalelife.commit`（当前为 `0.1.27` / `eb4095d`）
- 自主性插件：见 `DEPLOY-INFO.json` 中的 `autonomy.version`（当前为 `0.6.3`）

## 一、准备工作

1. 安装新版 **Termux**（推荐 F-Droid 或 GitHub 版本，不要使用应用商店里过旧的版本）。
2. 在「哦鲸鲸」里打开侧栏 → 「部署说明」，点 **导出部署包**；文件会导出到手机的 `Download/OhWhale/ohwhale-webtoapp-0.1.27.zip`。

## 二、在 Termux 中执行

打开 Termux，逐行执行：

```bash
pkg update -y
pkg install -y nodejs unzip
termux-setup-storage
mkdir -p ~/whalelife
unzip -o ~/storage/downloads/OhWhale/ohwhale-webtoapp-0.1.27.zip -d ~/whalelife
cd ~/whalelife
bash start-ohwhale.sh
```

- `termux-setup-storage` 会弹出存储授权，请点允许。
- 如果提示 Node.js 低于 24，请先执行 `pkg upgrade -y` 再 `pkg install -y nodejs`。
- 首次运行会自动生成 `config/config.json`（端口 9270、关闭自动弹浏览器）；已有的 `config/`、`memory/` 不会被部署包覆盖。

## 三、在「哦鲸鲸」中完成首次设置

1. 保持 Termux 在后台运行，打开「哦鲸鲸」。
2. 首次进入控制台：在「模型服务」添加并配置模型，在「使用配置」选择模型与人格。
3. 回到侧栏：现在会多出「插件页面」分组下的 **自主性** 单独入口，点进去即可配置自动唤醒、概率、睡眠时段与意图。
4. 自主性插件默认关闭；需要时在页面里打开「启用自动唤醒」并保存。

## 四、后台与保活

- 「哦鲸鲸」自带前台服务，启动后会常驻循环播放 **0 音量静音音频**，并持有唤醒锁，用来降低切到后台后被系统回收的概率。
- 通知栏会显示「哦鲸鲸正在运行」；请允许通知、并在系统设置里把哦鲸鲸与 Termux 设为不受电池优化限制、允许后台运行 / 自启动。
- 部分厂商系统（MIUI / HyperOS / ColorOS / OriginOS 等）仍可能清理后台，需要在最近任务里给两个应用加锁并关闭省电限制。

## 五、升级

- 收到新版本部署包后，重新导出并覆盖解压到 `~/whalelife`；`config/`、`memory/`、插件 `data/` 会保留。
- 升级后请在 Termux 里 `Ctrl+C` 停止旧服务，再重新执行 `cd ~/whalelife && bash start-ohwhale.sh`。
