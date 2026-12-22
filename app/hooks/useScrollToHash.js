import { useReducedMotion } from 'framer-motion';
import { useLocation, useNavigate } from 'react-router';
import { useCallback, useRef } from 'react';

// Sections above the target grow while a smooth scroll is under way (images, scenes and
// reveals mount as they near the viewport), so the first aim can land short or long.
// Once the scroll settles, aim again at where the target is now, a few times at most.
const MAX_CORRECTIONS = 4;
const ALIGN_TOLERANCE = 2;

export function useScrollToHash() {
  const scrollTimeout = useRef();
  const location = useLocation();
  const navigate = useNavigate();
  const reduceMotion = useReducedMotion();

  const scrollToHash = useCallback(
    (hash, onDone) => {
      const id = hash.split('#')[1];
      const targetElement = document.getElementById(id);
      let corrections = 0;

      targetElement.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth' });

      const atPageEnd = () =>
        window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 1;

      const handleScroll = () => {
        clearTimeout(scrollTimeout.current);

        scrollTimeout.current = setTimeout(() => {
          // Where scrollIntoView puts it: its top edge, less any room it asks for above
          const margin = parseFloat(getComputedStyle(targetElement).scrollMarginTop) || 0;
          const offset = targetElement.getBoundingClientRect().top - margin;

          if (
            Math.abs(offset) > ALIGN_TOLERANCE &&
            corrections < MAX_CORRECTIONS &&
            // The last section can't reach the top of a window taller than itself
            !(offset > 0 && atPageEnd())
          ) {
            corrections += 1;
            targetElement.scrollIntoView({ behavior: 'auto' });
            // The jump fires its own scroll event, which settles again
            handleScroll();
            return;
          }

          window.removeEventListener('scroll', handleScroll);

          if (window.location.pathname === location.pathname) {
            onDone?.();
            navigate(`${location.pathname}#${id}`, { scroll: false });
          }
        }, 80);
      };

      window.addEventListener('scroll', handleScroll);

      return () => {
        window.removeEventListener('scroll', handleScroll);
        clearTimeout(scrollTimeout.current);
      };
    },
    [navigate, reduceMotion, location.pathname]
  );

  return scrollToHash;
}
