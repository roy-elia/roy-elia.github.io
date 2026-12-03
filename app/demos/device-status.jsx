import styles from './device-status.module.css';

// The status bar a demo frame draws above its screen, matching the 3D models
// (scripts/build-device-models.mjs): iOS dark mode on the phone (clock left of the island,
// signal, Wi-Fi and battery right of it) and the macOS menu bar on the laptop. Decoration
// only: hidden from assistive tech and from the pointer. It sits in the frame's bezel, over
// the screen's top border, and sizes itself from the frame's --h.

function Signal() {
  return (
    <svg viewBox="0 0 17 11" className={styles.signal}>
      {[4.2, 6.4, 8.6, 10.8].map((h, i) => (
        <rect key={h} x={i * 4.6} y={11 - h} width="3" height={h} rx="0.9" />
      ))}
    </svg>
  );
}

function Wifi() {
  // Three bands round a point at the bottom centre, between 45 and 135 degrees
  const arc = (r0, r1) => {
    const p = (r, a) => [7.7 + r * Math.cos(a), 11 - r * Math.sin(a)].map(n => n.toFixed(2));
    const [a0, a1] = [Math.PI / 4, (3 * Math.PI) / 4];
    const [o0, o1, i1, i0] = [p(r1, a0), p(r1, a1), p(r0, a1), p(r0, a0)];
    return `M${o0} A${r1} ${r1} 0 0 0 ${o1} L${i1} A${r0} ${r0} 0 0 1 ${i0}Z`;
  };
  const dot = (() => {
    const p = a => [7.7 + 3.4 * Math.cos(a), 11 - 3.4 * Math.sin(a)].map(n => n.toFixed(2));
    return `M7.7 11 L${p(Math.PI / 4)} A3.4 3.4 0 0 0 ${p((3 * Math.PI) / 4)}Z`;
  })();
  return (
    <svg viewBox="0 0 15.4 11" className={styles.wifi}>
      <path d={dot} />
      <path d={arc(5.1, 7.5)} />
      <path d={arc(9.2, 11.6)} />
    </svg>
  );
}

function Battery() {
  return (
    <svg viewBox="0 0 27 11.5" className={styles.battery}>
      <rect
        className={styles.dim}
        x="0.5"
        y="0.5"
        width="23.5"
        height="10.5"
        rx="3.2"
        fill="none"
        stroke="currentColor"
      />
      <path className={styles.dim} d="M25 4h0.8a0.8 0.8 0 0 1 0.8 0.8v1.9a0.8 0.8 0 0 1-0.8 0.8H25Z" />
      <rect x="2" y="2" width="16.4" height="7.5" rx="1.8" />
    </svg>
  );
}

export function DeviceStatus({ kind }) {
  if (kind === 'phone') {
    return (
      <div className={styles.status} data-kind="phone" aria-hidden>
        <span className={styles.clock}>9:41</span>
        <span className={styles.icons}>
          <Signal />
          <Wifi />
          <Battery />
        </span>
      </div>
    );
  }

  return (
    <div className={styles.status} data-kind="laptop" aria-hidden>
      <span className={styles.menus}>
        <b>Finder</b>
        {['File', 'Edit', 'View', 'Go', 'Window', 'Help'].map(item => (
          <span key={item}>{item}</span>
        ))}
      </span>
      <span className={styles.icons}>
        <Wifi />
        <Battery />
        <span className={styles.clock}>Mon Dec 1&nbsp;&nbsp;9:41</span>
      </span>
    </div>
  );
}

// Safari's bottom bar on the phone, as on an iPhone while a page scrolls: the address in a
// pill, and the home indicator under it. The page stops square above it, as in iOS, instead
// of running into the screen's round corners. Decoration only, like the status bar; it
// sits over the screen's bottom border (--toolbar-h, set by the frame).
export function SafariBar({ host }) {
  return (
    <div className={styles.toolbar} aria-hidden>
      <span className={styles.address}>
        <svg viewBox="0 0 10 13" className={styles.lock}>
          <path d="M2.2 5.2V3.6a2.8 2.8 0 0 1 5.6 0v1.6h.4c.6 0 1 .4 1 1v5.3c0 .6-.4 1-1 1H1.8c-.6 0-1-.4-1-1V6.2c0-.6.4-1 1-1Zm1.3 0h3V3.6a1.5 1.5 0 0 0-3 0Z" />
        </svg>
        {host}
      </span>
      <span className={styles.homeIndicator} />
    </div>
  );
}
