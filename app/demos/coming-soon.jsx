import { Heading } from '~/components/heading';
import { Text } from '~/components/text';
import styles from './coming-soon.module.css';

export default function ComingSoon({ project }) {
  return (
    <div className={styles.poster}>
      <Text className={styles.kicker} size="s" as="p">
        {project?.title}
      </Text>
      <Heading level={2} as="h2" className={styles.title}>
        Live demo coming soon
      </Heading>
      <Text className={styles.body} as="p">
        This one is still being built. The project links are on the page in the
        meantime.
      </Text>
    </div>
  );
}
