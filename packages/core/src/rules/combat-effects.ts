import type { CmdCtx } from '../engine/ctx.ts';
import type { CombatState, EffectState, FoeState, IntentState } from '../state/combat.ts';
import { advanceCultivationTime, table } from './cultivate.ts';
import {
  arr,
  burnTick,
  combatGap,
  computePower,
  deflect,
  fateMul,
  gapMul,
  isShen,
  log,
  n,
  pick,
  randomCombatLine,
  rec,
  setv,
  vnum,
  view,
} from './combat-model.ts';

const CLEANSE = ['mePoison', 'meBurn', 'meSlow', 'meLock'];
const LABELS: Record<string, string> = {
  mePoison: '中毒',
  meBurn: '灼烧',
  meSlow: '迟滞',
  meLock: '锁灵',
};

export function applyEffect(
  ctx: CmdCtx,
  c: CombatState,
  side: 'foe' | 'me',
  ef: EffectState,
): boolean {
  const type = ef.type;
  if (side === 'foe') {
    if (type === 'burn') {
      const was = n(c.foeBurn) > 0;
      c.foeBurn = Math.max(n(c.foeBurn), ef.turns || 2);
      c.foeBurnMul = Math.max(n(c.foeBurnMul), ef.mul || 1);
      c.burnFresh = true;
      log(
        ctx,
        was
          ? `余焰再起，火势续为 ${c.foeBurn} 回合。`
          : `焰起——灼烧 ${c.foeBurn} 回合（下回合起每回合灼伤）。`,
        'good',
      );
      return true;
    }
    if (type === 'poison') {
      const was = n(c.foePoison) > 0;
      c.foePoison = Math.max(n(c.foePoison), ef.turns || 3);
      c.foePoisonPct = Math.max(n(c.foePoisonPct), ef.pct || 0.035);
      c.poisonFresh = true;
      log(
        ctx,
        was
          ? `毒势续命，中毒 ${c.foePoison} 回合。`
          : `毒入经脉——中毒 ${c.foePoison} 回合（下回合起每回合真伤）。`,
        'good',
      );
      return true;
    }
    if (type === 'weaken' || type === 'shred' || type === 'slow') {
      const key = type === 'weaken' ? 'foeWeaken' : type === 'shred' ? 'foeShred' : 'foeSlow';
      const was = n(c[key]) > 0;
      c[key] = Math.max(n(c[key]), (ef.turns || (type === 'weaken' ? 1 : 2)) + 1);
      if (type === 'shred') c.foeShredV = Math.max(n(c.foeShredV), ef.v || 0.2);
      const label = type === 'weaken' ? '压制' : type === 'shred' ? '破甲' : '迟滞';
      log(
        ctx,
        was
          ? `${label}续上（${ef.turns ?? (type === 'weaken' ? 1 : 2)} 回合）。`
          : `${label}生效。`,
        'good',
      );
      return true;
    }
    if (type === 'interrupt') {
      const intent = rec(c.foeIntent);
      if (intent.type !== 'charge') return false;
      c.foeCharging = null;
      c.foeIntent = null;
      c.foeCalm = 3;
      log(ctx, `蓄力被打断！${rec(c.foe).name}气机一散，进入定神（2 回合）。`, 'good');
      return true;
    }
    if (type === 'stun') {
      if (n(c.foeCalm) > 0) {
        c.foeWeaken = Math.max(n(c.foeWeaken), (ef.turns || 1) + 1);
        log(ctx, '定神之中，硬控化为压制。');
        return true;
      }
      c.foeStun = Math.max(n(c.foeStun), ef.turns || 1);
      c.foeCalm = 3;
      log(ctx, `${rec(c.foe).name}被镇压，下次行动失效（定神 2 回合随后至）。`, 'good');
      return true;
    }
    return false;
  }
  if (type === 'guard') {
    c.defending = true;
    return true;
  }
  if (type === 'shield') {
    c.talShield = Math.max(n(c.talShield), ef.v || 0.6);
    c.defending = true;
    return true;
  }
  if (type === 'dodge') {
    c.meDodge = true;
    log(ctx, '神行符贴身——下一次直接攻击将被规避。', 'good');
    return true;
  }
  if (type === 'mpSave') {
    if (c.meMpSave) return false;
    c.meMpSave = true;
    log(ctx, '聚灵符——下一门术法耗灵减半。', 'good');
    return true;
  }
  if (type === 'burst') {
    if (c.meBurst) return false;
    c.meBurst = true;
    return true;
  }
  if (type === 'meGuard') {
    c.meGuard = Math.max(n(c.meGuard), ef.v || 0.2);
    c.meGuardTurns = Math.max(n(c.meGuardTurns), (ef.turns || 2) + 1);
    return true;
  }
  if (type === 'regen') {
    c.meRegen = Math.max(n(c.meRegen), (ef.turns || 3) + 1);
    return true;
  }
  if (type === 'burn' || type === 'poison') {
    const prefix = type === 'burn' ? 'meBurn' : 'mePoison';
    c[prefix] = Math.max(n(c[prefix]), (ef.turns || 2) + 1);
    c[prefix + 'Pct'] = Math.max(n(c[prefix + 'Pct']), ef.pct || 0.03);
    if (type === 'burn') c.meBurnFresh = true;
    log(ctx, type === 'burn' ? '你身上着了火。' : '毒入你经脉。', 'danger');
    return true;
  }
  if (type === 'slow' || type === 'lock') {
    const key = type === 'slow' ? 'meSlow' : 'meLock';
    c[key] = Math.max(n(c[key]), (ef.turns || 2) + 1);
    log(ctx, type === 'slow' ? '你身法被滞。' : '灵台被锁——术法耗灵 +30%。', 'danger');
    return true;
  }
  if (type === 'cleanse') {
    const key = CLEANSE.find((k) => n(c[k]) > 0);
    if (!key) return false;
    c[key] = 0;
    log(ctx, `净化——${LABELS[key]}已清。`, 'good');
    return true;
  }
  if (type === 'cleanseCtl' || type === 'antidote') {
    const keys = type === 'cleanseCtl' ? ['meLock', 'meSlow'] : ['mePoison', 'meBurn'];
    let did = false;
    for (const key of keys)
      if (n(c[key]) > 0) {
        c[key] = 0;
        did = true;
      }
    if (did) log(ctx, type === 'cleanseCtl' ? '清神——控制已解。' : '解毒——毒与焰俱清。', 'good');
    return did;
  }
  return false;
}

export function consumeEffect(c: CombatState, side: 'foe' | 'me', id: string): number {
  if (side === 'me') {
    if (id === 'meDodge') {
      const value = c.meDodge ? 1 : 0;
      c.meDodge = false;
      return value;
    }
    if (id === 'talShield') {
      const value = n(c.talShield);
      c.talShield = 0;
      return value;
    }
    if (id === 'meMpSave') {
      const value = c.meMpSave ? 1 : 0;
      c.meMpSave = false;
      return value;
    }
    if (id === 'meBurst') {
      const value = c.meBurst ? 1 : 0;
      c.meBurst = false;
      return value;
    }
  }
  if (side === 'foe') {
    if (id === 'foeStun') {
      const value = n(c.foeStun);
      c.foeStun = 0;
      return value;
    }
    if (id === 'foeGuard') {
      const value = n(c.foeGuard);
      c.foeGuard = 0;
      return value;
    }
    if (id === 'foeCounter') {
      const value = n(c.foeCounter);
      c.foeCounter = 0;
      return value;
    }
  }
  return 0;
}

export function pickIntent(ctx: CmdCtx, c: CombatState): IntentState | null {
  const foe = rec(c.foe) as unknown as FoeState;
  const styles = table<Record<string, unknown>[]>(ctx, 'FOE_STYLES');
  const style = styles.find((s) => s.id === foe.style) ?? styles[0];
  if (!style) return null;
  const charging = rec(c.foeCharging);
  if (charging.id) {
    c.foeCharging = null;
    return {
      id: String(charging.id) + '_burst',
      name: String(charging.name) + '·释放',
      type: 'burst',
      mul: n(charging.mul),
      intent: String(charging.name) + '劈落——重击将至！',
      srcId: String(charging.id),
    };
  }
  const cd = rec(c.foeCd);
  const low = foe.hp <= foe.hpMax * 0.35;
  const actions = arr(style.actions).map(rec);
  const pool = actions.filter(
    (a) =>
      !(a.type === 'flee' && !low) && !(a.cond === 'lowHp' && !low) && n(cd[String(a.id)]) <= 0,
  );
  const usable = pool.length ? pool : actions.filter((a) => a.type === 'attack');
  const weight = (a: Record<string, unknown>): number =>
    n(a.weight, 1) * (a.cond === 'lowHp' && low ? 2 : 1);
  let roll = ctx.rng.next() * usable.reduce((sum, a) => sum + weight(a), 0);
  let chosen = usable[usable.length - 1] ?? { name: '攻击', type: 'attack', mul: 1 };
  for (const action of usable) {
    roll -= weight(action);
    if (roll <= 0) {
      chosen = action;
      break;
    }
  }
  if (chosen.cd) cd[String(chosen.id)] = n(chosen.cd) + 1;
  c.foeCd = cd;
  if (chosen.type === 'charge') {
    c.foeCharging = { id: chosen.id, name: chosen.name, mul: chosen.mul };
    return {
      id: String(chosen.id),
      name: String(chosen.name),
      type: 'charge',
      mul: n(chosen.mul),
      intent: chosen.intent as string | undefined,
      srcId: String(chosen.id),
    };
  }
  return {
    id: String(chosen.id),
    name: String(chosen.name),
    type: String(chosen.type),
    mul: n(chosen.mul),
    hits: chosen.hits as number | undefined,
    v: chosen.v as number | undefined,
    effects: chosen.effects as EffectState[] | undefined,
    srcId: String(chosen.id),
    intent: chosen.intent as string | undefined,
  };
}

function tick(ctx: CmdCtx, c: CombatState, timing: 'foeStart' | 'roundEnd'): boolean {
  const foe = rec(c.foe) as unknown as FoeState;
  if (timing === 'foeStart') {
    if (n(c.foeBurn) > 0 && c.burnFresh) c.burnFresh = false;
    else if (n(c.foeBurn) > 0) {
      const damage = burnTick(c);
      foe.hp = Math.max(0, foe.hp - damage);
      c.foeBurn = n(c.foeBurn) - 1;
      log(
        ctx,
        `${foe.name}身上火势未熄，灼伤 ${damage}${n(c.foeBurn) > 0 ? `（余 ${c.foeBurn} 回合）` : '（火熄）'}`,
        'good',
      );
      if (foe.hp <= 0) {
        settleWin(ctx, c);
        return false;
      }
    }
    if (n(c.foePoison) > 0 && c.poisonFresh) c.poisonFresh = false;
    else if (n(c.foePoison) > 0) {
      const damage = Math.max(1, Math.round(foe.hpMax * n(c.foePoisonPct, 0.035)));
      foe.hp = Math.max(0, foe.hp - damage);
      c.foePoison = n(c.foePoison) - 1;
      log(ctx, `${foe.name}毒发，真伤 ${damage}`, 'good');
      if (foe.hp <= 0) {
        settleWin(ctx, c);
        return false;
      }
    }
    return true;
  }
  if (n(c.meRegen) > 0) {
    const heal = Math.max(1, Math.round(vnum(ctx, 'hpMax') * 0.04));
    setv(ctx, 'hp', Math.min(vnum(ctx, 'hpMax'), vnum(ctx, 'hp') + heal));
    c.meRegen = n(c.meRegen) - 1;
    log(ctx, `生生丹药力流转，气血 +${heal}`, 'good');
  }
  if (n(c.mePoison) > 0) {
    const damage = Math.max(1, Math.round(vnum(ctx, 'hpMax') * n(c.mePoisonPct, 0.03)));
    setv(ctx, 'hp', Math.max(0, vnum(ctx, 'hp') - damage));
    c.mePoison = n(c.mePoison) - 1;
    log(ctx, `你毒发，气血 −${damage}`, 'danger');
  }
  if (n(c.meBurn) > 0 && c.meBurnFresh) c.meBurnFresh = false;
  else if (n(c.meBurn) > 0) {
    const damage = Math.max(1, Math.round(vnum(ctx, 'hpMax') * n(c.meBurnPct, 0.03)));
    setv(ctx, 'hp', Math.max(0, vnum(ctx, 'hp') - damage));
    c.meBurn = n(c.meBurn) - 1;
    log(ctx, `你身上余焰灼身，气血 −${damage}`, 'danger');
  }
  if (vnum(ctx, 'hp') <= 0) {
    settleLose(ctx, c);
    return false;
  }
  for (const key of ['foeMark', 'foeWeaken', 'foeShred', 'foeSlow', 'foeCalm'])
    if (n(c[key]) > 0) c[key] = n(c[key]) - 1;
  if (n(c.talBuffTurns) > 0) {
    c.talBuffTurns = n(c.talBuffTurns) - 1;
    if (n(c.talBuffTurns) <= 0) {
      c.talBuffTurns = 0;
      c.talBuff = 0;
    }
  }
  for (const key of ['meGuardTurns', 'meSlow', 'meLock', 'meFrail'])
    if (n(c[key]) > 0) c[key] = n(c[key]) - 1;
  if (n(c.meGuardTurns) <= 0) c.meGuard = 0;
  for (const bag of ['talCd', 'foeCd']) {
    const values = rec(c[bag]);
    for (const key of Object.keys(values)) values[key] = Math.max(0, n(values[key]) - 1);
    c[bag] = values;
  }
  c.round = n(c.round) + 1;
  return true;
}

export function foeTurn(ctx: CmdCtx, c: CombatState): boolean {
  const foe = rec(c.foe) as unknown as FoeState;
  const gap = combatGap(ctx, c);
  if (!tick(ctx, c, 'foeStart')) return false;
  c.momentum = Math.min(3, n(c.momentum) + (n(c.round) > 0 && n(c.round) % 3 === 0 ? 1 : 0));
  const mom = [1, 1.1, 1.2, 1.35][n(c.momentum)] ?? 1;
  const intent = (
    c.foeIntent && typeof c.foeIntent === 'object' ? c.foeIntent : pickIntent(ctx, c)
  ) as IntentState | null;
  if (consumeEffect(c, 'foe', 'foeStun')) {
    log(ctx, `${foe.name}被镇压之势未散，这一招没能出手。`, 'good');
    c.foeIntent = pickIntent(ctx, c);
    return tick(ctx, c, 'roundEnd');
  }
  if (foe.trait === 'slippery' && foe.hp <= foe.hpMax * 0.5 && ctx.rng.next() < 0.35) {
    if (c.noFoeFlee) {
      log(ctx, `${foe.name}欲遁，为锁灵阵所遏。`, 'good');
      foe.trait = 'normal';
      c.foeIntent = pickIntent(ctx, c);
      return tick(ctx, c, 'roundEnd');
    }
    setv(ctx, 'combat', null);
    ctx.s.meta.phase = 'play';
    log(ctx, `${randomCombatLine(ctx, 'foeFlee')}\u3000${foe.name}遁走了。`);
    advanceCultivationTime(ctx, 1);
    return false;
  }
  const it = intent ?? { name: '攻击', type: 'attack', mul: 1 };
  if (['gather', 'guard', 'counter', 'flee', 'charge'].includes(it.type)) {
    if (it.type === 'gather') {
      c.foeGuard = 0;
      log(ctx, `${foe.name}闭目聚气，灵力暗复，门户大开。`);
    } else if (it.type === 'guard') {
      c.foeGuard = Math.max(n(c.foeGuard), it.v || 0.4);
      log(ctx, `${foe.name}双臂交叠，护住周身。`);
    } else if (it.type === 'counter') {
      c.foeCounter = Math.max(n(c.foeCounter), it.v || 0.5);
      log(ctx, `${foe.name}摆出反击架势。`);
    } else if (it.type === 'flee') {
      if (c.noFoeFlee) log(ctx, `${foe.name}欲遁，为锁灵阵所遏。`, 'good');
      else {
        setv(ctx, 'combat', null);
        ctx.s.meta.phase = 'play';
        log(ctx, `${foe.name}虚晃一招，转身遁走了。`);
        advanceCultivationTime(ctx, 1);
        return false;
      }
    } else log(ctx, `${foe.name}${it.name}，气机暗蓄而未发（下回合释放，可打断）。`);
    c.foeIntent = pickIntent(ctx, c);
    return tick(ctx, c, 'roundEnd');
  }
  const ratio = Math.min(
    2.5,
    Math.max(0.35, Math.sqrt(computePower(ctx) / Math.max(1, foe.power))),
  );
  let base =
    ((vnum(ctx, 'hpMax') * 0.15) / ratio) *
    (0.8 + ctx.rng.next() * 0.4) *
    mom *
    gapMul(gap).inc *
    (it.mul || 1);
  if (n(c.foeWeaken) > 0) base *= 0.7;
  if (n(c.foeSlow) > 0) base *= 0.85;
  if (foe.trait === 'brute') base *= 1.25;
  if (foe.trait === 'veteran') base *= 0.9;
  const defl = Math.min(0.55, deflect(ctx, c, 'me'));
  base *= 1 - defl;
  if (n(c.meFrail) > 0) base *= 1.25;
  if (c.stance === 'shouzhong' && !rec(c.stanceUsed).stGuard) {
    base *= 0.7;
    c.stanceUsed = { ...rec(c.stanceUsed), stGuard: true };
  }
  const reduction = Math.max(c.defending ? 0.5 : 0, n(c.talShield), n(c.meGuard));
  if (reduction > 0) base *= Math.min(0.95, Math.max(0.05, 1 - reduction));
  consumeEffect(c, 'me', 'talShield');
  const natal = rec(view(ctx).benming);
  if (natal.form === 'bell') base *= 0.94;
  let total = 0;
  const hits = it.hits || 1;
  for (let h = 0; h < hits; h++) {
    const damage = Math.round(base * (hits > 1 ? 0.9 + ctx.rng.next() * 0.2 : 1));
    if (h === 0 && consumeEffect(c, 'me', 'meDodge')) {
      log(ctx, `神行符身形一晃，${foe.name}这一击落了空。`, 'good');
      continue;
    }
    setv(ctx, 'hp', Math.max(0, vnum(ctx, 'hp') - damage));
    total += damage;
  }
  if (total > 0) {
    log(
      ctx,
      `${randomCombatLine(ctx, defl >= 0.25 ? 'fDefl' : 'fHit')}\u3000${foe.name}「${it.name}」气血 −${total}`,
      'danger',
    );
    if (n(c.shiLayers) < 4) {
      if (c.defending) {
        c.shiLayers = n(c.shiLayers) + 1;
        if (n(c.shiLayers) === 4) log(ctx, '势蓄满了。', 'good');
      } else {
        c.shiHit = n(c.shiHit) + 1;
        if (n(c.shiHit) >= 3) {
          c.shiHit = 0;
          c.shiLayers = n(c.shiLayers) + 1;
        }
      }
    }
  }
  for (const ef of it.effects ?? []) applyEffect(ctx, c, 'me', ef);
  c.defending = false;
  if (vnum(ctx, 'hp') <= 0) {
    settleLose(ctx, c);
    return false;
  }
  c.foeIntent = pickIntent(ctx, c);
  return tick(ctx, c, 'roundEnd');
}

function addMat(ctx: CmdCtx, id: string, count: number): void {
  const bag = rec(view(ctx).bagMat);
  bag[id] = n(bag[id]) + count;
  setv(ctx, 'bagMat', bag);
}
export function settleWin(ctx: CmdCtx, c: CombatState): void {
  const foe = rec(c.foe) as unknown as FoeState;
  const tally = rec(view(ctx).tally);
  tally.warWin = n(tally.warWin) + 1;
  tally.kill = n(tally.kill) + 1;
  setv(ctx, 'tally', tally);
  setv(ctx, 'combat', null);
  ctx.s.meta.phase = 'play';
  const loot = Math.round((100 + foe.rank * 200) * fateMul(ctx, 'loot'));
  setv(ctx, 'stones', vnum(ctx, 'stones') + loot);
  setv(ctx, 'fame', vnum(ctx, 'fame') + 5);
  const ledger = rec(view(ctx).ledger);
  const income = arr(ledger.income);
  income.push({ label: '斗法所得', amount: loot });
  ledger.income = income;
  setv(ctx, 'ledger', ledger);
  log(ctx, `${randomCombatLine(ctx, 'kill')}。`, 'danger');
  log(
    ctx,
    isShen(ctx) ? `散去对方的香火，得灵石 ${loot}。` : `一剑毕${foe.name}，得灵石 ${loot}。`,
    'danger',
  );
  const pools = table<Record<string, { mats: string[]; w: number[] } | string[]>>(ctx, 'FOE_LOOT');
  const poolValue = pools[foe.style] ?? pools.sword;
  const pool = poolValue && !Array.isArray(poolValue) ? poolValue : undefined;
  const vengeance = !!c.isVengeance;
  if (pool && (vengeance || ctx.rng.next() < 0.45)) {
    let roll = ctx.rng.next() * pool.w.reduce((a, b) => a + b, 0);
    let id = pool.mats[0] ?? 'tieMu';
    for (let i = 0; i < pool.mats.length; i++) {
      roll -= pool.w[i] ?? 1;
      if (roll <= 0) {
        id = pool.mats[i] ?? id;
        break;
      }
    }
    addMat(ctx, id, 1);
    log(ctx, `搜其遗物，得「${id}」×1。`, 'good');
  }
  const basicRows = pools.basic;
  const basic = Array.isArray(basicRows) && !vengeance && ctx.rng.next() < 0.12;
  if (basic) {
    const id = pick(basicRows, ctx.rng.next);
    if (String(id).startsWith('fu')) {
      const bags = rec(view(ctx).talismans);
      bags[String(id)] = n(bags[String(id)]) + 1;
      setv(ctx, 'talismans', bags);
    } else {
      const bags = rec(view(ctx).bag);
      bags[String(id)] = n(bags[String(id)]) + 1;
      setv(ctx, 'bag', bags);
    }
  }
  const insight = Math.max(1, Math.round(foe.power * 0.35));
  if (isShen(ctx)) {
    const room = Math.max(
      0,
      n(
        table<Record<string, unknown>[]>(ctx, 'PILLARS')[n(rec(ctx.s.domains.cultivate).pillar)]
          ?.need,
      ) - vnum(ctx, 'xianghuo'),
    );
    const gain = Math.min(room, insight);
    if (gain > 0) {
      setv(ctx, 'xianghuo', vnum(ctx, 'xianghuo') + gain);
      log(ctx, `香客把这场斗法传成了神迹，香火 +${Math.round(gain)}。`, 'good');
    }
  } else {
    const need = n(
      table<Record<string, unknown>[]>(ctx, 'XIAN_REALMS')[n(rec(ctx.s.domains.cultivate).xRealm)]
        ?.need,
    );
    const gain = Math.max(0, Math.min(need - vnum(ctx, 'xiuwei'), insight));
    if (gain > 0) {
      setv(ctx, 'xiuwei', vnum(ctx, 'xiuwei') + gain);
      ctx.emit({
        type: 'log',
        cat: 'cult',
        text: `生死之间有一线明悟，修为 +${Math.round(gain)}。`,
        cls: 'good',
      });
    }
  }
  advanceCultivationTime(ctx, 1);
}
export function settleLose(ctx: CmdCtx, _c: CombatState): void {
  if (ctx.rng.next() < 0.4) {
    ctx.s.meta.phase = 'dying';
    ctx.emit({ type: 'phase', from: 'combat', to: 'dying' });
    return;
  }
  setv(ctx, 'combat', null);
  ctx.s.meta.phase = 'play';
  setv(ctx, 'hp', 1);
  setv(ctx, 'stones', Math.floor(vnum(ctx, 'stones') * 0.5));
  setv(ctx, 'followers', Math.round(vnum(ctx, 'followers') * 0.6));
  log(ctx, '重伤而仆。及醒，资财尽失。', 'danger');
  advanceCultivationTime(ctx, 1);
}
export function beastBonus(ctx: CmdCtx): number {
  const beasts = arr(view(ctx).barn).filter((b) => n(rec(b).bond) >= 0);
  if (!beasts.length) return 0;
  const beast = rec(beasts[0]);
  const stock = table<Record<string, unknown>[]>(ctx, 'BEAST_STOCK').find((s) => s.id === beast.id);
  return Math.max(0, n(stock?.atk, 1) * Math.min(2, Math.max(0.5, vnum(ctx, 'beastPower', 1))) - 1);
}
