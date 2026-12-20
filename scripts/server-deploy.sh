#!/usr/bin/env bash
set -euo pipefail

APP_ROOT="/opt/lipinchao-site"
if [[ -d "$APP_ROOT/runtime/node/bin" ]]; then
  export PATH="$APP_ROOT/runtime/node/bin:$PATH"
fi
REPO_DIR="$APP_ROOT/repo"
SHARED_DIR="$APP_ROOT/shared"
RELEASES_DIR="$APP_ROOT/releases"
CURRENT_LINK="$APP_ROOT/current"
SERVICE_NAME="lipinchao-chat.service"
HEALTH_URL="http://127.0.0.1:18787/api/health"
SITE_BASE="${SITE_BASE:-/me}"
SITE_ORIGIN="${SITE_ORIGIN:-https://soulmaker.cc}"
BRANCH="${BRANCH:-master}"

mkdir -p "$SHARED_DIR" "$RELEASES_DIR"

if [[ "${1:-}" == "--rollback" ]]; then
  CURRENT_TARGET="$(readlink -f "$CURRENT_LINK" || true)"
  mapfile -t ALL_RELEASES < <(ls -1dt "$RELEASES_DIR"/*/ 2>/dev/null | sed 's:/$::')
  if (( ${#ALL_RELEASES[@]} < 2 )); then
    echo "[rollback] 历史发布版本不足 2 个，无法回滚。" >&2
    exit 1
  fi
  PREV_RELEASE=""
  for rel in "${ALL_RELEASES[@]}"; do
    if [[ "$rel" != "$CURRENT_TARGET" ]]; then
      PREV_RELEASE="$rel"
      break
    fi
  done
  if [[ -z "$PREV_RELEASE" ]]; then
    echo "[rollback] 未找到可回滚的上一版本。" >&2
    exit 1
  fi
  ln -sfn "$PREV_RELEASE" "${CURRENT_LINK}.tmp"
  mv -Tf "${CURRENT_LINK}.tmp" "$CURRENT_LINK"
  echo "[rollback] 已秒级原子切换至: $(basename "$PREV_RELEASE")"
  exit 0
fi

exec 9>/tmp/lipinchao-site-deploy.lock
if ! flock -n 9; then
  echo "[deploy] 另一个发布任务正在执行中，已退出。" >&2
  exit 1
fi

echo "[deploy] 1/5 拉取 GitHub 最新代码 ($BRANCH)..."
cd "$REPO_DIR"
git fetch origin "$BRANCH" --prune
git reset --hard "origin/$BRANCH"
SHORT_SHA="$(git rev-parse --short HEAD)"

if [[ -f "$SHARED_DIR/.env" ]]; then
  ln -sfn "$SHARED_DIR/.env" "$REPO_DIR/.env"
fi

echo "[deploy] 2/5 检查依赖变更（低优先级限内存保护同机服务）..."
PKG_SHA="$(sha256sum package-lock.json | awk '{print $1}')"
LAST_PKG_SHA="$(cat "$SHARED_DIR/.last_pkg_sha" 2>/dev/null || true)"
if [[ ! -d "$REPO_DIR/node_modules" || "$PKG_SHA" != "$LAST_PKG_SHA" ]]; then
  nice -n 10 env NODE_OPTIONS="--max-old-space-size=512" npm ci --prefer-offline --no-audit --no-fund
  echo "$PKG_SHA" > "$SHARED_DIR/.last_pkg_sha"
else
  echo "[deploy] package-lock.json 未变化，复用现有 node_modules。"
fi

echo "[deploy] 3/5 执行静态构建与 Gzip/Brotli 预压缩 (SITE_BASE=$SITE_BASE)..."
nice -n 10 env NODE_OPTIONS="--max-old-space-size=512" SITE_BASE="$SITE_BASE" SITE_ORIGIN="$SITE_ORIGIN" npm run build

TS="$(date +%Y%m%d_%H%M%S)"
NEW_RELEASE="$RELEASES_DIR/${TS}_${SHORT_SHA}"
CLEAN_BASE="${SITE_BASE%/}"
if [[ -z "$CLEAN_BASE" ]]; then
  cp -a "$REPO_DIR/dist" "$NEW_RELEASE"
else
  mkdir -p "$(dirname "${NEW_RELEASE}${CLEAN_BASE}")"
  cp -a "$REPO_DIR/dist" "${NEW_RELEASE}${CLEAN_BASE}"
fi

echo "[deploy] 4/5 原子软链接切换静态目录 -> $(basename "$NEW_RELEASE")..."
ln -sfn "$NEW_RELEASE" "${CURRENT_LINK}.tmp"
mv -Tf "${CURRENT_LINK}.tmp" "$CURRENT_LINK"

echo "[deploy] 5/5 平滑重启 AI 面试助手服务并执行健康检查..."
if systemctl list-unit-files "$SERVICE_NAME" >/dev/null 2>&1; then
  sudo systemctl restart "$SERVICE_NAME"
  OK=0
  for _ in {1..15}; do
    if curl -fsS --max-time 2 "$HEALTH_URL" | grep -q '"ok":true'; then
      OK=1
      break
    fi
    sleep 1
  done
  if [[ "$OK" -ne 1 ]]; then
    echo "[deploy] 警告: $SERVICE_NAME 健康检查未通过，请查看 journalctl -u $SERVICE_NAME" >&2
    exit 1
  fi
fi

# 仅保留最近 5 个历史版本，防止占用磁盘
ls -1dt "$RELEASES_DIR"/*/ 2>/dev/null | tail -n +6 | xargs -r rm -rf

echo "[deploy] 发布完成！当前线上版本: ${SHORT_SHA} -> ${SITE_ORIGIN}${SITE_BASE}/"
