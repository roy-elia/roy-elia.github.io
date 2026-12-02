import { useEffect, useLayoutEffect, useRef } from 'react';

// Before paint on the client, so a key pressed as soon as the dialog shows is caught
const useClientLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"]):not([disabled])';

function isVisible(el) {
  return el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
}

// Keeps Tab and Shift+Tab inside `containerRef` while `active`, and calls `onEscape` on Esc.
// Listens on document so both are caught even when a click on non-focusable content
// has moved focus to <body>. A child that handled Esc itself (Iris closing its wheel)
// calls preventDefault, and the trap leaves it alone.
export function useFocusTrap(containerRef, { active, onEscape }) {
  const onEscapeRef = useRef(onEscape);
  onEscapeRef.current = onEscape;

  useClientLayoutEffect(() => {
    if (!active) return;

    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        if (event.defaultPrevented) return;
        event.stopPropagation();
        onEscapeRef.current?.();
        return;
      }
      if (event.key !== 'Tab') return;

      const dialog = containerRef.current;
      if (!dialog) return;
      // Full screen inside the dialog (the footage player): only that part is on screen, so
      // Tab cycles through its controls, not the dialog's hidden ones behind it
      const full = document.fullscreenElement;
      const container = full && dialog.contains(full) ? full : dialog;
      const items = [...container.querySelectorAll(FOCUSABLE)].filter(isVisible);
      if (!items.length) {
        event.preventDefault();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const focused = document.activeElement;
      const inside = container.contains(focused);
      if (event.shiftKey && (focused === first || !inside)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (focused === last || !inside)) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [active, containerRef]);
}
