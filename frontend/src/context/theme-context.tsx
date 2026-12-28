import { createContext, useContext, useEffect, useState } from 'react';

type Theme = 'dark' | 'light' | 'system';
type ColorScheme = 'wivre' | 'blue' | 'green' | 'purple' | 'orange' | 'red' | 'black' | 'cream' | 'claude' | 'starry';

// Keep the accepted values in sync with the pre-paint script in index.html.
function readPreference<T extends string>(key: string, fallback: T, allowed: readonly T[]): T {
  try {
    const value = localStorage.getItem(key) as T | null;
    if (value && allowed.includes(value)) return value;
  } catch {
    // Continue with defaults when storage is unavailable.
  }
  return fallback;
}

function writePreference(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Theme switching still works for the current page.
  }
}

type ThemeProviderProps = {
  children: React.ReactNode;
  defaultTheme?: Theme;
  defaultColorScheme?: ColorScheme;
  storageKey?: string;
  colorSchemeStorageKey?: string;
};

type ThemeProviderState = {
  theme: Theme;
  colorScheme: ColorScheme;
  setTheme: (theme: Theme) => void;
  setColorScheme: (colorScheme: ColorScheme) => void;
};

const initialState: ThemeProviderState = {
  theme: 'system',
  colorScheme: 'wivre',
  setTheme: () => null,
  setColorScheme: () => null,
};

const ThemeProviderContext = createContext<ThemeProviderState>(initialState);

export function ThemeProvider({
  children,
  defaultTheme = 'system',
  defaultColorScheme = 'wivre',
  storageKey = 'wivre-ui-theme',
  colorSchemeStorageKey = 'wivre-ui-color-scheme',
  ...props
}: ThemeProviderProps) {
  const [theme, _setTheme] = useState<Theme>(() => readPreference(storageKey, defaultTheme, ['dark', 'light', 'system']));
  const [colorScheme, _setColorScheme] = useState<ColorScheme>(() =>
    readPreference(colorSchemeStorageKey, defaultColorScheme, [
      'wivre',
      'blue',
      'green',
      'purple',
      'orange',
      'red',
      'black',
      'cream',
      'claude',
      'starry',
    ])
  );

  useEffect(() => {
    const root = window.document.documentElement;
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');

    let cleanup: ReturnType<typeof setTimeout> | undefined;
    const applyTheme = (theme: Theme, colorScheme: ColorScheme) => {
      // Remove existing theme and color scheme classes
      root.classList.remove('light', 'dark', 'wivre', 'blue', 'green', 'purple', 'orange', 'red', 'black', 'cream', 'claude', 'starry');

      const systemTheme = mediaQuery.matches ? 'dark' : 'light';
      const effectiveTheme = theme === 'system' ? systemTheme : theme;

      // Add theme and color scheme classes with transition
      const still = root.classList.contains('wivre-still') || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      root.style.transition = still ? 'none' : 'background-color 0.22s ease, color 0.22s ease';
      root.classList.add(effectiveTheme, colorScheme);
      document.querySelectorAll('meta[name="theme-color"]').forEach((tag) =>
        tag.setAttribute('content', effectiveTheme === 'dark' ? '#0e0d10' : '#f7f5f3')
      );

      // Remove transition after animation completes
      clearTimeout(cleanup);
      cleanup = setTimeout(() => {
        root.style.transition = '';
      }, 220);
    };

    const handleChange = () => {
      if (theme === 'system') {
        applyTheme('system', colorScheme);
      }
    };

    applyTheme(theme, colorScheme);

    mediaQuery.addEventListener('change', handleChange);

    return () => {
      clearTimeout(cleanup);
      root.style.transition = '';
      mediaQuery.removeEventListener('change', handleChange);
    };
  }, [theme, colorScheme]);

  const setTheme = (theme: Theme) => {
    writePreference(storageKey, theme);
    _setTheme(theme);
  };

  const setColorScheme = (colorScheme: ColorScheme) => {
    writePreference(colorSchemeStorageKey, colorScheme);
    _setColorScheme(colorScheme);
  };

  const value = {
    theme,
    colorScheme,
    setTheme,
    setColorScheme,
  };

  return (
    <ThemeProviderContext.Provider {...props} value={value}>
      {children}
    </ThemeProviderContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export const useTheme = () => {
  const context = useContext(ThemeProviderContext);

  if (context === undefined) throw new Error('useTheme must be used within a ThemeProvider');

  return context;
};
