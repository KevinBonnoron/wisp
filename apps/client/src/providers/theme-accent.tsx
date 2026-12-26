import { createContext, useContext, useLayoutEffect, useState } from 'react';
import { getTheme } from '@/lib/themes';
import { DEFAULT_UI_STYLE, type UIStyle } from '@/lib/types';
import { useAuth } from '@/providers/auth-provider';

interface Preview {
  theme: string | null;
  uiStyle: UIStyle | '' | null;
}

const PreviewContext = createContext<(preview: Preview | null) => void>(() => {});

export function useThemePreview() {
  return useContext(PreviewContext);
}

export function ThemeAccent({ children }: { children?: React.ReactNode }) {
  const { user } = useAuth();
  const [preview, setPreview] = useState<Preview | null>(null);
  const theme = getTheme(preview?.theme ?? user?.theme ?? '');
  const style = preview?.uiStyle || user?.uiStyle || DEFAULT_UI_STYLE;

  useLayoutEffect(() => {
    document.documentElement.dataset.uiStyle = style;
    return () => {
      delete document.documentElement.dataset.uiStyle;
    };
  }, [style]);

  useLayoutEffect(() => {
    if (!theme) {
      return;
    }

    const root = document.documentElement;
    for (const [k, v] of Object.entries(theme.vars)) {
      root.style.setProperty(k, v);
    }
    return () => {
      for (const k of Object.keys(theme.vars)) {
        root.style.removeProperty(k);
      }
    };
  }, [theme]);

  return <PreviewContext.Provider value={setPreview}>{children}</PreviewContext.Provider>;
}
