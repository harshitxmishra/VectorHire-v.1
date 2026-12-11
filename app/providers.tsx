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
  colorBrandBackground: brand[80],
  colorBrandBackground2: brand[60],
  colorBrandBackgroundHover: brand[70],
  colorBrandBackgroundPressed: brand[50],
  colorBrandForeground1: brand[110],
  colorBrandForeground2: brand[120],
  colorBrandStroke1: brand[90],

  // 5-Level Surface Hierarchy (Dark — Stealth Cyber #0c0d10)
  colorNeutralBackground3: '#0c0d10',
  colorNeutralBackground3Hover: '#101218',
  colorNeutralBackground3Pressed: '#141720',

  // Level 1: App Shell (Sidebar / Navbar)
  colorNeutralBackground2: '#0f1116',
  colorNeutralBackground2Hover: '#141720',
  colorNeutralBackground2Pressed: '#1a1e27',

  // Level 2: Primary Containers (Cards, Tables, Panels)
  colorNeutralBackground1: '#12141a',
  colorNeutralBackground1Hover: '#171a22',
  colorNeutralBackground1Pressed: '#1c202a',

  // Level 3: Elevated Surfaces (Drawers, Popovers, Dialogs)
  colorNeutralBackground4: '#1a1e27',
  colorNeutralBackground4Hover: '#20242f',
  colorNeutralBackground4Pressed: '#262b38',
  colorNeutralBackground5: '#20242f',

  // Foreground / Typography Hierarchy
  colorNeutralForeground1: '#f4f4f6',
  colorNeutralForeground2: '#cbd5e1',
  colorNeutralForeground3: '#8b92a0',
  colorNeutralForeground4: '#585e6d',
  colorNeutralForegroundDisabled: '#475569',

  // Crisp Strokes / Borders
  colorNeutralStroke1: '#2a303f',
  colorNeutralStroke2: '#20242f',
  colorNeutralStroke3: '#161922',
  colorNeutralStrokeAccessible: '#475569',

  // Subtle Ambient Shadows
  colorNeutralShadowAmbient: 'rgba(0, 0, 0, 0.45)',
  colorNeutralShadowKey: 'rgba(0, 0, 0, 0.65)',
};

const vectorLightTheme: Theme = {
  ...createLightTheme(brand),
  colorBrandBackground: '#101010',
  colorBrandBackgroundHover: '#262626',
  colorBrandBackgroundPressed: '#000000',
  colorBrandForeground1: '#101010',
  colorBrandForeground2: '#3f3f46',
  colorBrandStroke1: '#101010',

  // 5-Level Surface Hierarchy (Light — Editorial #f7f7f7)
  colorNeutralBackground3: '#f7f7f7',
  colorNeutralBackground3Hover: '#eeeeee',
  colorNeutralBackground3Pressed: '#e2e2e2',

  // Level 1: App Shell (Sidebar / Navbar)
  colorNeutralBackground2: '#ffffff',
  colorNeutralBackground2Hover: '#f7f7f7',
  colorNeutralBackground2Pressed: '#eeeeee',

  // Level 2: Primary Containers (Cards, Tables, Panels)
  colorNeutralBackground1: '#ffffff',
  colorNeutralBackground1Hover: '#fafafa',
  colorNeutralBackground1Pressed: '#f1f1f1',

  // Level 3: Elevated Surfaces (Drawers, Popovers, Dialogs)
  colorNeutralBackground4: '#eeeeee',
  colorNeutralBackground4Hover: '#e2e2e2',
  colorNeutralBackground4Pressed: '#d4d4d4',
  colorNeutralBackground5: '#e2e2e2',

  // Foreground / Typography Hierarchy
  colorNeutralForeground1: '#101010',
  colorNeutralForeground2: '#3f3f46',
  colorNeutralForeground3: '#686868',
  colorNeutralForeground4: '#9e9e9e',
  colorNeutralForegroundDisabled: '#c4c4c4',

  // Crisp Strokes / Borders
  colorNeutralStroke1: '#d4d4d4',
  colorNeutralStroke2: '#e2e2e2',
  colorNeutralStroke3: '#eeeeee',
  colorNeutralStrokeAccessible: '#9e9e9e',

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
                backgroundColor: mode === 'light' ? '#f7f7f7' : '#0c0d10',
                color: mode === 'light' ? '#101010' : '#f4f4f6',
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
