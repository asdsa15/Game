import { clamp, n, rec } from './base.ts';
import { tianjiangDutyPerksFromView } from './tianjiang.ts';

export interface ShintoGraceSource {
  kind: 'order' | 'tianjiang';
  label: string;
  group: 'pillar' | 'generals';
}

export interface ShintoVowPreview {
  hasShen: boolean;
  vowDebt: number;
  xianghuo: number;
  canPay: boolean;
  payCostText: string;
  nextMonth: number;
  gracedNextMonth: boolean;
  graceSources: ShintoGraceSource[];
  nextSettlementText: string;
  currentOfficeEffect: string | null;
  personalVowConflict: string | null;
}

function officePerksDesc(office: Record<string, unknown> | undefined): string | null {
  if (!office) return null;
  const parts: string[] = [];
  if (n(office.temperDiscount) > 0)
    parts.push(`淬体灵石折减 ${Math.round(n(office.temperDiscount) * 100)}%`);
  if (n(office.incenseMul) > 0) parts.push(`香火增益 +${Math.round(n(office.incenseMul) * 100)}%`);
  if (n(office.tianjiangDiscount) > 0)
    parts.push(`天将敕封折减 ${Math.round(n(office.tianjiangDiscount) * 100)}%`);
  if (n(office.vowGrace) > 0) parts.push('双月愿债宽限');
  const label = String(office.name ?? office.id ?? '');
  if (!label) return null;
  return parts.length ? `当前「${label}」：${parts.join('、')}` : `当前在任「${label}」`;
}

/**
 * 神道愿债、月结预期与司职宽限只读预览（与 world.ts settleVowMonth 单一规则同源）。
 */
export function shintoVowPreview(
  view: Record<string, unknown>,
  metaMonth: number,
  content: Readonly<Record<string, unknown>> = {},
): ShintoVowPreview {
  const cultivation = String(view.cultivation ?? 'xian');
  const hasShen = cultivation === 'shen' || cultivation === 'both';
  const vowDebt = Math.max(0, Math.trunc(n(view.vowDebt)));
  const xianghuo = Math.max(0, n(view.xianghuo));
  const nextMonth =
    (Math.max(1, Math.trunc(metaMonth)) % 12 || 12) === 12
      ? 1
      : Math.max(1, Math.trunc(metaMonth)) + 1;

  const order = rec(rec(view.miaoUp).order);
  const officeId = String(order.office ?? '');
  const shenOrderRows = Array.isArray(content.SHEN_ORDER)
    ? (content.SHEN_ORDER as Record<string, unknown>[])
    : [];
  const officeRow = shenOrderRows.find(
    (row) => row.kind === 'office' && String(row.id ?? '') === officeId,
  );
  const orderGrace = n(officeRow?.vowGrace) > 0;
  const tjGrace = tianjiangDutyPerksFromView(view, content).vowGrace > 0;

  const graceSources: ShintoGraceSource[] = [];
  if (orderGrace) {
    graceSources.push({
      kind: 'order',
      label: String(officeRow?.name ?? '神廷司录'),
      group: 'pillar',
    });
  }
  if (tjGrace) {
    graceSources.push({
      kind: 'tianjiang',
      label: '纠察司差事',
      group: 'generals',
    });
  }

  const gracedNextMonth = graceSources.length > 0 && nextMonth % 2 === 0;
  let nextSettlementText = '当前无愿债，月结无催办。';
  if (vowDebt > 0) {
    if (gracedNextMonth) {
      nextSettlementText = `下月（${nextMonth} 月）为双月，受司职宽限按住：免罚免息，债务仍在。`;
    } else {
      const resentmentGain = Math.ceil(vowDebt / 2);
      const pietyLoss = clamp(0.01 * vowDebt, 0, 1.5).toFixed(2);
      const compound = nextMonth % 3 === 0 ? '，且逢三月生息（愿债 +1）' : '';
      nextSettlementText = `下月（${nextMonth} 月）未还：怨念 +${resentmentGain}、虔诚 −${pietyLoss}、欠缴 +1${compound}。`;
    }
  }

  return {
    hasShen,
    vowDebt,
    xianghuo,
    canPay: vowDebt > 0 && xianghuo >= 20,
    payCostText: '消耗香火 20（消债 1 桩 · 怨念 −2）',
    nextMonth,
    gracedNextMonth,
    graceSources,
    nextSettlementText,
    currentOfficeEffect: officePerksDesc(officeRow),
    personalVowConflict:
      tjGrace && vowDebt > 0
        ? '纠察司天将派驻中：亲自履愿与差事并行（双月享宽限，建议优先销债以免怨念累积）'
        : null,
  };
}
