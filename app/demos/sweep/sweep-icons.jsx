// Small vector stand-ins for the SF Symbols Sweep uses, drawn on a 20×20 grid.
const paths = {
  sparkles: (
    <>
      <path
        d="M9 2.5l1.4 4.1 4.1 1.4-4.1 1.4L9 13.5l-1.4-4.1-4.1-1.4 4.1-1.4z"
        fill="currentColor"
      />
      <path d="M15 12l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7z" fill="currentColor" />
    </>
  ),
  cleanup: (
    <>
      <circle cx="7" cy="7" r="2.6" />
      <circle cx="12.5" cy="11" r="3.2" />
      <circle cx="6" cy="13.5" r="1.6" />
      <path
        d="M15 3.5l.6 1.6 1.6.6-1.6.6-.6 1.6-.6-1.6-1.6-.6 1.6-.6z"
        fill="currentColor"
        stroke="none"
      />
    </>
  ),
  shield: (
    <path
      d="M10 2.5l6 2.2v4.6c0 3.9-2.6 6.6-6 8.2-3.4-1.6-6-4.3-6-8.2V4.7z"
      fill="currentColor"
      stroke="none"
    />
  ),
  shieldCheck: (
    <>
      <path
        d="M10 2.5l6 2.2v4.6c0 3.9-2.6 6.6-6 8.2-3.4-1.6-6-4.3-6-8.2V4.7z"
        fill="currentColor"
        stroke="none"
      />
      <path d="M7.2 10.1l2 2 3.8-4" stroke="#fff" strokeWidth="1.8" />
    </>
  ),
  bolt: <path d="M11.5 2L5 11h4.5L8.5 18 15 9h-4.5z" fill="currentColor" stroke="none" />,
  apps: (
    <>
      <rect x="3" y="3" width="6" height="6" rx="1.6" fill="currentColor" stroke="none" />
      <rect
        x="11"
        y="3"
        width="6"
        height="6"
        rx="1.6"
        fill="currentColor"
        stroke="none"
      />
      <rect
        x="3"
        y="11"
        width="6"
        height="6"
        rx="1.6"
        fill="currentColor"
        stroke="none"
      />
      <rect
        x="11"
        y="11"
        width="6"
        height="6"
        rx="1.6"
        fill="currentColor"
        stroke="none"
      />
    </>
  ),
  folder: (
    <path
      d="M2.5 5.5A1.5 1.5 0 014 4h3.6l1.6 1.8H16a1.5 1.5 0 011.5 1.5v7.2A1.5 1.5 0 0116 16H4a1.5 1.5 0 01-1.5-1.5z"
      fill="currentColor"
      stroke="none"
    />
  ),
  diskMap: (
    <>
      <circle cx="10" cy="5.3" r="2.6" fill="currentColor" stroke="none" />
      <circle cx="5.2" cy="9" r="2.6" fill="currentColor" stroke="none" />
      <circle cx="14.8" cy="9" r="2.6" fill="currentColor" stroke="none" />
      <circle cx="7" cy="14.5" r="2.6" fill="currentColor" stroke="none" />
      <circle cx="13" cy="14.5" r="2.6" fill="currentColor" stroke="none" />
    </>
  ),
  cloud: (
    <path
      d="M6 15.5a3.5 3.5 0 01-.4-7A4.7 4.7 0 0114.6 7a3.3 3.3 0 01-.1 8.5z"
      fill="currentColor"
      stroke="none"
    />
  ),
  layers: (
    <>
      <path d="M10 3l7 3.6-7 3.6-7-3.6z" fill="currentColor" stroke="none" />
      <path d="M3 10.2l7 3.6 7-3.6M3 13.6l7 3.6 7-3.6" />
    </>
  ),
  activity: <path d="M2.5 10.5h3l2-5 3 9 2-6 1.5 2h3.5" />,
  archive: (
    <>
      <rect
        x="2.5"
        y="3.5"
        width="15"
        height="4"
        rx="1"
        fill="currentColor"
        stroke="none"
      />
      <path
        d="M3.8 8.5h12.4v7A1.5 1.5 0 0114.7 17H5.3a1.5 1.5 0 01-1.5-1.5z"
        fill="currentColor"
        stroke="none"
      />
      <path d="M8 11h4" stroke="#fff" />
    </>
  ),
  paperclip: (
    <path d="M14.5 9.5l-5.2 5.2a3.2 3.2 0 01-4.5-4.5l6-6a2.2 2.2 0 013.1 3.1l-5.8 5.8a1.1 1.1 0 01-1.6-1.6l5-5" />
  ),
  trash: (
    <>
      <path d="M3.5 5.5h13M8 5.5V4h4v1.5" />
      <path d="M5 5.5l.8 11h8.4l.8-11" />
      <path d="M8.3 8.5v5.5M11.7 8.5v5.5" />
    </>
  ),
  cpu: (
    <>
      <rect x="5" y="5" width="10" height="10" rx="1.5" />
      <rect
        x="7.8"
        y="7.8"
        width="4.4"
        height="4.4"
        rx="0.6"
        fill="currentColor"
        stroke="none"
      />
      <path d="M8 2.5V5M12 2.5V5M8 15v2.5M12 15v2.5M2.5 8H5M2.5 12H5M15 8h2.5M15 12h2.5" />
    </>
  ),
  check: <path d="M4.5 10.5l3.5 3.5 7.5-8" strokeWidth="2" />,
  clock: (
    <>
      <circle cx="10" cy="10" r="7" />
      <path d="M10 6v4.3l2.8 1.7" />
    </>
  ),
  back: <path d="M12.5 4.5L7 10l5.5 5.5" strokeWidth="1.8" />,
  forward: <path d="M7.5 4.5L13 10l-5.5 5.5" strokeWidth="1.8" />,
  undo: (
    <>
      <path d="M5 8.5h7a4 4 0 010 8H8" />
      <path d="M7.5 5.5L4.5 8.5l3 3" />
    </>
  ),
  doc: (
    <>
      <path
        d="M5 2.8h6.5L15 6.3v10.9H5z"
        fill="currentColor"
        stroke="none"
        opacity="0.85"
      />
      <path d="M11.5 2.8v3.5H15" stroke="#fff" />
    </>
  ),
  info: (
    <>
      <circle cx="10" cy="10" r="7" />
      <path d="M10 9v4.5" />
      <circle cx="10" cy="6.4" r="0.6" fill="currentColor" />
    </>
  ),
};

export function Glyph({ name, size = 16, className, style }) {
  return (
    <svg
      className={className}
      style={style}
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {paths[name]}
    </svg>
  );
}

// A progress ring like PieProgress: a fraction, or an indeterminate spinning arc
export function Ring({ fraction, size = 14, className }) {
  const r = 6;
  const c = 2 * Math.PI * r;
  const spin = fraction == null;
  return (
    <svg
      className={className}
      data-spin={spin || undefined}
      width={size}
      height={size}
      viewBox="0 0 16 16"
      aria-hidden="true"
      focusable="false"
    >
      <circle
        cx="8"
        cy="8"
        r={r}
        fill="none"
        stroke="currentColor"
        strokeOpacity="0.2"
        strokeWidth="2.2"
      />
      <circle
        cx="8"
        cy="8"
        r={r}
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeDasharray={`${c * (spin ? 0.3 : Math.max(0.02, fraction))} ${c}`}
        transform="rotate(-90 8 8)"
      />
    </svg>
  );
}
