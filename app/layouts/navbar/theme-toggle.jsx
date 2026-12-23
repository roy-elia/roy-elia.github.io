import { Button } from '~/components/button';
import { useTheme } from '~/components/theme-provider';
import styles from './theme-toggle.module.css';

export const ThemeToggle = ({ isMobile, ...rest }) => {
  const { toggleTheme } = useTheme();

  return (
    <Button
      iconOnly
      className={styles.toggle}
      data-mobile={isMobile}
      aria-label="Toggle theme"
      title="Light or dark"
      onClick={() => toggleTheme()}
      {...rest}
    >
      {/* A half-filled disc, the usual sign for light and dark. It turns over with the theme. */}
      <svg aria-hidden className={styles.svg} width="38" height="38" viewBox="0 0 38 38">
        <circle cx="19" cy="19" r="9" fill="none" stroke="currentColor" strokeWidth="2" />
        <path d="M19 10a9 9 0 0 1 0 18Z" fill="currentColor" />
      </svg>
    </Button>
  );
};
