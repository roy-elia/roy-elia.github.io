import frames from './casa/pdp-viewer.module.css';

// The caption under every demo: the project's links (the one marked primary as a filled
// button, the rest as quiet text links) and a Reset pill. Instructions live in the demo's
// own hints, not here, so the caption stays one short row.

export function ResetButton({ onClick, label = 'Reset' }) {
  return (
    <button type="button" className={frames.reset} onClick={onClick} data-demo-reset>
      <svg viewBox="0 0 16 16" aria-hidden>
        <path
          d="M3.2 6.2A5 5 0 1 1 3 9.5"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        <path d="M2.6 2.6v3.9h3.9" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      {label}
    </button>
  );
}

export function CaptionLinks({ links = [] }) {
  // Primary first, so the main way out sits next to the name
  const sorted = [...links].sort((a, b) => Number(Boolean(b.primary)) - Number(Boolean(a.primary)));
  return sorted.map(link => (
    <a
      key={link.href}
      className={link.primary ? frames.cta : frames.link}
      href={link.href}
      target="_blank"
      rel="noreferrer"
    >
      {link.label} ↗
    </a>
  ));
}
