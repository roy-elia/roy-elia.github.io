import {
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
  useLocation,
  useNavigation,
  useRouteError,
} from '@remix-run/react';
import { ThemeProvider, themeStyles } from '~/components/theme-provider';
import MontserratBook from '@fontsource/montserrat/files/montserrat-latin-400-normal.woff2';
import MontserratMedium from '@fontsource/montserrat/files/montserrat-latin-500-normal.woff2';
import { useEffect, useLayoutEffect, useState } from 'react';
import { Error } from '~/layouts/error';
import { VisuallyHidden } from '~/components/visually-hidden';
import { Navbar } from '~/layouts/navbar';
import { Progress } from '~/components/progress';
import config from '~/config.json';
import styles from './root.module.css';
import './reset.module.css';
import './global.module.css';

export const links = () => [
  {
    rel: 'preload',
    href: MontserratMedium,
    as: 'font',
    type: 'font/woff2',
    crossOrigin: '',
  },
  {
    rel: 'preload',
    href: MontserratBook,
    as: 'font',
    type: 'font/woff2',
    crossOrigin: '',
  },
  { rel: 'manifest', href: '/manifest.json' },
  { rel: 'icon', href: '/favicon.ico' },
  { rel: 'icon', href: '/favicon.svg', type: 'image/svg+xml' },
  { rel: 'shortcut_icon', href: '/shortcut.png', type: 'image/png', sizes: '64x64' },
  { rel: 'apple-touch-icon', href: '/icon-256.png', sizes: '256x256' },
  { rel: 'author', href: '/humans.txt', type: 'text/plain' },
];

const THEME_KEY = 'theme';

// useLayoutEffect warns during the build-time render, so fall back to useEffect there
const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

// Runs before paint (it lives in the prerendered index.html) so the saved or
// system theme never flashes
const themeScript = `
  (function () {
    var t = 'dark';
    try {
      t = localStorage.getItem('${THEME_KEY}');
    } catch (e) {}
    if (t !== 'light' && t !== 'dark') {
      try {
        t = window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
      } catch (e) {
        t = 'dark';
      }
    }
    var d = document.documentElement;
    d.className = t;
    d.setAttribute('data-theme', t);
  })();
`;

function getInitialTheme() {
  try {
    const stored = localStorage.getItem(THEME_KEY);
    if (stored === 'light' || stored === 'dark') return stored;
  } catch (e) {
    // storage unavailable
  }
  try {
    return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  } catch (e) {
    return 'dark';
  }
}

function applyTheme(theme) {
  const root = document.documentElement;
  root.className = theme;
  root.setAttribute('data-theme', theme);
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', theme === 'dark' ? '#111' : '#F2F2F2');
  document
    .querySelector('meta[name="color-scheme"]')
    ?.setAttribute('content', theme === 'light' ? 'light dark' : 'dark light');
}

export function Layout({ children }) {
  const { pathname } = useLocation();
  const canonicalUrl = `${config.url}${pathname.endsWith('/') ? pathname.slice(0, -1) : pathname}`;

  return (
    <html lang="en" className="dark" data-theme="dark" suppressHydrationWarning>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        {/* Theme color doesn't support oklch so I'm hard coding these hexes for now */}
        <meta name="theme-color" content="#111" />
        <meta name="color-scheme" content="dark light" />
        <style dangerouslySetInnerHTML={{ __html: themeStyles }} />
        <Meta />
        <Links />
        <link rel="canonical" href={canonicalUrl} />
      </head>
      <body>
        {children}
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

export default function App() {
  const { state } = useNavigation();
  const { pathname } = useLocation();
  const isDemoRoute = pathname.startsWith('/demo/');
  const [theme, setTheme] = useState('dark');

  useIsoLayoutEffect(() => {
    const initial = getInitialTheme();
    setTheme(initial);
    applyTheme(initial);
  }, []);

  function toggleTheme(newTheme) {
    const next = newTheme ? newTheme : theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    applyTheme(next);
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch (e) {
      // storage unavailable: theme still applies for this visit
    }
  }

  useEffect(() => {
    console.info(
      `Taking a peek huh? Check out the source code: ${config.repo}\n\n`
    );
  }, []);

  return (
    <ThemeProvider theme={theme} toggleTheme={toggleTheme}>
      <Progress />
      <VisuallyHidden showOnFocus as="a" className={styles.skip} href="#main-content">
        Skip to main content
      </VisuallyHidden>
      {!isDemoRoute && <Navbar />}
      <main
        id="main-content"
        className={styles.container}
        tabIndex={-1}
        data-loading={state === 'loading'}
      >
        <Outlet />
      </main>
    </ThemeProvider>
  );
}

export function ErrorBoundary() {
  const error = useRouteError();

  return <Error error={error} />;
}
