import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import combatDomain from '../tables/combat.json' with { type: 'json' };
import {
  CONTENT,
  CONTENT_DIGEST,
  CONTENT_MANIFEST,
  CONTENT_TABLE_NAMES,
  CONTENT_VERSION,
  TABLE_SCHEMAS,
  TABLES_CONTRACT,
  TOTAL_TABLE_COUNT,
  validateContent,
} from '../src/index.ts';

const asArray = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v : []);

describe('内容包结构', () => {
  it(`${TOTAL_TABLE_COUNT} 张表，与清单一致`, () => {
    expect(CONTENT_VERSION).toBe('0.3.0');
    expect(CONTENT_TABLE_NAMES.length).toBe(TOTAL_TABLE_COUNT);
    expect(Object.keys(CONTENT).length).toBe(TOTAL_TABLE_COUNT);
    expect(CONTENT_MANIFEST.contentVersion).toBe('0.3.0');
    expect(CONTENT_MANIFEST.tables).toBe(TOTAL_TABLE_COUNT);
    expect(CONTENT_MANIFEST.records).toBe(2120);
    expect(CONTENT_MANIFEST.domains.dungeons).toBe(TABLES_CONTRACT.dungeonTables.length);
    expect(CONTENT_MANIFEST.domains.realm).toBe(18);
    expect(CONTENT_MANIFEST.domains.plan_b).toBe(TABLES_CONTRACT.planB.tables.length);
    // world-ext 层：LOCATIONS / ROUTES / TRIALS / EVENT_THEMES（F14）/ NPC_EXT（F8）。
    expect(CONTENT_MANIFEST.domains.world_ext).toBe(TABLES_CONTRACT.worldExt.tables.length);
  });

  it('每张表都有 schema，且表名集合与 schema 集合一致', () => {
    const schemaKeys = Object.keys(TABLE_SCHEMAS).sort();
    const contentKeys = Object.keys(CONTENT).sort();
    expect(schemaKeys).toEqual(contentKeys);
  });

  it('内容是深冻结的：规则层只能读', () => {
    expect(Object.isFrozen(CONTENT)).toBe(true);
    expect(Object.isFrozen(CONTENT.XIAN_REALMS)).toBe(true);
    const first = asArray(CONTENT.XIAN_REALMS)[0];
    expect(Object.isFrozen(first)).toBe(true);
  });

  it('清单里的计数与真实数据对得上', () => {
    const { stats } = validateContent();
    expect(stats.tables).toBe(CONTENT_MANIFEST.tables);
    expect(stats.records).toBe(CONTENT_MANIFEST.records);
    expect(stats.textChars).toBe(CONTENT_MANIFEST.textChars);
  });

  it('汇总指纹是实际 171 表内容，并保留旧版独立指纹', () => {
    const digest = createHash('sha256').update(JSON.stringify(CONTENT)).digest('hex').slice(0, 16);
    expect(CONTENT_DIGEST).toBe('0d4a0844ef93e6c2');
    expect(CONTENT_MANIFEST.digest).toBe(digest);
    // 2026-12-27 C1：《青岳药路》deliver/keep 的 followUps 写入方案 B 真源，plan-b 与总指纹随之更新。
    expect(CONTENT_MANIFEST.baseDigest).toBe('3dbbaa231426d622');
    expect(CONTENT_MANIFEST.extensionDigest).toMatch(/^[a-f0-9]{16}$/);
  });
});

describe('内容语义校验', () => {
  it('0 个 issue（类型 / id 唯一 / 数值域 / 交叉引用）', () => {
    const { issues } = validateContent();
    expect(issues.map((i) => `[${i.table}] ${i.path}: ${i.message}`)).toEqual([]);
  });

  it('事件链 followUps 只指向真实 NPC / 地点，正文只用内核约定的占位符', () => {
    const npcIds = new Set(asArray(CONTENT.NPC_EXT).map((row) => row.id));
    const placeIds = new Set(asArray(CONTENT.LOCATIONS).map((row) => row.id));
    const chains = asArray(CONTENT.EVENT_CHAINS);
    const qingyue = chains.find((row) => row.id === 'qingyue_yaolu');
    const followUps = (qingyue?.followUps ?? {}) as Record<string, Record<string, unknown>>;
    expect(followUps.deliver).toMatchObject({
      kind: 'ask_supply',
      npcId: 'yaochenzi',
      placeId: 'yaowang_gate',
    });
    expect(followUps.keep).toMatchObject({
      kind: 'cash_only',
      npcId: 'yaochenzi',
      placeId: 'yaowang_gate',
      orderKind: 'supply_gap',
    });
    for (const chain of chains) {
      const rules = (chain.followUps ?? {}) as Record<string, Record<string, unknown>>;
      for (const rule of Object.values(rules)) {
        expect(['ask_supply', 'cash_only']).toContain(rule.kind);
        expect(npcIds.has(rule.npcId)).toBe(true);
        expect(placeIds.has(rule.placeId)).toBe(true);
        expect(Number.isInteger(rule.months) && Number(rule.months) >= 1).toBe(true);
        for (const match of String(rule.text ?? '').matchAll(/\{([a-zA-Z]+)\}/g)) {
          expect(['chapter', 'choice', 'buyer', 'npc', 'place', 'until']).toContain(match[1]);
        }
      }
    }
  });

  it('品相权重和恰好为 1', () => {
    const sum = asArray(CONTENT.QUALITY).reduce((acc, q) => acc + Number(q.rate ?? 0), 0);
    expect(Math.abs(sum - 1)).toBeLessThan(1e-9);
  });

  it('配方引用的材料全部存在（抽样验证校验器本身有效）', () => {
    const materials = new Set(asArray(CONTENT.MATERIAL_EXT).map((m) => m.id));
    for (const recipe of asArray(CONTENT.RECIPES)) {
      for (const key of Object.keys((recipe.mats as Record<string, number>) ?? {})) {
        expect(materials.has(key)).toBe(true);
      }
    }
  });

  it('校验器能抓到人为制造的坏数据（不是永远返回空）', () => {
    const broken = {
      ...CONTENT,
      QUALITY: [{ id: 'fei', rate: 0.5 }],
      RECIPES: [{ id: 'x', mats: { notARealMaterial: 1 }, out: 'nope' }],
    };
    const { issues } = validateContent(broken);
    expect(issues.length).toBeGreaterThan(0);
    expect(issues.some((i) => i.table === 'QUALITY')).toBe(true);
    expect(issues.some((i) => i.table === 'RECIPES')).toBe(true);
  });
});

describe('秘境 P0 内容契约', () => {
  it('三本秘境、16 个房间、15 条奖励，房间数符合 5/5/6', () => {
    const dungeons = asArray(CONTENT.DUNGEONS);
    const rooms = asArray(CONTENT.DUNGEON_ROOMS);
    expect(dungeons.map((row) => row.id)).toEqual(['yaowang_gu', 'jianzhong', 'guixu']);
    expect(rooms).toHaveLength(16);
    expect(asArray(CONTENT.DUNGEON_REWARDS)).toHaveLength(15);
    expect(dungeons.map((row) => asArray(row.rooms).length)).toEqual([5, 5, 6]);
  });

  it('每本都有入口、非战斗选择、普通战斗、首领与奖励房', () => {
    const rooms = asArray(CONTENT.DUNGEON_ROOMS);
    for (const dungeon of asArray(CONTENT.DUNGEONS)) {
      const owned = rooms.filter((room) => room.dungeonId === dungeon.id);
      expect(owned[0]?.type).toBe('threshold');
      expect(owned.some((room) => room.type === 'combat')).toBe(true);
      expect(owned.some((room) => room.type === 'boss')).toBe(true);
      expect(owned.some((room) => room.type === 'reward')).toBe(true);
      expect(
        owned.some((room) =>
          asArray(room.options).some(
            (option) => !['combat', 'boss'].includes(String(option.effect)),
          ),
        ),
      ).toBe(true);
    }
  });

  it('奖励均引用真实系统 ID，唯一遗物来自现有 RELICS', () => {
    const refs: Record<string, Set<unknown>> = {
      material: new Set(asArray(CONTENT.MATERIAL_EXT).map((row) => row.id)),
      pill: new Set(asArray(CONTENT.PILL_EXT).map((row) => row.id)),
      talisman: new Set(asArray(CONTENT.TALISMANS).map((row) => row.id)),
      gongfa: new Set(asArray(CONTENT.GONGFA).map((row) => row.id)),
      relic: new Set(['yaowang_lu', 'jianzhong_feng', 'guixu_jing']),
    };
    const rewards = asArray(CONTENT.DUNGEON_REWARDS);
    for (const reward of rewards) expect(refs[String(reward.kind)]?.has(reward.refId)).toBe(true);
    expect(
      rewards
        .filter((reward) => reward.kind === 'relic')
        .map((reward) => reward.refId)
        .sort(),
    ).toEqual(['guixu_jing', 'jianzhong_feng', 'yaowang_lu']);
    expect(
      rewards.filter((reward) => reward.kind === 'relic').every((reward) => reward.unique === true),
    ).toBe(true);
  });

  it('校验器能抓到秘境死链与错误奖励引用', () => {
    const rooms = asArray(CONTENT.DUNGEON_ROOMS).map((room) => ({
      ...room,
      options: asArray(room.options).map((option) => ({ ...option })),
    }));
    rooms[0]!.options = [
      { key: 'bad', label: '坏选项', note: '', effect: 'none', next: 'missing_room' },
    ];
    const rewards = asArray(CONTENT.DUNGEON_REWARDS).map((reward) => ({ ...reward }));
    rewards[0]!.refId = 'missing_reward_ref';
    const { issues } = validateContent({
      ...CONTENT,
      DUNGEON_ROOMS: rooms,
      DUNGEON_REWARDS: rewards,
    });
    expect(
      issues.some((issue) => issue.table === 'DUNGEON_ROOMS' && issue.message.includes('next')),
    ).toBe(true);
    expect(
      issues.some((issue) => issue.table === 'DUNGEON_REWARDS' && issue.path.endsWith('refId')),
    ).toBe(true);
  });
});

describe('方案 B 内容契约', () => {
  it('16 个称号覆盖八类条件与生命、战力、炼制加成', () => {
    const titles = asArray(CONTENT.TITLES);
    expect(titles).toHaveLength(TABLES_CONTRACT.rows.TITLES);
    expect(new Set(titles.map((row) => (row.condition as Record<string, unknown>).type))).toEqual(
      new Set(['achieve', 'fate', 'ending', 'realm', 'craft', 'fame', 'kill', 'age']),
    );
    const bonuses = new Set(titles.map((row) => (row.bonus as Record<string, unknown>).kind));
    expect(bonuses.has('life_max')).toBe(true);
    expect(bonuses.has('power')).toBe(true);
    expect(bonuses.has('craft_speed')).toBe(true);
    for (const row of titles) expect(row.id).toMatch(/^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/);
  });

  it('12 组图鉴覆盖 turn/daotong，成员只引用真实物品或灵虫', () => {
    const codex = asArray(CONTENT.CODEX);
    const spirits = new Set(asArray(CONTENT.SPIRITS).map((row) => row.id));
    const refs: Record<string, Set<unknown>> = {
      material: new Set(asArray(CONTENT.MATERIAL_EXT).map((row) => row.id)),
      pill: new Set(asArray(CONTENT.PILL_EXT).map((row) => row.id)),
      talisman: new Set(asArray(CONTENT.TALISMANS).map((row) => row.id)),
      artifact: new Set(asArray(CONTENT.ARTIFACT_EXT).map((row) => row.id)),
      array: new Set(asArray(CONTENT.ARRAY_DISKS).map((row) => row.id)),
      spirit: spirits,
    };
    expect(codex).toHaveLength(TABLES_CONTRACT.rows.CODEX);
    expect(new Set(codex.map((row) => row.kind))).toEqual(new Set(['turn', 'daotong']));
    expect(new Set(codex.map((row) => row.groupId)).size).toBe(TABLES_CONTRACT.rows.CODEX);
    for (const group of codex) {
      expect(Number(group.pointPer)).toBeGreaterThan(0);
      for (const member of asArray(group.members)) {
        expect(refs[String(member.kind)]?.has(member.id)).toBe(true);
      }
    }
  });

  it('称号与图鉴双契约等价，设施灵植引用真实材料且灾厄文本完整', () => {
    const pctKinds = new Set(['craft_speed', 'luck', 'fame_gain']);
    for (const row of asArray(CONTENT.TITLES)) {
      const condition = row.condition as Record<string, unknown>;
      expect(row.cond).toEqual({
        type: condition.type,
        ref: condition.target,
        n: condition.value,
      });
      const bonus = row.bonus as Record<string, unknown>;
      if (pctKinds.has(String(bonus.kind))) {
        expect(bonus.pct).toBe(bonus.value);
        expect(bonus).not.toHaveProperty('flat');
      } else {
        expect(bonus.flat).toBe(bonus.value);
        expect(bonus).not.toHaveProperty('pct');
      }
    }
    for (const group of asArray(CONTENT.CODEX)) {
      expect(group.memberIds).toEqual(asArray(group.members).map((member) => member.id));
      expect((group.bonus as Record<string, unknown>).pct).toBe(
        Number((group.bonus as Record<string, unknown>).value) / 100,
      );
    }
    const cave = CONTENT.CAVE as {
      FACILITIES: Record<string, unknown>[];
      PLANTS: Record<string, unknown>[];
    };
    const materials = new Set(asArray(CONTENT.MATERIAL_EXT).map((row) => row.id));
    expect(cave.FACILITIES).toHaveLength(TABLES_CONTRACT.rows.CAVE_FACILITIES);
    expect(cave.PLANTS).toHaveLength(TABLES_CONTRACT.rows.CAVE_PLANTS);
    for (const facility of cave.FACILITIES) {
      expect(Number(facility.output)).toBeGreaterThan(0);
      expect(Number(facility.monthlyOutput)).toBeGreaterThan(0);
    }
    for (const plant of cave.PLANTS) {
      expect(materials.has(String(plant.seedId))).toBe(true);
      expect(materials.has(String(plant.harvestItem))).toBe(true);
      expect(Number(plant.output)).toBeGreaterThan(0);
      expect(Number(plant.monthlyYield)).toBeGreaterThan(0);
    }
    for (const disaster of asArray(CONTENT.DISASTER)) {
      expect(String(disaster.test).trim()).not.toBe('');
      expect(String(disaster.line).trim()).not.toBe('');
    }
    expect(
      asArray(CONTENT.ENDINGS)
        .slice(-TABLES_CONTRACT.planB.endingOverlayIds.length)
        .map((row) => row.id),
    ).toEqual(TABLES_CONTRACT.planB.endingOverlayIds);
  });

  it('神廷四司名录 22 员：司部 5/6/6/5，诏词与短传齐备、立绘键对齐', () => {
    const rows = asArray(CONTENT.TIANJIANG_ROSTER);
    expect(rows).toHaveLength(TABLES_CONTRACT.rows.TIANJIANG_ROSTER);
    const byOffice = new Map<string, number>();
    for (const row of rows) {
      const office = String(row.office ?? '');
      byOffice.set(office, (byOffice.get(office) ?? 0) + 1);
      expect(String(row.edict ?? '').length).toBeGreaterThan(10);
      expect(String(row.bio ?? '').length).toBeGreaterThan(10);
      expect(String(row.art ?? '')).toBe(`front_tianjiang_officer_${String(row.id)}`);
    }
    expect(Object.fromEntries(byOffice)).toEqual({
      巡天司: 5,
      镇岳司: 6,
      司命司: 6,
      纠察司: 5,
    });
    expect(new Set(rows.map((row) => String(row.id))).size).toBe(22);
  });

  it('60 只灵虫含 40 个配方，四源权重逐只归一', () => {
    const spirits = asArray(CONTENT.SPIRITS);
    const materials = new Set(asArray(CONTENT.MATERIAL_EXT).map((row) => row.id));
    const outputs = new Set(
      ['PILL_EXT', 'TALISMANS', 'ARTIFACT_EXT', 'ARRAY_DISKS'].flatMap((table) =>
        asArray(CONTENT[table]).map((row) => row.id),
      ),
    );
    expect(spirits).toHaveLength(TABLES_CONTRACT.rows.SPIRITS);
    expect(new Set(spirits.map((row) => row.id)).size).toBe(TABLES_CONTRACT.rows.SPIRITS);
    expect(spirits.every((row) => String(row.id).startsWith('sp_'))).toBe(true);
    expect(new Set(spirits.map((row) => row.turn))).toEqual(new Set([1, 2, 3, 4, 5, 6]));
    expect(spirits.filter((row) => row.recipe !== undefined)).toHaveLength(
      TABLES_CONTRACT.rows.SPIRITS_RECIPES,
    );
    for (const spirit of spirits) {
      expect(Number(spirit.hungerLimit)).toBeGreaterThanOrEqual(6);
      expect(materials.has(String(spirit.feed))).toBe(true);
      const sources = spirit.spirit_sources as Record<string, number>;
      expect(Object.keys(sources).sort()).toEqual(['cave', 'expedition', 'market', 'ritual']);
      expect(Object.values(sources).reduce((sum, value) => sum + value, 0)).toBeCloseTo(1, 9);
      if (spirit.recipe) {
        const recipe = spirit.recipe as { out: string; mats: Record<string, number> };
        expect(outputs.has(recipe.out)).toBe(true);
        for (const material of Object.keys(recipe.mats)) expect(materials.has(material)).toBe(true);
      }
    }
  });

  it('洞府八阶段、四条唯一灾厄及 overlay 白名单字段完整', () => {
    const foundation = (CONTENT.CAVE as { FOUNDATION_OUT: Record<string, unknown>[] })
      .FOUNDATION_OUT;
    expect(foundation).toHaveLength(TABLES_CONTRACT.rows.CAVE_FOUNDATION_OUT);
    expect(foundation.map((row) => row.minFoundation)).toEqual([
      0, 500, 1500, 4000, 9000, 18000, 35000, 60000,
    ]);
    expect(asArray(CONTENT.DISASTER)).toHaveLength(TABLES_CONTRACT.rows.DISASTER);
    expect(new Set(asArray(CONTENT.DISASTER).map((row) => row.id)).size).toBe(
      TABLES_CONTRACT.rows.DISASTER,
    );
    expect(combatDomain).not.toHaveProperty('DISASTER');
    expect(CONTENT.CAVE).not.toHaveProperty('DISASTER');
    expect(CONTENT.DAOTRACE_CAP).toEqual({
      lianqi: 1000,
      zhuji: 3000,
      zifu: 8000,
      jindan: 20000,
      daotai: 50000,
    });
    const npcs = asArray(CONTENT.NPC_POOL);
    expect(npcs).toHaveLength(19);
    expect(npcs.every((row) => ['zheng', 'mo', 'none'].includes(String(row.pref)))).toBe(true);
    // D3 补图起 art 键升级 front_npc_*（scenes 管线注册），未升级的仍为 npc_* 占位。
    expect(
      npcs.every((row) =>
        [`npc_${String(row.id)}`, `front_npc_${String(row.id)}`].includes(String(row.art)),
      ),
    ).toBe(true);
  });

  it('v1.1 双表、连招、按转白名单与 items/dungeons overlay 全部接入', () => {
    const spirits = asArray(CONTENT.SPIRITS);
    const spiritById = new Map(spirits.map((row) => [row.id, row]));
    const texts = asArray(CONTENT.SPIRITS_TEXTS);
    expect(texts).toHaveLength(TABLES_CONTRACT.rows.SPIRITS_TEXTS);
    expect(texts.map((row) => row.id)).toEqual(spirits.map((row) => row.id));
    for (const [index, text] of texts.entries()) {
      expect(text.name).toBe(spirits[index]!.name);
      expect(text.art).toBe(spirits[index]!.art);
      expect(String(text.desc).trim()).not.toBe('');
      expect(String(spirits[index]!.art).trim()).not.toBe('');
    }

    const combos = asArray(CONTENT.SPIRIT_COMBOS);
    expect(combos).toHaveLength(TABLES_CONTRACT.rows.SPIRIT_COMBOS);
    for (const combo of combos) {
      const members = Array.isArray(combo.members) ? combo.members.map(String) : [];
      const keep = Array.isArray(combo.keep) ? combo.keep.map(String) : [];
      expect(new Set(members).size).toBe(members.length);
      expect(keep.every((id) => members.includes(id))).toBe(true);
      expect(members.reduce((sum, id) => sum + Number(spiritById.get(id)?.daotong), 0)).toBe(
        combo.dao,
      );
      expect(members.every((id) => spiritById.get(id)?.turn === combo.turn)).toBe(true);
    }

    // 白名单可覆盖 legacy SKILLS 与扩展表 SKILL_EXT（P1 新增流派招）。
    const skillIds = new Set([
      ...asArray(CONTENT.SKILLS).map((row) => row.id),
      ...asArray(CONTENT.SKILL_EXT).map((row) => row.id),
    ]);
    const allowlist = asArray(CONTENT.SKILL_ALLOWLIST);
    expect(allowlist).toHaveLength(TABLES_CONTRACT.rows.SKILL_ALLOWLIST);
    expect(new Set(allowlist.map((row) => `${row.skill}:${row.turn}`)).size).toBe(
      TABLES_CONTRACT.rows.SKILL_ALLOWLIST,
    );
    for (const row of allowlist) {
      expect(skillIds.has(String(row.skill))).toBe(true);
      expect(Number(row.turn)).toBeGreaterThanOrEqual(1);
      expect(Number(row.turn)).toBeLessThanOrEqual(6);
      expect(Number(row.daotong)).toBeGreaterThan(0);
      expect(String(row.art).trim()).not.toBe('');
    }
    for (const table of ['SPIRITS_TEXTS', 'SPIRIT_COMBOS', 'SKILL_ALLOWLIST']) {
      for (const row of asArray(CONTENT[table]))
        expect(row.id).toMatch(/^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/);
    }

    const cave = CONTENT.CAVE as {
      FOUNDATION_OUT: Record<string, unknown>[];
      FACILITIES: Record<string, unknown>[];
      PLANTS: Record<string, unknown>[];
    };
    const materials = new Set(asArray(CONTENT.MATERIAL_EXT).map((row) => row.id));
    for (const row of cave.FOUNDATION_OUT) {
      expect(['生产', '防御', '仓储']).toContain(row.kind);
      expect(row.max_lv).toBe(5);
      expect(row.out === '@主道' || materials.has(String(row.out))).toBe(true);
      expect(Number(row.per_year)).toBeGreaterThanOrEqual(0);
      expect(row.need).toEqual({ stones: expect.any(Number) });
    }
    for (const row of [...cave.FACILITIES, ...cave.PLANTS]) expect(String(row.art)).not.toBe('');
    for (const row of cave.FACILITIES) {
      expect(['生产', '防御', '仓储']).toContain(row.kind);
      expect(row.max_lv).toBe(5);
    }

    const daotongIds = new Set(Object.keys(CONTENT.DAOTONG as Record<string, unknown>));
    for (const row of asArray(CONTENT.DISASTER)) {
      expect(String(row.omen).trim()).not.toBe('');
      expect(['荒兽', '劫气']).toContain(row.kind);
      for (const id of Array.isArray(row.dao) ? row.dao.map(String) : [])
        expect(daotongIds.has(id)).toBe(true);
    }

    for (const table of ['SHOP', 'MATERIAL_EXT', 'PILL_EXT']) {
      for (const row of asArray(CONTENT[table])) {
        expect(String(row.unit).trim()).not.toBe('');
        expect(Number(row.bundle)).toBeGreaterThan(0);
        expect(Number(row.buyback)).toBeGreaterThanOrEqual(0);
        expect(Number(row.buyback)).toBeLessThanOrEqual(Number(row.price) / Number(row.bundle));
      }
    }
    const origins = new Set(asArray(CONTENT.ORIGINS).map((row) => row.id));
    const itemIds = new Set(
      ['MATERIAL_EXT', 'PILL_EXT', 'TALISMANS', 'ARTIFACT_EXT', 'ARRAY_DISKS'].flatMap((table) =>
        asArray(CONTENT[table]).map((row) => row.id),
      ),
    );
    for (const table of ['DUNGEONS', 'DUNGEON_ROOMS', 'DUNGEON_REWARDS']) {
      for (const row of asArray(CONTENT[table])) {
        expect(typeof row.cond).toBe('string');
        expect(typeof row.lock).toBe('string');
        expect(Number(row.steps)).toBeGreaterThan(0);
        for (const [origin, items] of Object.entries(
          (row.picks ?? {}) as Record<string, string[]>,
        )) {
          expect(origins.has(origin)).toBe(true);
          for (const item of items) expect(itemIds.has(item)).toBe(true);
        }
      }
    }
  });

  it('校验器能抓住方案 B 的错引、重复、越界、配方与权重错误', () => {
    const spirits = structuredClone(asArray(CONTENT.SPIRITS));
    spirits[0]!.id = 'sp_Bad_ID';
    spirits[0]!.hungerLimit = 5;
    spirits[0]!.spirit_sources = { cave: 0.9, market: 0.2, expedition: 0.1, ritual: 0.1 };
    spirits[0]!.recipe = { out: 'missing_output', mats: { missing_material: 1 }, cost: 10 };
    const codex = structuredClone(asArray(CONTENT.CODEX));
    codex[1]!.groupId = codex[0]!.groupId;
    codex[0]!.members = [{ kind: 'spirit', id: 'sp_missing' }];
    codex[0]!.memberIds = ['sp_missing'];
    (codex[0]!.bonus as Record<string, unknown>).pct = 1;
    const titles = structuredClone(asArray(CONTENT.TITLES));
    titles[0]!.condition = { type: 'achieve', target: 'missing_achievement', value: 1 };
    titles[0]!.cond = { type: 'achieve', ref: 'missing_achievement', n: 2 };
    (titles[0]!.bonus as Record<string, unknown>).flat = 1;
    const cave = structuredClone(CONTENT.CAVE) as {
      PLANTS: Record<string, unknown>[];
    };
    cave.PLANTS[0]!.seedId = 'missing_seed';
    const disasters = structuredClone(asArray(CONTENT.DISASTER));
    disasters[0]!.test = '';
    const spiritTexts = structuredClone(asArray(CONTENT.SPIRITS_TEXTS));
    spiritTexts[0]!.name = '不一致';
    const spiritCombos = structuredClone(asArray(CONTENT.SPIRIT_COMBOS));
    spiritCombos[0]!.members = ['sp_missing'];
    spiritCombos[0]!.keep = ['sp_missing'];
    const skillAllowlist = structuredClone(asArray(CONTENT.SKILL_ALLOWLIST));
    skillAllowlist[0]!.skill = 'missing_skill';
    const shop = structuredClone(asArray(CONTENT.SHOP));
    shop[0]!.bundle = 0;
    const dungeonRooms = structuredClone(asArray(CONTENT.DUNGEON_ROOMS));
    dungeonRooms[0]!.cond = 'origin=farm';
    dungeonRooms[0]!.picks = { farm: ['missing_item'] };
    const { issues } = validateContent({
      ...CONTENT,
      TITLES: titles,
      CODEX: codex,
      SPIRITS: spirits,
      SPIRITS_TEXTS: spiritTexts,
      SPIRIT_COMBOS: spiritCombos,
      SKILL_ALLOWLIST: skillAllowlist,
      SHOP: shop,
      DUNGEON_ROOMS: dungeonRooms,
      CAVE: cave,
      DISASTER: disasters,
      DAOTRACE_CAP: { lianqi: 0 },
    });
    for (const table of [
      'TITLES',
      'CODEX',
      'SPIRITS',
      'SPIRITS_TEXTS',
      'SPIRIT_COMBOS',
      'SKILL_ALLOWLIST',
      'SHOP',
      'DUNGEON_ROOMS',
      'CAVE',
      'DISASTER',
      'DAOTRACE_CAP',
    ])
      expect(issues.some((issue) => issue.table === table)).toBe(true);
  });
});

describe('世界扩展层契约（地点 / 路线）', () => {
  const locations = () => asArray(CONTENT.LOCATIONS);
  const routes = () => asArray(CONTENT.ROUTES);
  const regionIds = new Set(asArray(CONTENT.REGIONS).map((row) => row.id));

  it('49 个地点落在 5 州，每州不少于 8 个', () => {
    expect(locations()).toHaveLength(TABLES_CONTRACT.rows.LOCATIONS);
    expect(new Set(locations().map((row) => row.id)).size).toBe(TABLES_CONTRACT.rows.LOCATIONS);
    for (const row of locations()) expect(regionIds.has(String(row.region))).toBe(true);
    const perRegion = new Map<string, number>();
    for (const row of locations())
      perRegion.set(String(row.region), (perRegion.get(String(row.region)) ?? 0) + 1);
    expect(perRegion.size).toBe(5);
    for (const count of perRegion.values()) expect(count).toBeGreaterThanOrEqual(8);
  });

  it('33 张已有地点图全部有出处，其余走与类型同名的兜底图', () => {
    const withPlaceArt = locations().filter((row) => String(row.art).startsWith('front_place_'));
    const withKindArt = locations().filter((row) => String(row.art).startsWith('front_kind_'));
    // 2026-12-18 D3 补图：药王谷口 / 青麓灵原 / 青岳古驿 / 青岳野径四地由 front_kind_* 兑底升级专属图。
    expect(withPlaceArt).toHaveLength(33);
    expect(withKindArt).toHaveLength(16);
    for (const row of withKindArt) expect(row.art).toBe(`front_kind_${String(row.kind)}`);
    // 专图各归一处，不允许两地点共用同一张专属图。
    expect(new Set(withPlaceArt.map((row) => row.art)).size).toBe(33);
  });

  it('地点动作只指向既有 core 命令，且每个地点至少一个入口', () => {
    const kinds = new Set(['explore', 'market', 'rest', 'meet', 'combat', 'ruinsearch']);
    for (const row of locations()) {
      const actions = asArray(row.actions);
      expect(actions.length).toBeGreaterThan(0);
      expect(new Set(actions.map((action) => action.id)).size).toBe(actions.length);
      for (const action of actions) expect(kinds.has(String(action.kind))).toBe(true);
    }
  });

  it('28 条路线端点真实存在、不自连、不重复，建议境界取两端州较大者', () => {
    const floors: Record<string, number> = {
      qingyue: 0,
      nanyue: 1,
      zhongzhou: 2,
      xisha: 3,
      beiyuan: 4,
    };
    const regionOf = new Map(locations().map((row) => [String(row.id), String(row.region)]));
    const list = routes();
    expect(list).toHaveLength(TABLES_CONTRACT.rows.ROUTES);
    const pairs = new Set<string>();
    for (const row of list) {
      const from = String(row.from);
      const to = String(row.to);
      expect(regionOf.has(from)).toBe(true);
      expect(regionOf.has(to)).toBe(true);
      expect(from).not.toBe(to);
      const pair = [from, to].sort().join('|');
      expect(pairs.has(pair)).toBe(false);
      pairs.add(pair);
      expect(Number(row.days)).toBeGreaterThan(0);
      expect(Number(row.needRealm)).toBe(
        Math.max(floors[regionOf.get(from)!]!, floors[regionOf.get(to)!]!),
      );
    }
    const cross = list.filter(
      (row) => regionOf.get(String(row.from)) !== regionOf.get(String(row.to)),
    );
    expect(cross.length).toBeGreaterThanOrEqual(6);
  });

  it('校验器能抓住地点错州、错图、死链路线与越界境界', () => {
    const brokenLocations = structuredClone(locations());
    brokenLocations[0]!.region = 'missing_region';
    brokenLocations[1]!.art = 'front_kind_sect';
    brokenLocations[2]!.actions = [{ id: 'x', label: '越界动作', kind: 'teleport' }];
    const brokenRoutes = structuredClone(routes());
    brokenRoutes[0]!.to = 'missing_location';
    brokenRoutes[1]!.days = 0;
    brokenRoutes[2]!.needRealm = 99;
    const { issues } = validateContent({
      ...CONTENT,
      LOCATIONS: brokenLocations,
      ROUTES: brokenRoutes,
    });
    for (const table of ['LOCATIONS', 'ROUTES'])
      expect(issues.some((issue) => issue.table === table)).toBe(true);
    expect(
      issues.some((issue) => issue.table === 'LOCATIONS' && issue.path.endsWith('.region')),
    ).toBe(true);
    expect(issues.some((issue) => issue.table === 'LOCATIONS' && issue.path.endsWith('.art'))).toBe(
      true,
    );
    expect(issues.some((issue) => issue.table === 'ROUTES' && issue.path.endsWith('.to'))).toBe(
      true,
    );
  });
});

describe('COMBAT_CAPS 校验', () => {
  const caps = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
    ...(CONTENT.COMBAT_CAPS as Record<string, unknown>),
    ...overrides,
  });
  /**
   * 只取 COMBAT_CAPS 的**语义** issue（七键齐全 / 区间 / 未知键）。
   * 类型快照那一层单独存在：改坏了 shape 它会自己报「类型与快照不符」，
   * 混进来只会让每条用例都多一条噪声，看不出到底是语义还是类型挂了。
   */
  const issuesOf = (table: unknown) =>
    validateContent({ ...CONTENT, COMBAT_CAPS: table }).issues.filter(
      (issue) => issue.table === 'COMBAT_CAPS' && !issue.message.startsWith('类型与快照不符'),
    );

  it('真实内容包七键齐全且全绿', () => {
    expect(Object.keys(CONTENT.COMBAT_CAPS as Record<string, unknown>).sort()).toEqual(
      [
        'BURN_MUL_CAP',
        'CTRL_IMMUNE_TURNS',
        'HEAL_BONUS_CAP',
        'MAX_TICKS',
        'PLAYER_GUARD_CAP',
        'POISON_PCT_CAP',
        'SHRED_CAP',
      ].sort(),
    );
    expect(issuesOf(CONTENT.COMBAT_CAPS)).toEqual([]);
  });

  it('缺表报错：规则层会静默回落，必须让构建期看见', () => {
    const missing = issuesOf(undefined);
    expect(missing).toHaveLength(1);
    expect(missing[0]!.message).toContain('缺失');
  });

  it('缺任一键都报错', () => {
    for (const key of Object.keys(CONTENT.COMBAT_CAPS as Record<string, unknown>)) {
      const table = caps();
      delete table[key];
      expect(
        issuesOf(table).some((issue) => issue.path === key),
        `删掉 ${key} 应当报错`,
      ).toBe(true);
    }
  });

  it('未知键报错：防止塞入 core 不认识的键', () => {
    const issues = issuesOf(caps({ PHYSICAL_CAP: 0.5 }));
    expect(issues.some((issue) => issue.path === 'PHYSICAL_CAP')).toBe(true);
    expect(issues.some((issue) => issue.message.includes('未知键'))).toBe(true);
  });

  it('区间越界报错：guard > 1 会让伤害变成加血', () => {
    expect(issuesOf(caps({ PLAYER_GUARD_CAP: 1.5 }))).toHaveLength(1);
    expect(issuesOf(caps({ PLAYER_GUARD_CAP: 0 }))).toHaveLength(1);
    expect(issuesOf(caps({ POISON_PCT_CAP: 2 }))).toHaveLength(1);
    expect(issuesOf(caps({ BURN_MUL_CAP: 0 }))).toHaveLength(1);
  });

  it('整数键必须为正整数：CTRL_IMMUNE_TURNS / MAX_TICKS', () => {
    expect(issuesOf(caps({ CTRL_IMMUNE_TURNS: 0 }))).toHaveLength(1);
    expect(issuesOf(caps({ CTRL_IMMUNE_TURNS: 2.5 }))).toHaveLength(1);
    expect(issuesOf(caps({ MAX_TICKS: 1 }))).toHaveLength(1);
    expect(issuesOf(caps({ MAX_TICKS: 400.5 }))).toHaveLength(1);
  });

  it('非数字报错', () => {
    expect(issuesOf(caps({ SHRED_CAP: '1.0' }))).toHaveLength(1);
    expect(issuesOf(caps({ HEAL_BONUS_CAP: null }))).toHaveLength(1);
  });

  // 内容包固定用键值对象形态（类型快照也按对象签入）；行数组只是规则层的兼容分支，
  // 这里确认语义校验不会因为形态不同就误报。
  it('行数组形态同样接受（core 两种形态都读）', () => {
    const rows = Object.entries(CONTENT.COMBAT_CAPS as Record<string, unknown>).map(
      ([id, value]) => ({ id, value }),
    );
    expect(issuesOf(rows)).toEqual([]);
    expect(issuesOf(rows.filter((row) => row.id !== 'MAX_TICKS'))).toHaveLength(1);
  });
});

describe('P0 批次一内容骨架（20261207）', () => {
  const artOf = (row: Record<string, unknown>): string => String(row.art ?? '');

  it('显圣 14 条，每条三选且专图键齐备', () => {
    const vows = asArray(CONTENT.VOWS);
    expect(vows).toHaveLength(TABLES_CONTRACT.rows.VOWS);
    expect(new Set(vows.map((row) => row.id)).size).toBe(TABLES_CONTRACT.rows.VOWS);
    for (const row of vows) {
      expect(artOf(row)).toMatch(/^front_event_vow_[a-z0-9_]+$/);
      expect(asArray(row.options)).toHaveLength(3);
      expect(new Set(asArray(row.options).map((option) => option.id)).size).toBe(3);
    }
  });

  it('神域 / 三关 / 道果 / 家族 / 灵兽表规模与 art 前缀正确', () => {
    const expected: Array<[string, number, RegExp]> = [
      [
        'SHEN_LOCATIONS',
        TABLES_CONTRACT.rows.SHEN_LOCATIONS,
        /^front_(place_shen|kind_shenrealm)_?[a-z0-9_]*$/,
      ],
      ['BREAK_GATES', TABLES_CONTRACT.rows.BREAK_GATES, /^front_moment_break_[a-z0-9_]+$/],
      ['BREAK_DESTINY', TABLES_CONTRACT.rows.BREAK_DESTINY, /^front_destiny_[a-z0-9_]+$/],
      [
        'CLAN_GROWTH',
        TABLES_CONTRACT.rows.CLAN_GROWTH,
        /^front_clan_(project|facility)_[a-z0-9_]+$/,
      ],
      ['BEAST_GROWTH', TABLES_CONTRACT.rows.BEAST_GROWTH, /^front_beast_(class|evol)_[a-z0-9_]+$/],
    ];
    for (const [table, count, pattern] of expected) {
      const rows = asArray(CONTENT[table]);
      expect(rows, table).toHaveLength(count);
      expect(new Set(rows.map((row) => row.id)).size, table).toBe(count);
      for (const row of rows) expect(artOf(row), table).toMatch(pattern);
    }
    for (const row of asArray(CONTENT.CLAN_GROWTH).filter((item) => item.kind !== 'facility')) {
      const texts = (row.texts ?? {}) as Record<string, unknown>;
      expect(String(texts.start ?? '').trim(), `CLAN_GROWTH.${String(row.id)}.start`).not.toBe('');
      expect(
        String(texts.progress ?? '').trim(),
        `CLAN_GROWTH.${String(row.id)}.progress`,
      ).not.toBe('');
      expect(String(texts.done ?? '').trim(), `CLAN_GROWTH.${String(row.id)}.done`).not.toBe('');
    }
    for (const row of asArray(CONTENT.BEAST_GROWTH).filter((item) => item.kind === 'evol')) {
      const texts = (row.texts ?? {}) as Record<string, unknown>;
      expect(String(row.epithet ?? '').trim(), `BEAST_GROWTH.${String(row.id)}.epithet`).not.toBe(
        '',
      );
      expect(String(texts.evol ?? '').trim(), `BEAST_GROWTH.${String(row.id)}.evol`).not.toBe('');
      expect(String(texts.note ?? '').trim(), `BEAST_GROWTH.${String(row.id)}.note`).not.toBe('');
    }
  });

  it('Feat-2 神道三关折抵与邪祀两幕内容完整', () => {
    const shenRealms = asArray(CONTENT.SHEN_REALMS);
    expect(shenRealms).toHaveLength(TABLES_CONTRACT.rows.SHEN_REALMS);
    expect(shenRealms.map((row) => row.pillar)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    const acts = asArray(CONTENT.XIESI_ACTS);
    expect(acts).toHaveLength(TABLES_CONTRACT.rows.XIESI_ACTS);
    expect(acts.map((row) => row.act)).toEqual([1, 2]);
    for (const gate of asArray(CONTENT.BREAK_GATES)) {
      const shen = (gate.shen ?? {}) as Record<string, unknown>;
      expect(String(shen.name ?? '').trim()).not.toBe('');
      expect(Array.isArray(shen.gates) && shen.gates.length).toBe(3);
    }
    for (const row of asArray(CONTENT.BREAK_DESTINY)) {
      expect(String(row.shenName ?? '').trim()).not.toBe('');
      expect(String(row.shenDesc ?? '').trim()).not.toBe('');
    }
    expect(asArray(CONTENT.ENDINGS).some((row) => row.id === 'yinsi')).toBe(true);
  });
});
