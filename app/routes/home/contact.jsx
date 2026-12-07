import { DecoderText } from '~/components/decoder-text';
import { Divider } from '~/components/divider';
import { Heading } from '~/components/heading';
import { Button } from '~/components/button';
import { Section } from '~/components/section';
import { Transition } from '~/components/transition';
import { useState } from 'react';
import { resumeUrl } from '~/content';
import config from '~/config.json';
import styles from './contact.module.css';

export const Contact = ({ id, visible, sectionRef }) => {
  const [focused, setFocused] = useState(false);
  const titleId = `${id}-title`;

  return (
    <Section
      className={styles.contact}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      as="section"
      id={id}
      ref={sectionRef}
      aria-labelledby={titleId}
      tabIndex={-1}
    >
      <Transition in={visible || focused} timeout={0}>
        {({ visible, nodeRef }) => (
          <div className={styles.content} ref={nodeRef}>
            <Divider
              className={styles.divider}
              notchWidth="64px"
              notchHeight="8px"
              collapsed={!visible}
              collapseDelay={1000}
            />
            <Heading className={styles.title} data-visible={visible} level={2} id={titleId}>
              <DecoderText text="Let's build something." start={visible} delay={150} />
            </Heading>
            <div className={styles.buttons} data-visible={visible}>
              <Button href={`mailto:${config.email}`} icon="email">
                Email
              </Button>
              <Button
                secondary
                href={`https://www.linkedin.com/in/${config.linkedin}`}
                icon="linkedin"
              >
                LinkedIn
              </Button>
              <Button secondary href={`https://github.com/${config.github}`} icon="github">
                GitHub
              </Button>
              <Button secondary href={resumeUrl} target="_blank" icon="arrow-right">
                Résumé
              </Button>
            </div>
          </div>
        )}
      </Transition>
    </Section>
  );
};
