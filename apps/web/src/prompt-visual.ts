/**
 * 仪式型 prompt 弹窗的视觉解析（变更请求_B §4 + 布局方案 L11）。
 *
 * 从 PlayView 下沉，避免撑大主文件（file-budget 只降不升）。
 * 插画经注册表取键，缺键由 GameModal 落纸面印记。
 */
import { computed, type ComputedRef } from 'vue';
import type { CultivateState } from '@wendao/core';
import { breakSceneKey, tribSceneKey, xiesiActArtKey, type SceneAssetKey } from './scene-assets';
import { useGame } from './stores/game';

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

const RITUAL_PROMPT_IDS = [
  'tribulation',
  'break-result',
  'fate-choice',
  'after-break:fate',
  'after-break:forge',
  'after-break:xianji',
  'heart-demon',
  'debt-call',
  'xiesi-act',
  'yinsi-arrest',
];

export function usePromptVisual(cultivate: ComputedRef<CultivateState | null>): {
  promptVariant: ComputedRef<'tool' | 'ritual'>;
  promptArtKey: ComputedRef<SceneAssetKey | undefined>;
} {
  const game = useGame();
  const promptPayload = (promptId: string): Record<string, unknown> =>
    record(game.prompt?.promptId === promptId ? game.prompt.payload : null);

  const promptVariant = computed<'tool' | 'ritual'>(() =>
    game.prompt && RITUAL_PROMPT_IDS.includes(game.prompt.promptId) ? 'ritual' : 'tool',
  );

  const promptArtKey = computed<SceneAssetKey | undefined>(() => {
    const prompt = game.prompt;
    if (!prompt) return undefined;
    const fallback = breakSceneKey(cultivate.value?.xRealm ?? 0) ?? undefined;
    if (prompt.promptId === 'tribulation') {
      return tribSceneKey(record(promptPayload('tribulation').tribulation).id) ?? fallback;
    }
    if (prompt.promptId.startsWith('after-break:')) return fallback;
    if (prompt.promptId === 'xiesi-act') {
      // P0 批次八：邪祀幕横幅按幕次取图（payload 是 XIESI_ACTS 行，act 1/2）；缺键回邪居横幅。
      return xiesiActArtKey(promptPayload('xiesi-act').act) ?? 'front_ending_xieju';
    }
    if (prompt.promptId === 'break-result') {
      if (record(promptPayload('break-result')).fail === true) return fallback;
      // L11：成功破境/飞升走 moment 主视觉（道胎=飞升，其余=破境），缺键回 breakSceneKey。
      return String(prompt.title ?? '').includes('道胎')
        ? 'front_moment_ascend'
        : 'front_moment_breakthrough';
    }
    return undefined;
  });

  return { promptVariant, promptArtKey };
}
