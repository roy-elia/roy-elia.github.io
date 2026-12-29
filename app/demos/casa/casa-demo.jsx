import { useFilm } from '../film/demo-film';
import { PdpViewer } from './pdp-viewer';

// Five product pages from the live store, running in the frames (see scripts/snapshot-casa.mjs)
export default function CasaDemo({ active }) {
  const film = useFilm('casa', active);
  return <PdpViewer active={film.live} film={film} />;
}
