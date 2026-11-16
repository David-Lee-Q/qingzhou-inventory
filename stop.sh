#!/usr/bin/env bash
# 停止轻舟进销存服务（固定端口 8000）
# 返回码：0 = 已停止或本来未运行；2 = 停止失败
set -u

cd "$(dirname "$0")" || exit 2

PORT=8000

log() {
  echo "[stop] $*"
}

fail() {
  echo "[stop] $*" >&2
  exit 2
}

if ! command -v ss >/dev/null; then
  fail "未找到 ss，无法按端口获取进程 PID"
fi

# 使用 ss 提取监听指定端口的 PID，不依赖 fuser / lsof
port_pids() {
  ss -ltnp |
    awk -v suffix=":$PORT" '$4 ~ (suffix "$")' |
    grep -o 'pid=[0-9]*' |
    cut -d= -f2 |
    sort -u
}

port_listening() {
  ss -ltn | awk -v suffix=":$PORT" '$4 ~ (suffix "$") { found=1 } END { exit found ? 0 : 1 }'
}

PIDS=$(port_pids)

if [ -z "$PIDS" ]; then
  if port_listening; then
    fail "端口 $PORT 正在监听，但无法获取 PID（可能需要更高权限）"
  fi
  log "服务未运行，端口 $PORT 空闲"
  exit 0
fi

log "正在停止端口 $PORT 上的进程：$PIDS"
kill $PIDS || true

# 等待端口释放，最多约 10 秒
for _ in $(seq 1 20); do
  if ! port_listening; then
    log "服务已停止"
    exit 0
  fi
  sleep 0.5
done

# 常规终止未生效时再强制终止
PIDS=$(port_pids)
if [ -n "$PIDS" ]; then
  log "进程未退出，强制终止：$PIDS"
  kill -9 $PIDS || true
fi

for _ in $(seq 1 10); do
  if ! port_listening; then
    log "服务已停止"
    exit 0
  fi
  sleep 0.5
done

fail "停止失败，端口 $PORT 仍被占用"
