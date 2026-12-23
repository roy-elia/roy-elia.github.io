import { DemoTakeover, TAKEOVER_SCENE } from '~/components/demo-takeover';
import { deviceModels } from '~/components/model/device-models';
import { setActiveScene } from '~/components/model/render-gate';
import { Footer } from '~/components/footer';
import { projects } from '~/content';
import { baseMeta } from '~/utils/meta';
import { About } from './about';
import { Contact } from './contact';
import { Experience } from './experience';
import { Intro } from './intro';
import { ProjectSummary } from './project-summary';
import { createRef, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import config from '~/config.json';
import { loops } from '~/media';
import styles from './home.module.css';

// Live-demo screenshots written by scripts/capture-textures.mjs
const demoImages = import.meta.glob('../../assets/demo-*.jpg', {
  eager: true,
  import: 'default',
});

function getTexture(id, width) {
  const image = demoImages[`../../assets/demo-${id}.jpg`];
  const large = demoImages[`../../assets/demo-${id}-large.jpg`];
  const placeholder = demoImages[`../../assets/demo-${id}-placeholder.jpg`];
  const srcSet = large ? `${image} ${width}w, ${large} ${width * 2}w` : `${image} ${width}w`;
  return { srcSet, placeholder };
}

// Screen recording for a device; `screen` names the video element (data-screen)
function getVideo(key, screen = key) {
  const clip = loops[key];
  return clip && { ...clip, id: screen };
}

function getModel(project) {
  const alt = `${project.title} preview`;
  if (project.device === 'laptop-phone') {
    return {
      type: 'laptop-phone',
      alt,
      textures: [getTexture(`${project.id}-laptop`, 1280), getTexture(project.id, 375)],
      videos: [getVideo(`${project.id}-laptop`), getVideo(`${project.id}-phone`)],
    };
  }
  const video = getVideo(project.id);
  if (project.device === 'phone') {
    // The phone scene has two handsets, both showing the demo; only the front one plays the video
    const texture = getTexture(project.id, 375);
    return { type: 'phone', alt, textures: [texture, texture], video };
  }
  return { type: 'laptop', alt, textures: [getTexture(project.id, 1280)], video };
}

// Prefetch the draco decoder and the device models at idle: each device otherwise
// starts downloading only once its section scrolls into view
export const links = () => {
  return [
    ...Object.values(deviceModels).map(({ url }) => ({
      rel: 'prefetch',
      href: url,
      as: 'fetch',
      crossOrigin: 'anonymous',
    })),
    {
      rel: 'prefetch',
      href: '/draco/draco_wasm_wrapper.js',
      as: 'script',
      type: 'text/javascript',
      importance: 'low',
    },
    {
      rel: 'prefetch',
      href: '/draco/draco_decoder.wasm',
      as: 'fetch',
      type: 'application/wasm',
      importance: 'low',
    },
  ];
};

export const meta = () => {
  return baseMeta({
    description: `${config.name}, AI agent engineer and Shopify developer. Try every project live.`,
  });
};

export const Home = () => {
  const [visibleSections, setVisibleSections] = useState([]);
  const [scrollIndicatorHidden, setScrollIndicatorHidden] = useState(false);
  const intro = useRef();
  const projectRefs = useMemo(() => projects.map(() => createRef()), []);
  // Each project's Model: the takeover's dive handle
  const modelRefs = useMemo(() => projects.map(() => createRef()), []);
  const experience = useRef();
  const about = useRef();
  const contact = useRef();
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  // The open demo lives in the URL (/?demo=<id>), so Back closes it through the router
  const requested = searchParams.get('demo');
  const demoId = projects.some(project => project.id === requested) ? requested : null;
  // What was clicked to open it, so the demo can grow out of that device
  const opener = useRef({ id: null, trigger: null, modelRef: null });
  const lastDemoId = useRef(demoId);
  // The history entry a close has already left, so a second close never goes back twice.
  // Cleared once the demo is gone: Forward can bring the same entry (and key) back.
  const closedKey = useRef(null);
  if (lastDemoId.current && !demoId) {
    opener.current = { id: null, trigger: null, modelRef: null };
    closedKey.current = null;
  }
  lastDemoId.current = demoId;
  const fromClick = !!demoId && opener.current.id === demoId;

  function openDemo(id, trigger, modelRef) {
    // A second click on the device mid-dive (it sits inside the button) closes it again
    if (demoId) {
      if (demoId === id) closeDemo();
      return;
    }
    // Already on its way into the URL
    if (opener.current.id) return;
    opener.current = { id, trigger, modelRef };
    // Pause every scene now, not after the navigation: the click gets the main thread
    setActiveScene(TAKEOVER_SCENE);
    setSearchParams(
      { demo: id },
      { state: { takeover: true }, preventScrollReset: true }
    );
  }

  // From one open demo straight to another. It takes over the history entry, so Back still
  // leaves in one step, and it closes into its own device, as if opened from there.
  function showDemo(id) {
    const index = projects.findIndex(project => project.id === id);
    opener.current = { id, trigger: null, modelRef: modelRefs[index] };
    setSearchParams(
      { demo: id },
      { replace: true, state: location.state, preventScrollReset: true }
    );
  }

  function closeDemo() {
    if (closedKey.current === location.key) return;
    closedKey.current = location.key;
    if (location.state?.takeover) {
      navigate(-1);
    } else {
      setSearchParams({}, { replace: true, preventScrollReset: true });
    }
  }

  // Built once: every section is unobserved after its first sighting
  useEffect(() => {
    const sections = [intro, ...projectRefs, experience, about, contact];

    const sectionObserver = new IntersectionObserver(
      (entries, observer) => {
        entries.forEach(entry => {
          if (entry.isIntersecting) {
            const section = entry.target;
            observer.unobserve(section);
            setVisibleSections(prevSections =>
              prevSections.includes(section) ? prevSections : [...prevSections, section]
            );
          }
        });
      },
      { rootMargin: '0px 0px -10% 0px', threshold: 0.1 }
    );

    const indicatorObserver = new IntersectionObserver(
      ([entry]) => {
        setScrollIndicatorHidden(!entry.isIntersecting);
      },
      { rootMargin: '-100% 0px 0px 0px' }
    );

    sections.forEach(section => {
      sectionObserver.observe(section.current);
    });

    indicatorObserver.observe(intro.current);

    return () => {
      sectionObserver.disconnect();
      indicatorObserver.disconnect();
    };
  }, [projectRefs]);

  return (
    <div className={styles.home}>
      <Intro
        id="intro"
        sectionRef={intro}
        scrollIndicatorHidden={scrollIndicatorHidden}
      />
      {projects.map((project, index) => {
        const link = project.links[0];
        return (
          <ProjectSummary
            key={project.id}
            id={`project-${index + 1}`}
            alternate={index % 2 === 1}
            sectionRef={projectRefs[index]}
            visible={visibleSections.includes(projectRefs[index].current)}
            index={index + 1}
            title={project.title}
            description={project.description}
            stack={project.stack}
            badge={project.badge}
            category={project.category}
            buttonText={link?.label}
            buttonLink={link?.href}
            demoId={project.id}
            onTryDemo={openDemo}
            modelRef={modelRefs[index]}
            model={getModel(project)}
          />
        );
      })}
      <Experience
        sectionRef={experience}
        visible={visibleSections.includes(experience.current)}
        id="experience"
      />
      <About
        sectionRef={about}
        visible={visibleSections.includes(about.current)}
        id="about"
      />
      <Contact
        sectionRef={contact}
        visible={visibleSections.includes(contact.current)}
        id="contact"
      />
      <Footer />
      <DemoTakeover
        demoId={demoId}
        trigger={fromClick ? opener.current.trigger : null}
        modelRef={fromClick ? opener.current.modelRef : null}
        onNext={showDemo}
        onClose={closeDemo}
      />
    </div>
  );
};
