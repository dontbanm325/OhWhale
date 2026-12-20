#!/data/data/com.termux/files/usr/bin/bash
# 哦鲸鲸 WebToApp · WhaleLife 本机启动脚本（Termux）
set -e
cd "$(dirname "$0")"

if ! command -v node >/dev/null 2>&1; then
  echo "[哦鲸鲸] 未找到 Node.js，请先执行：pkg install -y nodejs unzip"
  exit 1
fi

NODE_MAJOR="$(node -e "process.stdout.write(process.versions.node.split('.')[0])" 2>/dev/null || echo 0)"
if [ "${NODE_MAJOR:-0}" -lt 24 ]; then
  echo "[哦鲸鲸] 当前 Node.js $(node -v) 低于 24。请执行：pkg update && pkg upgrade -y && pkg install -y nodejs"
  exit 1
fi

if [ ! -f config/config.json ]; then
  mkdir -p config
  node -e "const fs=require('fs');const c=JSON.parse(fs.readFileSync('config.example.json','utf8'));c.web=c.web||{};c.web.open_browser_on_start=false;fs.writeFileSync('config/config.json',JSON.stringify(c,null,2));"
  echo "[哦鲸鲸] 已生成首次配置 config/config.json（端口 9270）"
fi

if [ ! -d node_modules/ws ] || [ ! -d node_modules/@cordisjs/core ]; then
  echo "[哦鲸鲸] 依赖目录不完整，请重新导出并解压部署包。"
  exit 1
fi

if [ ! -f plugins/autonomy/index.ts ]; then
  echo "[哦鲸鲸] 未找到 plugins/autonomy，请重新导出并解压部署包。"
  exit 1
fi

echo "[哦鲸鲸] 正在启动 WhaleLife（http://127.0.0.1:9270）…"
echo "[哦鲸鲸] 自主性插件已随包安装，默认关闭；服务启动后在侧栏「自主性」中开启。"
echo "[哦鲸鲸] 按 Ctrl+C 停止服务。"
exec node core/index.ts
