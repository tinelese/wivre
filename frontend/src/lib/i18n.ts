import i18n from 'i18next';
import { bindDesktopLanguage, startupLanguage } from './device-language';
import { initReactI18next } from 'react-i18next';

function mergeTranslations(...translations: Array<Record<string, unknown>>) {
  return Object.assign({}, ...translations);
}

type LocaleModule = {
  default: Record<string, unknown>;
};

function getModuleDefaultExport(module: unknown): Record<string, unknown> {
  if (module && typeof module === 'object' && 'default' in module) {
    return (module as LocaleModule).default;
  }
  return module as Record<string, unknown>;
}

const enModules = import.meta.glob('../locales/en/*.json', { eager: true }) as Record<string, unknown>;
const zhCNModules = import.meta.glob('../locales/zh-CN/*.json', { eager: true }) as Record<string, unknown>;

const enTranslation = mergeTranslations(...Object.values(enModules).map(getModuleDefaultExport));
const zhTranslation = mergeTranslations(...Object.values(zhCNModules).map(getModuleDefaultExport));

const resources = {
  en: {
    translation: enTranslation,
  },
  zh: {
    translation: zhTranslation,
  },
  'zh-CN': {
    translation: zhTranslation,
  },
};

i18n
  .use(initReactI18next)
  .init({
    resources,
    fallbackLng: 'en',
    debug: false,
    supportedLngs: ['en', 'zh', 'zh-CN'],

    interpolation: {
      escapeValue: false, // React 已经默认转义了
    },

    lng: startupLanguage(),
  });

if (typeof document !== 'undefined') {
  const setDocumentLanguage = (code: string) => {
    document.documentElement.lang = code.startsWith('zh') ? 'zh-CN' : 'en';
  };
  bindDesktopLanguage((code) => {
    if (i18n.language !== code) void i18n.changeLanguage(code);
  });
  setDocumentLanguage(i18n.language);
  i18n.on('languageChanged', setDocumentLanguage);
}

i18n.services.formatter?.add('currency', (value, lng, options) =>
  new Intl.NumberFormat(options?.locale ?? lng, {
    style: 'currency',
    currency: options?.currency ?? 'USD',
    currencyDisplay: 'narrowSymbol',
    minimumFractionDigits: options?.minimumFractionDigits,
    maximumFractionDigits: options?.maximumFractionDigits,
  }).format(value)
);

export default i18n;
