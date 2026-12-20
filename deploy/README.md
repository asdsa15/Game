# 服务器部署 · 两条命令

包内已含：`apps/api` 源码、`apps/web/dist`（前端产物）、`packages/core/dist`、`packages/contracts/dist`、`packages/content`、`deploy/`。**服务器上不需要构建**；`data/` 与 `.env` 不在包里，解压不会覆盖线上数据。

## 依赖清单

| 依赖 | 是否需要 | 说明 |
| :--- | :--- | :--- |
| Node.js 22（≥22.18） | 需要 | 唯一必装运行时；npm 随附；`install.sh` 会自动检测安装（NodeSource 失败自动切 npmmirror） |
| PGlite | 不需要单独装 | 随 `npm ci` 安装，WASM 进程内数据库 |
| PostgreSQL / Redis / Nginx / Docker / Python | 不需要 | 全部不用装 |
| Tailscale | 已有 | 你的服务器已入网；脚本会调用 `tailscale serve` 开 HTTPS 反代 |
| swap 2GB / 运行用户 / systemd / 备份 cron | 脚本自动处理 | 无 swap 时自动创建；已有则跳过 |

## 第 1 条命令：PowerShell 上传

在项目根目录（Windows PowerShell）：

```powershell
scp .\release\wendao-release-20261220.tgz root@47.109.198.146:/tmp/
```

> 会提示输入 root 密码；若你用密钥登录，在 `scp` 前加 `-i <私钥路径>`。若 22 端口不通，改用阿里云控制台 Workbench 上传到 `/tmp/`。

## 第 2 条命令：服务器解压 + 安装 + 删除包

用 root 登录服务器后，整行复制执行：

```bash
mkdir -p /srv/wendao && tar -xzf /tmp/wendao-release-20261220.tgz -C /srv/wendao && bash /srv/wendao/deploy/install.sh && rm -f /tmp/wendao-release-20261220.tgz
```

这一条会依次完成：装 Node 22 → 建 2GB swap → 建 `wendao` 用户 → `npm ci --omit=dev` → 生成 `/etc/wendao/wendao.env`（随机 `JWT_SECRET`、自动填 Tailscale 域名到 `CORS_ORIGINS`）→ 装备份脚本与每日 03:30 cron → 配 `tailscale serve` HTTPS → 启 systemd 单实例 → `/healthz` 健康检查 → 打印访问地址。

## 部署后（可选）

```bash
# 1) 打开打印出来的 https://xxx.ts.net 注册账号
# 2) 关闭公开注册：编辑 /etc/wendao/wendao.env 改 REGISTRATION_ENABLED=false，然后
systemctl restart wendao

# 3) 设为管理员（PGlite 单写，需先停服）
systemctl stop wendao
cd /srv/wendao && sudo -u wendao PGLITE_DIR=/srv/wendao/data/pg node deploy/set-role.mjs 你的邮箱 admin
systemctl start wendao
```

## 日常运维

```bash
systemctl status wendao
journalctl -u wendao -n 100 --no-pager
/usr/local/bin/wendao-backup.sh          # 停服 → tar data/pg → 起服，保留 4 份
ss -lntp | grep 8787                     # 只应有一个 node 进程
```

## 升级（后续发新包）

```bash
scp .\release\wendao-release-YYYYMMDD.tgz root@47.109.198.146:/tmp/
# 服务器：
systemctl stop wendao && tar -C /srv/wendao -czf /srv/backups/wendao-pg-$(date +%F-%H%M).tgz data/pg
mkdir -p /srv/wendao && tar -xzf /tmp/wendao-release-YYYYMMDD.tgz -C /srv/wendao && bash /srv/wendao/deploy/install.sh && rm -f /tmp/wendao-release-YYYYMMDD.tgz
```

`install.sh` 会保留现有 `/etc/wendao/wendao.env` 与 `/srv/wendao/data/pg`，只更新代码与依赖。

## 排障

| 现象 | 处理 |
| :--- | :--- |
| 启动即退出 | `journalctl -u wendao -n 100`；多半是 `JWT_SECRET` 仍是默认值 |
| 手机打不开 | 确认手机 Tailscale 已连接；`tailscale serve status` 是否有 443→8787 |
| 登录后马上掉线 | 必须走 `https://xxx.ts.net`，不要用 `http://` |
| 限流误伤 | 确认 `TRUST_PROXY=1` |
| 页面 404 / 无样式 | 确认 `apps/web/dist/index.html` 与 `assets/` 存在 |
