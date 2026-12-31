import * as React from 'react';
import { CheckIcon, Cross2Icon, PlusCircledIcon } from '@radix-ui/react-icons';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandSeparator } from '@/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Separator } from '@/components/ui/separator';

interface AnalyticsFacetedFilterProps {
  title: string;
  kind: string;
  options?: {
    label: string;
    value: string;
    icon?: React.ComponentType<{ className?: string }>;
  }[];
  selectedValues: string[];
  onSelectedValuesChange: (values: string[]) => void;
  isLoading?: boolean;
  onOpenChange?: (open: boolean) => void;
  error?: boolean;
  forbidden?: boolean;
  retry?: () => void;
  searchValue?: string;
  onSearchValueChange?: (value: string) => void;
  hasMore?: boolean;
  isLoadingMore?: boolean;
  onLoadMore?: () => void | Promise<unknown>;
}

/** Renders a searchable faceted filter controlled by the analytics filter store. */
export function AnalyticsFacetedFilter({
  title,
  kind,
  options = [],
  selectedValues,
  onSelectedValuesChange,
  isLoading = false,
  onOpenChange,
  error,
  forbidden,
  retry,
  searchValue,
  onSearchValueChange,
  hasMore = false,
  isLoadingMore = false,
  onLoadMore,
}: AnalyticsFacetedFilterProps) {
  const { t } = useTranslation();
  const selectedValueSet = new Set(selectedValues);
  const optionValueSet = new Set(options.map((option) => option.value));
  const selectedOptions = Array.from(
    selectedValueSet,
    (value) => options.find((option) => option.value === value) ?? { label: value, value }
  );
  // Missing options are not available in the popover, so keep them individually removable beside the collapsed count.
  const removableSelectedOptions =
    selectedValueSet.size > 2 ? selectedOptions.filter((option) => !optionValueSet.has(option.value)) : selectedOptions;
  // Keep selected options at the top while preserving the source order within both groups.
  const orderedOptions = [
    ...options.filter((option) => selectedValueSet.has(option.value)),
    ...options.filter((option) => !selectedValueSet.has(option.value)),
  ];

  /** Removes one selected value without opening the sibling popover trigger. */
  const removeSelectedValue = (value: string) => {
    onSelectedValuesChange(selectedValues.filter((selectedValue) => selectedValue !== value));
  };

  return (
    <Popover
      onOpenChange={(open) => {
        onOpenChange?.(open);
        if (!open) onSearchValueChange?.('');
      }}
    >
      <div className='usage-facet flex min-h-11 max-w-full min-w-0 flex-wrap items-center rounded-lg border'>
        <PopoverTrigger asChild>
          <Button variant='ghost' size='sm' data-testid={'analysis-filter-' + kind} className='min-h-11 rounded-md border-0 shadow-none'>
            <PlusCircledIcon className='h-4 w-4' />
            {title}
          </Button>
        </PopoverTrigger>
        {selectedValueSet.size > 0 && (
          <>
            <Separator orientation='vertical' className='mx-2 h-4' />
            <div className='mx-1 flex min-w-0 flex-wrap gap-1'>
              {selectedValueSet.size > 2 && (
                <Badge variant='secondary' className='rounded-sm px-1 font-normal'>
                  {t('common.selectedItems', { count: selectedValueSet.size })}
                </Badge>
              )}
              {removableSelectedOptions.map((option) => (
                <Badge variant='secondary' key={option.value} className='max-w-full gap-0.5 rounded-sm py-0 pr-0.5 pl-1 font-normal'>
                  <span className='min-w-0 truncate' title={option.label}>{option.label}</span>
                  <button
                    type='button'
                    aria-label={`${t('common.clearFilters')}: ${option.label}`}
                    title={`${t('common.clearFilters')}: ${option.label}`}
                    className='text-muted-foreground hover:bg-muted-foreground/20 hover:text-foreground inline-flex size-11 shrink-0 items-center justify-center rounded-sm transition-colors'
                    onClick={() => removeSelectedValue(option.value)}
                  >
                    <Cross2Icon className='size-3' />
                  </button>
                </Badge>
              ))}
            </div>
          </>
        )}
      </div>
      <PopoverContent className='w-[min(18rem,calc(100vw_-_2rem))] p-0' align='start'>
        <Command shouldFilter={onSearchValueChange ? false : undefined}>
          <CommandInput
            aria-label={title}
            disabled={forbidden}
            placeholder={title}
            value={onSearchValueChange ? (searchValue ?? '') : undefined}
            onValueChange={onSearchValueChange}
          />
          <CommandList hasMore={hasMore} isLoadingMore={isLoadingMore} onLoadMore={onLoadMore}>
            {forbidden ? <p role='alert' className='px-3 py-4 text-sm'>{t('common.errors.forbidden')}</p>
              : error && <CommandItem onSelect={retry}>{t('analytics.loadError')} · {t('analytics.retry')}</CommandItem>}
            {!error && !forbidden && !onSearchValueChange && <CommandEmpty>{isLoading ? t('common.loading') : t('common.noResultsFound')}</CommandEmpty>}
            {!error && !forbidden && onSearchValueChange && orderedOptions.length === 0 ? (
              <div className='py-6 text-center text-sm'>{isLoading ? t('common.loading') : t('common.noResultsFound')}</div>
            ) : (
              <CommandGroup>
                {orderedOptions.map((option) => {
                  const isSelected = selectedValueSet.has(option.value);
                  return (
                    <CommandItem
                      key={option.value}
                      value={option.value}
                      keywords={[option.label]}
                      className='min-h-11'
                      onSelect={() =>
                        onSelectedValuesChange(
                          isSelected
                            ? selectedValues.filter((selectedValue) => selectedValue !== option.value)
                            : [...selectedValues, option.value]
                        )
                      }
                    >
                      <div
                        className={cn(
                          'border-primary flex h-4 w-4 items-center justify-center rounded-sm border',
                          isSelected ? 'bg-primary text-primary-foreground' : 'opacity-50 [&_svg]:invisible'
                        )}
                      >
                        <CheckIcon className='h-4 w-4' />
                      </div>
                      {option.icon && <option.icon className='text-muted-foreground h-4 w-4' />}
                      <span className='min-w-0 wrap-anywhere'>{option.label}</span>
                    </CommandItem>
                  );
                })}
              </CommandGroup>
            )}
            {hasMore && !isLoadingMore && <CommandItem value='load-next-options' onSelect={() => void onLoadMore?.()}>
              {t('analytics.loadMore')}
            </CommandItem>}
            {isLoadingMore && <div className='py-2 text-center text-sm'>{t('common.loading')}</div>}
            {selectedValueSet.size > 0 && (
              <>
                <CommandSeparator />
                <CommandGroup>
                  <CommandItem onSelect={() => onSelectedValuesChange([])} className='justify-center text-center'>
                    {t('common.clearFilters')}
                  </CommandItem>
                </CommandGroup>
              </>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
