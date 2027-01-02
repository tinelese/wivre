// Only field ids and user choices are persisted. Automatic widths follow the
// viewport. Hidden fields retain their positions across permission changes.
const defaultColumns = ['id', 'modelID', 'channel', 'tokens', 'cost', 'duration', 'createdAt'];
const optionalColumns = [
  'source', 'apiFormat', 'stream', 'reasoningEffort', 'firstTokenLatency', 'tokensPerSecond',
  'input', 'output', 'readCache', 'writeCache', 'channelAPIKeyIndex', 'caller', 'clientIP', 'userAgent',
];
const allColumns = [...defaultColumns, ...optionalColumns];
const defaultVisibility: Record<string, boolean> = Object.fromEntries(optionalColumns.map((id) => [id, false]));

export const REQUEST_DENSITIES = ['compact', 'standard', 'comfortable'] as const;
export type RequestDensity = typeof REQUEST_DENSITIES[number];
export const MAX_REQUEST_COLUMN_WIDTH = 640;

export interface RequestLayout {
  order: string[];
  visibility: Record<string, boolean>;
  widths: Record<string, number>;
  sorting: { id: string; desc: boolean }[];
  density: RequestDensity;
  wide: boolean;
}

export interface RequestLayoutControls {
  value: RequestLayout;
  temporary: boolean;
  move: (source: string, target: string) => void;
  resize: (id: string, width?: number) => void;
  setDensity: (density: RequestDensity) => void;
  setWide: (wide: boolean) => void;
  reset: () => void;
}

export function minimumRequestWidth(id: string) {
  if (id === 'id' || id === 'modelID') return 112;
  if (id === 'tokens' || id === 'duration' || id === 'createdAt' || id === 'cost') return 94;
  return 80;
}

export function clampRequestWidth(id: string, width: number) {
  return Math.max(minimumRequestWidth(id), Math.min(MAX_REQUEST_COLUMN_WIDTH, Math.round(width)));
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

export function requestLayout(value?: unknown): RequestLayout {
  const input = record(value);
  const order = Array.isArray(input.order)
    ? input.order.filter((id): id is string => typeof id === 'string' && allColumns.includes(id))
    : [];
  const savedVisibility = record(input.visibility);
  const savedWidths = record(input.widths);
  const visibility: Record<string, boolean> = { ...defaultVisibility, status: false, id: true };
  const widths: Record<string, number> = {};
  for (const id of allColumns) {
    const show = savedVisibility[id];
    if (id !== 'id' && typeof show === 'boolean') visibility[id] = show;
    const width = savedWidths[id];
    if (typeof width === 'number' && Number.isFinite(width)) widths[id] = clampRequestWidth(id, width);
  }
  const sort = record(Array.isArray(input.sorting) ? input.sorting[0] : null);
  const sorting = typeof sort.id === 'string' && allColumns.includes(sort.id)
    && visibility[sort.id] !== false && typeof sort.desc === 'boolean'
    ? [{ id: sort.id, desc: sort.desc }]
    : [];
  return {
    order: [...new Set([...order, ...allColumns])],
    visibility,
    widths,
    sorting,
    density: REQUEST_DENSITIES.find((density) => density === input.density) ?? 'standard',
    wide: input.wide === true,
  };
}

// The caller supplies the deployment-aware key prefix. Older visibility and
// order preferences are imported independently, even if one was corrupted.
const layoutKey = 'requests-table-layout';
type StorageAccess = Pick<Storage, 'getItem' | 'setItem'>;

export function readRequestLayout(key: (name: string) => string, storage?: StorageAccess) {
  const get = (name: string) => {
    try {
      return record(JSON.parse((storage ?? window.localStorage).getItem(key(name)) ?? 'null'));
    } catch {
      return {};
    }
  };
  const saved = get(layoutKey);
  if (saved.v === 1) return requestLayout(saved);
  const visibility = get('requests-table-column-visibility');
  const order = get('requests-table-column-order');
  return requestLayout({
    visibility: visibility.v === 6 ? visibility.overrides : undefined,
    order: order.v === 1 ? order.order : undefined,
  });
}

export function writeRequestLayout(key: (name: string) => string, layout: RequestLayout, storage?: StorageAccess) {
  try {
    // Explicit reset also writes a record, so it cannot resurrect legacy keys.
    (storage ?? window.localStorage).setItem(key(layoutKey), JSON.stringify({ v: 1, ...layout }));
    return true;
  } catch {
    return false;
  }
}

export function moveRequestColumn(order: string[], visible: string[], source: string, target: string) {
  const start = visible.indexOf(source);
  const end = visible.indexOf(target);
  if (start < 0 || end < 0 || start === end) return order;
  const slots = new Set(visible);
  const reordered = [...visible];
  reordered.splice(start, 1);
  reordered.splice(end, 0, source);
  let index = 0;
  return order.map((id) => slots.has(id) ? reordered[index++] : id);
}

interface FieldSize {
  id: string;
  size: number;
}

// Keep explicit widths exact in CSS pixels. Share the remaining space across
// automatic columns, respecting their legibility floors. Rounding cumulative
// edges keeps the last cell flush with the scrollport at fractional zoom.
export function requestColumnWidths(fields: FieldSize[], widths: Record<string, number>, viewport: number) {
  const auto = fields.filter(({ id }) => widths[id] === undefined);
  const fixed = fields.reduce((sum, { id }) => sum + (widths[id] ?? 0), 0);
  const minimum = auto.reduce((sum, { id }) => sum + minimumRequestWidth(id), 0);
  const preferred = auto.reduce((sum, { size }) => sum + size, 0);
  const budget = Math.max(minimum, Math.floor(viewport) - fixed);
  const growing = budget >= preferred;
  const space = growing ? budget - preferred : budget - minimum;
  const weight = growing ? preferred : preferred - minimum;
  let edge = 0;
  return fields.map(({ id, size }) => {
    if (widths[id] !== undefined) return widths[id];
    const base = growing ? size : minimumRequestWidth(id);
    const share = growing ? size : size - base;
    const left = Math.round(edge);
    edge += base + (weight > 0 ? space * share / weight : 0);
    return Math.round(edge) - left;
  });
}
