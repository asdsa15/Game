# 服务器部署包 · 上传解压即用

包内已含：`apps/api` 源码、`apps/web/dist`（前端构建产物）、`packages/core/dist`、`packages/contracts/dist`、`packages/content` 真源、`deploy/` 模板。**服务器上不需要构建**。

## 1. 服务器首次初始化（Ubuntu 22.04，root 执行）

```bash
# Node 22（要求 >= 22.18）
curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
apt-get install -y nodejs
node -v

# 2GB swap 兜底
fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
echo '/swapfile none swap sw 0 0' >> /etc/fstab

# 运行用户与目录
adduser --system --group --home /srv/wendao wendao
mkdir -p /srv/wendao /etc/wendao /srv/backups
```

## 2. 上传并解压

```bash
# 本地（Windows Git Bash / PowerShell）
scp release/wendao-release-20261220.tgz root@47.109.198.146:/tmp/

# 服务器
tar -xzf /tmp/wendao-release-20261220.tgz -C /srv/wendao
cd /srv/wendao && npm ci --omit=dev
chown -R wendao:wendao /srv/wendao
```

## 3. 配置密钥

```bash
cp /srv/wendao/deploy/wendao.env.example /etc/wendao/wendao.env
openssl rand -base64 48          # 填进 JWT_SECRET
nano /etc/wendao/wendao.env      # 同时改 CORS_ORIGINS 为最终 Tailscale 域名
chmod 600 /etc/wendao/wendao.env
```

`CORS_ORIGINS` 填 Tailscale serve 的入口域名（不带末尾斜杠）。如果暂时不知道，先执行下一步拿到域名再回填并重启服务。

## 4. systemd 启动

```bash
cp /srv/wendao/deploy/wendao.service /etc/systemd/system/wendao.service
systemctl daemon-reload
systemctl enable --now wendao
curl -s http://127.0.0.1:8787/healthz
journalctl -u wendao -n 50 --no-pager
```

## 5. Tailscale 入口（无域名、无备案、公网零端口）

```bash
curl -fsSL https://tailscale.com/install.sh | sh
tailscale up --ssh
tailscale serve --bg --https=443 http://127.0.0.1:8787
tailscale serve status            # 复制这里的 https://xxx.ts.net 域名
tailscale status --json | grep -o '"DNSName":"[^"]*"' | head -1
```

把域名填回 `/etc/wendao/wendao.env` 的 `CORS_ORIGINS`，然后：

```bash
systemctl restart wendao
```

手机（已连 Tailscale）浏览器打开 `https://<上面拿到的域名>` 即可；云存档与榜单同源可用。

## 6. 注册账号 / 设为管理员

- 首次打开页面注册自己的账号（注册完建议把 `REGISTRATION_ENABLED` 改成 `false` 并重启，关闭陌生人注册）。
- 设为管理员（必须停服，PGlite 单写）：

```bash
systemctl stop wendao
cd /srv/wendao && sudo -u wendao PGLITE_DIR=/srv/wendao/data/pg node deploy/set-role.mjs you@example.com admin
systemctl start wendao
```

## 7. 备份

```bash
install -m 755 /srv/wendao/deploy/wendao-backup.sh /usr/local/bin/wendao-backup.sh
/usr/local/bin/wendao-backup.sh
# 每日 03:30
(crontab -l 2>/dev/null; echo '30 3 * * * /usr/local/bin/wendao-backup.sh >> /var/log/wendao-backup.log 2>&1') | crontab -
```

## 8. 升级（后续发新包）

```bash
systemctl stop wendao
tar -C /srv/wendao -czf /srv/backups/wendao-pg-$(date +%F-%H%M).tgz data/pg
tar -xzf /tmp/wendao-release-YYYYMMDD.tgz -C /srv/wendao   # 不会覆盖 data/pg 与 /etc/wendao
cd /srv/wendao && npm ci --omit=dev
chown -R wendao:wendao /srv/wendao
systemctl start wendao
curl -s http://127.0.0.1:8787/healthz
```

> 发布包里不含 `data/`，解压不会动线上数据库；`/etc/wendao/wendao.env` 也在包外。

## 9. 排障

| 现象 | 处理 |
| :--- | :--- |
| 启动即退出 | `journalctl -u wendao -n 100`；多半是 `JWT_SECRET` 仍是默认值或 `CORS_ORIGINS` 写错 |
| 手机打不开 | 确认手机 Tailscale 已连接；`tailscale serve status` 是否有 443→8787；`curl -s https://<域名>/healthz` |
| 登录后马上掉线 | `COOKIE_SECURE=true` 必须走 HTTPS（用 `https://xxx.ts.net`，不要用 http） |
| 限流误伤 | 反代后确认 `TRUST_PROXY=1` |
| 页面 404 / 无样式 | 确认 `apps/web/dist/index.html` 与 `assets/` 存在；不要在服务器上删 dist |
| 端口占用 | `ss -lntp \| grep 8787`；单实例，不要起第二个 |
