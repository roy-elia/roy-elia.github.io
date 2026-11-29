import { Suspense } from 'react';
import { Link, useParams, useRouteError } from '@remix-run/react';
import { Loader } from '~/components/loader';
import { projects } from '~/content';
import { demos } from '~/demos';
import { Error } from '~/layouts/error';
import { baseMeta } from '~/utils/meta';
import styles from '~/demos/demo-page.module.css';

export const meta = ({ params }) => {
  const project = projects.find(item => item.id === params.id);
  return [
    ...baseMeta({
      title: project ? `${project.title} demo` : '404',
      description: project?.description,
    }),
    // Standalone demos are for sharing, not search: the home page is the entry
    { name: 'robots', content: 'noindex' },
  ];
};

export default function Demo() {
  const { id } = useParams();
  const project = projects.find(item => item.id === id);
  const Component = project && demos[id];

  if (!Component) {
    throw new Response(null, { status: 404, statusText: 'Not found' });
  }

  return (
    <div
      style={{
        height: '100vh',
        minHeight: 560,
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <Link to="/" className={styles.home} data-demo-home>
        <span aria-hidden>← </span>Roy Elia
      </Link>
      <Suspense fallback={<Loader center />}>
        <Component project={project} />
      </Suspense>
    </div>
  );
}

export function ErrorBoundary() {
  const error = useRouteError();

  return <Error error={error} />;
}
