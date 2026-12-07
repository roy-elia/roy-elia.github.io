import { cssProps } from '~/utils/style';
import { Button } from '~/components/button';
import { DecoderText } from '~/components/decoder-text';
import { Divider } from '~/components/divider';
import { Heading } from '~/components/heading';
import { Section } from '~/components/section';
import { Text } from '~/components/text';
import { Transition } from '~/components/transition';
import { useState } from 'react';
import { experience, resumeUrl } from '~/content';
import styles from './experience.module.css';

export const Experience = ({ id, visible, sectionRef }) => {
  const [focused, setFocused] = useState(false);
  const titleId = `${id}-title`;

  return (
    <Section
      className={styles.experience}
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
            <div className={styles.tag} aria-hidden>
              <Divider
                notchWidth="64px"
                notchHeight="8px"
                collapsed={!visible}
                collapseDelay={1000}
              />
              <div className={styles.tagText} data-visible={visible}>
                Experience
              </div>
            </div>
            <Heading className={styles.title} data-visible={visible} level={3} id={titleId}>
              <DecoderText text="Where I've worked" start={visible} delay={200} />
            </Heading>
            <ul className={styles.list}>
              {experience.map((job, index) => (
                <li
                  className={styles.row}
                  data-visible={visible}
                  key={job.org}
                  style={cssProps({ delay: 400 + index * 120 })}
                >
                  <div className={styles.meta}>
                    <Heading level={4} as="h4" className={styles.org}>
                      {job.org}
                    </Heading>
                    <Text size="m" secondary>
                      {job.title}
                    </Text>
                    <Text size="s" secondary className={styles.dates}>
                      {job.dates}
                    </Text>
                  </div>
                  <ul className={styles.bullets}>
                    {job.bullets.map(bullet => (
                      <li key={bullet}>
                        <Text size="m" as="span">
                          {bullet}
                        </Text>
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
            <div className={styles.resume} data-visible={visible}>
              <Button secondary href={resumeUrl} target="_blank" icon="arrow-right">
                View full résumé
              </Button>
            </div>
          </div>
        )}
      </Transition>
    </Section>
  );
};
