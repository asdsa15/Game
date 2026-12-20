#!/usr/bin/env bash
# 旧服务器迁移导出（root 运行）：停服 → 打包 PGlite 数据 + 环境变量（含 JWT_SECRET）。
# 用法：bash /srv/wendao/deploy/migrate-export.sh
# 输出：/srv/backups/wendao-migrate-<时间>.tgz；旧服务保持停止，确认新机可用后再删除旧实例。
set -euo pipefail

APP_DIR="/srv/wendao"
ENV_FILE="/etc/wendao/wendao.env"
OUT_DIR="/srv/backups"
STAMP=$(date +%F-%H%M)
OUT="$OUT_DIR/wendao-migrate-$STAMP.tgz"

[ "$(id -u)" -eq 0 ] || { echo "请用 root 运行"; exit 1; }
[ -f "$ENV_FILE" ] || { echo "缺少 $ENV_FILE"; exit 1; }
[ -d "$APP_DIR/data/pg" ] || { echo "缺少 $APP_DIR/data/pg"; exit 1; }
mkdir -p "$OUT_DIR"

STAGE=$(mktemp -d)
trap 'rm -rf "$STAGE"' EXIT

echo "==> 停止服务（PGlite 目录不能热拷）"
systemctl stop wendao

mkdir -p "$STAGE/data"
cp -a "$APP_DIR/data/pg" "$STAGE/data/pg"
cp -a "$ENV_FILE" "$STAGE/wendao.env"
tar -C "$STAGE" -czf "$OUT" data wendao.env
chmod 600 "$OUT"

echo "==> 已生成迁移包：$OUT"
echo "把该文件与发布包一起传到新服务器 /tmp/，然后在新机执行："
echo "  bash /srv/wendao/deploy/migrate-import.sh /tmp/$(basename "$OUT")"
echo "旧服务保持停止；确认新机可用后再删除旧实例（回滚只需 systemctl start wendao）。"
