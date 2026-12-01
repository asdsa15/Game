import iconMap from '../../../art/pipeline/icon_map.json';

const files = import.meta.glob('../../../art/icons/*.jpg', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>;

const byKey = new Map<string, string>();
const byId = new Map<string, string>();

for (const [path, url] of Object.entries(files)) {
  const key = path.slice(path.lastIndexOf('/') + 1, -'.jpg'.length);
  byKey.set(key, url);
}

for (const [key, entries] of Object.entries(iconMap.icons)) {
  const url = byKey.get(key);
  if (!url || !Array.isArray(entries)) continue;
  for (const entry of entries) {
    if (!entry || typeof entry !== 'object') continue;
    const table = 'table' in entry ? String(entry.table) : '';
    const id = 'id' in entry ? String(entry.id) : '';
    if (!id) continue;
    byId.set(`${table}:${id}`, url);
    if (!byId.has(id)) byId.set(id, url);
  }
}

export function iconFor(id: string, table?: string): string | null {
  const key = id.trim();
  if (!key) return null;
  if (table) {
    const mapped = byId.get(`${table}:${key}`);
    if (mapped) return mapped;
  }
  return byId.get(key) ?? byKey.get(key) ?? null;
}

export function hasIcon(id: string, table?: string): boolean {
  return iconFor(id, table) !== null;
}
