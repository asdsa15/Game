import { runtimeContent as CONTENT } from '@wendao/content';

export type ContentSource = Readonly<Record<string, unknown>>;

export interface ItemDisplayName {
  name: string;
  unit: string;
}

export interface ShentongDisplayName {
  name: string;
  kind: '神通' | '杀招';
}

const ITEM_TABLES = [
  'PILL_EXT',
  'TALISMANS',
  'MATERIAL_EXT',
  'SHOP',
  'ARTIFACT_EXT',
  'VOTIVE_ITEMS',
  'DIVINE_ARTIFACTS',
] as const;

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function rows(content: ContentSource, key: string): Record<string, unknown>[] {
  const value = content[key];
  return Array.isArray(value)
    ? value.filter(
        (row): row is Record<string, unknown> =>
          !!row && typeof row === 'object' && !Array.isArray(row),
      )
    : [];
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function findItemRow(id: string, content: ContentSource): Record<string, unknown> {
  for (const table of ITEM_TABLES) {
    const row = rows(content, table).find((item) => text(item.id) === id);
    if (row) return row;
  }
  return {};
}

export function itemDisplayName(id: string, content: ContentSource = CONTENT): ItemDisplayName {
  const row = findItemRow(id, content);
  return {
    name: text(row.name) || '未名之物',
    unit: text(row.unit),
  };
}

export function formatItemQuantity(
  id: string,
  count: unknown,
  content: ContentSource = CONTENT,
): string {
  const parsed = Number(count);
  const safeCount = Number.isFinite(parsed) ? Math.max(0, Math.trunc(parsed)) : 0;
  const item = itemDisplayName(id, content);
  return `${item.name} ×${safeCount}${item.unit ? `（${item.unit}）` : ''}`;
}

export function skillDisplayName(id: string, content: ContentSource = CONTENT): string {
  const raw = id.trim();
  const key = raw.startsWith('fa:') ? raw.slice(3) : raw;
  const skill = rows(content, 'SKILLS').find(
    (row) => text(row.id) === raw || text(row.name) === raw,
  );
  const gongfa = rows(content, 'GONGFA').find(
    (row) => text(row.id) === key || text(row.name) === raw,
  );
  return text(skill?.name) || text(gongfa?.name) || '未名术法';
}

function cleanShentongName(value: string): string {
  return value.replace(/（[命术身目]+）$/g, '').trim();
}

export function shentongDisplayName(
  value: string,
  content: ContentSource = CONTENT,
): ShentongDisplayName {
  const raw = value.trim();
  const combo = rows(content, 'COMBOS').find(
    (row) => text(row.id) === raw || text(row.name) === raw,
  );
  if (combo) return { name: text(combo.name) || '未名杀招', kind: '杀招' };

  const names = Object.values(record(content.SHENTONG)).flatMap((group) =>
    Array.isArray(group) ? group.filter((name): name is string => typeof name === 'string') : [],
  );
  const matched = names.find(
    (name) => name === raw || cleanShentongName(name) === cleanShentongName(raw),
  );
  if (matched) return { name: cleanShentongName(matched), kind: '神通' };

  if (/[\u3400-\u9fff]/.test(raw) && !/^[a-zA-Z0-9_:.-]+$/.test(raw)) {
    return { name: cleanShentongName(raw), kind: '神通' };
  }
  return { name: '未名神通', kind: '神通' };
}

export function equippedSkillLabel(id: string, content: ContentSource = CONTENT): string {
  return `${skillDisplayName(id, content)} · 术法`;
}

export function equippedShentongLabel(value: string, content: ContentSource = CONTENT): string {
  const shentong = shentongDisplayName(value, content);
  return `${shentong.name} · ${shentong.kind}`;
}

export function npcDisplayName(value: unknown): string {
  return text(value) || '无名故人';
}
