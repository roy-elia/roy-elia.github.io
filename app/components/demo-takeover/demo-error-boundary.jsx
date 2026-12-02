import { Component } from 'react';
import { Button } from '~/components/button';
import { Text } from '~/components/text';
import styles from './demo-takeover.module.css';

// A demo's code is split into its own files, named by their content. A deploy replaces
// them all, so a page opened before it asks for files that are gone (404), and the demo
// fails to load. The demo's own page (/demo/<id>/, written by scripts/demo-pages.mjs)
// loads the new build and opens the same demo: go there once. The note in sessionStorage
// stops a loop when a file is missing for another reason; the Reload button stays.
const STALE_CHUNK =
  /dynamically imported module|Importing a module script failed|error loading dynamically imported|Unable to preload CSS/i;
const RETRY_KEY = 'demo-stale-chunk-retry';
const RETRY_WINDOW_MS = 30_000;

export function recoverFromStaleChunk(
  error,
  id,
  { storage = window.sessionStorage, location = window.location, now = Date.now() } = {}
) {
  if (!id || !STALE_CHUNK.test(String(error?.message ?? error))) return false;
  try {
    const last = Number(storage.getItem(RETRY_KEY)) || 0;
    if (now - last < RETRY_WINDOW_MS) return false;
    storage.setItem(RETRY_KEY, String(now));
  } catch {
    // Storage blocked: no way to stop a loop, so leave it to the Reload button
    return false;
  }
  location.assign(`/demo/${id}/`);
  return true;
}

// Keeps a demo that fails (most often a chunk gone after a new deploy) inside the takeover:
// the page around it and the takeover's close controls keep working
export class DemoErrorBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error) {
    console.error(error);
    this.props.onError?.();
    recoverFromStaleChunk(error, this.props.demoId);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className={styles.error} role="alert">
        <Text as="p">Couldn&apos;t load this demo. Reload the page to try again.</Text>
        <Button secondary onClick={() => window.location.reload()}>
          Reload
        </Button>
      </div>
    );
  }
}
