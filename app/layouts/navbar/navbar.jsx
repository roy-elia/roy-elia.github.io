import { Icon } from '~/components/icon';
import { Monogram } from '~/components/monogram';
import { useTheme } from '~/components/theme-provider';
import { tokens } from '~/components/theme-provider/theme';
import { Transition } from '~/components/transition';
import { useScrollToHash, useWindowSize } from '~/hooks';
import { Link as RouterLink, useLocation } from '@remix-run/react';
import { useEffect, useRef, useState } from 'react';
import { cssProps, media, msToNum, numToMs } from '~/utils/style';
import { NavToggle } from './nav-toggle';
import { ThemeToggle } from './theme-toggle';
import { navLinks, socialLinks } from './nav-data';
import config from '~/config.json';
import styles from './navbar.module.css';

export const Navbar = () => {
  const [current, setCurrent] = useState();
  const [menuOpen, setMenuOpen] = useState(false);
  const [target, setTarget] = useState();
  const { theme } = useTheme();
  const location = useLocation();
  const windowSize = useWindowSize();
  const headerRef = useRef();
  const isMobile = windowSize.width <= media.mobile || windowSize.height <= 696;
  const scrollToHash = useScrollToHash();
  // Scrolled off the top: on phones the logo and menu button get a band behind them, so
  // they never sit straight on top of the text scrolling underneath
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    let frame;
    const read = () => {
      frame = undefined;
      setScrolled(window.scrollY > 24);
    };
    const onScroll = () => {
      if (frame === undefined) frame = requestAnimationFrame(read);
    };
    read();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      if (frame !== undefined) cancelAnimationFrame(frame);
      window.removeEventListener('scroll', onScroll);
    };
  }, []);

  useEffect(() => {
    // Prevent ssr mismatch by storing this in state
    setCurrent(`${location.pathname}${location.hash}`);
  }, [location]);

  // Handle smooth scroll nav items
  useEffect(() => {
    if (!target || location.pathname !== '/') return;
    setCurrent(`${location.pathname}${target}`);
    scrollToHash(target, () => setTarget(null));
  }, [location.pathname, scrollToHash, target]);

  // Handle swapping the theme when intersecting with inverse themed elements
  useEffect(() => {
    const navItems = document.querySelectorAll('[data-navbar-item]');
    const inverseTheme = theme === 'dark' ? 'light' : 'dark';
    const { innerHeight } = window;

    let inverseMeasurements = [];
    let navItemMeasurements = [];

    const isOverlap = (rect1, rect2, scrollY) => {
      return !(rect1.bottom - scrollY < rect2.top || rect1.top - scrollY > rect2.bottom);
    };

    const resetNavTheme = () => {
      for (const measurement of navItemMeasurements) {
        measurement.element.dataset.theme = '';
      }
    };

    // Section bounds only change on layout (resize, load, content growing), so
    // measure them then, never inside the scroll handler
    const measureInverse = () => {
      const invertedElements = document.querySelectorAll(
        `[data-theme='${inverseTheme}'][data-invert]`
      );

      inverseMeasurements = Array.from(invertedElements).map(item => ({
        element: item,
        top: item.offsetTop,
        bottom: item.offsetTop + item.offsetHeight,
      }));
    };

    // Writes a nav item's theme only when it changes: rewriting every item's data-theme
    // each scroll frame restyled the nav on every frame
    const handleInversion = () => {
      const { scrollY } = window;

      for (const measurement of navItemMeasurements) {
        const inverted = inverseMeasurements.some(
          inverse =>
            inverse.top - scrollY <= innerHeight &&
            inverse.bottom - scrollY >= 0 &&
            isOverlap(inverse, measurement, scrollY)
        );
        const next = inverted ? inverseTheme : '';
        if (measurement.element.dataset.theme !== next) {
          measurement.element.dataset.theme = next;
        }
      }
    };

    // One update per frame however many scroll events arrive
    let frame;
    const onScroll = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = null;
        handleInversion();
      });
    };

    const remeasure = () => {
      measureInverse();
      handleInversion();
    };

    let resizeObserver;

    // Currently only the light theme has dark full-width elements
    if (theme === 'light') {
      navItemMeasurements = Array.from(navItems).map(item => {
        const rect = item.getBoundingClientRect();

        return {
          element: item,
          top: rect.top,
          bottom: rect.bottom,
        };
      });

      document.addEventListener('scroll', onScroll, { passive: true });
      window.addEventListener('load', remeasure);
      // Page height changes as images and lazy sections load: remeasure then
      if (typeof ResizeObserver !== 'undefined') {
        resizeObserver = new ResizeObserver(remeasure);
        resizeObserver.observe(document.body);
      }
      remeasure();
    }

    return () => {
      document.removeEventListener('scroll', onScroll);
      window.removeEventListener('load', remeasure);
      resizeObserver?.disconnect();
      cancelAnimationFrame(frame);
      resetNavTheme();
    };
  }, [theme, windowSize, location.key]);

  // Check if a nav item should be active
  const getCurrent = (url = '') => {
    const nonTrailing = current?.endsWith('/') ? current?.slice(0, -1) : current;

    if (url === nonTrailing) {
      return 'page';
    }

    return '';
  };

  // Store the current hash to scroll to
  const handleNavItemClick = event => {
    const hash = event.currentTarget.href.split('#')[1];
    setTarget(null);

    if (hash && location.pathname === '/') {
      setTarget(`#${hash}`);
      event.preventDefault();
    }
  };

  const handleMobileNavClick = event => {
    handleNavItemClick(event);
    if (menuOpen) setMenuOpen(false);
  };

  return (
    <header className={styles.navbar} ref={headerRef} data-scrolled={scrolled}>
      <RouterLink
        unstable_viewTransition
        prefetch="intent"
        to={location.pathname === '/' ? '/#intro' : '/'}
        data-navbar-item
        className={styles.logo}
        aria-label={`${config.name}, ${config.role}`}
        onClick={handleMobileNavClick}
      >
        <Monogram highlight />
      </RouterLink>
      <NavToggle onClick={() => setMenuOpen(!menuOpen)} menuOpen={menuOpen} />
      <nav className={styles.nav}>
        <div className={styles.navList}>
          {navLinks.map(({ label, pathname, href }) =>
            href ? (
              <a
                href={href}
                target="_blank"
                rel="noreferrer"
                key={label}
                data-navbar-item
                className={styles.navLink}
              >
                {label}
              </a>
            ) : (
              <RouterLink
                unstable_viewTransition
                prefetch="intent"
                to={pathname}
                key={label}
                data-navbar-item
                className={styles.navLink}
                aria-current={getCurrent(pathname)}
                onClick={handleNavItemClick}
              >
                {label}
              </RouterLink>
            )
          )}
        </div>
        <NavbarIcons desktop />
      </nav>
      <Transition unmount in={menuOpen} timeout={msToNum(tokens.base.durationL)}>
        {({ visible, nodeRef }) => (
          <nav className={styles.mobileNav} data-visible={visible} ref={nodeRef}>
            {navLinks.map(({ label, pathname, href }, index) => {
              const style = cssProps({
                transitionDelay: numToMs(
                  Number(msToNum(tokens.base.durationS)) + index * 50
                ),
              });
              return href ? (
                <a
                  href={href}
                  target="_blank"
                  rel="noreferrer"
                  key={label}
                  className={styles.mobileNavLink}
                  data-visible={visible}
                  onClick={() => setMenuOpen(false)}
                  style={style}
                >
                  {label}
                </a>
              ) : (
                <RouterLink
                  unstable_viewTransition
                  prefetch="intent"
                  to={pathname}
                  key={label}
                  className={styles.mobileNavLink}
                  data-visible={visible}
                  aria-current={getCurrent(pathname)}
                  onClick={handleMobileNavClick}
                  style={style}
                >
                  {label}
                </RouterLink>
              );
            })}
            <NavbarIcons />
            <ThemeToggle isMobile />
          </nav>
        )}
      </Transition>
      {!isMobile && <ThemeToggle data-navbar-item />}
    </header>
  );
};

const NavbarIcons = ({ desktop }) => (
  <div className={styles.navIcons}>
    {socialLinks.map(({ label, url, icon }) => (
      <a
        key={label}
        data-navbar-item={desktop || undefined}
        className={styles.navIconLink}
        aria-label={label}
        href={url}
        target="_blank"
        rel="noopener noreferrer"
      >
        <Icon className={styles.navIcon} icon={icon} />
      </a>
    ))}
  </div>
);
