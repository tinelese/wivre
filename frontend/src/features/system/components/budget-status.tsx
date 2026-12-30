import { useTranslation } from 'react-i18next';
import type { BudgetRow } from '../data/quotas';

export function BudgetStatus({ row }: { row: BudgetRow }) {
  const { t, i18n } = useTranslation();
  const rule = row.settings?.usageBudget;
  const current = row.budgetUsage;
  if (!rule) return null;
  const fmt = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 6 });
  const number = (value: number) => rule.currency ? t('currencies.format', {
    val: value, currency: rule.currency, locale: i18n.language.startsWith('zh') ? 'zh-CN' : 'en-US',
    minimumFractionDigits: 2, maximumFractionDigits: 6,
  }) : fmt.format(value);
  return (
    <div className='min-w-0 flex-1 space-y-1 text-sm'>
      <div className='flex flex-wrap items-center justify-between gap-x-3'>
        <strong className='font-medium [overflow-wrap:anywhere]'>{row.name}</strong>
        <span className={current?.exhausted ? 'font-medium text-destructive' : 'tabular-nums'}>
          {current ? number(current.used) : '—'} / {number(rule.limit)} {!rule.currency && t('system.budget.' + rule.metric)}
        </span>
      </div>
      {current && <progress className='block h-1 w-full accent-primary' aria-label={row.name} value={Math.min(current.used,rule.limit)} max={rule.limit} />}
      <div className='text-xs text-muted-foreground'>
        {t('system.budget.' + rule.period)}
        {current && ' · ' + t('system.budget.resets', { date: new Date(current.resetAt).toLocaleString(i18n.language) })}
        {current?.exhausted && ' · ' + t('system.budget.exhausted')}
        {current?.incomplete && ' · ' + t('system.budget.partial')}
      </div>
    </div>
  );
}
