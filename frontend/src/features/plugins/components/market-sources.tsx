import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Settings2, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { apiRequest } from '@/lib/api-client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';

type Source = { id: string; name: string; indexURL: string; verificationKey: string };
type Settings = { bundled: boolean; sources: Source[]; revision?: string; managed?: boolean };
const endpoint = '/admin/market-sources';
const fields = ['id', 'name', 'indexURL', 'verificationKey'] as const;

export function MarketSources() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type='button' variant='outline' data-testid='manage-sources'>
          <Settings2 aria-hidden />
          {t('sources.title')}
        </Button>
      </DialogTrigger>
      <DialogContent className='sm:max-w-xl max-sm:p-4'>
        <DialogHeader className='pr-7'>
          <DialogTitle>{t('sources.title')}</DialogTitle>
          <DialogDescription>{t('sources.help')}</DialogDescription>
        </DialogHeader>
        {open && <SourceLoader close={() => setOpen(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function SourceLoader({ close }: { close: () => void }) {
  const { t } = useTranslation();
  const query = useQuery({
    queryKey: ['market-sources'],
    queryFn: () => apiRequest<Settings>(endpoint, { requireAuth: true }),
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    gcTime: 0,
    retry: false,
  });
  if (query.isError) return <Button onClick={() => query.refetch()}>{t('common.buttons.retry')}</Button>;
  if (!query.data || query.isFetching) return <p role='status'>{t('sources.loading')}</p>;
  return <SourceForm initial={query.data} reload={query.refetch} close={close} />;
}

function SourceForm({ initial, reload, close }: { initial: Settings; reload: () => void; close: () => void }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [draft, setDraft] = useState(initial);
  const save = useMutation({
    onError: () => { /* Show the inline error once, next to the control. */ },
    mutationFn: () => apiRequest<Settings>(endpoint, { requireAuth: true, method: 'PUT', body: draft }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['pluginMarket'] });
      close();
    },
  });
  const status = (save.error as { status?: number } | null)?.status;
  const error = status === 409 ? 'conflict' : status === 400 ? 'invalid' : status === 422 ? 'verify' : 'error';
  const total = draft.sources.length + Number(draft.bundled);
  return (
    <form className='grid min-w-0 gap-4' onSubmit={event => {
      event.preventDefault();
      if (!initial.managed && !save.isPending) save.mutate();
    }}>
      {initial.managed && <p role='status'>{t('sources.managed')}</p>}
      <fieldset disabled={initial.managed || save.isPending} className='grid min-w-0 gap-4'>
        {!initial.managed && (
          <label className='flex min-h-11 items-center gap-2'>
            <input type='checkbox' checked={draft.bundled} disabled={draft.sources.length >= 16}
              onChange={event => setDraft({ ...draft, bundled: event.target.checked })} />
            {t('sources.bundled')}
          </label>
        )}
        {draft.sources.map((source, index) => (
          <div key={index} className='grid min-w-0 gap-3 rounded-xl border p-3 sm:grid-cols-2'>
            {fields.map(field => (
              <label key={field} className={'grid min-w-0 gap-1 text-sm ' + (field === 'indexURL' || field === 'verificationKey' ? 'sm:col-span-2' : '')}>
                {t('sources.' + field)}
                <Input required autoComplete='off' autoCapitalize='none' spellCheck={false}
                  type={field === 'indexURL' ? 'url' : 'text'} data-testid={'source-' + field}
                  placeholder={field === 'indexURL' ? 'https://plugins.example.org/registry.json' : field === 'id' ? 'team' : undefined}
                  maxLength={field === 'id' ? 64 : field === 'indexURL' ? 2048 : 192}
                  value={source[field]} onChange={event => {
                    const value = event.target.value;
                    setDraft({ ...draft, sources: draft.sources.map((item, i) => i === index ? { ...item, [field]: value } : item) });
                  }} />
              </label>
            ))}
            {!initial.managed && <Button variant='ghost' type='button' className='justify-self-start' onClick={() =>
              setDraft({ ...draft, sources: draft.sources.filter((_, i) => i !== index) })}>
              <Trash2 aria-hidden />{t('common.buttons.remove')}
            </Button>}
          </div>
        ))}
        {!initial.managed && <Button type='button' variant='outline' disabled={total >= 16} onClick={() =>
          setDraft({ ...draft, sources: [...draft.sources, { id: '', name: '', indexURL: '', verificationKey: '' }] })}>
          <Plus aria-hidden />{t('sources.add')}
        </Button>}
      </fieldset>
      {total === 0 && <p role='status'>{t('sources.off')}</p>}
      {save.isError && <p role='alert' className='text-destructive'>{t('sources.' + error)}</p>}
      <DialogFooter layout='inline' className='flex-wrap'>
        <Button variant='outline' type='button' onClick={close}>{t('common.close')}</Button>
        {status === 409 ? <Button type='button' onClick={reload}>{t('wivre.reload')}</Button> :
          !initial.managed && <Button type='submit' disabled={save.isPending}>{t(save.isPending ? 'sources.checking' : 'sources.save')}</Button>}
      </DialogFooter>
    </form>
  );
}
