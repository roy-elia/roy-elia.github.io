import { Suspense, useEffect, useRef } from 'react';
import { Button } from '~/components/button';
import { Heading } from '~/components/heading';
import { Loader } from '~/components/loader';
import { Text } from '~/components/text';
import { Transition } from '~/components/transition';
import { demos } from '~/demos';
import { projects } from '~/content';
import styles from './demo-sheet.module.css';

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"]):not([disabled])';

function isVisible(el) {
  return el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
}

export function DemoSheet({ demoId, onClose }) {
  // Keep the last project mounted while the sheet animates out
  const lastId = useRef(demoId);
  if (demoId) lastId.current = demoId;
  const project = projects.find(item => item.id === lastId.current);
  const Demo = project ? demos[project.id] : null;
  const dialogRef = useRef();
  const closeRef = useRef();
  const open = !!demoId && !!project;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const { overflow } = document.body.style;
    document.body.style.overflow = 'hidden';

    // On document so Esc and Tab are caught even when a click on
    // non-focusable sheet content has moved focus to <body>.
    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        // A demo that handled Esc itself (Iris closing its wheel) prevents it
        if (event.defaultPrevented) return;
        event.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab') return;

      const dialog = dialogRef.current;
      if (!dialog) return;
      const items = [...dialog.querySelectorAll(FOCUSABLE)].filter(isVisible);
      if (!items.length) {
        event.preventDefault();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      const inside = dialog.contains(active);
      if (event.shiftKey && (active === first || !inside)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !inside)) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = overflow;
    };
  }, [open]);

  return (
    <Transition unmount in={open} timeout={{ enter: 0, exit: 400 }}>
      {({ visible, nodeRef }) => (
        <div
          className={styles.backdrop}
          data-visible={visible}
          ref={nodeRef}
          onClick={event => event.target === event.currentTarget && onClose()}
        >
          <div
            ref={dialogRef}
            className={styles.sheet}
            role="dialog"
            aria-modal="true"
            aria-labelledby="demo-sheet-title"
          >
            <header className={styles.header}>
              <Heading level={4} as="h2" id="demo-sheet-title" className={styles.title}>
                {project?.title}
              </Heading>
              <Button secondary ref={closeRef} onClick={onClose}>
                Close
              </Button>
            </header>
            <div className={styles.body}>
              <Suspense fallback={<Loader center />}>
                {Demo && <Demo project={project} />}
              </Suspense>
            </div>
            {(project?.simulated || project?.note) && (
              <footer className={styles.footer}>
                {project.simulated && (
                  <Text size="s" as="span">
                    Simulated demo
                  </Text>
                )}
                {project.note && (
                  <Text size="s" as="span">
                    {project.note}
                  </Text>
                )}
              </footer>
            )}
          </div>
        </div>
      )}
    </Transition>
  );
}
