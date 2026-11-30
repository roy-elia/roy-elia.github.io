import { DecoderText } from '~/components/decoder-text';
import { Divider } from '~/components/divider';
import { Heading } from '~/components/heading';
import { Image } from '~/components/image';
import royImgLarge from '~/assets/roy-large.jpg';
import royImgPlaceholder from '~/assets/roy-placeholder.jpg';
import royImg from '~/assets/roy.jpg';
import { media } from '~/utils/style';
import { Section } from '~/components/section';
import { Text } from '~/components/text';
import { Transition } from '~/components/transition';
import { Fragment, useState } from 'react';
import { about } from '~/content';
import styles from './about.module.css';

export const About = ({ id, visible, sectionRef }) => {
  const [focused, setFocused] = useState(false);
  const titleId = `${id}-title`;

  return (
    <Section
      className={styles.about}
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
            <div className={styles.column}>
              <div className={styles.tag} aria-hidden>
                <Divider
                  notchWidth="64px"
                  notchHeight="8px"
                  collapsed={!visible}
                  collapseDelay={1000}
                />
                <div className={styles.tagText} data-visible={visible}>
                  About me
                </div>
              </div>
              <Heading
                className={styles.title}
                data-visible={visible}
                level={3}
                id={titleId}
              >
                <DecoderText text="Hi there" start={visible} delay={500} />
              </Heading>
              <Fragment>
                {about.paragraphs.map(paragraph => (
                  <Text
                    className={styles.description}
                    data-visible={visible}
                    size="l"
                    as="p"
                    key={paragraph}
                  >
                    {paragraph}
                  </Text>
                ))}
              </Fragment>
            </div>
            <div className={styles.image}>
              <Image
                reveal
                delay={100}
                placeholder={royImgPlaceholder}
                srcSet={`${royImg} 480w, ${royImgLarge} 960w`}
                width={960}
                height={1280}
                sizes={`(max-width: ${media.mobile}px) 100vw, 480px`}
                alt="Roy Elia smiling, in a navy blazer"
              />
            </div>
          </div>
        )}
      </Transition>
    </Section>
  );
};
