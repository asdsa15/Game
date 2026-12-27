import { ref } from 'vue';

/**
 * 故事引导线的纯客户端界面状态（大改版 B1/B2/B7）：
 * - `collapsed`：行事页故事卡「收起」只是本地折叠，不派发命令、不改存档、不扣款。
 * - `resultDismissedSeq`：玩家点过「继续行事」的那条结果序号；只影响目标条与首屏是否继续占位，
 *   结果本身仍留在存档 `flags.eventChainResult`，可由 `journey-echo` 随时重开回看。
 */
export const storyUi = {
  collapsed: ref(false),
  resultDismissedSeq: ref<number | null>(null),
};
