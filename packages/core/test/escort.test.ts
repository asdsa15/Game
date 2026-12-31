import { describe, expect, it } from 'vitest';
import { createEscortPuzzle, stepEscort } from '../src/rules/escort.ts';

describe('C3 · 护运目标型战斗纯规则（§5.9）', () => {
  it('甲局四种走法与设计稿对照表完全一致', () => {
    // 1. 先用印，后替挡：两份药，56 气血，护印 0
    let s1 = stepEscort(createEscortPuzzle('A'), 'ward');
    s1 = stepEscort(s1, 'bodyguard');
    expect(s1.status).toBe('arrived_full');
    expect(s1.cargo).toBe(2);
    expect(s1.playerHp).toBe(56);
    expect(s1.wardLayers).toBe(0);

    // 2. 先替挡，后用印：两份药，74 气血，护印 0
    let s2 = stepEscort(createEscortPuzzle('A'), 'bodyguard');
    s2 = stepEscort(s2, 'ward');
    expect(s2.status).toBe('arrived_full');
    expect(s2.cargo).toBe(2);
    expect(s2.playerHp).toBe(74);
    expect(s2.wardLayers).toBe(0);

    // 3. 让掉轻击，重击用印：一份药，86 气血，护印 0
    let s3 = stepEscort(createEscortPuzzle('A'), 'wait');
    s3 = stepEscort(s3, 'ward');
    expect(s3.status).toBe('arrived_partial');
    expect(s3.cargo).toBe(1);
    expect(s3.lost).toBe(1);
    expect(s3.playerHp).toBe(86);

    // 4. 两次都替挡：两份药，44 气血，留 1 层护印
    let s4 = stepEscort(createEscortPuzzle('A'), 'bodyguard');
    s4 = stepEscort(s4, 'bodyguard');
    expect(s4.status).toBe('arrived_full');
    expect(s4.cargo).toBe(2);
    expect(s4.playerHp).toBe(44);
    expect(s4.wardLayers).toBe(1);
  });

  it('乙局照搬「先替挡后用印」只剩 56 气血', () => {
    let s = stepEscort(createEscortPuzzle('B'), 'bodyguard');
    s = stepEscort(s, 'ward');
    expect(s.status).toBe('arrived_full');
    expect(s.playerHp).toBe(56);
  });

  it('承伤致死时优先判 dead，不会先结算抵达奖励', () => {
    const start = { ...createEscortPuzzle('B'), playerHp: 20 };
    const after = stepEscort(start, 'bodyguard');
    expect(after.status).toBe('dead');
    expect(after.playerHp).toBe(0);
  });
});
