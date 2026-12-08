import {
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
  useLocation,
  useNavigation,
  useRouteError,
} from 'react-router';
import { ThemeProvider, themeStyles } from '~/components/theme-provider';
import MontserratBook from '@fontsource/montserrat/files/montserrat-latin-400-normal.woff2';
import MontserratMedium from '@fontsource/montserrat/files/montserrat-latin-500-normal.woff2';
import { Suspense, lazy, startTransition, useEffect, useLayoutEffect, useState } from 'react';
import { VisuallyHidden } from '~/components/visually-hidden';
import { Navbar } from '~/layouts/navbar';
import { Progress } from '~/components/progress';
import config from '~/config.json';
import { analyticsScript } from './analytics';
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

// New key: choices saved under the old 'theme' key (often the system default) no
// longer apply, so every visitor starts in light mode
const THEME_KEY = 'theme-choice';

// useLayoutEffect warns during the build-time render, so fall back to useEffect there
const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

// Runs before paint (it lives in the prerendered index.html) so a saved dark
// choice never flashes light
const themeScript = `
  (function () {
    var t = 'light';
    try {
      if (localStorage.getItem('${THEME_KEY}') === 'dark') t = 'dark';
    } catch (e) {}
    var d = document.documentElement;
    d.className = t;
    d.setAttribute('data-theme', t);
  })();
`;

// Light on every device unless the visitor picked dark with the navbar toggle.
// The device's own light/dark setting is ignored on purpose.
function getInitialTheme() {
  try {
    if (localStorage.getItem(THEME_KEY) === 'dark') return 'dark';
  } catch (e) {
    // storage unavailable
  }
  return 'light';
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
  // GitHub Pages serves every page but the home page at its slashed address
  const canonicalUrl = `${config.url}${
    pathname === '/' ? '' : pathname.replace(/\/?$/, '/')
  }`;

  return (
    <html lang="en" className="light" data-theme="light" suppressHydrationWarning>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        {/* Theme color doesn't support oklch so I'm hard coding these hexes for now */}
        <meta name="theme-color" content="#F2F2F2" />
        <meta name="color-scheme" content="light dark" />
        <style dangerouslySetInnerHTML={{ __html: themeStyles }} />
        <Meta />
        <Links />
        <link rel="canonical" href={canonicalUrl} />
        {config.umamiWebsiteId && (
          // The prerender and browser bundles print the inlined helpers differently
          // (Function#toString); the script already ran, so the difference is harmless
          <script
            suppressHydrationWarning
            dangerouslySetInnerHTML={{ __html: analyticsScript(config.umamiWebsiteId) }}
          />
        )}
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
  const [theme, setTheme] = useState('light');

  useIsoLayoutEffect(() => {
    const initial = getInitialTheme();
    // The inline theme script already painted it; a transition lets a demo's Suspense
    // boundary finish hydrating instead of being thrown away and rendered again (React #421)
    startTransition(() => setTheme(initial));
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
    console.info(`Taking a peek huh? Check out the source code: ${config.repo}\n\n`);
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

// The error page only renders when something breaks: loaded then, so its code and
// artwork stay out of every visitor's first load (e2e/perf.spec.js JS budget)
const ErrorPage = lazy(() =>
  import('~/layouts/error').then(module => ({ default: module.Error }))
);

export function ErrorBoundary() {
  const error = useRouteError();

  return (
    <Suspense fallback={null}>
      <ErrorPage error={error} />
    </Suspense>
  );
}
