import { useRef, useEffect, useState, useMemo, useCallback } from 'react';
import { IconPlus, IconTrash } from '@tabler/icons-react';
import { toc } from '@lobehub/icons';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { AutoComplete } from '@/components/auto-complete';
import { AutoCompleteSelect } from '@/components/auto-complete-select';
import { useModels } from '../context/models-context';
import { DEVELOPER_IDS, DEVELOPER_ICONS } from '../data/constants';
import { useBulkCreateModels } from '../data/models';
import { useDevelopersData } from '../data/providers';
import { isSuggestedModel, withMiniMaxFlash } from '../data/model-suggestions';
import { type Provider, type ProviderModel, resolveVision } from '../data/providers.schema';
import { deriveReasoningEfforts } from '../data/reasoning-efforts';
import { CreateModelInput, ModelCard, ModelType, modelTypeSchema } from '../data/schema';

interface ModelRow {
  id: string;
  modelId: string;
  developer: string;
  type: ModelType;
  name: string;
  icon: string;
  group: string;
  modelCard: ModelCard | null;
}

interface ValidationErrors {
  [rowId: string]: {
    developer?: boolean;
    modelId?: boolean;
    name?: boolean;
    icon?: boolean;
  };
}

const MAX_ROWS = 10;

function generateId(): string {
  return `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
}

function isDeveloper(provider: string) {
  return DEVELOPER_IDS.includes(provider);
}

export function ModelsBatchCreateDialog() {
  const { t } = useTranslation();
  const { open, setOpen } = useModels();
  const bulkCreateModels = useBulkCreateModels();
  const { data: developersData } = useDevelopersData();
  const [rows, setRows] = useState<ModelRow[]>([]);
  const [validationErrors, setValidationErrors] = useState<ValidationErrors>({});
  const [dialogContent, setDialogContent] = useState<HTMLDivElement | null>(null);

  const isOpen = open === 'batchCreate';
  const title = useRef<HTMLHeadingElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const revealLast = useRef(false);

  useEffect(() => {
    if (revealLast.current) {
      list.current?.lastElementChild?.scrollIntoView({ block: 'nearest' });
      revealLast.current = false;
    }
  }, [rows.length]);

  const providers = useMemo(() => {
    if (!developersData) return [];
    return Object.entries(developersData.providers)
      .filter(([key]) => isDeveloper(key))
      .map(([key, provider]: [string, Provider]) => ({
        id: key,
        name: provider.display_name || provider.name,
        models: withMiniMaxFlash(provider.models || [], key),
      }));
  }, [developersData]);

  const developerOptions = useMemo(() => {
    return DEVELOPER_IDS.map((id) => ({
      value: id,
      label: id,
    }));
  }, []);

  const iconOptions = useMemo(() => {
    return (
      Object.entries(toc)
        // @ts-ignore
        .filter(([_, value]) => value.group == 'provider' || value.group == 'model')
        .map(([_, value]) => ({
          // @ts-ignore
          value: value.id,
          // @ts-ignore
          label: value.id,
        }))
    );
  }, []);

  useEffect(() => {
    if (isOpen && rows.length === 0) {
      setRows([
        {
          id: generateId(),
          modelId: '',
          developer: '',
          type: 'chat',
          name: '',
          icon: '',
          group: '',
          modelCard: null,
        },
      ]);
    }
  }, [isOpen, rows.length]);

  const handleAddRow = useCallback(() => {
    if (rows.length >= MAX_ROWS) {
      toast.error(t('models.dialogs.batchCreate.maxRowsReached', { max: MAX_ROWS }));
      return;
    }
    revealLast.current = true;
    setRows((prev) => [
      ...prev,
      {
        id: generateId(),
        modelId: '',
        developer: '',
        type: 'chat',
        name: '',
        icon: '',
        group: '',
        modelCard: null,
      },
    ]);
  }, [rows.length, t]);

  const handleRemoveRow = useCallback((id: string) => {
    setRows((prev) => prev.filter((row) => row.id !== id));
  }, []);

  const handleModelIdChange = useCallback(
    (id: string, modelId: string) => {
      setRows((prev) =>
        prev.map((row) => {
          if (row.id !== id || row.modelId === modelId) return row;

          if (!row.developer.trim()) {
            return { ...row, modelId, type: 'chat' as ModelType, name: '', group: row.developer, modelCard: null };
          }

          const provider = providers.find((p) => p.id === row.developer);
          if (!provider) {
            return { ...row, modelId, type: 'chat' as ModelType, name: '', group: row.developer, modelCard: null };
          }

          const selectedModel = provider.models.find((m: ProviderModel) => m.id === modelId);
          if (selectedModel) {
            const modelCard: ModelCard = {
              reasoning: {
                supported: selectedModel.reasoning?.supported || false,
                default: selectedModel.reasoning?.default || false,
              },
              reasoningEfforts: deriveReasoningEfforts(selectedModel.reasoning_options),
              toolCall: selectedModel.tool_call || false,
              temperature: selectedModel.temperature || false,
              modalities: {
                input: selectedModel.modalities?.input || [],
                output: selectedModel.modalities?.output || [],
              },
              vision: resolveVision(selectedModel),
              cost: {
                input: selectedModel.cost?.input || 0,
                output: selectedModel.cost?.output || 0,
                cacheRead: selectedModel.cost?.cache_read,
                cacheWrite: selectedModel.cost?.cache_write,
              },
              limit: {
                context: selectedModel.limit?.context || 0,
                output: selectedModel.limit?.output || 0,
              },
              knowledge: selectedModel.knowledge,
              releaseDate: selectedModel.release_date,
              lastUpdated: selectedModel.last_updated,
            };
            const normalizedType = selectedModel.type?.replace(/-/g, '_');
            const modelType = normalizedType && modelTypeSchema.safeParse(normalizedType).success
              ? (normalizedType as ModelType)
              : 'chat' as ModelType;
            return {
              ...row,
              modelId,
              type: modelType,
              name: selectedModel.display_name || selectedModel.name || '',
              group: selectedModel.family || row.developer,
              modelCard,
            };
          }

          return { ...row, modelId, type: 'chat' as ModelType, name: '', group: row.developer, modelCard: null };
        })
      );
    },
    [providers]
  );

  const handleDeveloperChange = useCallback((id: string, developer: string) => {
    setRows((prev) =>
      prev.map((row) => {
        if (row.id !== id || row.developer === developer) return row;
        const icon = DEVELOPER_ICONS[developer] || developer;
        return {
          ...row,
          developer,
          icon,
          modelId: '',
          type: 'chat' as ModelType,
          name: '',
          group: '',
          modelCard: null,
        };
      })
    );
  }, []);

  const handleNameChange = useCallback((id: string, name: string) => {
    setRows((prev) => prev.map((row) => (row.id === id ? { ...row, name } : row)));
  }, []);

  const handleIconChange = useCallback((id: string, icon: string) => {
    setRows((prev) => prev.map((row) => (row.id === id ? { ...row, icon } : row)));
  }, []);

  const clearValidationError = useCallback(
    (rowId: string, field: keyof ValidationErrors[string]) => {
      if (!validationErrors[rowId]?.[field]) return;

      setValidationErrors((prev) => {
        const newErrors = { ...prev };
        if (newErrors[rowId]) {
          const rowErrors = { ...newErrors[rowId] };
          delete rowErrors[field];
          if (Object.keys(rowErrors).length === 0) {
            delete newErrors[rowId];
          } else {
            newErrors[rowId] = rowErrors;
          }
        }
        return newErrors;
      });
    },
    [validationErrors]
  );

  const handleSubmit = useCallback(async () => {
    const errors: ValidationErrors = {};
    rows.forEach((row) => {
      const rowErrors: ValidationErrors[string] = {};
      if (!row.developer.trim()) rowErrors.developer = true;
      if (!row.modelId.trim()) rowErrors.modelId = true;
      if (!row.name.trim()) rowErrors.name = true;
      if (!row.icon.trim()) rowErrors.icon = true;
      if (Object.keys(rowErrors).length > 0) {
        errors[row.id] = rowErrors;
      }
    });

    if (Object.keys(errors).length > 0) {
      setValidationErrors(errors);
      requestAnimationFrame(() => {
        const invalid = list.current?.querySelector('[data-field-error]');
        invalid?.scrollIntoView({ block: 'center' });
        invalid?.parentElement?.querySelector('input')?.focus({ preventScroll: true });
      });
      return;
    }

    setValidationErrors({});

    if (rows.length === 0) {
      return;
    }

    const inputs: CreateModelInput[] = rows.map((row) => ({
      developer: row.developer,
      modelID: row.modelId,
      type: row.type,
      name: row.name,
      icon: row.icon,
      group: row.group || row.developer,
      modelCard: row.modelCard || {
        reasoning: { supported: false, default: false },
        toolCall: false,
        temperature: false,
        modalities: { input: [], output: [] },
        vision: false,
        cost: { input: 0, output: 0 },
        limit: { context: 0, output: 0 },
      },
      settings: {
        disableDeveloperSettingsInheritance: false,
        loadBalancerStrategy: 'default',
        traceStickyMode: 'default',
        associations: [
          {
            type: 'model',
            disabled: false,
            priority: 0,
            modelId: {
              modelId: row.modelId,
            },
          },
        ],
      },
    }));

    try {
      await bulkCreateModels.mutateAsync(inputs);
      handleClose();
    } catch (_error) {
      // Error is handled by mutation
    }
  }, [rows, bulkCreateModels, t]);

  const handleClose = useCallback(() => {
    setOpen(null);
    setRows([]);
    setValidationErrors({});
  }, [setOpen]);

  const getModelIdOptions = useCallback(
    (developer: string) => {
      const provider = providers.find((p) => p.id === developer);
      if (!provider) return [];
      return provider.models
        .filter((model) => isSuggestedModel(model.id))
        .map((m: ProviderModel) => ({
          value: m.id,
          label: m.id,
        }));
    },
    [providers]
  );

  return (
    <Dialog open={isOpen} onOpenChange={handleClose}>
      <DialogContent ref={setDialogContent} data-testid='model-batch' onOpenAutoFocus={event => {
        event.preventDefault();
        title.current?.focus({ preventScroll: true });
      }} className='flex h-[min(42rem,94dvh)] min-w-0 flex-col gap-3 overflow-hidden p-4 sm:max-w-4xl sm:p-6'>
        <DialogHeader className='flex-shrink-0 text-left'>
          <DialogTitle ref={title} tabIndex={-1} className='pr-8 outline-none'>{t('models.dialogs.batchCreate.title')}</DialogTitle>
          <DialogDescription>{t('models.dialogs.batchCreate.description')}</DialogDescription>
        </DialogHeader>

        <div data-testid='batch-scroll' className='min-h-0 min-w-0 flex-1 overflow-auto overscroll-contain px-0.5'>
          <div ref={list} className='space-y-2'>
            {rows.map((row, index) => (
              <div key={row.id} data-testid='batch-row' className='rounded-xl border p-3'>
                <div className='grid grid-cols-1 items-start gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1.45fr_1.2fr_1fr_auto] [&_input]:min-h-12 [&_input]:min-w-0 [&_input]:text-base [&>div]:min-w-0'>
                  <div className='space-y-1'>
                    <span className='text-muted-foreground text-sm'>{t('models.fields.developer')}</span>
                    <AutoComplete
                      selectedValue={row.developer}
                      onSelectedValueChange={(value) => {
                        handleDeveloperChange(row.id, value);
                        clearValidationError(row.id, 'developer');
                        clearValidationError(row.id, 'icon');
                      }}
                      searchValue={row.developer}
                      onSearchValueChange={(value) => handleDeveloperChange(row.id, value)}
                      items={developerOptions}
                      placeholder={t('models.fields.developer')}
                      emptyMessage={t('models.fields.noModels')}
                      portalContainer={dialogContent}
                    />
                    {validationErrors[row.id]?.developer && (
                      <p data-field-error role='alert' className='text-sm text-destructive'>{t('models.dialogs.batchCreate.required')}</p>
                    )}
                  </div>
                  <div className='space-y-1'>
                    <span className='text-muted-foreground text-sm'>{t('models.fields.modelId')}</span>
                    <AutoComplete
                      selectedValue={row.modelId}
                      onSelectedValueChange={(value) => {
                        handleModelIdChange(row.id, value);
                        clearValidationError(row.id, 'modelId');
                        clearValidationError(row.id, 'name');
                        clearValidationError(row.id, 'icon');
                      }}
                      searchValue={row.modelId}
                      onSearchValueChange={(value) => handleModelIdChange(row.id, value)}
                      items={row.developer ? getModelIdOptions(row.developer) : []}
                      placeholder={t('models.fields.modelId')}
                      emptyMessage={t('models.fields.noModels')}
                      portalContainer={dialogContent}
                    />
                    {validationErrors[row.id]?.modelId && (
                      <p data-field-error role='alert' className='text-sm text-destructive'>{t('models.dialogs.batchCreate.required')}</p>
                    )}
                  </div>
                  <div className='space-y-1'>
                    <span className='text-muted-foreground text-sm'>{t('models.fields.name')}</span>
                    <Input
                      aria-label={t('models.fields.name')}
                      value={row.name}
                      onChange={(e) => {
                        handleNameChange(row.id, e.target.value);
                        clearValidationError(row.id, 'name');
                      }}
                      placeholder={t('models.fields.name')}
                    />
                    {validationErrors[row.id]?.name && <p data-field-error role='alert' className='text-sm text-destructive'>{t('models.dialogs.batchCreate.required')}</p>}
                  </div>
                  <div className='space-y-1'>
                    <span className='text-muted-foreground text-sm'>{t('models.fields.icon')}</span>
                    <AutoCompleteSelect
                      inputProps={{ 'aria-label': t('models.fields.icon') }}
                      selectedValue={row.icon}
                      onSelectedValueChange={(value) => {
                        handleIconChange(row.id, value);
                        clearValidationError(row.id, 'icon');
                      }}
                      items={iconOptions}
                      placeholder={t('models.fields.icon')}
                      emptyMessage={t('models.fields.noIcons')}
                      portalContainer={dialogContent}
                    />
                    {validationErrors[row.id]?.icon && <p data-field-error role='alert' className='text-sm text-destructive'>{t('models.dialogs.batchCreate.required')}</p>}
                  </div>
                  <Button
                    type='button'
                    variant='ghost'
                    size='icon'
                    className='size-12 justify-self-end lg:mt-6'
                    data-testid='batch-remove' aria-label={t('common.buttons.remove') + ' ' + (index + 1)}
                    onClick={() => handleRemoveRow(row.id)}
                    disabled={rows.length === 1}
                  >
                    <IconTrash className='h-4 w-4' />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className='flex flex-shrink-0 flex-col gap-2 border-t pt-2 [&_button]:min-h-12'>
          <Button type='button' variant='outline' onClick={handleAddRow} data-testid='batch-add' disabled={rows.length >= MAX_ROWS}>
            <IconPlus className='mr-2 h-4 w-4' />
            {t('models.dialogs.batchCreate.addRow')} ({rows.length}/{MAX_ROWS})
          </Button>
          <div className='flex justify-end gap-2'>
            <Button type='button' variant='outline' onClick={handleClose}>
              {t('common.buttons.cancel')}
            </Button>
            <Button type='button' onClick={handleSubmit} disabled={bulkCreateModels.isPending}>
              {t('common.buttons.create')}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
