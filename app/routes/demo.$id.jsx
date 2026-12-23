import { Suspense, useEffect, useRef } from 'react';
import { Link, useParams, useRouteError } from 'react-router';
import { nextProject } from '~/components/demo-takeover/next-project';
import { Loader } from '~/components/loader';
import { projects } from '~/content';
import { demos } from '~/demos';
import { casaPages } from '~/media';
import { Error } from '~/layouts/error';
import { baseMeta } from '~/utils/meta';
import styles from '~/demos/demo-page.module.css';
import linkStyles from './demo-links.module.css';

// The Casa devices are drawn only after hydration, so their first picture is asked for
// here: the phone's on phones, the laptop's elsewhere (the viewer's PHONE_QUERY)
const casaPreloads = [
  [casaPages[0].mobile.fold, '(max-width: 600px)'],
  [casaPages[0].desktop.fold, 'not all and (max-width: 600px)'],
].map(([href, media]) => ({
  tagName: 'link',
  rel: 'preload',
  as: 'image',
  href,
  media,
  fetchpriority: 'high',
}));

export const meta = ({ params }) => {
  const project = projects.find(item => item.id === params.id);
  return [
    ...baseMeta({
      title: project ? `${project.title} demo` : '404',
      description: project?.description,
      path: project ? `/demo/${project.id}/` : '',
    }),
    ...(params.id === 'casa' ? casaPreloads : []),
    // Standalone demos are for sharing, not search: the home page is the entry
    { name: 'robots', content: 'noindex' },
  ];
};

export default function Demo() {
  const { id } = useParams();
  const project = projects.find(item => item.id === id);
  const Component = project && demos[id];

  const pageRef = useRef();

  // The stage a demo may fill, as in the takeover (--stage-w, --stage-h in px): the page
  // less the links where those sit in the flow above the demo (phones)
  useEffect(() => {
    const page = pageRef.current;
    if (!page || typeof ResizeObserver === 'undefined') return;
    const set = () => {
      const links = page.querySelector('[data-demo-links]');
      const inFlow = links && getComputedStyle(links).position !== 'fixed';
      const used = inFlow
        ? links.offsetHeight + parseFloat(getComputedStyle(links).marginTop || '0')
        : 0;
      page.style.setProperty('--stage-w', `${page.clientWidth}px`);
      page.style.setProperty('--stage-h', `${Math.max(0, page.clientHeight - used)}px`);
    };
    set();
    const observer = new ResizeObserver(set);
    observer.observe(page);
    return () => observer.disconnect();
  }, []);

  if (!Component) {
    throw new Response(null, { status: 404, statusText: 'Not found' });
  }

  const next = nextProject(id);

  return (
    <div
      ref={pageRef}
      style={{
        height: '100vh',
        minHeight: 560,
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <div className={linkStyles.links} data-demo-links>
        <Link to="/" className={styles.home} data-demo-home>
          Roy Elia
        </Link>
        <Link to={`/demo/${next.id}/`} className={styles.home}>
          Next: {next.title}
        </Link>
      </div>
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
