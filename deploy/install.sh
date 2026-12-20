#!/usr/bin/env bash
# 问道长生 · 服务器一键安装/升级脚本（Ubuntu 22.04/24.04，root 运行）
# 用法：mkdir -p /srv/wendao && tar -xzf /tmp/wendao-release-20261220.tgz -C /srv/wendao && bash /srv/wendao/deploy/install.sh && rm -f /tmp/wendao-release-20261220.tgz
set -euo pipefail

APP_DIR="/srv/wendao"
ENV_DIR="/etc/wendao"
ENV_FILE="$ENV_DIR/wendao.env"
DATA_DIR="$APP_DIR/data"
SERVICE_FILE="/etc/systemd/system/wendao.service"
APP_USER="wendao"
PORT="8787"

log() { printf '\n\033[1;32m==> %s\033[0m\n' "$*"; }
warn() { printf '\033[1;33m[警告] %s\033[0m\n' "$*"; }
die() { printf '\033[1;31m[失败] %s\033[0m\n' "$*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || die "请用 root 运行"
[ -f "$APP_DIR/apps/api/src/server.ts" ] || die "未在 $APP_DIR 找到发布包，请确认已解压到 /srv/wendao"
[ -f "$APP_DIR/apps/web/dist/index.html" ] || die "缺少 apps/web/dist，发布包不完整"

node_ok() {
  command -v node >/dev/null 2>&1 || return 1
  local v major minor
  v=$(node -v 2>/dev/null | sed 's/^v//')
  major=${v%%.*}
  minor=${v#*.}
  minor=${minor%%.*}
  [ "${major:-0}" -gt 22 ] || { [ "${major:-0}" -eq 22 ] && [ "${minor:-0}" -ge 18 ]; }
}

install_node() {
  if node_ok; then
    log "Node.js $(node -v) 已满足（>= 22.18）"
    return
  fi
  log "安装 Node.js 22（官方二进制包，不依赖 apt 源）"
  local base="" file="" sha=""
  for base in "https://cdn.npmmirror.com/binaries/node/latest-v22.x" "https://nodejs.org/dist/latest-v22.x"; do
    if curl -fsSL --connect-timeout 15 --max-time 60 "$base/SHASUMS256.txt" -o /tmp/node-SHASUMS256.txt; then
      file=$(awk '/linux-x64\.tar\.gz$/ {print $2}' /tmp/node-SHASUMS256.txt | head -1)
      [ -n "$file" ] && break
    fi
  done
  [ -n "$file" ] || die "无法获取 Node 22 下载清单（npmmirror / nodejs.org 均不可达）"
  sha=$(awk -v f="$file" '$2 == f {print $1}' /tmp/node-SHASUMS256.txt | head -1)
  log "下载 $base/$file"
  curl -fL --connect-timeout 15 --retry 3 --retry-delay 2 "$base/$file" -o "/tmp/$file"
  if [ -n "$sha" ]; then
    echo "$sha  /tmp/$file" | sha256sum -c - >/dev/null || die "Node 安装包校验失败"
  fi
  mkdir -p /usr/local/lib/nodejs
  tar -xzf "/tmp/$file" -C /usr/local/lib/nodejs
  ln -sfn "/usr/local/lib/nodejs/${file%.tar.gz}" /usr/local/node
  ln -sf /usr/local/node/bin/node /usr/local/bin/node
  ln -sf /usr/local/node/bin/npm /usr/local/bin/npm
  ln -sf /usr/local/node/bin/npx /usr/local/bin/npx
  rm -f "/tmp/$file" /tmp/node-SHASUMS256.txt
  node_ok || die "Node.js 安装失败，请手动安装 Node 22.18+ 后重跑本脚本"
  log "Node.js $(node -v) 就绪"
}

setup_swap() {
  if [ -n "$(swapon --show --noheadings 2>/dev/null || true)" ]; then
    log "已有 swap，跳过"
    return
  fi
  local avail_mb
  avail_mb=$(df -Pm / | awk 'NR==2 {print $4}')
  if [ "${avail_mb:-0}" -lt 3072 ]; then
    warn "磁盘剩余不足 3GB，跳过创建 swap"
    return
  fi
  log "创建 2GB swap 兜底"
  fallocate -l 2G /swapfile 2>/dev/null || dd if=/dev/zero of=/swapfile bs=1M count=2048 status=none
  chmod 600 /swapfile
  mkswap /swapfile >/dev/null
  swapon /swapfile
  grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
}

setup_user() {
  if ! id -u "$APP_USER" >/dev/null 2>&1; then
    log "创建运行用户 $APP_USER"
    if command -v adduser >/dev/null 2>&1; then
      adduser --system --group --home "$APP_DIR" --no-create-home "$APP_USER" >/dev/null
    else
      useradd --system --user-group --home-dir "$APP_DIR" --shell /usr/sbin/nologin "$APP_USER"
    fi
  fi
  mkdir -p "$DATA_DIR" "$ENV_DIR" /srv/backups
}

install_deps() {
  log "安装运行时依赖（npm ci --omit=dev，约 163MB）"
  cd "$APP_DIR"
  if ! npm ci --omit=dev --no-audit --no-fund --registry=https://registry.npmmirror.com --replace-registry-host=always; then
    warn "npmmirror 失败，改用默认 npm 源重试"
    npm ci --omit=dev --no-audit --no-fund
  fi
}

detect_tailscale_dns() {
  command -v tailscale >/dev/null 2>&1 || return 0
  tailscale status --json 2>/dev/null | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{try{const j=JSON.parse(s);const d=j.Self&&j.Self.DNSName;if(d)process.stdout.write(String(d).replace(/\.$/,''))}catch{}})" 2>/dev/null || true
}

detect_tailscale_state() {
  command -v tailscale >/dev/null 2>&1 || return 0
  tailscale status --json 2>/dev/null | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{try{const j=JSON.parse(s);if(j.BackendState)process.stdout.write(String(j.BackendState))}catch{}})" 2>/dev/null || true
}

write_env_if_missing() {
  if [ -f "$ENV_FILE" ]; then
    log "保留现有 $ENV_FILE（升级不会覆盖密钥与配置）"
    chmod 600 "$ENV_FILE"
    return
  fi
  log "生成 $ENV_FILE（含随机 JWT_SECRET）"
  local secret dns cors
  secret=$(openssl rand -base64 48 2>/dev/null | tr -d '\n' || true)
  [ -n "$secret" ] || secret=$(node -e "console.log(require('node:crypto').randomBytes(48).toString('base64'))")
  dns=$(detect_tailscale_dns)
  if [ -n "$dns" ]; then
    cors="https://$dns"
  else
    cors="https://localhost"
    warn "未检测到 Tailscale 域名，CORS_ORIGINS 暂填 $cors，稍后请手动修改 $ENV_FILE"
  fi
  cat >"$ENV_FILE" <<EOF
NODE_ENV=production
HOST=127.0.0.1
PORT=$PORT
PGLITE_DIR=$DATA_DIR/pg
JWT_SECRET=$secret
ACCESS_TTL=900
REFRESH_TTL=2592000
CORS_ORIGINS=$cors
COOKIE_SECURE=true
TRUST_PROXY=1
REGISTRATION_ENABLED=true
BODY_LIMIT=2097152
SAVE_BYTES_MAX=524288
EOF
  chmod 600 "$ENV_FILE"
}

setup_tailscale() {
  if ! command -v tailscale >/dev/null 2>&1; then
    warn "未检测到 tailscale；如需 HTTPS 入口请先安装 Tailscale 并执行 tailscale up --ssh"
    return
  fi
  local state
  state=$(detect_tailscale_state)
  if [ "$state" != "Running" ]; then
    warn "Tailscale 当前未连接（BackendState=${state:-unknown}）；请先执行 tailscale up --ssh"
    return
  fi
  log "配置 Tailscale HTTPS 反代 :443 → 127.0.0.1:$PORT"
  tailscale serve --bg --https=443 "http://127.0.0.1:$PORT" || warn "tailscale serve 配置失败，请手动执行 tailscale serve --bg --https=443 http://127.0.0.1:$PORT"
}

setup_backup_and_logs() {
  install -m 755 "$APP_DIR/deploy/wendao-backup.sh" /usr/local/bin/wendao-backup.sh
  cat >/etc/cron.d/wendao-backup <<'EOF'
30 3 * * * root /usr/local/bin/wendao-backup.sh >> /var/log/wendao-backup.log 2>&1
EOF
  chmod 644 /etc/cron.d/wendao-backup
  mkdir -p /etc/systemd/journald.conf.d
  printf '[Journal]\nSystemMaxUse=200M\n' >/etc/systemd/journald.conf.d/wendao.conf
}

setup_systemd() {
  log "安装并启动 systemd 服务（单实例）"
  local mem_mb mem_high mem_max heap_mb
  mem_mb=$(awk '/MemTotal/ {print int($2/1024)}' /proc/meminfo)
  if [ "${mem_mb:-0}" -ge 3500 ]; then
    mem_high="1800M"
    mem_max="3000M"
    heap_mb="1536"
  else
    # 2G 机与 LifeOS 共存：限制本服务，内存紧张时优先保 LifeOS。
    mem_high="600M"
    mem_max="900M"
    heap_mb="512"
  fi
  log "按内存 ${mem_mb}MB 设置 MemoryHigh=$mem_high / MemoryMax=$mem_max / Node 堆 ${heap_mb}MB（单实例，优先让 LifeOS）"
  sed -e "s/^MemoryHigh=.*/MemoryHigh=$mem_high/" -e "s/^MemoryMax=.*/MemoryMax=$mem_max/" -e "s/--max-old-space-size=[0-9]*/--max-old-space-size=$heap_mb/" "$APP_DIR/deploy/wendao.service" >"$SERVICE_FILE"
  chmod 644 "$SERVICE_FILE"
  chown -R "$APP_USER:$APP_USER" "$APP_DIR"
  systemctl daemon-reload
  systemctl enable wendao >/dev/null
  systemctl restart wendao
}

wait_health() {
  log "等待服务就绪"
  local i
  for i in $(seq 1 30); do
    if curl -fsS --max-time 2 "http://127.0.0.1:$PORT/healthz" >/tmp/wendao-health.json 2>/dev/null; then
      log "服务已就绪：$(cat /tmp/wendao-health.json)"
      return 0
    fi
    sleep 1
  done
  warn "健康检查失败，最近日志："
  journalctl -u wendao -n 40 --no-pager || true
  return 1
}

print_summary() {
  local dns url
  dns=$(detect_tailscale_dns)
  url="https://${dns:-<你的tailscale域名>}"
  cat <<EOF

============================================================
 问道长生服务端已启动
------------------------------------------------------------
 访问地址（手机/电脑需连同一 Tailscale）：
   $url

 首次使用：
   1. 打开上面的地址注册自己的账号；
   2. 注册后可关闭注册：把 $ENV_FILE 里的
      REGISTRATION_ENABLED 改为 false，再 systemctl restart wendao
   3. 设为管理员（PGlite 单写，需先停服）：
      systemctl stop wendao
      cd /srv/wendao && sudo -u wendao PGLITE_DIR=$DATA_DIR/pg node deploy/set-role.mjs 你的邮箱 admin
      systemctl start wendao

 运维：
   状态：systemctl status wendao
   日志：journalctl -u wendao -n 100 --no-pager
   备份：/usr/local/bin/wendao-backup.sh（已配每日 03:30）
============================================================
EOF
}

log "开始部署 问道长生（目录 $APP_DIR）"
install_node
setup_swap
setup_user
install_deps
write_env_if_missing
setup_backup_and_logs
setup_tailscale
setup_systemd
wait_health
print_summary
