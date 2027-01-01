import { useTranslation } from 'react-i18next';
import { displayCost } from '@/utils/recorded-cost';

interface RecordedCostProps {
  usage?: { usageRecords: number; pricedRecords: number; totalCost: number } | null;
  currency: string;
}

export function RecordedCost({ usage, currency }: RecordedCostProps) {
  const { t, i18n } = useTranslation();
  const format = (val: number) =>
    t('currencies.format', {
      val,
      currency,
      locale: i18n.language === 'zh' ? 'zh-CN' : i18n.language === 'en' ? 'en-US' : i18n.language,
      minimumFractionDigits: 6,
    });
  return (
    <p className='text-base font-semibold [overflow-wrap:anywhere] sm:text-lg'>
      {usage ? displayCost(usage.totalCost, usage.pricedRecords, usage.usageRecords, format, t) : '—'}
    </p>
  );
}
