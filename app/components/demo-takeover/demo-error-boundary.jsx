import { Component } from 'react';
import { Button } from '~/components/button';
import { Text } from '~/components/text';
import styles from './demo-takeover.module.css';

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
