import { DemoSheet } from '~/components/demo-sheet';
import { Footer } from '~/components/footer';
import { projects } from '~/content';
import { baseMeta } from '~/utils/meta';
import { About } from './about';
import { Contact } from './contact';
import { Experience } from './experience';
import { Intro } from './intro';
import { ProjectSummary } from './project-summary';
import { createRef, useEffect, useMemo, useRef, useState } from 'react';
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

// Prefetch draco decoader wasm
export const links = () => {
  return [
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
    title: 'Developer',
    description: `${config.name} — AI agent engineer and Shopify developer. Try every project live.`,
  });
};

export const Home = () => {
  const [visibleSections, setVisibleSections] = useState([]);
  const [scrollIndicatorHidden, setScrollIndicatorHidden] = useState(false);
  const intro = useRef();
  const projectRefs = useMemo(() => projects.map(() => createRef()), []);
  const experience = useRef();
  const about = useRef();
  const contact = useRef();
  const [demoId, setDemoId] = useState(null);
  const demoTrigger = useRef(null);

  // The third argument is the device's Model handle; the dive (Task 4) will use it
  function openDemo(id, trigger) {
    demoTrigger.current = trigger;
    setDemoId(id);
  }

  function closeDemo() {
    setDemoId(null);
    demoTrigger.current?.focus();
  }

  useEffect(() => {
    const sections = [intro, ...projectRefs, experience, about, contact];

    const sectionObserver = new IntersectionObserver(
      (entries, observer) => {
        entries.forEach(entry => {
          if (entry.isIntersecting) {
            const section = entry.target;
            observer.unobserve(section);
            if (visibleSections.includes(section)) return;
            setVisibleSections(prevSections => [...prevSections, section]);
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
  }, [visibleSections, projectRefs]);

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
            category={project.category}
            badge={project.badge}
            buttonText={link?.label}
            buttonLink={link?.href}
            demoId={project.id}
            onTryDemo={openDemo}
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
      <DemoSheet demoId={demoId} onClose={closeDemo} />
    </div>
  );
};
