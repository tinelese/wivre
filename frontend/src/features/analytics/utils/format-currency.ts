import type { TFunction } from 'i18next';

// A dashboard reader may not have access to the gateway currency setting.
// In that case retain the recorded amount and explicitly omit the currency.
export function amountFormatter(t: TFunction, language: string, currencyCode?: string) {
  const locale = language === 'zh' ? 'zh-CN' : language === 'en' ? 'en-US' : language;
  const formats = { minimumFractionDigits: 4, maximumFractionDigits: 6 };
  const decimal = new Intl.NumberFormat(locale, formats);
  return (val: number) => currencyCode
    ? t('currencies.format', { val, currency: currencyCode, locale, ...formats })
    : decimal.format(val);
}
