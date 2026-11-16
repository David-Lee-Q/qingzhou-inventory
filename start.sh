#!/usr/bin/env bash
# 启动轻舟进销存服务（生产模式，固定端口 8000）
# 返回码：0 = 启动成功或已在运行；2 = 启动失败
set -u

cd "$(dirname "$0")" || exit 2

# 读取可选的 .env 配置（云存储、数据目录等），不提交到仓库
# 云存储示例变量：S3_BUCKET / S3_ACCESS_KEY_ID / S3_SECRET_ACCESS_KEY /
# S3_ENDPOINT / S3_REGION / S3_PREFIX / S3_FORCE_PATH_STYLE；也可用 DATA_DIR 指向持久化云盘
if [ -f .env ]; then
  set -a
  . ./.env
  set +a
fi

PORT=8000
LOG_DIR="logs"
RUN_DIR="run"
BUILD_LOG="$LOG_DIR/build.log"
SERVER_LOG="$LOG_DIR/server.log"
PID_FILE="$RUN_DIR/server.pid"

mkdir -p "$LOG_DIR" "$RUN_DIR"

log() {
  echo "[start] $*"
}

fail() {
  echo "[start] $*" >&2
  exit 2
}

command -v node >/dev/null || fail "未找到 node，无法启动"
command -v npm >/dev/null || fail "未找到 npm，无法构建"
command -v ss >/dev/null || fail "未找到 ss，无法校验端口状态"

# 端口固定，先导出环境变量；nohup 只接受可执行文件作为第一个参数
export PORT
export NODE_ENV=production

port_listening() {
  ss -ltn | awk -v suffix=":$PORT" '$4 ~ (suffix "$") { found=1 } END { exit found ? 0 : 1 }'
}

health_check() {
  node -e "
    const base = 'http://127.0.0.1:$PORT';
    const signal = AbortSignal.timeout(3000);
    Promise.all([
      fetch(base + '/', { signal }),
      fetch(base + '/api/public', { signal })
    ]).then(([page, api]) => process.exit(page.ok && api.ok ? 0 : 1))
      .catch(() => process.exit(1));
  "
}

# 已在运行则直接成功返回，不重复构建、不重复启动
if port_listening; then
  for _ in $(seq 1 10); do
    if health_check; then
      log "服务已在运行，端口 $PORT，无需重复启动"
      exit 0
    fi
    sleep 0.5
  done
  fail "端口 $PORT 已被占用但健康检查失败，请先执行 ./stop.sh 停止旧进程"
fi

# 安装依赖（首次部署或 node_modules 缺失时）
if [ ! -d node_modules ]; then
  log "未检测到 node_modules，正在安装依赖"
  if ! npm install --no-audit --no-fund; then
    fail "依赖安装失败"
  fi
fi

# 生产构建。Vite 构建会自动清空 dist，等价于清理旧构建缓存，避免脏产物
log "正在构建生产版本"
if ! NODE_OPTIONS="--max-old-space-size=1024" CI=1 npm run build >"$BUILD_LOG" 2>&1; then
  echo "[start] 构建失败，最近日志：" >&2
  tail -n 40 "$BUILD_LOG" >&2
  exit 2
fi

# 启动前再次确认端口空闲，避免构建期间被其他进程抢占
if port_listening; then
  fail "端口 $PORT 在构建期间被占用，请执行 ./stop.sh 后重试"
fi

# 云端恢复：本地数据库缺失且配置了云存储时，先拉取最新快照
: >"$SERVER_LOG"
log "检查云端持久化数据"
if ! node --disable-warning=ExperimentalWarning server/cloud-restore.js >>"$SERVER_LOG" 2>&1; then
  echo "[start] 云端数据恢复失败，最近日志：" >&2
  tail -n 40 "$SERVER_LOG" >&2
  exit 2
fi

log "正在启动服务"
nohup node --max-old-space-size=512 --disable-warning=ExperimentalWarning server/index.js >>"$SERVER_LOG" 2>&1 &
SERVER_PID=$!

# 等待服务可用，最多约 30 秒
for _ in $(seq 1 60); do
  if ! kill -0 "$SERVER_PID" 2>/dev/null; then
    break
  fi
  if health_check; then
    sleep 0.5
    if kill -0 "$SERVER_PID" 2>/dev/null && health_check; then
      echo "$SERVER_PID" >"$PID_FILE"
      log "启动成功，PID $SERVER_PID，访问地址 http://127.0.0.1:$PORT"
      exit 0
    fi
  fi
  sleep 0.5
done

echo "[start] 启动失败，最近日志：" >&2
tail -n 40 "$SERVER_LOG" >&2
kill "$SERVER_PID" >/dev/null 2>&1 || true
exit 2
