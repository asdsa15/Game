# 服务器部署 · 两条命令

包内已含：`apps/api` 源码、`apps/web/dist`（前端产物）、`packages/core/dist`、`packages/contracts/dist`、`packages/content`、`deploy/`。**服务器上不需要构建**；`data/` 与 `.env` 不在包里，解压不会覆盖线上数据。

## 与服务器现有 LifeOS（`D:\AI AL`）共存

服务器上已有 **LifeOS（主项目）**：Docker 容器 `lifeos-api`（`/opt/lifeos`，数据卷 `lifeos-data`，监听 `100.115.133.107:3000`，内存上限 512MB，当前占用约 40MB）。本包**以 LifeOS 为主、完全不碰它**：

| 维度 | LifeOS（主，保持不动） | 问道长生（本包） |
| :--- | :--- | :--- |
| 目录 / 运行方式 | `/opt/lifeos` + Docker 容器/卷 | `/srv/wendao` + systemd 服务 `wendao`（不用 Docker） |
| 端口 | `100.115.133.107:3000` | `127.0.0.1:8787`，经 `tailscale serve :443` 对外 |
| 资源优先级 | Docker `mem_limit=512m` | 2G 机：`MemoryHigh=1000M` / `MemoryMax=1400M`、Node 堆 512M、`Nice=5`、`CPUWeight=50`、`OOMScoreAdjust=500`（内存紧张先牺牲本服务） |
| Tailscale | 不改名、不重启 tailscaled | 只新增 `:443` serve 配置，不占 3000 |

- `install.sh` 只操作 `/srv/wendao`、`wendao` 用户、`wendao.service`、`/etc/wendao`、`/etc/cron.d/wendao-backup`，**不执行任何 Docker / `/opt/lifeos` 操作，不重启 journald**。
- **当前机实际入口**：`http://100.115.133.107:8787`（Tailscale IP 直连 HTTP，与 LifeOS 的 `http://100.115.133.107:3000` 同一模式）。原因：Tailscale Serve 已启用但证书 ACME 报 `CreateOrder 404 Certificate not found` 签不下来；因此 `wendao.env` 用 `HOST=100.115.133.107`、`COOKIE_SECURE=false`、`CORS_ORIGINS` 同时含 HTTP 与 `https://izbqcfkflzz65mz.tail60a5a.ts.net`，service 加 `After=tailscaled.service`。证书恢复后可改回 `HOST=127.0.0.1`、`COOKIE_SECURE=true` 走 `https://...`（需重跑 `tailscale serve --bg --https=443 http://127.0.0.1:8787`）。
- **当前服务器不要执行 `tailscale set --hostname`**（会改变 LifeOS 的访问域名）；该命令只在未来迁移到新机时用于保持原域名。
- 不要清理 Docker 镜像 / build cache / `lifeos-data` 卷。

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

## 服务器迁移（2C2G 试用机 → 4C4G 正式机）

原则：**数据 + 密钥（`wendao.env`）整体搬，origin 域名保持不变**；同版本先迁完验证，再单独升级版本。4C4G 仍跑单实例（PGlite 单写），`install.sh` 会按内存自动把 2G 档调到 `MemoryHigh=1000M/MemoryMax=1400M`、4G 档调到 `MemoryHigh=1800M/MemoryMax=3000M`（Node 堆 512M / 1536M），无需改代码。

> **LifeOS 是主项目**：迁移新机时 LifeOS 需单独迁（`/opt/lifeos` 的 compose 与 `.env` + Docker 卷 `lifeos-data`，用 `docker compose up -d` 重建，端口仍绑新机 Tailscale IP:3000）。建议**先迁 LifeOS 并验证健康/手机端，再迁问道长生**；两者共用同一个 Tailscale 主机名，保持 `izbqcfkflzz65mz.tail60a5a.ts.net` 不变即可让 LifeOS（3000）与问道长生（443）互不影响。本包迁移脚本只处理问道长生，不会动 `/opt/lifeos` 与 Docker 卷。

**① 旧服务器导出（会停服，导出后保持停止）**

```bash
bash /srv/wendao/deploy/migrate-export.sh
# 生成 /srv/backups/wendao-migrate-YYYYMMDD-HHMM.tgz（含 data/pg 与 wendao.env）
```

**② 新服务器准备（先装 Tailscale，用临时名字入网，先不抢旧名字）**

```bash
curl -fsSL https://tailscale.com/install.sh | sh
tailscale up --ssh
```

**③ 传两个包到新服务器 `/tmp/`**

- 发布包 `wendao-release-20261220.tgz`；
- 迁移包 `wendao-migrate-YYYYMMDD-HHMM.tgz`（从旧机 `scp` 回本地再传，或旧机与新机都入网后直接 `scp root@<新机Tailscale IP>:/tmp/`）。

**④ 新服务器恢复 + 安装（自动建 Node/swap/env/systemd/备份）**

```bash
mkdir -p /srv/wendao && tar -xzf /tmp/wendao-release-20261220.tgz -C /srv/wendao
bash /srv/wendao/deploy/migrate-import.sh /tmp/wendao-migrate-YYYYMMDD-HHMM.tgz
bash /srv/wendao/deploy/install.sh
curl -s http://127.0.0.1:8787/healthz
```

**⑤ 切回原访问域名（手机端 PWA/localStorage 不丢）**

```bash
# 先在 Tailscale 控制台移除旧节点（或旧机执行 tailscale set --hostname=old-wendao 释放名字）
tailscale set --hostname=izbqcfkflzz65mz
tailscale serve --bg --https=443 http://127.0.0.1:8787
curl -s https://izbqcfkflzz65mz.tail60a5a.ts.net/healthz
```

手机继续打开 `https://izbqcfkflzz65mz.tail60a5a.ts.net` 即可：`JWT_SECRET` 与 `refresh_tokens` 表随迁移保留，旧会话不用重登；同源保留，浏览器本地存档与 PWA 缓存仍在。确认新机稳定运行 1 周后再释放旧实例（回滚：旧机 `systemctl start wendao` 即可）。

> 若放弃原域名：新机用默认 Tailscale 名字，改 `wendao.env` 的 `CORS_ORIGINS` 并重启；云存档登录后仍在，浏览器本地存档需用 WDS2 文本码导出/导入。

## 排障

| 现象 | 处理 |
| :--- | :--- |
| 启动即退出 | `journalctl -u wendao -n 100`；多半是 `JWT_SECRET` 仍是默认值 |
| 手机打不开 | 确认手机 Tailscale 已连接；`tailscale serve status` 是否有 443→8787 |
| 登录后马上掉线 | 必须走 `https://xxx.ts.net`，不要用 `http://` |
| 限流误伤 | 确认 `TRUST_PROXY=1` |
| 页面 404 / 无样式 | 确认 `apps/web/dist/index.html` 与 `assets/` 存在 |
