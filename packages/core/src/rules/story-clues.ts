import { arr, n, rec } from './base.ts';
import { bodySpecById, readBodyRootState } from './body-root.ts';
import { daoScarView } from './dao-scar.ts';
import { orthodoxyView } from './orthodoxy.ts';
import { auctionInfoView } from './auction.ts';
import { seasonOf } from './season.ts';

/**
 * 全域只读线索（v1.2 C2 · 首批纯展示档）。
 *
 * 从玩家现有状态推导「此刻能感应到什么」：灵兽、体质、道伤、道统、拍行、季节。
 * 零 RNG、零新存档字段、零新命令；缺数据就不出线索，绝不虚构不存在的灵兽或事件。
 */

export interface ReadOnlyClue {
  source: string;
  text: string;
}

const SEASON_NOTES: Record<string, string> = {
  春: '草木初发，采药与出行都顺当些。',
  夏: '暑气蒸腾，炉火难压，炼丹要多一分小心。',
  秋: '秋高气爽，山野间更容易遇上事。',
  冬: '天寒地冻，宜收心闭关，少走远路。',
};

export function readOnlyClues(
  view: Record<string, unknown>,
  content: Readonly<Record<string, unknown>>,
): ReadOnlyClue[] {
  const out: ReadOnlyClue[] = [];

  // 灵兽：只认真实随行的那一只（barn[warBeast]）。
  const barn = arr(view.barn);
  if (barn.length) {
    const index = Math.max(0, Math.min(barn.length - 1, Math.trunc(n(view.warBeast))));
    const beast = rec(barn[index]);
    const name = String(beast.name ?? beast.id ?? '');
    if (name) {
      out.push({ source: 'beast', text: `随行灵兽「${name}」在此处有些躁动，像是察觉了什么。` });
    }
  }

  // 体质：只读当前生效体质（先天或已成后天）。
  const body = readBodyRootState(view);
  const spec = bodySpecById(body.activeBodyId);
  if (spec) {
    out.push({ source: 'body', text: `你体内的「${spec.name}」微微一热，对此处生出几分感应。` });
  }

  // 道伤：只读 `breakScars` 的真实计数。
  const scar = daoScarView(view, content);
  if (scar.count > 0) {
    out.push({
      source: 'scar',
      text: `旧道伤在此时隐隐作痛——${scar.count} 处旧创都在提醒你量力而行。`,
    });
  }

  // 道统：只读正祀/淫祀/邪祀状态。
  const orthodoxy = orthodoxyView(view);
  if (orthodoxy.status !== 'none') {
    out.push({
      source: 'orthodoxy',
      text: `山门里有人认得你的道统（${orthodoxy.statusLabel}），目光多了几分审视。`,
    });
  }

  // 拍行：只在真实开市年份且尚未出手时提示。
  const year = n(view.year);
  if (year > 0) {
    const auction = auctionInfoView(view, year, content);
    if (auction.open && !auction.used) {
      out.push({ source: 'auction', text: '今年恰逢拍行开市，行情正随季候浮动。' });
    }
  }

  // 季节：只读当前月份对应的季候。
  const month = n(view.month);
  if (month >= 1 && month <= 12) {
    const season = seasonOf({ month });
    out.push({ source: 'season', text: `时值${season}：${SEASON_NOTES[season]}` });
  }

  return out;
}
