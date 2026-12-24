import { Icon } from '~/components/icon';
import { Monogram } from '~/components/monogram';
import { tokens } from '~/components/theme-provider/theme';
import { Transition } from '~/components/transition';
import { useScrollToHash, useWindowSize } from '~/hooks';
import { Link as RouterLink, useLocation } from 'react-router';
import { useEffect, useState } from 'react';
import { cssProps, media, msToNum, numToMs } from '~/utils/style';
import { NavToggle } from './nav-toggle';
import { ThemeToggle } from './theme-toggle';
import { navLinks, socialLinks } from './nav-data';
import config from '~/config.json';
import styles from './navbar.module.css';

export const Navbar = () => {
  // The section across the middle of the window, as its nav link's hash
  const [section, setSection] = useState();
  const [atEnd, setAtEnd] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [target, setTarget] = useState();
  const location = useLocation();
  const windowSize = useWindowSize();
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
      // On a tall window the last section never gets as high as the middle
      const { innerHeight, scrollY } = window;
      setAtEnd(scrollY > 0 && innerHeight + scrollY >= document.documentElement.scrollHeight - 2);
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

  // Esc closes the menu and leaves the focus on its button
  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = event => {
      if (event.key !== 'Escape') return;
      setMenuOpen(false);
      document.querySelector('[aria-label="Menu"]')?.focus();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [menuOpen]);

  // The marker follows the reader, not only the last click
  useEffect(() => {
    if (location.pathname !== '/') return;
    const observer = new IntersectionObserver(
      entries => {
        const entry = entries.find(item => item.isIntersecting);
        // Every project is under the one Projects link
        if (entry) setSection(`#${entry.target.id.replace(/^project-\d+$/, 'project-1')}`);
      },
      { rootMargin: '-50% 0px -50% 0px' }
    );
    document.querySelectorAll('main section[id]').forEach(item => observer.observe(item));
    return () => {
      observer.disconnect();
      setSection(undefined);
    };
  }, [location.pathname]);

  // Handle smooth scroll nav items
  useEffect(() => {
    if (!target || location.pathname !== '/') return;
    scrollToHash(target, () => setTarget(null));
  }, [location.pathname, scrollToHash, target]);

  // Check if a nav item should be active
  const getCurrent = url => {
    // A clicked link is marked at once, not after the sections scrolled past on the way
    const current = target || (section && atEnd ? '#contact' : section);
    return url === `/${current}` ? 'page' : '';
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
    <header className={styles.navbar} data-scrolled={scrolled}>
      <RouterLink
        viewTransition
        prefetch="intent"
        to={location.pathname === '/' ? '/#intro' : '/'}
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
                className={styles.navLink}
              >
                {label}
              </a>
            ) : (
              <RouterLink
                viewTransition
                prefetch="intent"
                to={pathname}
                key={label}
                className={styles.navLink}
                aria-current={getCurrent(pathname)}
                onClick={handleNavItemClick}
              >
                {label}
              </RouterLink>
            )
          )}
        </div>
        <NavbarIcons />
      </nav>
      <Transition unmount in={menuOpen} timeout={msToNum(tokens.base.durationL)}>
        {({ visible, nodeRef }) => (
          <nav className={styles.mobileNav} data-visible={visible} ref={nodeRef}>
            {navLinks.map(({ label, pathname, href }, index) => {
              const style = cssProps({
                transitionDelay: numToMs(80 + index * 30),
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
                  viewTransition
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
      {!isMobile && <ThemeToggle />}
    </header>
  );
};

const NavbarIcons = () => (
  <div className={styles.navIcons}>
    {socialLinks.map(({ label, url, icon }) => (
      <a
        key={label}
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
