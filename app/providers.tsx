'use client'

import * as React from 'react'
import {
  FluentProvider,
  webDarkTheme,
  SSRProvider,
  RendererProvider,
  createDOMRenderer,
  renderToStyleElements,
  BrandVariants,
  createLightTheme,
  Theme,
} from '@fluentui/react-components'
import { useServerInsertedHTML } from 'next/navigation'
import { AuthProvider } from '@/lib/context/auth-context'

type ThemeMode = 'light' | 'dark'

const ThemeModeContext = React.createContext<{
  mode: ThemeMode
  setMode: (mode: ThemeMode) => void
}>({ mode: 'dark', setMode: () => {} })

export function useThemeMode() {
  return React.useContext(ThemeModeContext)
}

const brand: BrandVariants = {
  10: '#060911',
  20: '#0c1220',
  30: '#121a2e',
  40: '#18243f',
  50: '#203053',
  60: '#2a3f6c',
  70: '#354f86',
  80: '#4363a6',
  90: '#5277c7',
  100: '#638bf0',
  110: '#81a3f5',
  120: '#a3bdf8',
  130: '#c5d6fb',
  140: '#e1eafd',
  150: '#f1f5fe',
  160: '#fafcff',
};

const vectorDarkTheme: Theme = {
  ...webDarkTheme,
  colorBrandBackground: '#3B5BDB',
  colorBrandBackground2: '#2B44B3',
  colorBrandBackgroundHover: '#4C6EF5',
  colorBrandBackgroundPressed: '#253BA0',
  colorBrandForeground1: '#638BF0',
  colorBrandForeground2: '#22D3EE',
  colorBrandStroke1: '#638BF0',

  // 5-Level Surface Hierarchy (Dark — VectorHire OS)
  colorNeutralBackground3: '#0b0e14',
  colorNeutralBackground3Hover: '#10141d',
  colorNeutralBackground3Pressed: '#141925',

  colorNeutralBackground2: '#121620',
  colorNeutralBackground2Hover: '#171c29',
  colorNeutralBackground2Pressed: '#1d2434',

  colorNeutralBackground1: '#121620',
  colorNeutralBackground1Hover: '#191f2c',
  colorNeutralBackground1Pressed: '#1f2737',

  colorNeutralBackground4: '#191f2c',
  colorNeutralBackground4Hover: '#202838',
  colorNeutralBackground4Pressed: '#273044',
  colorNeutralBackground5: '#232a3b',

  colorNeutralForeground1: '#f3f4f6',
  colorNeutralForeground2: '#d1d5db',
  colorNeutralForeground3: '#9ca3af',
  colorNeutralForeground4: '#6b7280',
  colorNeutralForegroundDisabled: '#4b5563',

  colorNeutralStroke1: '#2d364c',
  colorNeutralStroke2: '#232a3b',
  colorNeutralStroke3: '#191f2c',
  colorNeutralStrokeAccessible: '#4b5563',

  colorNeutralShadowAmbient: 'rgba(0, 0, 0, 0.45)',
  colorNeutralShadowKey: 'rgba(0, 0, 0, 0.65)',
};

const vectorLightTheme: Theme = {
  ...createLightTheme(brand),
  colorBrandBackground: '#3B5BDB',
  colorBrandBackgroundHover: '#2F4BC4',
  colorBrandBackgroundPressed: '#253BA0',
  colorBrandForeground1: '#3B5BDB',
  colorBrandForeground2: '#0891B2',
  colorBrandStroke1: '#3B5BDB',

  // 5-Level Surface Hierarchy (Light — Odoo/Recruitly Clean SaaS)
  colorNeutralBackground3: '#f8f9fb',
  colorNeutralBackground3Hover: '#f1f3f7',
  colorNeutralBackground3Pressed: '#e4e7ee',

  colorNeutralBackground2: '#ffffff',
  colorNeutralBackground2Hover: '#f8f9fb',
  colorNeutralBackground2Pressed: '#f1f3f7',

  colorNeutralBackground1: '#ffffff',
  colorNeutralBackground1Hover: '#f9fafc',
  colorNeutralBackground1Pressed: '#f1f3f7',

  colorNeutralBackground4: '#f1f3f7',
  colorNeutralBackground4Hover: '#e4e7ee',
  colorNeutralBackground4Pressed: '#d5dae5',
  colorNeutralBackground5: '#e4e7ee',

  colorNeutralForeground1: '#111827',
  colorNeutralForeground2: '#374151',
  colorNeutralForeground3: '#4b5563',
  colorNeutralForeground4: '#9ca3af',
  colorNeutralForegroundDisabled: '#d1d5db',

  colorNeutralStroke1: '#d1d5db',
  colorNeutralStroke2: '#e4e7ee',
  colorNeutralStroke3: '#f1f3f7',
  colorNeutralStrokeAccessible: '#9ca3af',

  // Subtle Ambient Shadows
  colorNeutralShadowAmbient: 'rgba(15, 23, 42, 0.04)',
  colorNeutralShadowKey: 'rgba(15, 23, 42, 0.08)',
};

export function Providers({ children }: { children: React.ReactNode }) {
  const [renderer] = React.useState(() => createDOMRenderer())
  const [mode, setModeState] = React.useState<ThemeMode>('dark')

  React.useEffect(() => {
    try {
      const saved = localStorage.getItem('vectorhire_theme_mode') as ThemeMode | null
      if (saved === 'light' || saved === 'dark') {
        setModeState(saved)
        document.documentElement.classList.toggle('dark', saved === 'dark')
      } else {
        document.documentElement.classList.add('dark')
      }
    } catch {
      document.documentElement.classList.add('dark')
    }
  }, [])

  const setMode = React.useCallback((newMode: ThemeMode) => {
    setModeState(newMode)
    document.documentElement.classList.toggle('dark', newMode === 'dark')
    try {
      localStorage.setItem('vectorhire_theme_mode', newMode)
    } catch {
      // Ignore
    }
  }, [])

  useServerInsertedHTML(() => {
    return <>{renderToStyleElements(renderer)}</>
  })

  return (
    <RendererProvider renderer={renderer}>
      <SSRProvider>
        <ThemeModeContext.Provider value={{ mode, setMode }}>
          <AuthProvider>
            <FluentProvider
              theme={mode === 'light' ? vectorLightTheme : vectorDarkTheme}
              id="__fluent-root"
              style={{
                backgroundColor: mode === 'light' ? '#f8f9fb' : '#0b0e14',
                color: mode === 'light' ? '#111827' : '#f3f4f6',
                minHeight: '100vh',
              }}
            >
              {children}
            </FluentProvider>
          </AuthProvider>
        </ThemeModeContext.Provider>
      </SSRProvider>
    </RendererProvider>
  )
}
