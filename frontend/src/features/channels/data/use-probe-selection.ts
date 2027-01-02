import { useQuery, useQueryClient } from '@tanstack/react-query';
import { instanceKey } from '@/lib/app-path';
import { usePermissions } from '@/hooks/usePermissions';
import type { Channel } from './schema';
import { availableKeySlots, measurementFormats } from './probe-evidence';

interface Selection {
  model?: string;
  slot?: number;
  apiFormat?: string;
}

// Only non-secret choices are shared between the editor, saved channel
// pricing, rate limits and tools. Never carry a slot across a key rotation.
export function useProbeSelection(channel: Channel) {
  const { user } = usePermissions();
  const client = useQueryClient();
  const queryKey = [instanceKey('probe-inputs:' + user?.id + ':' + channel.id), channel.updatedAt];
  const { data } = useQuery<Selection>({ queryKey, enabled: false, initialData: {} });
  const slots = availableKeySlots(channel);
  const models = channel.supportedModels;
  const selected = data.model && models.includes(data.model) ? data.model : undefined;
  const model = selected ?? (channel.defaultTestModel && models.includes(channel.defaultTestModel) ? channel.defaultTestModel : models[0]);
  const slot = data.slot !== undefined && slots.includes(data.slot) ? data.slot : slots[0];
  const formats = measurementFormats(channel, model);
  const apiFormat = data.apiFormat && formats.includes(data.apiFormat) ? data.apiFormat : undefined;
  function update(patch: Selection) {
    client.setQueryData<Selection>(queryKey, previous => ({ ...previous, ...patch }));
  }
  return {
    model, models, selected, slots, slot, formats, apiFormat,
    setSlot: (slot: number) => { if (slots.includes(slot)) update({ slot }); },
    setModel: (model: string) => { if (models.includes(model)) update({ model, apiFormat: undefined }); },
    setFormat: (format: string) => update({ apiFormat: formats.includes(format) ? format : undefined }),
  };
}
