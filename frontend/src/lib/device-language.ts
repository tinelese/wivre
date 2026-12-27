import { instanceKey } from './app-path';

export type InterfaceLanguage = 'zh' | 'en';

export function normalizeLanguage(language?: string | null): InterfaceLanguage | undefined {
  const base = language?.trim().toLowerCase().split(/[-_.]/)[0];
  return base === 'zh' || base === 'en' ? base : undefined;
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
  const native = typeof window === 'undefined' ? undefined : (window as Window & { __WIVRE_LOCALE__?: string }).__WIVRE_LOCALE__;
  const languages = typeof navigator === 'undefined' ? [] : [...(navigator.languages ?? []), navigator.language];
  return normalizeLanguage(native) ?? languages.map(normalizeLanguage).find(Boolean) ?? 'en';
}

export function startupLanguage(): InterfaceLanguage {
  try {
    const explicit = normalizeLanguage(localStorage.getItem(instanceKey('interface_language')));
    if (explicit) return explicit;
  } catch {
    // A restricted WebView can still use its local display language.
  }
  return systemLanguage();
}

export function accountLanguage(preference?: string): InterfaceLanguage {
  return isDeviceSession() ? startupLanguage() : normalizeLanguage(preference) ?? startupLanguage();
}

export function saveLanguagePreference(code: string) {
  try {
    const language = normalizeLanguage(code);
    if (language) localStorage.setItem(instanceKey('interface_language'), language);
    else localStorage.removeItem(instanceKey('interface_language'));
  } catch {
    // Changing the language still works in the current tab.
  }
}
