// Small vector stand-ins for the SF Symbols Clipper uses. All decorative: callers label the control.

const paths = {
  search: <><circle cx="7" cy="7" r="4.6" /><path d="m10.4 10.4 3.6 3.6" /></>,
  sparkles: <path d="M8 2.2 9.3 6.7 13.8 8 9.3 9.3 8 13.8 6.7 9.3 2.2 8 6.7 6.7Z M12.8 1.6l.5 1.5 1.5.5-1.5.5-.5 1.5-.5-1.5-1.5-.5 1.5-.5Z" />,
  filter: <path d="M2.5 4.5h11M4.5 8h7M6.5 11.5h3" />,
  history: <><path d="M3.2 8a4.8 4.8 0 1 0 1.4-3.4" /><path d="M2.6 2.8v2.4H5" /><path d="M8 5.4V8l1.8 1.3" /></>,
  folder: <path d="M2.2 4.6c0-.7.5-1.2 1.2-1.2h2.8l1.3 1.4h5.1c.7 0 1.2.5 1.2 1.2v5.8c0 .7-.5 1.2-1.2 1.2H3.4c-.7 0-1.2-.5-1.2-1.2Z M2.2 6.2h11.6" />,
  plus: <path d="M8 3v10M3 8h10" />,
  stack: <><path d="m8 2.4 5.6 2.9L8 8.2 2.4 5.3Z" /><path d="m2.4 8 5.6 2.9L13.6 8" /><path d="m2.4 10.7 5.6 2.9 5.6-2.9" /></>,
  trash: <path d="M3 4.4h10M6.2 4.4V3h3.6v1.4M4.3 4.4l.6 8.4c0 .5.5.9 1 .9h4.2c.5 0 1-.4 1-.9l.6-8.4M6.8 6.8v4.6M9.2 6.8v4.6" />,
  more: <><circle cx="3.6" cy="8" r=".9" /><circle cx="8" cy="8" r=".9" /><circle cx="12.4" cy="8" r=".9" /></>,
  lock: <><rect x="3.6" y="7.2" width="8.8" height="6.4" rx="1.4" /><path d="M5.6 7.2V5.4a2.4 2.4 0 0 1 4.8 0v1.8" /></>,
  text: <path d="M2.8 4h10.4M2.8 7h10.4M2.8 10h6.8M2.8 13h8.8" />,
  link: <><path d="M7 9a2.6 2.6 0 0 0 3.7 0l2-2a2.6 2.6 0 0 0-3.7-3.7l-.8.8" /><path d="M9 7a2.6 2.6 0 0 0-3.7 0l-2 2A2.6 2.6 0 0 0 7 12.7l.8-.8" /></>,
  image: <><rect x="2.2" y="3" width="11.6" height="10" rx="1.6" /><circle cx="5.8" cy="6.4" r="1.1" /><path d="m2.4 11.6 3.6-3.2 2.6 2.3 1.8-1.5 3.2 2.6" /></>,
  file: <path d="M4 2.2h5l3 3v8.6H4Z M9 2.2v3h3" />,
  color: <><path d="M8 2.4a5.6 5.6 0 1 0 0 11.2c1 0 1.4-.6 1.4-1.2 0-.9-.8-1-.8-1.8 0-.6.5-1 1.1-1h1.5c1.4 0 2.4-1 2.4-2.4 0-2.7-2.5-4.8-5.6-4.8Z" /><circle cx="5.2" cy="7" r=".7" /><circle cx="7.4" cy="4.9" r=".7" /><circle cx="10.4" cy="5.4" r=".7" /></>,
  pin: <path d="M6.2 2.4h3.6l-.6 3.4 2.2 2.2H4.6l2.2-2.2ZM8 8v5.6" />,
  tray: <><path d="M2.4 9.2 4 3.6h8l1.6 5.6v3.2c0 .6-.5 1.1-1.1 1.1h-9c-.6 0-1.1-.5-1.1-1.1Z" /><path d="M2.4 9.2h3.4l.8 1.6h2.8l.8-1.6h3.4" /></>,
  close: <path d="m5 5 6 6M11 5l-6 6" />,
  sliders: <><path d="M2.6 5h4.2M9.8 5h3.6M2.6 11h1.8M7.4 11h6" /><circle cx="8.3" cy="5" r="1.5" /><circle cx="5.9" cy="11" r="1.5" /></>,
  copy: <><rect x="5.2" y="5.2" width="8" height="8.6" rx="1.4" /><path d="M10.6 5.2V3.6c0-.7-.5-1.2-1.2-1.2H4c-.7 0-1.2.5-1.2 1.2V10c0 .7.5 1.2 1.2 1.2h1.2" /></>,
};

export function Icon({ name, className, filled = false }) {
  const fillShapes = name === 'more' || name === 'sparkles' || (filled && name !== 'filter');
  return (
    <svg
      className={className}
      viewBox="0 0 16 16"
      width="16"
      height="16"
      aria-hidden="true"
      focusable="false"
      fill={fillShapes ? 'currentColor' : 'none'}
      stroke={name === 'more' || name === 'sparkles' ? 'none' : 'currentColor'}
      strokeWidth="1.3"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {paths[name]}
    </svg>
  );
}

// Clipper's menu bar glyph, "Shelf Clip": ClipperMark.menuBarImage's wire, traced in the same 18-unit space
export function ClipperGlyph({ className }) {
  return (
    <svg
      className={className}
      viewBox="0 0 18 18"
      width="18"
      height="18"
      aria-hidden="true"
      focusable="false"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M9.1 8H5.5A1.3 1.3 0 0 0 5.5 10.6H11.7A2.6 2.6 0 0 0 11.7 5.4H5.5A3.9 3.9 0 0 0 5.5 13.2H17.3" />
    </svg>
  );
}
