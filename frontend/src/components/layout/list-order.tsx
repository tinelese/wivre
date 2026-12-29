import { ArrowDownWideNarrow, ArrowUpWideNarrow } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { Table } from '@tanstack/react-table';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Button } from '@/components/ui/button';

export function ListOrder<T>({table, fields}:{table:Table<T>;fields:string[]}) {
  const { t } = useTranslation();
  const current = table.getState().sorting[0];
  const id = current && fields.includes(current.id) ? current.id : fields[0];
  const desc = current?.desc ?? true;
  const order = (id:string,desc:boolean) => table.setSorting([{id,desc}]);
  const label = t(desc?'common.sort.ascending':'common.sort.descending');
  return <div className='list-order'>
    <Select value={id} onValueChange={next=>order(next,desc)}>
      <SelectTrigger aria-label={t('wivre.list.order')}><SelectValue/></SelectTrigger>
      <SelectContent>{fields.map(field=><SelectItem key={field} value={field}>
        {t((field==='orderingWeight' || field==='provider' ? 'channels':'common')+'.columns.'+field)}
      </SelectItem>)}</SelectContent>
    </Select>
    <Button type='button' variant='ghost' size='icon' title={label} aria-label={label} onClick={()=>order(id,!desc)}>
      {desc ? <ArrowDownWideNarrow/> : <ArrowUpWideNarrow/>}
    </Button>
  </div>;
}
