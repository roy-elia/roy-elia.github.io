import { Button } from '~/components/button';
import { Divider } from '~/components/divider';
import { DecoderText } from '~/components/decoder-text';
import { Heading } from '~/components/heading';
import { deviceModels } from '~/components/model/device-models';
import { preloadDemo } from '~/demos';
import { RecordedDevice, hasRecordedDevice } from '~/components/recorded-3d';
import { SceneBoundary } from '~/components/scene-boundary';
import { Section } from '~/components/section';
import { Text } from '~/components/text';
import { useTheme } from '~/components/theme-provider';
import { Transition } from '~/components/transition';
import { Loader } from '~/components/loader';
import { useInViewport, useWindowSize } from '~/hooks';
import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { loadImageFromSrcSet } from '~/utils/image';
import { whenEngaged } from '~/components/model/engagement';
import { media } from '~/utils/style';
import { useHydrated } from '~/hooks/useHydrated';
import { fitToNav } from './nav-clearance';
import styles from './project-summary.module.css';

const importModel = () => import('~/components/model');
const Model = lazy(() => importModel().then(module => ({ default: module.Model })));

// Three viewports ahead of the section: fetch the 3D code, the device and its screen
// still, and build the scene in a pause in the scrolling. Creating a scene (its WebGL
// context, its first draw) blocks the page for ~50 ms: built a viewport ahead, mid-scroll,
// each one showed as a stutter. Within a viewport it is built at once, scrolling or not.
const aheadViewportOptions = { rootMargin: '300% 0px' };
const nearViewportOptions = { rootMargin: '100% 0px' };
let lastScrollAt = -Infinity;
if (typeof window !== 'undefined') {
  addEventListener('scroll', () => (lastScrollAt = performance.now()), { passive: true });
}
// The intro's text has decoded and its sphere faded in by about 3 s: warm the first
// section after that, in idle time (at the latest 2 s later)
const introSettledDelay = 3000;
const introIdleTimeout = 2000;
const hasIdle = typeof window !== 'undefined' && 'requestIdleCallback' in window;
const onIdle = (callback, timeout) =>
  hasIdle ? requestIdleCallback(callback, { timeout }) : setTimeout(callback, 200);
const cancelIdle = handle => (hasIdle ? cancelIdleCallback(handle) : clearTimeout(handle));

export function ProjectSummary({
  id,
  visible: sectionVisible,
  sectionRef,
  index,
  title,
  description,
  stack,
  badge,
  category,
  model,
  buttonText,
  buttonLink,
  demoId,
  onTryDemo,
  alternate,
  ...rest
}) {
  const [focused, setFocused] = useState(false);
  const [modelLoaded, setModelLoaded] = useState(false);
  // The 3D scene mounts a viewport ahead (hidden until the section shows), in idle
  // time: creating its WebGL context and compiling its shaders then happens between
  // frames, not on the frame the section scrolls in
  const [sceneMounted, setSceneMounted] = useState(false);
  const modelRef = useRef();
  const { theme } = useTheme();
  const { width, height } = useWindowSize();
  const isHydrated = useHydrated();
  const titleId = `${id}-title`;
  const isMobile = width <= media.tablet;
  const indexText = index < 10 ? `0${index}` : index;
  const phoneSizes = `(max-width: ${media.tablet}px) 30vw, 20vw`;
  // The laptop's still is also what the dive zooms to fill the window, so pick the
  // candidate for the full window width, not the resting screen's (40vw picked the
  // 1280 px still at 1440 @2x, then the dive stretched it to 2880 px)
  // On a phone, though, 100vw at 3x picked the 2560 px still for a 1320 px window: four
  // times the pixels to fetch and decode, and the laptop sat black while they came in.
  // 90vw keeps it on the 1280 px still there, near the window's own width.
  const laptopSizes = `(max-width: ${media.mobile}px) 90vw, 100vw`;
  const aheadViewport = useInViewport(sectionRef, true, aheadViewportOptions);
  const nearViewport = useInViewport(sectionRef, true, nearViewportOptions);
  const nearRef = useRef(false);
  nearRef.current = nearViewport;
  const sceneBoxRef = useRef();
  // Height too: a short window hides the side nav
  useNavClearance(sceneBoxRef, alternate && !isMobile ? model.type : null, `${width}x${height}`);

  useEffect(() => {
    if (!aheadViewport || !isHydrated) return;
    let idleHandle;
    let mountTimer;
    // Built once the page has been still for 200 ms, or at once when near
    const mountScene = () => {
      const wait = nearRef.current ? 0 : 200 - (performance.now() - lastScrollAt);
      if (wait > 0) mountTimer = setTimeout(mountScene, wait);
      else idleHandle = onIdle(() => setSceneMounted(true), 1000);
    };
    const preloadScene = () => {
      importModel().then(mountScene, () => {});
      for (const { url, texture } of getSceneProps().models) {
        // Same URLs the Model loads later: they come from the HTTP and image caches
        fetch(url, { priority: 'low' }).catch(() => {});
        loadImageFromSrcSet({ src: texture.placeholder }).catch(() => {});
        // The sharp still waits for the visitor to engage: a reader of the intro should not
        // pull ~1 MB of demo stills they may never scroll to
        whenEngaged().then(() => loadImageFromSrcSet(texture).catch(() => {}));
      }
    };
    if (window.scrollY > 0) {
      preloadScene();
      return () => {
        clearTimeout(mountTimer);
        cancelIdle(idleHandle);
      };
    }
    // Not on first load: the first section sits within a viewport of the fold, and
    // fetching its 3D code before the visitor moves would slow the intro. It starts on
    // the first scroll, or once the intro has played and the page is idle, whichever
    // comes first. Waiting for a scroll alone left a visitor who scrolled fast, or took
    // the Projects link, looking at an empty stage for ~1.4 s while it all loaded.
    let warmHandle;
    let warmed;
    const warm = () => {
      if (warmed) return;
      warmed = true;
      // When the first load ended and the warm-up began: e2e/perf.spec.js checks the
      // first load alone fetched no media or 3D code
      window.__sceneWarmAt ??= performance.now();
      preloadScene();
    };
    const warmTimer = setTimeout(() => {
      warmHandle = onIdle(warm, introIdleTimeout);
    }, introSettledDelay);
    window.addEventListener('scroll', warm, { once: true, passive: true });
    return () => {
      window.removeEventListener('scroll', warm);
      clearTimeout(warmTimer);
      cancelIdle(warmHandle);
      cancelIdle(idleHandle);
      clearTimeout(mountTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aheadViewport, isHydrated]);

  function handleModelLoad() {
    setModelLoaded(true);
    // The demo's code, in idle time once its devices are up: a phone has no hover to
    // start it early, so a tap waited on the download before the dive could begin
    if (demoId) onIdle(() => preloadDemo(demoId), 3000);
  }

  // The device and "Try it live" open the same demo; modelRef is the Model's dive handle
  function openDemo(event) {
    // The second click of a double-click lands on the dive canvas inside the same button:
    // it would reverse the opening at once. A separate later click still closes it.
    if (event.detail > 1) return;
    onTryDemo?.(demoId, event.currentTarget, modelRef);
  }

  // The pointer is on it: fetch the demo's code
  function preloadCode() {
    preloadDemo(demoId);
  }

  // A press or focus readies the dive, leaving or blur stands it down (dive-intent.js)
  function intent(event) {
    if (event.type === 'focus' || event.type === 'pointerdown') preloadDemo(demoId);
    importModel().then(module => module.diveIntent(modelRef.current, event), () => {});
  }

  // A soft pool of light under the devices: they stand on something without a word
  // competing with them
  function renderFloor(device, visible) {
    return (
      <div
        aria-hidden
        className={styles.floor}
        data-visible={visible && modelLoaded}
        data-light={theme === 'light'}
        data-device={device}
      />
    );
  }

  function renderDetails(visible) {
    return (
      <div className={styles.details}>
        <div aria-hidden className={styles.index}>
          <Divider
            notchWidth="64px"
            notchHeight="8px"
            collapsed={!visible}
            collapseDelay={1000}
          />
          <span className={styles.indexNumber} data-visible={visible}>
            {indexText}
          </span>
        </div>
        <Heading
          level={3}
          as="h2"
          className={styles.title}
          data-visible={visible}
          id={titleId}
          style={{ '--chars': title.length }}
        >
          {title}
        </Heading>
        {badge && (
          <span className={styles.badge} data-visible={visible}>
            {badge}
          </span>
        )}
        <Text className={styles.description} data-visible={visible} as="p">
          {description}
        </Text>
        {stack?.length > 0 && (
          <ul className={styles.stack} data-visible={visible} aria-label="Built with">
            {stack.map(item => (
              <li key={item} className={styles.stackItem}>
                {item}
              </li>
            ))}
          </ul>
        )}
        <div className={styles.button} data-visible={visible}>
          {/* The live demo is the point of each project: it leads, the code follows */}
          {demoId && (
            <Button
              icon="play"
              onClick={openDemo}
              onPointerEnter={preloadCode}
              onFocus={intent}
              onPointerDown={intent}
              onPointerLeave={intent}
              onPointerCancel={intent}
              onBlur={intent}
            >
              Try it live
            </Button>
          )}
          {buttonLink && (
            <Button
              secondary={!!demoId}
              iconHoverShift
              href={buttonLink}
              iconEnd="arrow-right"
            >
              {buttonText}
            </Button>
          )}
        </div>
      </div>
    );
  }

  function getSceneProps() {
    if (model.type === 'laptop-phone') {
      const [laptopVideo, phoneVideo] = model.videos ?? [];
      return {
        cameraPosition: { x: 0, y: 0, z: 9.8 },
        showDelay: 400,
        models: [
          {
            ...deviceModels.laptop,
            position: { x: -1.05, y: 0, z: 0 },
            texture: { ...model.textures[0], sizes: laptopSizes },
            video: laptopVideo,
          },
          {
            ...deviceModels.phone,
            position: { x: 1.6, y: 0.1, z: 0.9 },
            scale: 0.46,
            texture: { ...model.textures[1], sizes: phoneSizes },
            video: phoneVideo,
          },
        ],
      };
    }

    if (model.type === 'phone') {
      return {
        cameraPosition: { x: 0, y: 0, z: 11.5 },
        showDelay: 200,
        models: [
          {
            ...deviceModels.phone,
            position: { x: -1.3, y: 0.3, z: 0 },
            texture: { ...model.textures[0], sizes: phoneSizes },
            video: model.video,
          },
          {
            ...deviceModels.phone,
            position: { x: 1.3, y: 0.3, z: 0 },
            texture: { ...model.textures[1], sizes: phoneSizes },
          },
        ],
      };
    }

    return {
      cameraPosition: { x: 0, y: 0, z: 8.6 },
      showDelay: 400,
      models: [
        {
          ...deviceModels.laptop,
          texture: { ...model.textures[0], sizes: laptopSizes },
          video: model.video,
        },
      ],
    };
  }

  // The project's topic in one word, set large behind the device: the top of the screen
  // overlaps its foot. It decodes in once the section is in view.
  function renderCategory(visible) {
    return (
      <span
        aria-hidden
        className={styles.category}
        data-visible={visible}
        data-device={model.type}
      >
        {/* The finished word, invisible, sizes the box; the decode is drawn from its left
            edge and adds no width, so the box is centred where the word ends up from the
            first frame, and each letter lands where it stays */}
        <span className={styles.categoryWord}>
          <span className={styles.categorySizer}>{category}</span>
          <DecoderText
            className={styles.categoryDecoder}
            text={category}
            start={visible}
            delay={200}
          />
        </span>
      </span>
    );
  }

  // Shown only where WebGL can't start at all (remote browser isolation, some locked-down
  // work machines): the screen stills the 3D devices would wear, in simple frames, so the
  // project is still visible. Everywhere else the 3D scene renders as before.
  function renderStills(models, visible) {
    return (
      <div className={styles.stills} data-device={model.type} data-visible={visible}>
        {models.map(({ texture, width, height }, i) => {
          const isPhone = width < height;
          // The phone scene shows the same still twice: one handset is enough here
          if (model.type === 'phone' && i > 0) return null;
          return (
            <img
              key={i}
              className={styles.still}
              data-phone={isPhone}
              src={texture.srcSet.split(' ')[0]}
              srcSet={texture.srcSet}
              sizes={texture.sizes}
              width={width}
              height={height}
              alt={i === 0 ? model.alt : ''}
              loading="lazy"
              decoding="async"
            />
          );
        })}
      </div>
    );
  }

  function renderScene(visible) {
    const { cameraPosition, showDelay, models } = getSceneProps();
    return (
      <>
        <div className={styles.model} data-device={model.type} ref={sceneBoxRef}>
          {renderFloor(model.type, visible)}
          {category && renderCategory(visible)}
          {!modelLoaded && (
            <Loader center className={styles.loader} data-visible={visible} />
          )}
          {isHydrated && (visible || sceneMounted) && (
            <SceneBoundary
              onError={handleModelLoad}
              fallback={
                // Without WebGL: the recorded reveal of these same devices, or failing
                // that, their screen stills in plain frames
                hasRecordedDevice(id) ? (
                  <RecordedDevice id={id} visible={visible} alt={model.alt} />
                ) : (
                  renderStills(models, visible)
                )
              }
            >
              <Suspense>
                <Model
                  alt={model.alt}
                  cameraPosition={cameraPosition}
                  showDelay={showDelay}
                  onLoad={handleModelLoad}
                  show={visible}
                  models={models}
                  ref={modelRef}
                  diveTarget={model.type === 'laptop-phone' ? 'all' : 'screen'}
                />
              </Suspense>
            </SceneBoundary>
          )}
        </div>
      </>
    );
  }

  function renderPreview(visible) {
    if (!demoId) {
      return <div className={styles.preview}>{renderScene(visible)}</div>;
    }

    return (
      <div className={styles.preview}>
        <button
          type="button"
          className={styles.deviceButton}
          data-device-button={demoId}
          aria-label={`Open the ${title} demo, full screen`}
          onClick={openDemo}
          onPointerEnter={preloadCode}
          onFocus={intent}
          onPointerDown={intent}
          onPointerLeave={intent}
          onPointerCancel={intent}
          onBlur={intent}
        >
          {renderScene(visible)}
        </button>
      </div>
    );
  }

  return (
    <Section
      className={styles.summary}
      data-alternate={alternate}
      data-first={index === 1}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      as="section"
      aria-labelledby={titleId}
      ref={sectionRef}
      id={id}
      tabIndex={-1}
      {...rest}
    >
      <div className={styles.content}>
        <Transition in={sectionVisible || focused}>
          {({ visible }) => (
            <>
              {!alternate && !isMobile && (
                <>
                  {renderDetails(visible)}
                  {renderPreview(visible)}
                </>
              )}
              {(alternate || isMobile) && (
                <>
                  {renderPreview(visible)}
                  {renderDetails(visible)}
                </>
              )}
            </>
          )}
        </Transition>
      </div>
    </Section>
  );
}

// A device left of its text is narrowed until it clears the side nav (nav-clearance.js).
// Measured with no fit applied, on mount and whenever the window size changes. Sizes are
// set as a share of the column, like the CSS's own 180%, so the box never widens its grid
// column. It moves with `left` (the box is already position: relative), never a transform
// or translate: those would become the containing block of the dive's fixed canvas.
// Never while a demo is open or opening (the dive measured this box): it fits once the
// demo has closed instead.
function useNavClearance(boxRef, device, windowSize) {
  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const props = ['--width', 'width', 'max-width', 'left'];
    const reset = () => props.forEach(prop => box.style.removeProperty(prop));
    const takeoverOpen = () => {
      const takeover = document.querySelector('[role="dialog"][data-phase]');
      return !!takeover && takeover.dataset.phase !== 'closed';
    };

    const fit = () => {
      reset();
      if (!device) return;
      const nav = document.querySelector('header nav');
      const navRect = nav?.getBoundingClientRect();
      const navRight = navRect && navRect.width > 0 ? navRect.right : 0;
      const rect = box.getBoundingClientRect();
      const result = fitToNav({ box: rect, navRight, device });
      const column = box.parentElement?.clientWidth;
      if (!result || !column) return;
      const left = parseFloat(getComputedStyle(box).left) || 0;
      const share = `${(result.width / column) * 100}%`;
      // min-width alone cannot go below the column width (it is a stretched grid item)
      box.style.setProperty('--width', share);
      box.style.setProperty('width', share);
      box.style.setProperty('max-width', share);
      // The box is centred in its column, so narrowing it already moved it part of the way
      const moved = box.getBoundingClientRect().left - rect.left;
      box.style.setProperty('left', `${left + result.shift - moved}px`);
    };

    if (!takeoverOpen()) {
      fit();
      return;
    }
    // Leave the box as it is under the open demo; fit once the demo is gone
    const observer = new MutationObserver(() => {
      if (takeoverOpen()) return;
      observer.disconnect();
      fit();
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['data-phase'],
    });
    return () => observer.disconnect();
  }, [boxRef, device, windowSize]);

  // Leaving the page (or the row) takes the fit with it
  useEffect(() => {
    const box = boxRef.current;
    return () =>
      ['--width', 'width', 'max-width', 'left'].forEach(prop =>
        box?.style.removeProperty(prop)
      );
  }, [boxRef]);
}
