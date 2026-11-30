import { PdpViewer } from './pdp-viewer';

// Five product pages from the live store, running in the frames (see scripts/snapshot-casa.mjs)
export default function CasaDemo({ active = true }) {
  return <PdpViewer active={active} />;
}
