import type { ClientCommandName, GameState } from '@wendao/core';
import { api } from '../api';

export function randomSeed(): string {
  const bytes = new Uint8Array(8);
  if (typeof globalThis.crypto !== 'undefined') globalThis.crypto.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function trackGameCommand(
  hasUser: boolean,
  name: ClientCommandName,
  args: unknown,
  phase: GameState['meta']['phase'],
): void {
  if (!hasUser) return;
  const send = (
    event: 'start' | 'ending' | 'funnel',
    step: 'create' | 'start' | 'break' | 'combat' | 'ruin' | 'over',
  ) => {
    void Promise.resolve(api.trackEvent(event, step)).catch(() => undefined);
  };
  if (name === 'create') send('funnel', 'create');
  if (name === 'start') {
    send('start', 'start');
    send('funnel', 'start');
  }
  if (name === 'break-xian') send('funnel', 'break');
  if (name === 'start-combat') send('funnel', 'combat');
  if (name === 'world-action' && (args as { name?: string } | undefined)?.name === 'do_ruingo')
    send('funnel', 'ruin');
  if (phase === 'over') send('ending', 'over');
}
