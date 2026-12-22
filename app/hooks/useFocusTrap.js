import { useEffect, useLayoutEffect, useRef } from 'react';

// Before paint on the client, so a key pressed as soon as the dialog shows is caught
const useClientLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"]):not([disabled])';

function isVisible(el) {
  return el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
}

// The part of the dialog on screen: all of it, or the element inside it in full screen
function scopeOf(dialog) {
  const full = document.fullscreenElement;
  return full && dialog.contains(full) ? full : dialog;
}

// Keeps Tab and Shift+Tab inside `containerRef` while `active`, and calls `onEscape` on Esc.
// Focus that leaves anyway is brought back: a Tab pressed inside an embedded page (an iframe)
// never reaches this document's listeners, and the browser moves on to the page behind.
// Listens on document so both are caught even when a click on non-focusable content
// has moved focus to <body>. A child that handled Esc itself (Iris closing its wheel)
// calls preventDefault, and the trap leaves it alone.
// `released` (optional): true once the dialog has let go of the focus, which can be before
// it renders as inactive. Focus moving out then is not a leak.
export function useFocusTrap(containerRef, { active, onEscape, released }) {
  const releasedRef = useRef(released);
  releasedRef.current = released;
  const onEscapeRef = useRef(onEscape);
  onEscapeRef.current = onEscape;

  useClientLayoutEffect(() => {
    if (!active) return;

    // Esc listens as the event bubbles, after the dialog's own handlers (Iris closing its
    // wheel prevents it); Tab listens on the way down, so a demo that stops its keys from
    // bubbling (the pipeline's channel page) cannot let a Tab out of the dialog
    function handleEscape(event) {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      event.stopPropagation();
      onEscapeRef.current?.();
    }

    function handleKeyDown(event) {
      if (event.key !== 'Tab') return;

      const dialog = containerRef.current;
      if (!dialog) return;
      // Full screen inside the dialog (the footage player): only that part is on screen, so
      // Tab cycles through its controls, not the dialog's hidden ones behind it
      const container = scopeOf(dialog);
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
      } else {
        // The browser moves focus itself. Into an embedded page that cannot take it yet (still
        // loading), it lands on nothing: go on to the next control instead
        const back = event.shiftKey;
        requestAnimationFrame(() => {
          const now = document.activeElement;
          if (now && now !== document.body && container.contains(now)) return;
          if (!container.isConnected) return;
          const at = items.indexOf(focused);
          const next = back ? items[at - 1] ?? last : items[at + 1] ?? first;
          next.focus();
        });
      }
    }

    // A click on plain content may move focus to the page: that is the reader's choice, not a leak
    let pointerAt = -Infinity;
    function handlePointerDown() {
      pointerAt = performance.now();
    }

    function handleFocusIn(event) {
      const dialog = containerRef.current;
      if (!dialog?.isConnected || releasedRef.current?.()) return;
      if (performance.now() - pointerAt < 500) return;
      const container = scopeOf(dialog);
      if (container.contains(event.target)) return;
      // Out past the end of an embedded page: on to the dialog's first control, as Tab wraps
      [...container.querySelectorAll(FOCUSABLE)].find(isVisible)?.focus();
    }

    document.addEventListener('keydown', handleEscape);
    document.addEventListener('keydown', handleKeyDown, true);
    document.addEventListener('focusin', handleFocusIn);
    document.addEventListener('pointerdown', handlePointerDown, true);
    return () => {
      document.removeEventListener('keydown', handleEscape);
      document.removeEventListener('keydown', handleKeyDown, true);
      document.removeEventListener('focusin', handleFocusIn);
      document.removeEventListener('pointerdown', handlePointerDown, true);
    };
  }, [active, containerRef]);
}
