#!/usr/bin/env node
/**
 * 内容抽取器（一次性，可重跑）
 *
 * 做四件事，全部可重复执行且结果稳定（同样的 wxcs3-data.js 一定产出同样的文件）：
 *
 *   1. 在 vm 里执行旧 `wxcs3-data.js`，拿到 `window.WXCS3_DATA`（116 张表）。
 *      不手抄、不正则抠字面量——数据文件里有一堆转义与换行，手抄必丢东西。
 *   2. 按 10 个域切成 `packages/content/tables/<domain>.json`。
 *   3. 从**真实数据**推断一份类型快照 `tables.schema.json`（每表一份 shape）。
 *      这份快照是**签入仓库的契约**：CI 拿它校验 JSON，数据改坏了类型当场红。
 *      注意它不是"运行时再推断一遍"——那样等于自己验自己，永远通过。
 *   4. 生成 `src/tables.generated.ts`（静态 import 所有域文件）与 `tables/meta.json`（计数、文本量、指纹）。
 *
 * 用法：
 *   node tools/extract-content.mjs           # 写入
 *   node tools/extract-content.mjs --check   # 只比对，不写（CI 用）
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifest = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'tools', 'legacy-manifest.json'), 'utf8'),
);
const dataFile = manifest.core.find((item) => item.role === 'data').file;
const SRC = path.join(ROOT, dataFile);
const OUT = path.join(ROOT, 'packages', 'content');
const TABLES_DIR = path.join(OUT, 'tables');
const CHECK = process.argv.includes('--check');

/** 表 → 域。域的名字与方案 §2 的 commands 分组对齐，方便 P2 按域搬命令。 */
const DOMAINS = {
  meta: [
    'STATS',
    'CULTIVATION',
    'LOG_CATS',
    'TUTORIAL_STEPS',
    'ACH_TIERS',
    'ACHIEVEMENTS',
    'ACH_MEMORY',
    'VERSES',
    'PATHS',
    'GOALS',
    'ENDINGS',
    'UNLOCK_XIAN',
    'UNLOCK_SHEN',
  ],
  realm: [
    'XIAN_REALMS',
    'XIANJI',
    'LINGQI',
    'BREAK_BASE',
    'QUENCH',
    'CAP_BASE',
    'CAP_STAGE_STEP',
    'GUOWEI',
    'GUOWEI_RANK',
    'ANCHOR_TYPES',
    'ANCHOR_STATES',
    'ANCHOR_STATUS',
    'DAOGONG_CAP',
    'SHENTONG_GRANT',
    'STAT_TIER',
    'INSIGHT_LINES',
    'RENCAI',
  ],
  char: [
    'ROOTS',
    'ELEMENTS',
    'MUT_ELEMENTS',
    'BODIES',
    'TALENTS',
    'ORIGINS',
    'FAXIANG',
    'ZODIAC_CLASH',
    'QI_TO_DAOTONG',
  ],
  gongfa: [
    'GONGFA',
    'GONGFA_TIERS',
    'GONGFA_EXT',
    'DAOTONG',
    'DAOTONG_CLASS',
    'DAOTONG_TEMPER',
    'SANXUAN',
    'SHENTONG',
    'SKILLS',
    'SKILL_PRICE',
    'COMBOS',
    'SHIXIU',
  ],
  combat: [
    'INTENTS',
    'COMBAT_TEXT',
    'FOE_STYLES',
    'FOE_LOOT',
    'TRIBULATION',
    'TRIB_WEIGHT',
    'TIANJIANG',
    'DIZHA',
  ],
  craft: [
    'RECIPES',
    'MATERIAL_EXT',
    'PILL_EXT',
    'TALISMANS',
    'ARTIFACT_EXT',
    'ARRAY_DISKS',
    'NATAL_FORMS',
    'DIVINE_ARTIFACTS',
    'VOTIVE_ITEMS',
    'CRAFT_LEVELS',
    'CRAFT_REALM_GATE',
    'CRAFT_BOOKS',
    'CRAFT_ARTS',
    'QUALITY',
  ],
  economy: [
    'SHOP',
    'SHOP_GONGFA',
    'SHOP_CATS',
    'SELL_CHANNELS',
    'FIXED_COST',
    'EXCHANGE',
    'MIAO_UP',
    'XIANG_GONG',
    'CLAN_INDUSTRIES',
  ],
  social: [
    'NPC_POOL',
    'FAVOR_TIERS',
    'SECT',
    'CLAN',
    'GATE',
    'HOOKS',
    'HOOK_DEBUFF',
    'LITURGY',
    'TRANSMISSIONS',
    'DISCIPLE_LIMIT',
    'DISCIPLE_TEACH',
    'DISCIPLE_STAGE',
    'BEAST_STOCK',
    'BEAST_BARN',
    'BEAST_BOND',
    'BEAST_CARE',
  ],
  world: ['REGIONS', 'SCENES', 'SCENES_SPECIAL', 'DAOSHU', 'ENCOUNTERS', 'EVENTS', 'SCRIPTS'],
  shinto: [
    'PIETY',
    'PILLARS',
    'POSITIONS',
    'MIAO_COEFF',
    'QIHE',
    'LU',
    'SHENWEI',
    'ZHENJUN',
    'RITUALS',
    'SHENG',
    'FOLLOW_LIMIT',
  ],
};

/**
 * 内容层补充表：不在旧 `wxcs3-data.js` 里，但必须随域产物一起签入。
 *
 * 为什么写在这里而不是手改 `packages/content/tables/combat.json`：
 * 域 JSON 是 `write()` 整体覆盖的产物，手改会在下一次 `npm run build` 被静默抹掉，
 * 而 `--check` 只比对旧数据，手改的那一行会永远「看起来是最新的」。
 * 放进补充表后，改动走「改脚本 → 重跑 → 产物随旧数据一起被 --check 守住」。
 *
 * 代价是 combat 域比其他域多一张表：`generate-dungeons.mjs` / `generate-plan-b.mjs`
 * 的基线与总数会跟着 +1（128 → 129），两处已同步。
 */
const EXTRA_TABLES = {
  combat: {
    /**
     * 战斗上限表（《战斗与经济优化方案》§3.1 / 路线图第 2 周）。
     *
     * 键名逐字取自规则层 `packages/core/src/rules/combat-caps.ts` 的 TABLE_KEYS：
     * 改一个名字，规则层就会**静默**回落到 DEFAULT_COMBAT_CAPS——表看着还在，其实没人读。
     * 所以 validate.ts 对「缺键」与「多键」都报错，不给自己留这个口子。
     */
    COMBAT_CAPS: {
      PLAYER_GUARD_CAP: 0.95,
      SHRED_CAP: 1.0,
      BURN_MUL_CAP: 2.0,
      POISON_PCT_CAP: 0.08,
      HEAL_BONUS_CAP: 1.0,
      CTRL_IMMUNE_TURNS: 3,
      MAX_TICKS: 400,
    },
    /**
     * 敌人基准表（《战斗与经济优化方案》§3.2 / 路线图第 3 周）。
     *
     * 此前普通敌人没有绝对属性：cmdStartCombat 用「玩家战力 × 0.55~1.55 橡皮筋」
     * 反推 foePower，再 min(..., 境界 power) 截断——TTK 与境界脱钩，改表也调不动。
     * 秘境 Boss 早就有 bossHp/bossPower（dungeons.json），本表把这套字段**推广**
     * 到普通敌人，而不是新建一套注入机制。
     *
     * 模板按「6 境界 × 3 位格」= 18 条，数值锚定 XIAN_REALMS[].power：
     *   - power = 境界 power × {低 0.55 / 中 1.0 / 高 1.7}
     *   - hp    = power × 2.2 + 40（低境界留足 TTK，高境界不让一刀秒）
     *   - rank  = 境界累积阶段数 + 位格偏移
     * styleId 引用现成的 FOE_STYLES（剑/法/体/鬼），不重复造招式表。
     *
     * 注意：本表只提供**基准**，cmdStartCombat 仍保留橡皮筋作为缺表回落，
     * 所以旧存档、旧内容包与单测夹具不会因为少这张表就跑不起来。
     */
    // 延迟求值：FOE_BASE 依赖 legacy 的 XIAN_REALMS，模块级求值时数据还没载入，
    // 直接写 buildFoeBase() 会静默得到空表（本表就曾因此生成 0 条）。
    FOE_BASE: buildFoeBase,
    /**
     * 术法每场次数上限（《战斗与经济优化方案》§3.2 / 路线图第 3 周 `SKILLS.uses`）。
     *
     * 为什么不直接给 `SKILLS` 加 `uses` 字段：`SKILLS` 是 legacy 逐表 deepEqual 的
     * 基线表（`legacy-parity.test.ts`），给它加字段会让"旧表未改写"这条断言失效，
     * 而那条断言正是 legacy 移植正确性的主要证据。改用独立小表按 **name** 关联，
     * 规则层查不到就当"不限次"，旧内容包与旧存档行为不变。
     *
     * 取值原则：`mul` 越高次数越少。直取（1.0）与五行常法（1.15~1.45）不限次，
     * 只约束 1.5 以上的强招——这才是"强招有限、普招无限"的本意。
     */
    SKILL_USES: [
      { name: '流转剑罡', uses: 4 },
      { name: '惊雷引', uses: 3 },
      { name: '血炼神光', uses: 3 },
      { name: '白骨飞剑', uses: 2 },
      { name: '镇压八方', uses: 2 },
      { name: '玄珠坠月', uses: 2 },
      { name: '神霄御剑', uses: 1 },
    ].map((row) => ({ ...row, id: 'su_' + row.name })),
  },
};

/**
 * 生成 FOE_BASE 的 18 条模板。
 *
 * 写成函数而不是字面量，是因为数值必须跟着 XIAN_REALMS[].power 走：
 * 策划调境界战力时，敌人基准应自动跟上，否则又回到「两套绝对值并存」。
 * 这里从刚载入的 legacy 数据取 XIAN_REALMS，保证同一次抽取内自洽。
 */
function buildFoeBase() {
  // loadLegacyData() 返回的是 { data, ms } 包装，不是裸数据——直接当数据用会静默得到空表。
  const { data } = loadLegacyData();
  const realms = Array.isArray(data.XIAN_REALMS) ? data.XIAN_REALMS : [];
  const styles = ['sword', 'fa', 'body', 'gui'];
  const styleNames = { sword: '散修剑客', fa: '游方法修', body: '锻体力士', gui: '野祀孤魂' };
  // mul 是敌人战力相对「该境界玩家战力」的倍率。
  // 上限定在 1.25：再高会让 ratio 掉到 0.89 以下，敌人伤害被放大 1.1 倍以上，
  // 与「同境界强敌」的定位相符；超过 1.5 就进入碾压区（实测 1:16）。
  const tiers = [
    { key: 'low', label: '寻常', mul: 0.75, rankShift: 0 },
    { key: 'mid', label: '老练', mul: 1.0, rankShift: 0 },
    { key: 'high', label: '强横', mul: 1.25, rankShift: 0 },
  ];
  const rows = [];
  realms.forEach((realm, idx) => {
    const styleId = styles[idx % styles.length];
    for (const tier of tiers) {
      /**
       * power 必须贴近「该境界玩家的实际战力」，否则 ratio 会贴下限放大敌人伤害。
       *
       * 数学事实（combat-effects.ts:195）：敌人伤害 = 玩家hpMax × 0.15 / ratio，
       * ratio = clamp(0.35, 2.5, sqrt(玩家战力 / 敌人战力))。
       * 玩家刚进某境界时战力约等于该境界 power（computePower 的 idx 分支），
       * 若把敌人 power 直接设成 realm.power × 1.7，ratio 会被压到 0.77，
       * 敌人伤害 ×1.3；设成远高于玩家战力时 ratio 贴 0.35，伤害 ×2.9。
       * 实测最弱档（power=4，ratio=1.0）敌我损伤接近对称；强横档（power=14，
       * ratio=0.53）就崩到 1:16。所以三档围绕 realm.power 小幅摆动即可。
       */
      const power = Math.max(1, Math.round(Number(realm.power ?? 10) * tier.mul));
      /**
       * rank 决定"位格压制"（gapMul）：combatGap >= 2 时敌人伤害 ×1.6、玩家伤害 ×0.15。
       *
       * 这里踩过一次：原先把 rank 写成「境界累积阶段 + 位格偏移」，胎息期玩家 rank=0
       * 而"老练"档敌人 rank=3 → gap=3 → 玩家打敌人只剩 15% 伤害、敌人打玩家 +60%，
       * 实测单次伤害 5 vs 67（1:13）。那不是数值调不好，是位格差被设计成了 3 档。
       *
       * 正确口径：同境界敌人的 rank 应贴近玩家当前位格，只让"强横"档略高一档，
       * 保留"打不过要跑"的压力，但不制造碾压。位格压制留给跨境界的敌人。
       */
      rows.push({
        id: 'foe_r' + idx + '_' + tier.key,
        name: styleNames[styleId] + '·' + tier.label,
        realm: idx,
        // gapMul 的台阶是 gap>=1（×1.6 / ×0.45）与 gap>=2（×1.6 / ×0.15）。
        // 三档只跨 0 / 1 / 1，让"强横"档恰好压一档（玩家伤害 ×0.45），
        // 不进入 gap>=2 的碾压区间——那档留给跨境界的强敌。
        // 同境界敌人统一用境界起始 rank：让 gapMul 落在 gap=0（无压制）。
        // 位格压制留给跨境界的强敌（秘境 Boss 等显式注入 rank 的场景）。
        rank: idx * 6,
        hp: Math.max(60, Math.round(power * 2.2 + 40)),
        power,
        styleId,
        loot: { stonesMin: 20 + idx * 40, stonesMax: 60 + idx * 120 },
      });
    }
  });
  return rows;
}
function loadLegacyData() {
  const code = fs.readFileSync(SRC, 'utf8');
  const sandbox = {
    window: {},
    console,
    Math,
    Object,
    Array,
    JSON,
    String,
    Number,
    Boolean,
    Date,
    RegExp,
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  const started = Date.now();
  vm.runInContext(code, sandbox, { filename: SRC, timeout: 20_000 });
  const data = sandbox.window.WXCS3_DATA;
  if (!data || typeof data !== 'object') throw new Error('wxcs3-data.js 没有导出 WXCS3_DATA');
  // 内容包只承诺纯 JSON；函数与 undefined 不进入快照，否则 Zod 4 会把它们误判为必填。
  return { data: JSON.parse(JSON.stringify(data)), ms: Date.now() - started };
}

/* ---------- 2. 类型快照 ---------- */
const kindOf = (v) => {
  if (Array.isArray(v)) return 'array';
  if (v === null) return 'null';
  if (typeof v === 'number') return Number.isInteger(v) ? 'integer' : 'number';
  if (typeof v === 'string' || typeof v === 'boolean' || typeof v === 'object') return typeof v;
  return 'any';
};

/** 合并多个样本 → 一个 shape 节点。数组/对象逐层下钻，键的"可选"由出现次数决定。 */
function infer(samples) {
  const present = samples.filter((v) => v !== null && v !== undefined);
  const nullable = present.length !== samples.length || undefined;
  if (!present.length) return nullable ? { t: 'any', nullable } : { t: 'any' };

  const kinds = new Set(present.map(kindOf));
  // 整数与小数混排按 number 处理
  if (kinds.has('number') && kinds.has('integer')) kinds.delete('integer');
  if (kinds.size > 1) return nullable ? { t: 'any', nullable } : { t: 'any' };

  const kind = [...kinds][0];
  if (kind === 'array') {
    const items = present.flat();
    const node = { t: 'array', of: infer(items) };
    return nullable ? { ...node, nullable } : node;
  }
  if (kind === 'object') {
    const keys = new Map();
    for (const obj of present) {
      for (const k of Object.keys(obj)) {
        keys.set(k, (keys.get(k) || 0) + 1);
      }
      // 显式 undefined 也当作"这个键出现过"
      for (const k of Object.keys(obj)) if (obj[k] === undefined) keys.set(k, keys.get(k) || 1);
    }
    const fields = {};
    const optional = [];
    for (const [k, count] of keys) {
      const vals = present.map((o) => o[k]);
      fields[k] = infer(vals.filter((v) => v !== undefined));
      // 只要有一个样本缺这个键，就当成可选（旧代码里有大量条件字段）
      if (
        count < present.length ||
        present.some((o) => !(k in o)) ||
        vals.every((v) => v === undefined)
      )
        optional.push(k);
    }
    const node = optional.length ? { t: 'object', fields, optional } : { t: 'object', fields };
    return nullable ? { ...node, nullable } : node;
  }
  const node = { t: kind };
  return nullable ? { ...node, nullable } : node;
}

/**
 * 比率类键（*_CAP）一律按 number 签入，不用 infer 的 integer 判定。
 * 只放宽、不收紧：仍是数字，只是不接受「值恰好是整数就锁死成整数」这个副作用。
 */
function widenRatioCaps(table, node) {
  if (table !== 'COMBAT_CAPS' || !node || node.t !== 'object' || !node.fields) return node;
  const fields = { ...node.fields };
  for (const [key, child] of Object.entries(fields)) {
    if (/_CAP$/.test(key) && child && child.t === 'integer') fields[key] = { t: 'number' };
  }
  return { ...node, fields };
}

/* ---------- 3. 文本量与指纹 ---------- */
function walk(value, visit) {
  visit(value);
  if (Array.isArray(value)) value.forEach((v) => walk(v, visit));
  else if (value && typeof value === 'object') Object.values(value).forEach((v) => walk(v, visit));
}
function textChars(value) {
  let n = 0;
  walk(value, (v) => {
    if (typeof v === 'string') n += v.length;
  });
  return n;
}
function digestOf(obj) {
  return crypto.createHash('sha256').update(JSON.stringify(obj)).digest('hex').slice(0, 16);
}

/* ---------- 4. 输出 ---------- */
const write = (file, content) => {
  const abs = path.join(OUT, file);
  const next = typeof content === 'string' ? content : JSON.stringify(content, null, 2) + '\n';
  const prev = fs.existsSync(abs) ? fs.readFileSync(abs, 'utf8') : null;
  if (prev === next) return { file, changed: false };
  if (CHECK) return { file, changed: true };
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, next, 'utf8');
  return { file, changed: true };
};

function main() {
  const { data, ms } = loadLegacyData();
  const extraTables = Object.entries(EXTRA_TABLES).flatMap(([domain, tables]) =>
    Object.keys(tables).map((table) => ({ domain, table })),
  );
  const all = Object.keys(data);

  // 域覆盖必须严丝合缝：漏一张表 = 某条玩法在新架构里凭空消失，且没人会发现
  const mapped = Object.values(DOMAINS).flat();
  const dup = mapped.filter((t, i) => mapped.indexOf(t) !== i);
  const missing = all.filter((t) => !mapped.includes(t));
  const extra = mapped.filter((t) => !all.includes(t));
  if (dup.length || missing.length || extra.length) {
    throw new Error(
      `域映射不完整：\n  未归类：${missing.join(', ') || '无'}\n  表里没有：${extra.join(', ') || '无'}\n  重复：${dup.join(', ') || '无'}`,
    );
  }

  // 补充表不属于旧数据，单独查：域要存在，且不得与旧表重名——重名会静默覆盖真源。
  for (const { domain, table } of extraTables) {
    if (!DOMAINS[domain]) throw new Error(`补充表 ${table} 挂在不存在的域：${domain}`);
    if (DOMAINS[domain].includes(table)) throw new Error(`补充表 ${table} 与旧表重名`);
  }

  const results = [];
  const schema = {};
  let records = 0;
  let chars = 0;
  // 补充表的文本量单独计，不计入 chars —— chars 的契约是"与旧版 wxcs3-data.js 逐字一致"。
  let extraChars = 0;

  for (const [domain, tables] of Object.entries(DOMAINS)) {
    const bucket = {};
    for (const t of tables) {
      bucket[t] = data[t];
      schema[t] = infer([data[t]]);
      records += Array.isArray(data[t]) ? data[t].length : 1;
      chars += textChars(data[t]);
    }
    // 补充表追加在域内末尾，键序稳定，产物 diff 只多一张表。
    for (const [t, raw] of Object.entries(EXTRA_TABLES[domain] ?? {})) {
      // 函数值表示"延迟求值"，用来支持依赖 legacy 数据的补充表。
      const value = typeof raw === 'function' ? raw() : raw;
      bucket[t] = value;
      // 补充表的文本量单独计，不进 chars：manifest.textChars 的契约是
      // "与旧版 wxcs3-data.js 逐字一致的文本量"，补充表不在旧版里。
      extraChars += textChars(value);
      // 比率类 cap 即使现值恰好是整数（1 / 2），也必须按 number 签入：
      // infer 会把它们判成 integer，下次想调成 1.2 就会被类型快照拒掉，
      // 而那时没人会想到问题出在快照而不是数据。
      schema[t] = widenRatioCaps(t, infer([value]));
      records += Array.isArray(value) ? value.length : 1;
    }
    results.push(write(path.join('tables', `${domain}.json`), bucket));
  }

  results.push(write('tables.schema.json', schema));

  const digest = digestOf(data);
  const tableNames = [...all, ...extraTables.map((item) => item.table)].sort();
  const generated = [
    '// AUTO-GENERATED by tools/extract-content.mjs — 不要手改，改脚本后重跑。',
    '// 每个 JSON 都是旧 wxcs3-data.js 的逐表搬运；校验见 src/validate.ts。',
    `import manifest from '../tables/manifest.json' with { type: 'json' };`,
    ...Object.keys(DOMAINS).map(
      (d) => `import ${d} from '../tables/${d}.json' with { type: 'json' };`,
    ),
    '',
    'export const CONTENT_MANIFEST = manifest;',
    '',
    'export const TABLE_GROUPS = {',
    ...Object.keys(DOMAINS).map((d) => `  ${d},`),
    '} as const;',
    '',
    `export const TABLE_NAMES = ${JSON.stringify(tableNames, null, 2)} as const;`,
    '',
    'export type TableName = (typeof TABLE_NAMES)[number];',
    '',
  ].join('\n');
  results.push(write(path.join('src', 'tables.generated.ts'), generated));

  const meta = {
    contentVersion: '0.1.0',
    digest,
    tables: all.length + extraTables.length,
    extras: extraTables.map((item) => item.table),
    records,
    textChars: chars,
    extraChars,
    // 域计数要含补充表，否则 domains.combat 会比 combat.json 的实际表数少一张。
    domains: Object.fromEntries(
      Object.entries(DOMAINS).map(([d, t]) => [
        d,
        t.length + Object.keys(EXTRA_TABLES[d] ?? {}).length,
      ]),
    ),
  };
  results.push(write(path.join('tables', 'manifest.json'), meta));

  const changed = results.filter((r) => r.changed);
  console.log(
    `${CHECK ? '校验' : '抽取'}完成：${all.length + extraTables.length} 表 / ${records} 条 / 文本 ${chars} 字 / 指纹 ${digest}（${ms}ms）`,
  );
  if (CHECK) {
    if (changed.length) {
      console.error('以下产物与旧数据不一致，请重跑 node tools/extract-content.mjs：');
      changed.forEach((c) => console.error('  · ' + c.file));
      process.exit(1);
    }
    console.log('内容产物与 wxcs3-data.js 一致。');
    return;
  }
  console.log(changed.length ? `写入 ${changed.length} 个文件。` : '产物无变化。');
  for (const c of changed) console.log('  · ' + c.file);
}

main();
