import { DecoderText, decodeDuration } from '~/components/decoder-text';
import { Heading } from '~/components/heading';
import { RecordedSphere, hasRecordedSphere } from '~/components/recorded-3d';
import { SceneBoundary } from '~/components/scene-boundary';
import { Section } from '~/components/section';
import { useTheme } from '~/components/theme-provider';
import { tokens } from '~/components/theme-provider/theme';
import { Transition } from '~/components/transition';
import { VisuallyHidden } from '~/components/visually-hidden';
import { Link as RouterLink } from '@remix-run/react';
import { useInViewport, useInterval, useScrollToHash } from '~/hooks';
import { Suspense, lazy, useEffect, useState } from 'react';
import { cssProps } from '~/utils/style';
import config from '~/config.json';
import { useHydrated } from '~/hooks/useHydrated';
import styles from './intro.module.css';

const loadSphere = () => import('./displacement-sphere');
const DisplacementSphere = lazy(() =>
  loadSphere().then(module => ({ default: module.DisplacementSphere }))
);

// The heading finishes decoding at about 1.4s; the sphere fades in alongside it
const SPHERE_DELAY = 1300;
// The first line starts as soon as the page paints: the heading is the largest thing
// on screen, so its decode is what a visitor (and LCP) waits for
const FIRST_LINE_DELAY = 100;
// Each line starts once the line above is this far through its decode
const LINE_STAGGER = 0.4;

export function Intro({ id, sectionRef, scrollIndicatorHidden, ...rest }) {
  const { theme } = useTheme();
  const { disciplines } = config;
  const introLabel = [disciplines.slice(0, -1).join(', '), disciplines.slice(-1)[0]].join(
    ', and '
  );
  // Lines are staggered (each starts part way through the line above's decode)
  const lines = [config.name, config.role, disciplines[0]];
  const lineDelays = lines.reduce((delays, line, index) => {
    if (index === 0) return [FIRST_LINE_DELAY];
    const previous = delays[index - 1] + decodeDuration(lines[index - 1]) * LINE_STAGGER * 1000;
    return [...delays, previous];
  }, []);
  const [nameDelay, roleDelay, disciplineDelay] = lineDelays;
  // The last line cycles through the disciplines once the heading has typed in
  const [disciplineIndex, setDisciplineIndex] = useState(0);
  const currentDiscipline = disciplines[disciplineIndex];

  const [hasCycled, setHasCycled] = useState(false);
  // Each swap remounts the decoder, which repaints every frame: rotate only while
  // the intro is on screen
  const introInView = useInViewport(sectionRef);

  useInterval(
    () => {
      setHasCycled(true);
      setDisciplineIndex(index => (index + 1) % disciplines.length);
    },
    introInView ? 4500 : null
  );

  const titleId = `${id}-title`;
  const scrollToHash = useScrollToHash();
  const isHydrated = useHydrated();
  // The sphere is decoration: start downloading it right away, but mount it only
  // as the heading settles, so the text gets the main thread first
  const [sphereReady, setSphereReady] = useState(false);

  useEffect(() => {
    loadSphere();
    const timer = setTimeout(() => setSphereReady(true), SPHERE_DELAY);
    return () => clearTimeout(timer);
  }, []);

  const handleScrollClick = event => {
    event.preventDefault();
    scrollToHash(event.currentTarget.href);
  };

  return (
    <Section
      className={styles.intro}
      as="section"
      ref={sectionRef}
      id={id}
      aria-labelledby={titleId}
      tabIndex={-1}
      {...rest}
    >
      <Transition in key={theme} timeout={3000}>
        {({ visible, status }) => (
          <>
            {isHydrated && sphereReady && (
              <SceneBoundary
                fallback={
                  // Without WebGL: the recorded sphere, or a CSS one if there's no recording
                  hasRecordedSphere() ? (
                    <RecordedSphere theme={theme} />
                  ) : (
                    <div aria-hidden className={styles.sphereFallback} />
                  )
                }
              >
                <Suspense>
                  <DisplacementSphere />
                </Suspense>
              </SceneBoundary>
            )}
            <header className={styles.text}>
              <h1 className={styles.name} data-visible={visible} id={titleId}>
                <DecoderText text={config.name} delay={nameDelay} slow />
              </h1>
              <Heading level={0} as="h2" className={styles.title}>
                <VisuallyHidden className={styles.label}>
                  {`${config.role} + ${introLabel}`}
                </VisuallyHidden>
                <span aria-hidden className={styles.row}>
                  <span
                    className={styles.word}
                    data-status={status}
                    style={cssProps({ delay: tokens.base.durationXS })}
                  >
                    <DecoderText text={config.role} delay={roleDelay} slow />
                  </span>
                  <span className={styles.line} data-status={status} />
                </span>
                <span aria-hidden className={styles.row}>
                  <span
                    className={styles.word}
                    data-plus={true}
                    data-status={status}
                    style={cssProps({ delay: tokens.base.durationL })}
                  >
                    {/* A new key remounts the decoder, so each swap clears the old
                        title and types the next one in its place */}
                    <DecoderText
                      key={currentDiscipline}
                      text={currentDiscipline}
                      delay={disciplineIndex === 0 && !hasCycled ? disciplineDelay : 0}
                      slow
                    />
                  </span>
                </span>
              </Heading>
            </header>
            <RouterLink
              to="/#project-1"
              className={styles.scrollIndicator}
              data-status={status}
              data-hidden={scrollIndicatorHidden}
              onClick={handleScrollClick}
            >
              <VisuallyHidden>Scroll to projects</VisuallyHidden>
            </RouterLink>
            <RouterLink
              to="/#project-1"
              className={styles.mobileScrollIndicator}
              data-status={status}
              data-hidden={scrollIndicatorHidden}
              onClick={handleScrollClick}
            >
              <VisuallyHidden>Scroll to projects</VisuallyHidden>
              <svg
                aria-hidden
                stroke="currentColor"
                width="43"
                height="15"
                viewBox="0 0 43 15"
              >
                <path d="M1 1l20.5 12L42 1" strokeWidth="2" fill="none" />
              </svg>
            </RouterLink>
          </>
        )}
      </Transition>
    </Section>
  );
}
