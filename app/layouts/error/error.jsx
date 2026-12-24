import { Link } from 'react-router';
import { Button } from '~/components/button';
import { DecoderText } from '~/components/decoder-text';
import { Heading } from '~/components/heading';
import { Text } from '~/components/text';
import { Transition } from '~/components/transition';
import { projects } from '~/content';
import styles from './error.module.css';

// An address that leads nowhere, or a page that broke: say which, and lead on to the demos
export function Error({ error }) {
  const missing = error?.status === 404;

  return (
    <section className={styles.page}>
      <Transition in>
        {({ visible }) => (
          <div className={styles.content} data-visible={visible}>
            <Heading className={styles.title} level={0} weight="bold" as="h1">
              <DecoderText text={String(error?.status ?? 'Error')} start={visible} delay={100} />
            </Heading>
            <Text as="p" size="l">
              {missing ? 'There’s no page at this address.' : 'This page didn’t load. Try reloading it.'}
            </Text>
            <ul className={styles.demos} aria-label="Demos">
              {projects.map(({ id, title }) => (
                <li key={id}>
                  <Link className={styles.demo} to={`/demo/${id}/`} reloadDocument={!missing}>
                    {title}
                  </Link>
                </li>
              ))}
            </ul>
            <Button className={styles.home} href="/">
              Back to the homepage
            </Button>
          </div>
        )}
      </Transition>
    </section>
  );
}
