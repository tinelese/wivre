import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useDebounce } from '@/hooks/use-debounce';
import { useQueryPrompts } from '@/features/prompts/data/prompts';

export function PromptLibrary({ insert }: { insert: (content: string) => void }) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const term = useDebounce(query.trim(), 250);
  const [pages, setPages] = useState<string[]>([]);
  const { data, isFetching, isError, refetch } = useQueryPrompts({
    first: 8, after: pages.at(-1), where: term ? { nameContainsFold: term } : {},
    orderBy: { field: 'ORDER', direction: 'ASC' },
  });
  const next = data?.pageInfo.hasNextPage && data.pageInfo.endCursor;
  const busy = term !== query.trim() || isFetching;
  return (
    <section className='min-w-0 space-y-3' data-testid='prompt-library'>
      <p className='text-sm leading-relaxed text-muted-foreground'>{t('playground.library.help')}</p>
      <Input type='search' placeholder={t('search.placeholder')} aria-label={t('playground.library.title')} value={query}
        onChange={event => { setPages([]); setQuery(event.target.value); }} />
      {busy ? <p role='status'>{t('common.loading')}</p> : isError ? (
        <Button type='button' variant='outline' onClick={() => void refetch()}>{t('common.buttons.retry')}</Button>
      ) : !data?.edges.length ? <p role='status'>{t('common.noResults')}</p> : (
        <ul className='divide-y'>
          {data.edges.map(({ node }) => (
            <li key={node.id} className='space-y-2 py-3'>
              <details>
                <summary className='min-h-11 cursor-pointer wrap-anywhere font-medium'>
                  {node.name} <small className='text-muted-foreground'>{node.role}</small>
                </summary>
                <p className='max-h-52 overflow-auto text-sm wrap-anywhere whitespace-pre-wrap'>{node.content}</p>
              </details>
              <Button type='button' variant='outline' className='min-h-11 w-full' disabled={!node.content.trim()}
                onClick={() => insert(node.content)}>{t('playground.library.append')}</Button>
            </li>
          ))}
        </ul>
      )}
      {(pages.length > 0 || next) && <div className='flex flex-wrap gap-2'>
        <Button type='button' variant='outline' disabled={busy || !pages.length}
          onClick={() => setPages(pages.slice(0, -1))}>{t('pagination.previousPage')}</Button>
        <Button type='button' variant='outline' disabled={busy || !next}
          onClick={() => next && setPages([...pages, next])}>{t('pagination.nextPage')}</Button>
      </div>}
    </section>
  );
}
