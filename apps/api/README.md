# @wendao/api · 问道长生服务端

账号、云存档、结局重放与内容发布。**P4a/P4b/P5a 已落地，包含安全与持久化回归测试**。

```text
Fastify 5 + TypeScript + zod
运行时：Node ≥22.18（原生跑 .ts，无构建产物）
数据库：默认 PGlite（Postgres 编译为 WASM，进程内运行）
备用：DB_DRIVER=postgres + DATABASE_URL（业务查询不变，未做生产部署验证）
```

---

## 一、快速开始

根目录执行：

```bash
npm install
npm run dev          # 前端 5173 + API 8787；Vite 同源代理
npm run db:seed      # 演示账号 demo@wendao.local / demo12345
npm test             # 全工作区测试
npm run verify       # lint / format / typecheck / 测试 / 内容校验
npm run build        # contracts/core + apps/web/dist
```

只起服务端：

```bash
npm run dev:api      # http://127.0.0.1:8787/healthz
npm -w @wendao/api run db:init
npm -w @wendao/api run db:seed
```

PGlite 数据落 `apps/api/data/pg`，启动自动执行 `db/001_init.sql` 建表。`.env` 可选；`JWT_SECRET` 有开发默认值，`NODE_ENV=production` 时仍用默认值会拒绝启动。仓库根目录的 Dockerfile 直连 8787，因此默认 `TRUST_PROXY=false`；只有确知代理链时才配置跳数或 IP/CIDR 白名单。

测试库同样使用 **PGlite**，不用 pg-mem：`jsonb`、表达式唯一索引、`for update`、`interval` 都走真实 Postgres 语义，且不需要 Docker。

---

## 二、接口

| 方法   | 路径                                   | 鉴权   | 说明                                   |
| ------ | -------------------------------------- | ------ | -------------------------------------- |
| GET    | `/healthz`                             | —      | 探活（含数据库连通性）                 |
| POST   | `/auth/register`                       | —      | `{email,password,nickname}` → 201      |
| POST   | `/auth/login`                          | —      | `{email,password}`                     |
| POST   | `/auth/refresh`                        | cookie | 轮换 refresh，旧令牌立即作废           |
| POST   | `/auth/logout`                         | cookie | 撤销并清 cookie → 204                  |
| GET    | `/me`                                  | Bearer | 当前账号                               |
| GET    | `/saves`                               | Bearer | 槽位列表（只回 meta，不回 state）      |
| GET    | `/saves/:slot`                         | Bearer | 单档（含 state）                       |
| PUT    | `/saves/:slot`                         | Bearer | 只收 `wendao-save` v2；更新须带严格 `If-Match` |
| POST   | `/saves/:slot/import`                  | Bearer | 旧档导入，强制覆盖目标槽               |
| DELETE | `/saves/:slot`                         | Bearer | 删档 → 204                             |
| POST   | `/runs`                                | Bearer | 带命令链上报结局，服务端重放后计分     |
| GET    | `/runs/mine`                           | Bearer | 自己的历史（最近 20 条）与总数         |
| GET    | `/leaderboard?board=score\|realm\|age` | —      | **仅 verified 记录**，每人只取最好一条 |
| GET    | `/content/version`                     | —      | 当前内容版本、表数与 16 位指纹         |
| GET    | `/admin/content/releases`              | admin  | 内容发布列表，不返回 payload           |
| GET    | `/admin/content/releases/:id`          | admin  | 单个内容发布详情                       |
| POST   | `/admin/content/releases`              | admin  | 创建内容发布并写审计 → 201             |
| GET    | `/admin/audit`                         | admin  | 管理审计记录                           |

错误统一为：

```json
{
  "error": {
    "code": "SAVE_CONFLICT",
    "message": "存档版本冲突：服务器上是第 3 版",
    "details": { "currentVersion": 3 }
  }
}
```

前端只认 `code`，不认 `message`。

---

## 三、云存档与版本冲突

1. **信封与状态分离**。`PUT` 只收 `wendao-save` v2，校验 `format/version/contentVersion/savedAt/seed/state` 与体积；`state` 仍存 `jsonb`，不做 210 个游戏字段的强耦合校验。
2. **乐观锁**。更新时推荐带 `If-Match: "<version>"`；事务内 `for update`，版本不符返回 **409 `SAVE_CONFLICT`**，`details.currentVersion` 回传服务器版本。新建为 version 1，每次更新 +1。
3. **无 `If-Match` 是显式强制覆盖**。服务端无法判断调用方是否见过当前版本，因此更新时跳过版本比较；新前端正常同步总会带已知版本。要避免误覆盖，必须走 `If-Match`。
4. **旧档导入走 `/import`**。收 `wxcs3-save` 信封或裸 state，规整为 v2 并返回 `migratedFrom`；认不出返回 400。导入语义就是替换目标槽，不受 `If-Match` 保护，也不自动备份旧槽。
5. **前端冲突策略**。`apps/web` 本地自动保存，登录后 800ms 防抖同步云槽 0；启动发现本地与云端不同会保留双方并显示冲突，由玩家选择“读取云端”或“明确覆盖”，不会静默覆盖。

---

## 四、结局重放与 verified-only 榜单

`POST /runs` 请求体：

```json
{
  "seed": "0123456789abcdef",
  "ending": "fall",
  "realm": 0,
  "age": 60,
  "commands": [
    { "name": "create", "args": { "name": "青玄" } },
    { "name": "start" },
    { "name": "advance-xun", "args": { "n": 1 } }
  ]
}
```

实际提交必须是一整段能走到 `phase='over'` 的命令链；请求体**不收 score**。

- `src/lib/replay.ts` 从 `createGame` 开始，以固定时钟 `0` 和当前内容包逐条执行白名单命令。
- 最多 **5000 条**命令；参数必须为受限 JSON（深度、节点数、字符串与总字节均有上限），未知命令或非法参数返回 400。
- 重放结束必须为 `over`，否则 400 `REPLAY_NOT_FINISHED`；提交的结局/境界/寿元与重放摘要任一不符，返回 **409 `REPLAY_MISMATCH`**，不写历史或榜单。
- 通过后才写入 `verified=true`、服务端分数、`replayHash` 与 `contentVersion`。`/runs/mine` 返回重放信息。
- 榜单 SQL 强制 `where r.verified = true`，未验证的历史数据不会上榜；每人只取最好一条，同分先到先得。

**边界**：白名单覆盖 create/start/过旬/修炼/破境准备/淬体/装备术法神通/世界动作/战斗等当前已迁移命令，不代表旧版 195 个 ACT 都可直接重放。接口限流为 10 次/分钟；未引 Redis。

---

## 五、内容发布与管理审计

- `GET /content/version` 公开返回当前 `@wendao/content` 的版本、表数与 16 位指纹，不包含内容表本体。
- `POST /admin/content/releases` 只收 JSON 对象 payload，version 唯一；重复版本返回 **409 `RELEASE_EXISTS`**，超过 Fastify bodyLimit 返回 413。
- 发布记录与 `admin_audit` 在同一事务写入；列表不返回 payload，详情才返回完整内容快照。
- 所有 `/admin` 接口实时读取数据库 `users.role`，JWT 中的旧 role 或伪造 role 都不能越权；未登录 401，非 admin 403。
- 前端 `/admin` 页面已接入版本概览、发布列表/详情、创建发布与审计记录；完整表编辑、diff、灰度与看数仍属后续 P5。

---

## 六、账号与令牌

|        | access token | refresh token                                   |
| ------ | ------------ | ----------------------------------------------- |
| 形态   | JWT HS256    | 32 字节随机串                                   |
| 有效期 | 15 分钟      | 30 天                                           |
| 存放   | 前端内存     | httpOnly cookie（`Path=/auth`, `SameSite=Lax`） |
| 可撤销 | 否           | 是（库存 sha256，可轮换、可全端撤销）           |

口令散列用标准库 `scrypt`（RFC 7914）；损坏散列先验参数范围，再返回鉴权失败，不抛 500。开发前端必须走 Vite 同源代理，避免 `localhost:5173 → 127.0.0.1:8787` 的跨站 cookie 问题。

---

## 七、还没做

| 项                                             | 批次 |
| ---------------------------------------------- | ---- |
| 新前端其余弹窗、剩余黄金路径、三尺寸与真机验收 | P3b  |
| 按表内容下发 `/content/:table`                 | P5   |
| 管理页完整表编辑、diff、灰度与看数             | P5   |
| Sentry、审计告警、备份演练                     | P6   |
| 多实例限流上 Redis、生产部署与旧版切流         | P6   |

---

## 八、目录

```text
apps/api/
├─ db/001_init.sql        建表（可重复执行）
├─ scripts/db-init.ts     建表命令
├─ scripts/db-seed.ts     演示数据
├─ src/
│  ├─ env.ts              配置唯一真源（zod 启动即校验）
│  ├─ db.ts               Postgres 查询/事务入口
│  ├─ db-pglite.ts        PGlite 适配器
│  ├─ open-db.ts          按 DB_DRIVER 选择数据库
│  ├─ app.ts              组装 Fastify（可注入 db，便于测试）
│  ├─ server.ts           启动与优雅关闭
│  ├─ lib/{password,tokens,save,score,errors,replay}.ts
│  ├─ repo/{users,refresh,saves,runs}.ts
│  └─ routes/{health,auth,saves,runs,leaderboard}.ts
└─ test/{helpers,auth,saves,runs,replay,leaderboard,unit}.test.ts
```
