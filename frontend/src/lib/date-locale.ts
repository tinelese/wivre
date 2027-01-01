import { enUS, es, fr, ja, ko, ru, zhCN } from 'date-fns/locale';
import { normalizeLanguage, type InterfaceLanguage } from './device-language';

const dates = { en: enUS, zh: zhCN, es, fr, ja, ko, ru } satisfies Record<InterfaceLanguage, typeof enUS>;

// Use the same language for calendars, relative dates and the surrounding UI.
export function dateLocale(language?: string) {
  return dates[normalizeLanguage(language) ?? 'en'];
}
