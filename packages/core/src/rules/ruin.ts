import type { CmdCtx } from '../engine/ctx.ts';
import { CoreError } from '../errors.ts';
import { gameView } from '../state/view.ts';
import { advanceCultivationTime } from './cultivate.ts';
import { RELICS, type RelicDef } from './relics.ts';

export interface RuinSite {
  id: string;
  name: string;
  region: string;
  minRealm: number;
  relic: string;
  gongfa: string;
  book: string;
  desc: string;
  guard: string;
  chamber: string;
}
export const RUIN_SITES: RuinSite[] = [
  {
    id: 'yaowang_gu',
    name: '药王谷遗址',
    region: 'qingyue',
    minRealm: 0,
    relic: 'yaowang_lu',
    gongfa: 'changchun',
    book: 'xuanjing',
    desc: '药庐塌了半边，灶膛里还有一层冷灰。墙上挂着一排空药囊，绳结都朝着同一个方向。',
    guard: '一具抱着药箱的枯骨，指节还扣在箱扣上。',
    chamber: '石台上摆着一只小炉，炉底有一圈早干了的药痕。',
  },
  {
    id: 'jianzhong',
    name: '北原剑冢',
    region: 'beiyuan',
    minRealm: 1,
    relic: 'jianzhong_feng',
    gongfa: 'xuanyuan',
    book: 'renzu',
    desc: '雪地里斜插着数不清的断剑，剑柄一律朝南。风过时，铁片互相碰出很轻的声。',
    guard: '一个披着旧甲的影子坐在剑丘顶，膝上横着一柄没有鞘的剑。',
    chamber: '剑丘中央留着一道石缝，缝里横着一截断锋。',
  },
  {
    id: 'guixu',
    name: '归墟水眼',
    region: 'xisha',
    minRealm: 2,
    relic: 'guixu_jing',
    gongfa: 'tunhai',
    book: 'jiuhuan',
    desc: '沙丘背面有一口井，井水比井口还高，却一滴也不溢出来。',
    guard: '水里立着一个人形，通体透明，只有心口一点浑浊。',
    chamber: '井底石室里悬着一面水镜，镜面朝下，映着天。',
  },
  {
    id: 'tianji_ta',
    name: '天机残塔',
    region: 'zhongzhou',
    minRealm: 2,
    relic: 'tianji_pan',
    gongfa: 'meihua',
    book: 'meihua',
    desc: '塔身裂成三截，却还站着。每一层的窗都朝着不同的时辰。',
    guard: '一个没有五官的铜人守着塔门，手里托着一枚活着的罗盘。',
    chamber: '顶层只剩一张石案，案上刻着半局没下完的棋。',
  },
  {
    id: 'leiyuan',
    name: '雷渊古台',
    region: 'nanyue',
    minRealm: 3,
    relic: 'leiyuan_ding',
    gongfa: 'zixiao',
    book: 'jiuhuan',
    desc: '焦黑的台基一层层往下，像被雷从天上劈出来的台阶。空气里有铁被烧过的味道。',
    guard: '台心立着一具石俑，石缝里还在冒细小的电弧。',
    chamber: '古台最深处钉着一枚骨钉，钉下的地面裂成蛛网。',
  },
  {
    id: 'xuehe',
    name: '血河古渡',
    region: 'nanyue',
    minRealm: 4,
    relic: 'xuehe_deng',
    gongfa: 'jujing',
    book: 'renzu',
    desc: '河是红的，却没有血腥味。渡口停着一条空船，船头挂着一盏不亮的灯。',
    guard: '船夫的斗笠压得很低，手里那根篙比船还长。',
    chamber: '河心沙洲上有一盏孤灯，灯油是暗红色的。',
  },
  {
    id: 'taixu_gong',
    name: '太虚残宫',
    region: 'zhongzhou',
    minRealm: 5,
    relic: 'taixu_yin',
    gongfa: 'taixu',
    book: 'jiuhuan',
    desc: '宫门只剩两根柱子，柱上刻的却不是文字，是一层压着一层的剑痕。',
    guard: '宫门里站着一位穿旧朝服的人，见了你，只抬手做了一个「请」的姿势。',
    chamber: '正殿中央悬着一枚残印，印面缺了一角，仍有极淡的光。',
  },
];
export interface RuinChoice {
  key: string;
  label: string;
  note: string;
  disabled?: string;
  rate?: number;
}
function rec(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}
function arr(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}
function num(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}
const clamp = (value: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, value));
const siteOf = (id: string): RuinSite | undefined => RUIN_SITES.find((site) => site.id === id);
const relicOf = (id: string): RelicDef | undefined => RELICS.find((relic) => relic.id === id);
function log(ctx: CmdCtx, text: string, cls: '' | 'good' | 'danger' = ''): void {
  ctx.emit({ type: 'log', text, cls, cat: 'enc' });
}
function play(ctx: CmdCtx): Record<string, unknown> {
  if (ctx.s.meta.phase !== 'play') throw new CoreError('COMMAND_PRECONDITION', '当前不可探索遗迹');
  return gameView(ctx.s);
}
function row(ctx: CmdCtx, key: string, id: string): Record<string, unknown> {
  return rec((Array.isArray(ctx.c[key]) ? ctx.c[key] : []).find((value) => rec(value).id === id));
}
function ledger(ctx: CmdCtx, amount: number, label: string): void {
  const view = gameView(ctx.s);
  const book = rec(view.ledger);
  const expense = arr(book.expense);
  expense.push({ label, amount });
  book.expense = expense;
  view.ledger = book;
}
function pay(ctx: CmdCtx, amount: number): boolean {
  const view = gameView(ctx.s);
  if (num(view.stones) < amount) return false;
  view.stones = num(view.stones) - amount;
  ledger(ctx, amount, '遗迹开销');
  return true;
}
function unknownSite(view: Record<string, unknown>, fitOnly = true): RuinSite | undefined {
  const known = rec(view.ruinsKnown);
  const list = RUIN_SITES.filter(
    (site) => !known[site.id] && (!fitOnly || site.minRealm <= num(view.xRealm) + 1),
  ).sort((a, b) => a.minRealm - b.minRealm);
  return list[0];
}
export function revealRuin(view: Record<string, unknown>, id?: string): RuinSite | undefined {
  const site = id ? siteOf(id) : unknownSite(view);
  if (!site) return undefined;
  const known = rec(view.ruinsKnown);
  known[site.id] = true;
  view.ruinsKnown = known;
  return site;
}
export function ruinInfo(view: Record<string, unknown>) {
  const known = rec(view.ruinsKnown),
    cleared = rec(view.ruinsCleared),
    current = rec(view.ruin);
  return {
    sites: RUIN_SITES.map((site) => ({
      ...site,
      known: !!known[site.id],
      cleared: !!cleared[site.id],
    })),
    relics: RELICS.map((relic) => ({ ...relic, owned: arr(view.relics).includes(relic.id) })),
    current: current.site
      ? {
          site: siteOf(String(current.site)),
          index: num(current.i),
          seq: arr(current.seq).map(String),
          tail: !!current.tail,
        }
      : null,
  };
}
export function ruinNodeText(site: RuinSite, type: string): string {
  const text: Record<string, string> = {
    entry: `${site.desc} 断碑上有一行认不全的字。风从里面出来，带着铁锈和旧香。`,
    trap: '甬道比外面窄了一掌，两壁嵌着看不出用途的铜片。走到一半，身后「嗒」地响了一声。',
    lore: '墙上有一幅没画完的壁画：一群人围着一口井，井里伸出一只手。颜料早已发黑，那只手却还像在动。',
    fork: '前面分成两条道。左边低矮，风从里面直吹出来；右边绕远，石阶上积着厚灰，很久没人走过。',
    trade:
      '一个没有脸的陶俑坐在路中，面前摆着两件旧物。它不抬头，只在你说完话后，把一只陶手翻了过来。',
    guard: `${site.guard} 它没有立刻动，只是把路让出一半——另一半，得你自己挣。`,
    relic: `${site.chamber} 你走到近前，才看清这里还有三样东西可以带走，但只拿得动一样。`,
  };
  return text[type] ?? '';
}
export function ruinChoices(
  view: Record<string, unknown>,
  site: RuinSite,
  type: string,
): RuinChoice[] {
  const stats = rec(view.stats),
    benming = rec(view.benming),
    hasBeast = arr(view.barn).length > 0;
  if (type === 'entry') return [{ key: 'step', label: '往里走', note: '已经把命押在门槛上了' }];
  if (type === 'fork') {
    if (site.id === 'guixu') {
      return [
        { key: 'guixu_dive', label: '水眼潜入', note: '少走一个节点 · 灵力 −15%' },
        { key: 'guixu_bank', label: '沙堤绕行', note: '悟性经验 +2 · 灵力 +10%' },
        { key: 'guixu_break', label: '引水破禁', note: '灵石 +120 · 气血 −10%' },
      ];
    }
    return [
      { key: 'left', label: '走左边低道', note: '少走一个节点 · 气血 −5%' },
      { key: 'right', label: '走右边旧道', note: '悟性经验 +2' },
    ];
  }
  if (type === 'trap') {
    const speed = clamp(
      0.42 +
        num(stats.speed, 8) * 0.025 -
        site.minRealm * 0.02 +
        (num(benming.tier) >= 2 ? 0.05 : 0) +
        (hasBeast ? 0.04 : 0),
      0.2,
      0.92,
    );
    const insight = clamp(0.3 + num(stats.insight, 8) * 0.03 - site.minRealm * 0.02, 0.15, 0.9);
    const choices: RuinChoice[] = [
      {
        key: 'speed',
        label: '以步法避开',
        note: `约 ${Math.round(speed * 100)}% · 失败气血 −15%`,
        rate: speed,
      },
      {
        key: 'insight',
        label: '以神识看破',
        note: `约 ${Math.round(insight * 100)}% · 失败灵力 −30%`,
        rate: insight,
      },
    ];
    if (num(benming.tier) >= 2)
      choices.push({ key: 'benming', label: '本命护身', note: '必过 · 器损 +8' });
    if (hasBeast) choices.push({ key: 'beast', label: '放灵兽探路', note: '必过 · 亲密 −2' });
    return choices;
  }
  if (type === 'lore') {
    const choices: RuinChoice[] = [
      { key: 'read', label: '细读壁画', note: '悟性 +1 · 悟性经验 +2' },
      { key: 'rub', label: '拓下纹样', note: '灵石 +80~200' },
      { key: 'rest', label: '只歇一歇', note: '灵力回复 20%' },
    ];
    if (hasBeast)
      choices.push({
        key: 'beast_forage',
        label: '遣灵兽寻物',
        note: '灵石 +70~150 · 亲密 −1',
      });
    if (site.id === 'jianzhong') {
      choices.push(
        { key: 'sword_body', label: '北原断剑 · 淬心', note: '悟性经验 +6 · 记下断剑归宿' },
        { key: 'sword_return', label: '北原断剑 · 回剑', note: '气血灵力全满 · 灵石 +160' },
        { key: 'sword_melt', label: '北原断剑 · 融锋', note: '灵石 +240 · 悟性经验 +3' },
      );
    }
    return choices;
  }
  if (type === 'trade') {
    const cost = 120 + site.minRealm * 80;
    return [
      {
        key: 'buy',
        label: '以灵石换古修遗泽',
        note: `${cost} 石 · 气血与灵力各回 35%`,
        ...(num(view.stones) < cost ? { disabled: '灵石不足' } : {}),
      },
      { key: 'no', label: '不理陶俑', note: '从它身边绕过去' },
    ];
  }
  if (type === 'guard') {
    const base = clamp(
      0.36 +
        (num(view.xRealm) - site.minRealm) * 0.14 +
        num(stats.heart, 8) * 0.012 +
        (num(benming.tier) >= 2 ? 0.04 : 0) +
        (hasBeast ? 0.04 : 0),
      0.2,
      0.92,
    );
    const intel = clamp(0.32 + num(stats.insight, 8) * 0.03, 0.15, 0.88),
      cost = 120 + site.minRealm * 80;
    const choices: RuinChoice[] = [
      {
        key: 'fight',
        label: '正面斗一场',
        note: `约 ${Math.round(base * 100)}% · 胜则得灵石`,
        rate: base,
      },
    ];
    if (arr(view.disciples).length)
      choices.push({
        key: 'disciple',
        label: '让弟子掠阵',
        note: `约 ${Math.round(clamp(base + 0.1, 0.2, 0.94) * 100)}% · 亲密下降`,
        rate: clamp(base + 0.1, 0.2, 0.94),
      });
    if (hasBeast)
      choices.push({
        key: 'beast_guard',
        label: '灵兽护主突围',
        note: '约 86% · 胜得灵石，亲密 −2',
        rate: 0.86,
      });
    choices.push(
      { key: 'talk', label: '以言智取', note: `约 ${Math.round(intel * 100)}%`, rate: intel },
      {
        key: 'pay',
        label: '留下买路财',
        note: `${cost} 石 · 必过`,
        ...(num(view.stones) < cost ? { disabled: '灵石不足' } : {}),
      },
      { key: 'detour', label: '绕远路', note: '多花一旬 · 不伤不损' },
    );
    return choices;
  }
  return [];
}
function makeSeq(ctx: CmdCtx): string[] {
  const depth = 5 + Math.floor(ctx.rng.next() * 3);
  return depth === 5
    ? ['entry', 'trap', 'fork', 'guard', 'relic']
    : depth === 6
      ? ['entry', 'trap', 'lore', 'fork', 'guard', 'relic']
      : ['entry', 'trap', 'lore', 'fork', 'trade', 'guard', 'relic'];
}
function next(ctx: CmdCtx, extra = 0): void {
  const view = gameView(ctx.s),
    run = rec(view.ruin);
  run.i = num(run.i) + 1;
  view.ruin = run;
  advanceCultivationTime(ctx, 1 + extra);
  if (ctx.s.meta.phase !== 'play') view.ruin = null;
}
export function startRuin(ctx: CmdCtx, id: string): void {
  const view = play(ctx),
    site = siteOf(id);
  if (!site || view.ruin) throw new CoreError('COMMAND_PRECONDITION', '遗迹不存在或正在探索');
  if (!rec(view.ruinsKnown)[id] || rec(view.ruinsCleared)[id])
    throw new CoreError('COMMAND_PRECONDITION', '尚无线索或已探尽');
  if (view.place !== site.region || num(view.xRealm) < site.minRealm)
    throw new CoreError('COMMAND_PRECONDITION', '地点或境界未至');
  const tail = num(view.karma) >= 60 && ctx.rng.next() < 0.35;
  view.ruin = { site: id, seq: makeSeq(ctx), i: 0, tail };
  advanceCultivationTime(ctx, 1);
  if (ctx.s.meta.phase !== 'play') view.ruin = null;
  else if (tail) log(ctx, '进洞之前，你回头看了一眼——远处有人停住了脚。', 'danger');
}
export function searchRuin(ctx: CmdCtx): void {
  const view = play(ctx);
  if (view.ruin) throw new CoreError('COMMAND_PRECONDITION', '先把这一处走完');
  advanceCultivationTime(ctx, 1);
  if (ctx.s.meta.phase !== 'play') return;
  const site = revealRuin(view);
  if (!site) {
    view.stones = num(view.stones) + 120;
    view.insightXp = num(view.insightXp) + 2;
    log(ctx, '旧图翻尽，只剩些没用的边角。你换了一百二十石，记下一点旧闻。');
  } else log(ctx, `你按旧图摸到${site.name}。断碑还在，门口的风还在。`, 'good');
}
export function stepRuin(ctx: CmdCtx): void {
  const view = play(ctx),
    run = rec(view.ruin);
  if (arr(run.seq)[num(run.i)] !== 'entry')
    throw new CoreError('COMMAND_PRECONDITION', '此处不能直接前进');
  next(ctx);
}
export function chooseRuin(ctx: CmdCtx, kind: string, choice: string): void {
  const view = play(ctx),
    run = rec(view.ruin),
    site = siteOf(String(run.site));
  if (!site || arr(run.seq)[num(run.i)] !== kind)
    throw new CoreError('COMMAND_PRECONDITION', '此处无此选择');
  const stats = rec(view.stats),
    benming = rec(view.benming);
  if (kind === 'fork') {
    if (site.id === 'guixu' && choice === 'guixu_dive') {
      const seq = arr(run.seq);
      const following = seq[num(run.i) + 1];
      if (following && following !== 'relic') seq.splice(num(run.i) + 1, 1);
      run.seq = seq;
      view.mp = Math.max(0, num(view.mp) - Math.round(num(view.mpMax) * 0.15));
      log(ctx, '你屏息从水眼暗流潜过，省了一段路，灵力消耗 15%。');
    } else if (site.id === 'guixu' && choice === 'guixu_bank') {
      view.insightXp = num(view.insightXp) + 2;
      view.mp = Math.min(num(view.mpMax), num(view.mp) + Math.round(num(view.mpMax) * 0.1));
      log(ctx, '你顺沙堤缓行，沿途潮痕暗合阵理：悟性经验 +2，灵力回一成。', 'good');
    } else if (site.id === 'guixu' && choice === 'guixu_break') {
      view.stones = num(view.stones) + 120;
      view.hp = Math.max(1, num(view.hp) - Math.round(num(view.hpMax) * 0.1));
      log(ctx, '你引水冲开旧禁，震伤经脉换得暗匣灵石：灵石 +120，气血 −10%。');
    } else if (choice === 'left') {
      const seq = arr(run.seq);
      const following = seq[num(run.i) + 1];
      if (following && following !== 'relic') seq.splice(num(run.i) + 1, 1);
      run.seq = seq;
      view.hp = Math.max(1, num(view.hp) - Math.round(num(view.hpMax) * 0.05));
      log(ctx, '你贴着低道钻过去，肩背擦掉一层皮（气血 −5%），前面少走一段。');
    } else {
      view.insightXp = num(view.insightXp) + 2;
      log(ctx, '旧道很长，石阶上的灰一层压一层。你走完时，心里多了一点东西。');
    }
  } else if (kind === 'trap') {
    if (choice === 'benming') {
      if (num(benming.tier) < 2) throw new CoreError('COMMAND_PRECONDITION', '本命未通灵');
      benming.dmg = num(benming.dmg) + 8;
      view.benming = benming;
      log(ctx, '本命法器浮在身前，替你挡下整片铜针（器损 +8）。', 'good');
    } else if (choice === 'beast') {
      const list = arr(view.barn);
      if (!list.length) throw new CoreError('COMMAND_PRECONDITION', '兽栏为空');
      const beast = rec(list[clamp(Math.trunc(num(view.warBeast)), 0, list.length - 1)]);
      beast.bond = Math.max(0, num(beast.bond) - 2);
      log(
        ctx,
        `${String(beast.name ?? '灵兽')}先一步窜出去，铜片都扎在它经过的地方（亲密 −2）。`,
        'good',
      );
    } else {
      const option = ruinChoices(view, site, kind).find((item) => item.key === choice);
      if (!option) throw new CoreError('COMMAND_PRECONDITION', '无此避法');
      const rate = option.rate ?? 0;
      if (ctx.rng.next() < rate) {
        if (choice === 'insight') view.insightXp = num(view.insightXp) + 2;
        log(
          ctx,
          choice === 'insight'
            ? '你看懂了铜片的排列，从中间穿过去。顺带记下了一点门道。'
            : '你踩着铜片的间隙过去，身后只落了几点火星。',
          'good',
        );
      } else if (choice === 'speed') {
        view.hp = Math.max(1, num(view.hp) - Math.round(num(view.hpMax) * 0.15));
        log(ctx, '铜片还是擦上了，气血 −15%。你咬着牙没停。', 'danger');
      } else {
        view.mp = Math.max(0, num(view.mp) - Math.round(num(view.mpMax) * 0.3));
        log(ctx, '神识探得太深，反被机关绞了一下，灵力 −30%。', 'danger');
      }
    }
  } else if (kind === 'lore') {
    if (choice === 'read') {
      stats.insight = clamp(num(stats.insight, 8) + 1, 1, 20);
      view.stats = stats;
      view.insightXp = num(view.insightXp) + 2;
      log(ctx, '你看出那只手不是求救，是在指路。悟性 +1。', 'good');
    } else if (choice === 'rub') {
      const gain = 80 + Math.floor(ctx.rng.next() * 121);
      view.stones = num(view.stones) + gain;
      log(ctx, `你把纹样拓在布上，回头卖了个好价：灵石 +${gain}。`, 'good');
    } else if (choice === 'beast_forage') {
      const list = arr(view.barn);
      if (!list.length) throw new CoreError('COMMAND_PRECONDITION', '兽栏为空');
      const beast = rec(list[clamp(Math.trunc(num(view.warBeast)), 0, list.length - 1)]);
      beast.bond = Math.max(0, num(beast.bond) - 1);
      const gain = 70 + Math.floor(ctx.rng.next() * 81);
      view.stones = num(view.stones) + gain;
      log(
        ctx,
        `${String(beast.name ?? '灵兽')}从石缝衔出一袋旧石：灵石 +${gain}（亲密 −1）。`,
        'good',
      );
    } else if (site.id === 'jianzhong' && choice === 'sword_body') {
      view.insightXp = num(view.insightXp) + 6;
      view.jianzhongSword = 'body';
      log(ctx, '你拔起半截北原断剑以神识磨砺，剑意入骨：悟性经验 +6。', 'good');
    } else if (site.id === 'jianzhong' && choice === 'sword_return') {
      view.hp = num(view.hpMax);
      view.mp = num(view.mpMax);
      view.stones = num(view.stones) + 160;
      view.jianzhongSword = 'return';
      log(ctx, '你将断剑插回剑丘，千锋轻鸣回礼：气血灵力全满，灵石 +160。', 'good');
    } else if (site.id === 'jianzhong' && choice === 'sword_melt') {
      view.stones = num(view.stones) + 240;
      view.insightXp = num(view.insightXp) + 3;
      view.jianzhongSword = 'melt';
      log(ctx, '你收起断剑残锋，拆出精铁与灵石：灵石 +240，悟性经验 +3。', 'good');
    } else {
      view.mp = Math.min(num(view.mpMax), num(view.mp) + Math.round(num(view.mpMax) * 0.2));
      log(ctx, '你靠着墙闭了会儿眼，灵力回了两成。');
    }
  } else if (kind === 'trade') {
    if (choice === 'buy') {
      const cost = 120 + site.minRealm * 80;
      if (!pay(ctx, cost)) throw new CoreError('COMMAND_PRECONDITION', '灵石不足');
      view.hp = Math.min(num(view.hpMax), num(view.hp) + Math.round(num(view.hpMax) * 0.35));
      view.mp = Math.min(num(view.mpMax), num(view.mp) + Math.round(num(view.mpMax) * 0.35));
      log(ctx, '陶俑收下灵石，把一只陶手按在你心口。气血与灵力各回三成半。', 'good');
    } else log(ctx, '你从陶俑身边绕过去，它也没有回头。');
  } else if (kind === 'guard') {
    const cost = 120 + site.minRealm * 80;
    if (choice === 'pay') {
      if (!pay(ctx, cost)) throw new CoreError('COMMAND_PRECONDITION', '灵石不足');
      log(ctx, '你把灵石放在地上，守关者让开半步。它连看都没看那袋钱。');
    } else if (choice === 'detour') {
      log(ctx, '你退回岔口，从另一侧绕过去。多花了一旬，但身上没添新伤。');
      next(ctx, 1);
      return;
    } else {
      const option = ruinChoices(view, site, kind).find((item) => item.key === choice);
      if (!option) throw new CoreError('COMMAND_PRECONDITION', '无此破关之法');
      if (choice === 'disciple') {
        const list = arr(view.disciples);
        const alive = list.map(rec).find((item) => item.alive !== false);
        if (!alive) throw new CoreError('COMMAND_PRECONDITION', '没有可带的弟子');
        alive.bond = Math.max(0, num(alive.bond) - 2);
      } else if (choice === 'beast_guard') {
        const list = arr(view.barn);
        if (!list.length) throw new CoreError('COMMAND_PRECONDITION', '兽栏为空');
        const beast = rec(list[clamp(Math.trunc(num(view.warBeast)), 0, list.length - 1)]);
        beast.bond = Math.max(0, num(beast.bond) - 2);
      }
      const rate = option.rate ?? 0,
        win = ctx.rng.next() < rate;
      if (win) {
        const gain = 100 + site.minRealm * 120 + Math.floor(ctx.rng.next() * 81);
        view.stones = num(view.stones) + gain;
        view.insightXp = num(view.insightXp) + 2;
        log(ctx, `守关者收势退开。你在它身后的石缝里摸出一小袋旧钱：灵石 +${gain}。`, 'good');
      } else {
        const hurt = Math.max(1, Math.round(num(view.hpMax) * 0.28));
        view.hp = Math.max(1, num(view.hp) - hurt);
        view.mp = Math.max(0, num(view.mp) - 20);
        log(ctx, `你被逼退撞在墙上，气血 −${hurt}。守关者没有追，只是重新站回原处。`, 'danger');
      }
    }
  } else throw new CoreError('COMMAND_PRECONDITION', '此处无此选择');
  next(ctx);
}
export function takeRuin(ctx: CmdCtx, what: string): void {
  const view = play(ctx),
    run = rec(view.ruin),
    site = siteOf(String(run.site));
  if (!site || arr(run.seq)[num(run.i)] !== 'relic')
    throw new CoreError('COMMAND_PRECONDITION', '尚未到终点');
  let message = '';
  if (what === 'relic') {
    const relics = arr(view.relics);
    if (!relics.includes(site.relic)) {
      relics.push(site.relic);
      view.relics = relics;
      const tally = rec(view.tally);
      tally.relic = num(tally.relic) + 1;
      view.tally = tally;
      const relic = relicOf(site.relic);
      message = `你取走${relic?.name ?? '遗物'}。${relic?.eff ?? ''}。`;
    } else {
      view.stones = num(view.stones) + 300;
      message = '同款遗物你已有一件，石台上的这件换成了三百灵石。';
    }
  } else if (what === 'gongfa') {
    const owned = arr(view.ownedGongfa);
    const gf = row(ctx, 'GONGFA', site.gongfa);
    if (!owned.includes(site.gongfa)) {
      owned.push(site.gongfa);
      view.ownedGongfa = owned;
      message = `你带走《${String(gf.name ?? site.gongfa)}》。纸很脆，字却还清楚。`;
    } else {
      view.insightXp = num(view.insightXp) + 6;
      view.stones = num(view.stones) + 150;
      message = '这篇功法你已学过，只把剩下的批注记进心里：悟性经验 +6，另换一百五十石。';
    }
  } else if (what === 'clue') {
    const books = arr(view.books),
      book = row(ctx, 'DAOSHU', site.book);
    if (book.id && !books.includes(book.id)) {
      books.push(book.id);
      view.books = books;
      message = `你带走${String(book.name)}。封皮是后换的，线脚很新。`;
    } else {
      const nextSite = unknownSite(view);
      if (nextSite) {
        revealRuin(view, nextSite.id);
        message = `书已有了，你把最后一页的墨迹对着光看——是${nextSite.name}的方位。`;
      } else {
        view.stones = num(view.stones) + 200;
        message = '书与图都不缺了，你把残页卖了二百石。';
      }
    }
  } else if (what === 'return_sword' && site.id === 'jianzhong') {
    view.insightXp = num(view.insightXp) + 8;
    view.hp = num(view.hpMax);
    view.mp = num(view.mpMax);
    view.jianzhongSword = 'return';
    message = '你将剑丘断锋一一扶正回剑，剑意反哺：悟性经验 +8，气血灵力全满。';
  } else throw new CoreError('COMMAND_PRECONDITION', '不知该取什么');
  const cleared = rec(view.ruinsCleared);
  cleared[site.id] = true;
  view.ruinsCleared = cleared;
  if (run.tail) {
    const lost = Math.min(
      num(view.stones),
      80 + site.minRealm * 60 + Math.floor(ctx.rng.next() * 61),
    );
    view.stones = num(view.stones) - lost;
    view.hp = Math.max(1, num(view.hp) - Math.round(num(view.hpMax) * 0.08));
    message += ` 出洞时有人跟了上来，你丢下${lost}石才脱身。`;
  }
  view.ruin = null;
  log(ctx, message, 'good');
}
export function leaveRuin(ctx: CmdCtx): void {
  const view = play(ctx),
    run = rec(view.ruin),
    site = siteOf(String(run.site));
  if (!site) throw new CoreError('COMMAND_PRECONDITION', '不在遗迹中');
  const free = num(run.i) === 0;
  view.ruin = null;
  if (!free) advanceCultivationTime(ctx, 1);
  log(
    ctx,
    `你从${site.name}退了出来。${free ? '还没进去，鞋都没脏。' : '这一旬都花在回头路上了。'}`,
  );
}
