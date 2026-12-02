import { Component, useEffect } from 'react';
import { useLive3d } from '~/utils/render-tier';

// Contains a WebGL scene that fails to start. The renderers ask for a hardware GPU
// (failIfMajorPerformanceCaveat), so on machines that only render in software, such as
// remote browser isolation, VMs or GPU-blocklisted laptops, three.js throws
// "Error creating WebGL context". Without this boundary that error reached the root
// ErrorBoundary and replaced the whole site with the flatline page. Here only the 3D
// element is dropped and the rest of the page keeps working.
class Boundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error) {
    console.warn('3D scene disabled:', error?.message ?? error);
    this.props.onError?.(error);
  }

  render() {
    if (this.state.failed) return this.props.fallback ?? null;
    return this.props.children;
  }
}

// Also shows the fallback, without starting WebGL at all, where the browser has no
// hardware GPU or the scenes run too slowly (utils/render-tier). Machines with a GPU
// get the live scene as before.
export function SceneBoundary({ fallback, onError, children }) {
  const live = useLive3d();

  useEffect(() => {
    // The parent treats the fallback as loaded (it hides its spinner on onError)
    if (!live) onError?.();
  }, [live, onError]);

  if (!live) return fallback ?? null;
  return (
    <Boundary fallback={fallback} onError={onError}>
      {children}
    </Boundary>
  );
}
