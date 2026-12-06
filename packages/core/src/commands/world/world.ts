// 世界探索域：遭遇/神道/轮回。
import type { CmdCtx } from '../../engine/ctx.ts';
import { clamp, recalcCaps, table } from '../../rules/cultivate.ts';
import { captureFruit } from '../../rules/fruit.ts';
import {
  addMat,
  advance,
  arr,
  bump,
  encOp,
  hasShen,
  ledger,
  log,
  n,
  notice,
  rec,
  set,
  spend,
  stat,
  v,
  vn,
} from '../../rules/world.ts';
import { alignmentAxis, alignmentEndingId } from '../../rules/alignment.ts';
import { rows, arg, integer } from './shared.ts';
import type { Rows } from './shared.ts';

export function doEncounter(ctx: CmdCtx, args: unknown[]): void {
  const [id, opt] = args.map(String).join(':').split(':');
  const encounter = rows<Rows[number]>(ctx, 'ENCOUNTERS').find((row) => row.id === id);
  const options = [
    ...arr(encounter?.opts).map(rec),
    ...(encounter?.bookOpt ? [rec(encounter.bookOpt)] : []),
  ];
  const option = options.find((row) => String(row.act ?? '').split(':')[2] === opt);
  if (!option) {
    notice(ctx, '此缘已了，或并无此选项');
    return;
  }
  const res = rec(option.res);
  const stoneCost = (operations: unknown[]) =>
    operations.reduce<number>((sum, op) => {
      const row = Array.isArray(op) ? op : [];
      return sum + (row[0] === 'stones' && n(row[1]) < 0 ? -n(row[1]) : 0);
    }, 0);
  const need = Math.max(stoneCost(arr(res.ok)), stoneCost(arr(res.miss)));
  const directCost =
    id === 'beast' && opt === 'heal' ? 300 : id === 'oldman' && opt === 'share' ? 20 : 0;
  const cost = Math.max(need, directCost);
  if (cost > vn(ctx, 'stones')) {
    notice(ctx, cost === 300 ? '灵石不足 300' : '灵石不足');
    return;
  }
  set(ctx, 'pendingEnc', null);
  const roll = 1 + Math.floor(ctx.rng.next() * 100);
  if (id === 'beast' && opt !== 'book') {
    if (opt === 'heal') {
      if (!spend(ctx, 300, '医治妖物')) {
        notice(ctx, '灵石不足 300');
        return;
      }
      if (roll <= 55) {
        const list = arr(v(ctx).barn);
        const caps = rows<number>(ctx, 'BEAST_BARN');
        const cap = caps[clamp(integer([vn(ctx, 'lingqi')]), 0, caps.length - 1)] ?? 1;
        if (list.length < cap) {
          list.push({ id: 'huyao', name: '狐妖', el: 'wood', bond: 10, power: 1 });
          set(ctx, 'barn', list);
          set(ctx, 'yaoshou', true);
          bump(ctx, 'beastTame');
          log(ctx, '妖物伤愈后没走，蹲在你洞口。它认你了。', 'good', 'enc');
        } else {
          set(ctx, 'merit', vn(ctx, 'merit') + 20);
          log(ctx, `它伤好了，嗅了嗅槽边的空处，转身走了——兽栏满了。功德 +20。`, 'good', 'enc');
        }
      } else {
        set(ctx, 'merit', vn(ctx, 'merit') + 20);
        log(ctx, '它伤太重，还是死了。功德 +20。', 'good', 'enc');
      }
    } else if (opt === 'kill') {
      set(ctx, 'karma', vn(ctx, 'karma') + 12);
      addMat(ctx, 'mudanYao', 1);
      log(ctx, '取了一枚妖丹，业力 +12。', 'danger', 'enc');
    } else log(ctx, '你绕过它，什么也没发生。', '', 'enc');
    advance(ctx);
    return;
  }
  if (option.res) {
    const won = res.hit == null || roll <= n(res.hit);
    const ops = arr(won ? res.ok : res.miss) as unknown[][];
    const message = String((won ? res.m : res.nm) || res.m || '事已了结。');
    for (const op of ops) encOp(ctx, op);
    const cls = won ? (arr(res.miss).length ? 'good' : '') : arr(res.miss).length ? 'danger' : '';
    log(ctx, message, cls as '' | 'good' | 'danger', 'enc');
    advance(ctx);
    return;
  }
  if (id === 'oldman') {
    if (opt === 'ask') {
      if (roll <= 40 + stat(ctx, 'fate') * 2) {
        const stats = rec(v(ctx).stats);
        stats.insight = clamp(n(stats.insight) + 2, 1, 20);
        set(ctx, 'stats', stats);
        log(ctx, '老者随口提点了两句，悟性 +2。', 'good', 'enc');
      } else {
        set(ctx, 'xiuwei', Math.max(0, vn(ctx, 'xiuwei') - 20));
        log(ctx, '他说了一堆废话，你白耗半日。', 'danger', 'enc');
      }
    } else if (opt === 'pass') log(ctx, '你绕开了他。山道安静得像没人来过。', '', 'enc');
    else {
      if (!spend(ctx, 20, '买饼')) {
        notice(ctx, '灵石不足');
        return;
      }
      if (roll <= 70) {
        set(ctx, 'stones', vn(ctx, 'stones') + 400);
        log(ctx, '老者塞给你一块旧玉，转手能当 400 灵石。', 'good', 'enc');
      } else {
        set(ctx, 'merit', vn(ctx, 'merit') + 20);
        set(ctx, 'fame', vn(ctx, 'fame') + 10);
        log(ctx, '他吃完饼，朝你点了下头，走了。功德 +20。', 'good', 'enc');
      }
    }
  } else if (id === 'market' && opt === 'watch') {
    set(ctx, 'fame', vn(ctx, 'fame') + 8);
    const stats = rec(v(ctx).stats);
    stats.insight = clamp(n(stats.insight) + 1, 1, 20);
    set(ctx, 'stats', stats);
    log(ctx, '你看了一场好戏，声望 +8，悟性 +1。', 'good', 'enc');
  } else log(ctx, '事已了结。', '', 'enc');
  advance(ctx);
}
export function doShinto(ctx: CmdCtx, args: unknown[], action: string): void {
  const id = arg(args);
  if (action === 'exchange') {
    const data = rec(table<Record<string, unknown>>(ctx, 'EXCHANGE'));
    const afford = Math.floor(vn(ctx, 'xianghuo') / n(data.outPerStone, 1));
    const box = n(rec(v(ctx).miaoUp).box);
    const cap =
      n(data.outCapBase) +
      Math.floor(vn(ctx, 'followers') / n(data.outCapPer, 1)) +
      n(data.outCapBox) * box;
    const want = Math.min(
      id === 'max' ? afford : integer(args, 0, afford),
      afford,
      Math.max(0, cap - vn(ctx, 'xiangExchangeMonth')),
    );
    if (want < 1) {
      notice(ctx, '化不出');
      return;
    }
    const cost = want * n(data.outPerStone, 1);
    set(ctx, 'xianghuo', vn(ctx, 'xianghuo') - cost);
    set(ctx, 'stones', vn(ctx, 'stones') + want);
    set(ctx, 'xiangExchangeMonth', vn(ctx, 'xiangExchangeMonth') + want);
    ledger(ctx, 'in', '化香火钱', want);
    log(ctx, `化香火钱 ${want} 石，香火散 ${cost}。殿里的灯暗了一寸。`, 'good', 'trade');
  } else if (action === 'gate') {
    const gate = rows<Rows[number]>(ctx, 'GATE').find((row) => row.id === id);
    if (
      !gate ||
      !hasShen(ctx) ||
      vn(ctx, 'xianghuo') < n(gate.cost) ||
      (!v(ctx).inDongtian && !v(ctx).lu)
    ) {
      notice(ctx, '条件不足');
      return;
    }
    set(ctx, 'xianghuo', vn(ctx, 'xianghuo') - n(gate.cost));
    set(ctx, 'inDongtian', !v(ctx).inDongtian);
    if (v(ctx).inDongtian) bump(ctx, 'gate');
    log(
      ctx,
      v(ctx).inDongtian ? `过${gate.name}，入洞天。` : `过${gate.name}，归阳世。`,
      '',
      'story',
    );
  } else if (action === 'lu') {
    const name = decodeURIComponent(id);
    const lu = rows<Rows[number]>(ctx, 'LU').find((row) => row.name === name);
    if (!lu) return;
    set(ctx, 'lu', { rank: lu.rank, name: lu.name, eff: lu.eff });
    const history = arr(v(ctx).luHistory);
    history.push({ name: lu.name, rank: lu.rank });
    set(ctx, 'luHistory', history);
    if (lu.name === '力贯千钧') {
      set(ctx, 'hpLuMul', 1.3);
      recalcCaps(ctx, true);
    }
    if (lu.name === '重海长鲸') {
      set(ctx, 'mpLuMul', 1.5);
      recalcCaps(ctx, true);
    }
    if (lu.name === '延年长命') set(ctx, 'lifeMax', vn(ctx, 'lifeMax') + 40);
    if (lu.name === '彩彻云衢') {
      const stats = rec(v(ctx).stats);
      for (const key of Object.keys(stats)) stats[key] = clamp(n(stats[key]) + 1, 1, 20);
      set(ctx, 'stats', stats);
    }
    if (lu.name === '明霜松岭') {
      const stats = rec(v(ctx).stats);
      stats.sense = clamp(n(stats.sense) + 3, 1, 20);
      set(ctx, 'stats', stats);
    }
    log(ctx, `受箓：${lu.rank}箓·${lu.name}。`, 'good', 'misc');
    advance(ctx);
  } else if (action === 'yin') {
    const kind = id;
    const idx = integer(args, 1);
    const name = String(
      arr(table<Record<string, unknown>>(ctx, kind === 'gan' ? 'TIANJIANG' : 'DIZHA'))[idx] ?? '',
    );
    const seals = arr(v(ctx).daoyin);
    seals.push({ kind, g: kind === 'gan' ? idx : null, z: kind === 'zhi' ? idx : null, name });
    set(ctx, 'daoyin', seals);
    log(ctx, `得${kind === 'gan' ? '干' : '支'}印：${name}`, '', 'misc');
    set(ctx, 'holdEvent', false);
    advance(ctx);
  } else if (action === 'shentong') {
    const name = decodeURIComponent(id);
    const list = arr(v(ctx).shenTong).map(String);
    if (list.includes(name)) return;
    list.push(name);
    set(ctx, 'shenTong', list);
    const marked = /（([命术身目]+)）/.exec(name)?.[1] ?? '';
    const parts = [...new Set([...marked])];
    const short = name.replace(/（[^）]*）/g, '');
    const kindName = parts.length > 1 ? `${parts.join('')}双属` : `${parts[0] ?? '术'}神通`;
    const kinds = rec(v(ctx).stKind);
    kinds[name] = parts.join('') || '术';
    set(ctx, 'stKind', kinds);
    log(ctx, `得神通：${short}（${kindName}）—— 战力上升，交手时「术」里可用。`, 'good', 'cult');
    advance(ctx);
  } else if (action === 'zhenjun') {
    const flags = rec(v(ctx).flags);
    const factionEnding =
      flags.zhengjue || flags.mojue
        ? alignmentEndingId(
            alignmentAxis(vn(ctx, 'merit'), vn(ctx, 'karma')),
            vn(ctx, 'merit'),
            vn(ctx, 'karma'),
          )
        : null;
    if (!factionEnding && vn(ctx, 'merit') < 300 && ctx.rng.next() < 0.35) {
      set(ctx, 'merit', vn(ctx, 'merit') + 50);
      log(ctx, '法相未认你——神位空了一夜。功德 +50。', 'danger', 'story');
      return;
    }
    const ending = factionEnding ?? (vn(ctx, 'merit') >= 300 ? 'shizun' : 'zhenjun');
    set(ctx, 'endingId', ending);
    ctx.s.meta.phase = 'over';
    const factionText =
      ending === 'zhengjue'
        ? '正气贯霄，你以凡心立下正道果位。'
        : ending === 'mojue'
          ? '魔业大成，你以自身为薪点燃魔道。'
          : '';
    set(
      ctx,
      'deathReason',
      factionText ||
        (ending === 'shizun'
          ? '万民愿力洗净神胎。你不受封，不列真君，自成世尊。'
          : '法相归位。十二真君之中，有了你一个。'),
    );
    set(ctx, 'combat', null);
    log(
      ctx,
      factionText ||
        (ending === 'shizun' ? '功德圆满，你成了世尊。' : '法相归位，你成了第十二真君之一。'),
      'good',
      'misc',
    );
  }
}
export function doLife(ctx: CmdCtx, args: unknown[], action: string): void {
  if (action === 'die') {
    if (ctx.s.meta.phase !== 'dying') return;
    const choice = arg(args);
    set(ctx, 'dying', null);
    if (choice === 'stand' && ctx.rng.next() < 0.35) {
      ctx.s.meta.phase = 'play';
      set(ctx, 'hp', 1);
      const stats = rec(v(ctx).stats);
      stats.heart = Math.max(1, n(stats.heart) - 2);
      set(ctx, 'stats', stats);
      log(ctx, '强撑得返。', 'danger', 'story');
      return;
    }
    ctx.s.meta.phase = 'over';
    set(
      ctx,
      'deathReason',
      choice === 'stand' ? '强撑不得，道消身殒。' : '你闭上眼，风把道袍吹干。',
    );
    log(ctx, String(v(ctx).deathReason), '', 'story');
  } else if (action === 'burn') {
    if (vn(ctx, 'pages') < 1) {
      notice(ctx, '没有页可烧');
      return;
    }
    set(ctx, 'reincShown', true);
    ctx.emit({ type: 'prompt', promptId: 'burn', title: '百世书 · 烧页' });
  } else if (action === 'legacy') {
    const kind = arg(args);
    if (!['treasure', 'xiuwei', 'life'].includes(kind)) {
      notice(ctx, '须选一项传承');
      return;
    }
    if (vn(ctx, 'pages') <= 0) {
      notice(ctx, '没有页可烧');
      return;
    }
    set(ctx, 'daoFruit', captureFruit(ctx));
    set(ctx, 'pages', Math.max(0, vn(ctx, 'pages') - 1));
    set(ctx, 'bloodDebt', clamp(n(v(ctx).bloodDebt) + 0.1, 0, 1));
    set(ctx, 'legacy', { kind });
    if (kind === 'treasure') set(ctx, 'stones', 400);
    log(ctx, '焚其一页。来世或有记焉', '', 'story');
  } else if (action === 'rebor') {
    if (vn(ctx, 'pages') > 0) {
      notice(ctx, '还有页可烧，先烧一页');
      return;
    }
    set(ctx, 'daoFruit', captureFruit(ctx));
    set(ctx, 'pages', 0);
    set(ctx, 'legacy', null);
    set(ctx, 'bloodDebt', clamp(n(v(ctx).bloodDebt) + 0.1, 0, 1));
    ctx.s.meta.phase = 'create';
    set(ctx, 'started', false);
    log(ctx, '赤手投生。前尘尽忘，唯余此心', '', 'story');
  }
}
