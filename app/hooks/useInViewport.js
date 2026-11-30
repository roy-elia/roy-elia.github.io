import { useEffect, useState } from 'react';

// A stable default: a fresh `{}` per render would recreate the observer every render
const DEFAULT_OPTIONS = {};

export function useInViewport(
  elementRef,
  unobserveOnIntersect,
  options = DEFAULT_OPTIONS,
  shouldObserve = true
) {
  const [intersect, setIntersect] = useState(false);
  const [isUnobserved, setIsUnobserved] = useState(false);
  // Depend on the option values, not the object, so inline objects from callers
  // don't tear down and rebuild the observer on every render
  const { root, rootMargin } = options;
  const threshold = Array.isArray(options.threshold)
    ? options.threshold.join(',')
    : options.threshold;

  useEffect(() => {
    if (!elementRef?.current) return;

    const observerOptions = { root, rootMargin };
    if (threshold !== undefined) {
      observerOptions.threshold =
        typeof threshold === 'string' ? threshold.split(',').map(Number) : threshold;
    }

    const observer = new IntersectionObserver(([entry]) => {
      const { isIntersecting, target } = entry;

      setIntersect(isIntersecting);

      if (isIntersecting && unobserveOnIntersect) {
        observer.unobserve(target);
        setIsUnobserved(true);
      }
    }, observerOptions);

    if (!isUnobserved && shouldObserve) {
      observer.observe(elementRef.current);
    }

    return () => observer.disconnect();
  }, [
    elementRef,
    unobserveOnIntersect,
    root,
    rootMargin,
    threshold,
    isUnobserved,
    shouldObserve,
  ]);

  return intersect;
}
