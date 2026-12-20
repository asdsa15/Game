#!/usr/bin/env bash
# 新服务器迁移导入（root 运行）：恢复 PGlite 数据 + 环境变量，随后再跑 install.sh。
# 用法：bash /srv/wendao/deploy/migrate-import.sh /tmp/wendao-migrate-<时间>.tgz
set -euo pipefail

BUNDLE="${1:-}"
APP_DIR="/srv/wendao"
ENV_FILE="/etc/wendao/wendao.env"

[ "$(id -u)" -eq 0 ] || { echo "请用 root 运行"; exit 1; }
[ -n "$BUNDLE" ] && [ -f "$BUNDLE" ] || { echo "用法：bash deploy/migrate-import.sh /tmp/wendao-migrate-xxx.tgz"; exit 1; }
if [ -e "$APP_DIR/data/pg" ]; then
  echo "目标 $APP_DIR/data/pg 已存在，拒绝覆盖。请先确认是否已迁移，或手工备份移走后重试。"
  exit 1
fi

STAGE=$(mktemp -d)
trap 'rm -rf "$STAGE"' EXIT
tar -xzf "$BUNDLE" -C "$STAGE"

[ -f "$STAGE/wendao.env" ] || { echo "迁移包内缺少 wendao.env"; exit 1; }
[ -d "$STAGE/data/pg" ] || { echo "迁移包内缺少 data/pg"; exit 1; }

mkdir -p "$APP_DIR/data" /etc/wendao
cp -a "$STAGE/data/pg" "$APP_DIR/data/pg"
install -m 600 -o root -g root "$STAGE/wendao.env" "$ENV_FILE"

echo "==> 已恢复 data/pg 与 $ENV_FILE（保留原 JWT_SECRET，旧会话与云存档不丢）"
echo "下一步：bash $APP_DIR/deploy/install.sh"
