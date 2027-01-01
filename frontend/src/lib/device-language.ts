import { instanceKey } from './app-path';

export const languageNames = {
  en: 'English',
  zh: '中文',
  ko: '한국어',
  ja: '日本語',
  es: 'Español',
  ru: 'Русский',
  fr: 'Français',
} as const;

export type InterfaceLanguage = keyof typeof languageNames;

export function normalizeLanguage(language?: string | null): InterfaceLanguage | undefined {
  const base = language?.trim().toLowerCase().split(/[-_.]/)[0];
  return base && Object.prototype.hasOwnProperty.call(languageNames, base) ? base as InterfaceLanguage : undefined;
}

type Choice = InterfaceLanguage | 'system';
type DesktopWindow = Window & {
  __WIVRE_VIEW__?: boolean;
  __WIVRE_LOCALE__?: string;
  __WIVRE_PREFERRED__?: Choice;
  __WIVRE_REVISION__?: number;
  __WIVRE_CHOICE__?: Choice;
};

// The embedded workspace has no native method bindings. The native view
// reads these presentation changes only while its own page is alive.
export function notifyDesktopLayout() {
  const desktop = window as DesktopWindow;
  if (!desktop.__WIVRE_VIEW__) return;
  desktop.__WIVRE_REVISION__ = (desktop.__WIVRE_REVISION__ ?? 0) + 1;
  window.dispatchEvent(new Event('wivre:chrome'));
}

// Presentation only. Session markers are never authentication or authorization.
export function isDeviceSession() {
  try {
    return sessionStorage.getItem(instanceKey('device_session')) === '1';
  } catch {
    return false;
  }
}

export function systemLanguage(): InterfaceLanguage {
  const native = typeof window === 'undefined' ? undefined : (window as DesktopWindow).__WIVRE_LOCALE__;
  const languages = typeof navigator === 'undefined' ? [] : [...(navigator.languages ?? []), navigator.language];
  return normalizeLanguage(native) ?? languages.map(normalizeLanguage).find(Boolean) ?? 'en';
}

function languageChoice(): Choice {
  try {
    const saved = localStorage.getItem(instanceKey('interface_language'));
    if (saved === 'system') return saved;
    const explicit = normalizeLanguage(saved);
    if (explicit) return explicit;
  } catch {
    // A restricted WebView can still use its local display language.
  }
  return (typeof window !== 'undefined' && (window as DesktopWindow).__WIVRE_PREFERRED__) || 'system';
}

export function startupLanguage(): InterfaceLanguage {
  const choice = languageChoice();
  return choice === 'system' ? systemLanguage() : choice;
}

export function accountLanguage(preference?: string): InterfaceLanguage {
  return isDeviceSession() ? startupLanguage() : normalizeLanguage(preference) ?? startupLanguage();
}

export function saveLanguagePreference(code: string) {
  const choice = normalizeLanguage(code) ?? 'system';
  const desktop = window as DesktopWindow;
  try {
    if (choice !== 'system' || desktop.__WIVRE_VIEW__) localStorage.setItem(instanceKey('interface_language'), choice);
    else localStorage.removeItem(instanceKey('interface_language'));
  } catch {
    // Changing the language still works in the current tab.
  }
  if (desktop.__WIVRE_VIEW__ && desktop.__WIVRE_CHOICE__ !== choice) {
    desktop.__WIVRE_CHOICE__ = choice;
    notifyDesktopLayout();
  }
}

export function bindDesktopLanguage(change: (code: InterfaceLanguage) => void) {
  const desktop = window as DesktopWindow;
  if (!desktop.__WIVRE_VIEW__ || !desktop.__WIVRE_LOCALE__) return;
  // Adopt the explicit preference of an existing Beta23 workspace on upgrade.
  saveLanguagePreference(languageChoice());
  window.addEventListener('wivre:language', (event) => {
    const { choice, system } = (event as CustomEvent).detail ?? {};
    if (typeof choice !== 'string' || (choice !== 'system' && normalizeLanguage(choice) !== choice)) return;
    desktop.__WIVRE_LOCALE__ = normalizeLanguage(system);
    saveLanguagePreference(choice);
    change(choice === 'system' ? systemLanguage() : choice);
  });
}
