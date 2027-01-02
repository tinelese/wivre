// Track widths are in rem. Name includes selection. Action includes details.
const tracks = {
  name: { min: 13, dense: 11.5, grow: 1.95 },
  provider: { min: 6.5, dense: 5.25, grow: 0.7 },
  status: { min: 6.5, dense: 6, grow: 0 },
  orderingWeight: { min: 4.5, dense: 4, grow: 0 },
  supportedModels: { min: 6, dense: 4, grow: 0 },
  endpointProtocols: { min: 8, dense: 6.5, grow: 0 },
  tools: { min: 10, dense: 8, grow: 0 },
  health: { min: 10.5, dense: 9.25, grow: 0 },
  remark: { min: 10, dense: 7.5, grow: 1.25 },
  tags: { min: 6, dense: 5, grow: 0.8 },
  proxy: { min: 7, dense: 6, grow: 0.8 },
  createdAt: { min: 6, dense: 5.75, grow: 0 },
  // Leave room for the four visible verbs even when optional columns are dense.
  action: { min: 13, dense: 9.75, grow: 0 },
};

export type ChannelListField = keyof typeof tracks;
const displayOrder = Object.keys(tracks) as ChannelListField[];
const priority: ChannelListField[] = [
  'health', 'orderingWeight', 'remark', 'supportedModels', 'endpointProtocols', 'tools', 'provider', 'tags', 'proxy', 'createdAt',
];

export const channelOptionalFields = displayOrder.filter((id) => id !== 'name' && id !== 'status' && id !== 'action');

// Saved preferences may predate a new column. Ignore stale and duplicate
// IDs, keep the fixed controls in place, then append any new fields.
export function channelColumnOrder(value: unknown): ChannelListField[] {
  if (!Array.isArray(value)) return [];
  const saved = [...new Set(value)].filter((id): id is typeof channelOptionalFields[number] => channelOptionalFields.includes(id));
  if (saved.length === 0) return [];
  return [...saved, ...channelOptionalFields.filter((id) => !saved.includes(id))];
}

export function channelListLayout(visible: readonly string[], width: number, touch: boolean, order: readonly string[] = []) {
  const shown = new Set(visible);
  const compact = width < 36;
  const primary = new Set<ChannelListField>(['name', 'status']);
  if (!compact) primary.add('action');

  function minimum(id: ChannelListField, dense: boolean) {
    if (id === 'orderingWeight' && touch) return 6.25;
    if (id === 'name' && !shown.has('select')) return 10.5;
    if (id === 'action' && !shown.has('action')) return 3;
    if (id === 'action' && touch) return 13;
    return dense ? tracks[id].dense : tracks[id].min;
  }

  // Both the sticky header and every row use the same plan. Tighten the
  // desktop spacing before moving extra fields into labelled pairs.
  const custom = channelColumnOrder(order);
  const display: ChannelListField[] = custom.length ? ['name', 'status', ...custom, 'action'] : displayOrder;
  const eligible = (custom.length ? custom : priority).filter((id) => shown.has(id));
  const fields = [...primary, ...eligible];
  const available = width - 1.5;
  const preferred = fields.reduce((sum, id) => sum + minimum(id, false), (fields.length - 1) * 0.625);
  const dense = !compact && !touch && preferred > available;
  const gap = dense ? 0.5 : 0.625;
  let room = available - (primary.size - 1) * gap;
  for (const id of primary) room -= minimum(id, dense);
  for (const id of eligible) {
    const size = minimum(id, dense) + gap;
    if (compact || room < size) continue;
    primary.add(id);
    room -= size;
  }

  const main = display.filter((id) => primary.has(id));
  const extra = display.filter((id) => id !== 'action' && !primary.has(id) && shown.has(id));
  const columns = compact ? 'minmax(0,1fr) auto' : main.map((id) => {
    const size = minimum(id, dense);
    const { grow } = tracks[id];
    return grow ? `minmax(${size}rem,${grow}fr)` : `${size}rem`;
  }).join(' ');

  return { compact, dense, main, extra, columns, gap };
}
