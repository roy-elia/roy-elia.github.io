import { Component } from 'react';

// Contains a WebGL scene that fails to start. The renderers ask for a hardware GPU
// (failIfMajorPerformanceCaveat), so on machines that only render in software, such as
// remote browser isolation, VMs or GPU-blocklisted laptops, three.js throws
// "Error creating WebGL context". Without this boundary that error reached the root
// ErrorBoundary and replaced the whole site with the flatline page. Here only the 3D
// element is dropped and the rest of the page keeps working.
export class SceneBoundary extends Component {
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
