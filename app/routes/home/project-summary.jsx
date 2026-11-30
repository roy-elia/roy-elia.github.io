import { Button } from '~/components/button';
import { Divider } from '~/components/divider';
import { Heading } from '~/components/heading';
import { deviceModels } from '~/components/model/device-models';
import { preloadDemo } from '~/demos';
import { Section } from '~/components/section';
import { Text } from '~/components/text';
import { useTheme } from '~/components/theme-provider';
import { Transition } from '~/components/transition';
import { Loader } from '~/components/loader';
import { useWindowSize } from '~/hooks';
import { Suspense, lazy, useId, useRef, useState } from 'react';
import { cssProps, media } from '~/utils/style';
import { useHydrated } from '~/hooks/useHydrated';
import styles from './project-summary.module.css';

const Model = lazy(() =>
  import('~/components/model').then(module => ({ default: module.Model }))
);

export function ProjectSummary({
  id,
  visible: sectionVisible,
  sectionRef,
  index,
  title,
  description,
  stack,
  category,
  badge,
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
  const modelRef = useRef();
  const { theme } = useTheme();
  const { width } = useWindowSize();
  const isHydrated = useHydrated();
  const titleId = `${id}-title`;
  const isMobile = width <= media.tablet;
  const svgOpacity = theme === 'light' ? 0.7 : 1;
  const gradientId = `category-${useId().replace(/:/g, '')}`;
  const indexText = index < 10 ? `0${index}` : index;
  const phoneSizes = `(max-width: ${media.tablet}px) 30vw, 20vw`;
  const laptopSizes = `(max-width: ${media.tablet}px) 80vw, 40vw`;

  function handleModelLoad() {
    setModelLoaded(true);
  }

  // The device and "Try it live" open the same demo; modelRef is the Model's dive handle
  function openDemo(event) {
    // The second click of a double-click lands on the dive canvas inside the same button:
    // it would reverse the opening at once. A separate later click still closes it.
    if (event.detail > 1) return;
    onTryDemo?.(demoId, event.currentTarget, modelRef);
  }

  function preload() {
    preloadDemo(demoId);
  }

  function renderKatakana(device, visible) {
    return (
      <svg
        type="project"
        aria-hidden
        data-visible={visible && modelLoaded}
        data-light={theme === 'light'}
        style={cssProps({ opacity: svgOpacity })}
        className={styles.svg}
        data-device={device}
        viewBox="0 0 751 136"
      >
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" className={styles.svgStopTop} />
            <stop offset="100%" className={styles.svgStopBottom} />
          </linearGradient>
        </defs>
        {category && (
          <text
            x="375.5"
            y="112"
            textAnchor="middle"
            className={styles.svgText}
            fill={`url(#${gradientId})`}
            style={{
              fontSize: `${Math.min(120, Math.floor(751 / (category.length * 0.72)))}px`,
            }}
          >
            {category}
          </text>
        )}
      </svg>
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
          {buttonLink && (
            <Button iconHoverShift href={buttonLink} iconEnd="arrow-right">
              {buttonText}
            </Button>
          )}
          {demoId && (
            <Button
              secondary={!!buttonLink}
              onClick={openDemo}
              onPointerEnter={preload}
              onFocus={preload}
            >
              Try it live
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
        cameraPosition: { x: 0, y: 0, z: 9 },
        showDelay: 700,
        models: [
          {
            ...deviceModels.laptop,
            position: { x: -0.85, y: 0, z: 0 },
            texture: { ...model.textures[0], sizes: laptopSizes },
            video: laptopVideo,
          },
          {
            ...deviceModels.phone,
            position: { x: 1.6, y: -0.5, z: 0.9 },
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
        showDelay: 300,
        models: [
          {
            ...deviceModels.phone,
            position: { x: -0.6, y: 1.1, z: 0 },
            texture: { ...model.textures[0], sizes: phoneSizes },
            video: model.video,
          },
          {
            ...deviceModels.phone,
            position: { x: 0.6, y: -0.5, z: 0.3 },
            texture: { ...model.textures[1], sizes: phoneSizes },
          },
        ],
      };
    }

    return {
      cameraPosition: { x: 0, y: 0, z: 8 },
      showDelay: 700,
      models: [
        {
          ...deviceModels.laptop,
          texture: { ...model.textures[0], sizes: laptopSizes },
          video: model.video,
        },
      ],
    };
  }

  function renderScene(visible) {
    const { cameraPosition, showDelay, models } = getSceneProps();
    return (
      <>
        {renderKatakana(model.type, visible)}
        <div className={styles.model} data-device={model.type}>
          {!modelLoaded && (
            <Loader center className={styles.loader} data-visible={visible} />
          )}
          {isHydrated && visible && (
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
          onPointerEnter={preload}
          onFocus={preload}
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
