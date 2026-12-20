#!/usr/bin/env bash
# 把主仓库 patches/ 下的本地修改应用到各个上游 submodule 工作区。
# 可重复执行：已应用的补丁会跳过。
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"

apply_dir() {
  local target="$1"; shift
  local dir="$ROOT/$target"
  if [ ! -d "$dir/.git" ] && [ ! -f "$dir/.git" ]; then
    echo "missing submodule: $target (先执行 git submodule update --init --recursive)" >&2
    exit 1
  fi
  for p in "$@"; do
    [ -f "$p" ] || continue
    local rel="${p#$ROOT/}"
    if git -C "$dir" apply --check "$p" >/dev/null 2>&1; then
      git -C "$dir" apply --binary "$p"
      echo "applied   $rel -> $target"
    elif git -C "$dir" apply --reverse --check "$p" >/dev/null 2>&1; then
      echo "already   $rel -> $target"
    else
      echo "FAILED    $rel -> $target (补丁与当前 submodule 提交不匹配，或文件行尾不是 LF)" >&2
      exit 1
    fi
  done
}

apply_dir "_work/research/deploy-latest" "$ROOT"/patches/whalelife/*.patch
apply_dir "whalechat/plugins/surf"     "$ROOT"/patches/plugins/surf/*.patch
apply_dir "whalechat/plugins/bilibili" "$ROOT"/patches/plugins/bilibili/*.patch
echo "done."
