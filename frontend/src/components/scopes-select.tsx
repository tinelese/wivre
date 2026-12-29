import { useState } from 'react';
import { useAllScopes } from '@/gql/scopes';
import { Input } from '@/components/ui/input';
import { Check, ChevronsUpDown } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem } from '@/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { filterGrantableScopes, hasScope } from '@/lib/permission-utils';
import { useAuthStore } from '@/stores/authStore';
import { useSelectedProjectId } from '@/stores/projectStore';

interface ScopesSelectProps {
  value: string[];
  onChange: (value: string[]) => void;
  portalContainer?: HTMLElement | null;
  // 'all' lists system- and project-level scopes together. Service account API
  // keys can carry system-only scopes (e.g. read_channels), so their picker
  // must not filter by a single level.
  level?: 'system' | 'project' | 'all';
  enablePermissionFilter?: boolean;
  inline?: boolean;
}

export function ScopesSelect({ value, onChange, portalContainer, level = 'project', enablePermissionFilter = false, inline = false }: ScopesSelectProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const currentUser = useAuthStore((state) => state.auth.user);
  const selectedProjectId = useSelectedProjectId();
  const [term, setTerm] = useState('');
  const [chosen, setChosen] = useState(false);
  const { data: allScopes, isLoading, isError, refetch } = useAllScopes(level === 'all' ? undefined : level);

  let filteredScopes = allScopes || [];

  if (enablePermissionFilter && currentUser) {
    const allScopeValues = allScopes?.map((s) => s.scope) || [];
    const grantableScopes = new Set(filterGrantableScopes(currentUser, allScopeValues, selectedProjectId));

    filteredScopes = (allScopes || []).filter((scope) => {
      // API key scopes carry no project dimension, so a system-only scope must
      // be held at system level even when the caller owns the project. The
      // generic grantable filter treats project owners as all-powerful.
      if (scope.levels.includes('system') && !scope.levels.includes('project')) {
        return hasScope(currentUser, scope.scope);
      }

      return grantableScopes.has(scope.scope);
    });
  }

  const handleSelect = (scopeValue: string) => {
    const newValue = value.includes(scopeValue) ? value.filter((v) => v !== scopeValue) : [...value, scopeValue];
    onChange(newValue);
  };

  const handleRemove = (scopeValue: string) => {
    onChange(value.filter((v) => v !== scopeValue));
  };

  if (inline) {
    const query = term.trim().toLowerCase();
    const available = new Set(filteredScopes.map(s => s.scope));
    const ids = [...available, ...value.filter(id => !available.has(id))];
    const label = (id: string) => t('scopes.' + id, {defaultValue: allScopes?.find(s => s.scope === id)?.description || id});
    const entries = ids.filter(id => (!chosen || value.includes(id)) && [id, label(id), t('scopes.' + id, {lng:'en', defaultValue:id}),
      t('scopes.' + id, {lng:'zh-CN', defaultValue:id})].some(text => text.toLowerCase().includes(query)));
    return (
      <section data-testid={'scope-picker-' + level} aria-label={t('scopes.select.label')} className='min-w-0 space-y-2'>
        <div className='flex min-w-0 flex-wrap items-center gap-2 rounded-xl bg-background p-1 shadow-sm [@media(min-height:32rem)]:sticky [@media(min-height:32rem)]:top-0 [@media(min-height:32rem)]:z-10'>
          <Input className='min-h-11 min-w-0 flex-[1_1_8rem]' type='search' value={term}
            onKeyDown={event => { if (event.key === 'Enter') event.preventDefault(); }}
            aria-label={t('scopes.select.searchPlaceholder')} placeholder={t('scopes.select.searchPlaceholder')}
            onChange={event => setTerm(event.target.value)} />
          <Button variant={chosen ? 'secondary' : 'outline'} type='button' className='min-h-11'
            data-testid='only-granted' aria-pressed={chosen} onClick={() => setChosen(!chosen)}>
            {t('scopes.select.selectedCount', {count: value.length})}
          </Button>
        </div>
        {isLoading ? <p role='status'>{t('common.loading')}</p> : isError ? (
          <Button type='button' variant='outline' onClick={() => void refetch()}>{t('common.buttons.retry')}</Button>
        ) : !entries.length ? <p role='status' className='py-4 text-muted-foreground'>{t('scopes.select.noResults')}</p> : (
          <div className='grid min-w-0 gap-2 sm:grid-cols-2'>
            {entries.map(id => (
              <label key={id} className='flex min-h-14 min-w-0 cursor-pointer items-center gap-3 rounded-xl border px-3 py-2 hover:bg-muted has-checked:border-primary has-checked:bg-accent has-focus-visible:ring-2'>
                <input type='checkbox' checked={value.includes(id)} value={id} className='size-5 shrink-0 scroll-mt-36 scroll-mb-24 accent-primary'
                  onChange={() => { if (available.has(id)) handleSelect(id); else handleRemove(id); }} />
                <span className='min-w-0 text-sm wrap-anywhere'>
                  {label(id)}
                  <code className='block text-xs text-muted-foreground'>{id}</code>
                </span>
              </label>
            ))}
          </div>
        )}
      </section>
    );
  }

  return (
    <div className='space-y-2'>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button variant='outline' role='combobox' aria-expanded={open} className='w-full justify-between'>
            {value.length > 0
              ? t('scopes.select.selectedCount', { count: value.length })
              : t('scopes.select.selectPlaceholder')}
            <ChevronsUpDown className='ml-2 h-4 w-4 shrink-0 opacity-50' />
          </Button>
        </PopoverTrigger>
        <PopoverContent className='w-full p-0' align='start' container={portalContainer}>
          <Command>
            <CommandInput placeholder={t('scopes.select.searchPlaceholder')} />
            <CommandEmpty>{t('scopes.select.noResults')}</CommandEmpty>
            <CommandGroup className='max-h-64 overflow-auto'>
              {filteredScopes.map((scope) => (
                <CommandItem key={scope.scope} value={scope.scope} onSelect={() => handleSelect(scope.scope)}>
                  <Check className={cn('mr-2 h-4 w-4', value.includes(scope.scope) ? 'opacity-100' : 'opacity-0')} />
                  <div className='flex flex-col'>
                    <span>{scope.scope}</span>
                    <span className='text-muted-foreground text-xs'>{t(`scopes.${scope.scope}`)}</span>
                  </div>
                </CommandItem>
              ))}
            </CommandGroup>
          </Command>
        </PopoverContent>
      </Popover>

      {value.length > 0 && (
        <div className='flex flex-wrap gap-2'>
          {value.map((scopeValue) => {
            const scopeInfo = allScopes?.find((s) => s.scope === scopeValue);
            return (
              <Badge key={scopeValue} variant='secondary' className='cursor-pointer' onClick={() => handleRemove(scopeValue)}>
                {scopeInfo?.scope || scopeValue}
                <span className='ml-1 text-xs'>×</span>
              </Badge>
            );
          })}
        </div>
      )}
    </div>
  );
}
