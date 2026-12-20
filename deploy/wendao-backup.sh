#!/usr/bin/env bash
# PGlite 目录不能热拷：停服 → tar → 起服；保留最近 4 份。
# 用法：sudo /usr/local/bin/wendao-backup.sh（建议 crontab 每日低峰执行）
set -euo pipefail
STAMP=$(date +%F-%H%M)
mkdir -p /srv/backups
systemctl stop wendao
trap 'systemctl start wendao' EXIT
tar -C /srv/wendao -czf "/srv/backups/wendao-pg-$STAMP.tgz" data/pg
ls -1t /srv/backups/wendao-pg-*.tgz | tail -n +5 | xargs -r rm -f
