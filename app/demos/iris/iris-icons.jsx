// Vector art for the Iris recreation: the app's glyph, Finder thumbnails, Finder's sidebar
// and toolbar symbols and the wheel's tool symbols (stand-ins for the SF Symbols the app uses), so it stays sharp at any size.

// Iris's mark (Sources/FileDropUtility/Design/AppGlyph.swift): twelve half-opacity petals
// around a solid ring and pupil, in the icon's 1024 canvas, cropped as the app crops it
const GLYPH_CENTER = [512, 520];
const glyphPetal = (() => {
  const [b, l, w] = [102, 222, 64];
  const q = (x, y) =>
    `${(GLYPH_CENTER[0] + x).toFixed(1)} ${(GLYPH_CENTER[1] + y).toFixed(1)}`;
  return [
    `M ${q(0, -b)}`,
    `C ${q(w * 0.95, -b - l * 0.3)} ${q(w * 0.62, -b - l * 0.95)} ${q(0, -b - l)}`,
    `C ${q(-w * 0.62, -b - l * 0.95)} ${q(-w * 0.95, -b - l * 0.3)} ${q(0, -b)}`,
    'Z',
  ].join(' ');
})();

export function IrisGlyph({ className }) {
  const [cx, cy] = GLYPH_CENTER;
  return (
    <svg className={className} viewBox="152 150 720 720" aria-hidden focusable="false">
      <g fill="currentColor" opacity="0.5">
        {Array.from({ length: 12 }, (_, i) => (
          <path key={i} d={glyphPetal} transform={`rotate(${i * 30} ${cx} ${cy})`} />
        ))}
      </g>
      <path
        fill="currentColor"
        fillRule="evenodd"
        d={`M ${cx - 132} ${cy} a 132 132 0 1 0 264 0 a 132 132 0 1 0 -264 0 Z M ${
          cx - 80
        } ${cy} a 80 80 0 1 1 160 0 a 80 80 0 1 1 -160 0 Z`}
      />
      <circle cx={cx} cy={cy} r="46" fill="currentColor" />
    </svg>
  );
}

const IMAGE_EXT = /^(heic|heif|jpe?g|png|gif|webp|tiff?|avif|bmp|ico|icns|jp2|tga|exr)$/i;
const VIDEO_EXT = /^(mov|mp4|m4v|webm|mkv|avi|hevc)$/i;
const AUDIO_EXT = /^(mp3|m4a|wav|flac|aac|aiff|ogg|opus)$/i;

// The sample pictures in the recording's Demo folder, as gradients: aurora.png is pink with a
// blue glow in a corner, lisbon-trip.jpg a teal, orange and green diagonal, sunset.mp4 blue
// through pink to orange. Outputs keep their source's picture.
function Picture({ id, base }) {
  const name = base.toLowerCase();
  if (name.includes('lisbon')) {
    return (
      <>
        <linearGradient id={`${id}-g`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#2aa7b8" />
          <stop offset="0.38" stopColor="#e9692c" />
          <stop offset="0.62" stopColor="#3dbb63" />
          <stop offset="1" stopColor="#2fd35a" />
        </linearGradient>
        <rect width="60" height="40" fill={`url(#${id}-g)`} />
      </>
    );
  }
  if (name.includes('sunset')) {
    return (
      <>
        <linearGradient id={`${id}-g`} x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor="#2f7cf6" />
          <stop offset="0.5" stopColor="#e4589b" />
          <stop offset="1" stopColor="#f7a21b" />
        </linearGradient>
        <rect width="60" height="40" fill={`url(#${id}-g)`} />
      </>
    );
  }
  return (
    <>
      <radialGradient id={`${id}-g`} cx="0.06" cy="0.95" r="0.62">
        <stop offset="0" stopColor="#0b1033" />
        <stop offset="0.28" stopColor="#1f3fd6" />
        <stop offset="0.5" stopColor="#3ec7e8" />
        <stop offset="0.7" stopColor="#e65cb4" stopOpacity="0.9" />
        <stop offset="1" stopColor="#e65cb4" stopOpacity="0" />
      </radialGradient>
      <rect width="60" height="40" fill="#e65cb4" />
      <rect width="60" height="40" fill={`url(#${id}-g)`} />
    </>
  );
}

/**
 * A Finder icon-view thumbnail for a file name, in a 64-point square: a landscape picture
 * for images and clips, a white page with a folded corner for PDFs and documents, a grey
 * tile with a note for audio, a zipped page for archives.
 */
export function FileIcon({ name, uid }) {
  const dot = name.lastIndexOf('.');
  const ext = dot > 0 ? name.slice(dot + 1) : '';
  const base = dot > 0 ? name.slice(0, dot) : name;
  const id = `fi-${uid}`;
  if (IMAGE_EXT.test(ext) || VIDEO_EXT.test(ext)) {
    const gray = /grayscale/i.test(base);
    return (
      <svg viewBox="0 0 64 64" aria-hidden focusable="false">
        <defs>
          <clipPath id={`${id}-c`}>
            <rect width="60" height="40" rx="2.5" />
          </clipPath>
        </defs>
        <g
          transform="translate(2 12)"
          style={gray ? { filter: 'grayscale(1)' } : undefined}
        >
          <g clipPath={`url(#${id}-c)`}>
            <Picture id={id} base={base} />
          </g>
          <rect
            x="0.25"
            y="0.25"
            width="59.5"
            height="39.5"
            rx="2.4"
            fill="none"
            stroke="#000"
            strokeOpacity="0.1"
            strokeWidth="0.5"
          />
        </g>
      </svg>
    );
  }
  if (AUDIO_EXT.test(ext)) {
    return (
      <svg viewBox="0 0 64 64" aria-hidden focusable="false">
        <rect
          x="6"
          y="6"
          width="52"
          height="52"
          rx="6"
          fill="#f2f2f4"
          stroke="#000"
          strokeOpacity="0.08"
          strokeWidth="0.6"
        />
        <path
          d="M38 20v17.5a5 5 0 1 1-3-4.6V25.3l-9 2.2v13.3a5 5 0 1 1-3-4.6V23z"
          fill="#c4c4c8"
        />
      </svg>
    );
  }
  const zip = /^zip$/i.test(ext);
  const pdf = /^pdf$/i.test(ext);
  if (pdf) {
    return (
      <svg viewBox="0 0 64 64" aria-hidden focusable="false">
        <path
          d="M2.5 13h50l9 9v26.5a2 2 0 0 1-2 2h-57a2 2 0 0 1-2-2V15a2 2 0 0 1 2-2z"
          fill="#fff"
          stroke="#000"
          strokeOpacity="0.1"
          strokeWidth="0.6"
        />
        <path d="M52.5 13v7a2 2 0 0 0 2 2h7z" fill="#e8e8ec" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 64 64" aria-hidden focusable="false">
      <path
        d="M15 3.5h24l11 11V58a2 2 0 0 1-2 2H15a2 2 0 0 1-2-2V5.5a2 2 0 0 1 2-2z"
        fill="#fff"
        stroke="#000"
        strokeOpacity="0.12"
        strokeWidth="0.6"
      />
      <path d="M39 3.5v9a2 2 0 0 0 2 2h9z" fill="#e8e8ec" />
      {zip ? (
        <g fill="#9a9aa0">
          {[6, 11, 16, 21, 26, 31].map((y, i) => (
            <rect key={y} x={i % 2 ? 31.5 : 29} y={y} width="3.5" height="3" rx="0.6" />
          ))}
          <rect x="28.5" y="35" width="7" height="9" rx="1.6" />
        </g>
      ) : (
        <g fill="#d1d1d6">
          {[22, 27, 32, 37, 42].map(y => (
            <rect key={y} x="19" y={y} width={y === 42 ? 16 : 25} height="2" rx="1" />
          ))}
        </g>
      )}
    </svg>
  );
}

// Tool symbols, drawn on a 24-point grid with a 1.8 stroke like SF Symbols' semibold
const SYMBOLS = {
  compress: 'M14 4v6h6M10 20v-6H4M14 10l6.5-6.5M10 14l-6.5 6.5',
  resize: 'M4 10V4h6M20 14v6h-6M4 4l6.5 6.5M20 20l-6.5-6.5',
  tag: 'M3.5 12.2V4.5a1 1 0 0 1 1-1h7.7l8.3 8.3-8.7 8.7zM8 8h.01',
  pencil: 'M15.5 4.5l4 4L9 19l-5 1 1-5zM13.5 6.5l4 4',
  eyeSlash:
    'M3 12s3.3-6 9-6 9 6 9 6-3.3 6-9 6-9-6-9-6zM12 9.3a2.7 2.7 0 1 1 0 5.4 2.7 2.7 0 0 1 0-5.4zM4 4l16 16',
  crop: 'M6 2.5V18h15.5M2.5 6H18v15.5',
  backdrop:
    'M3.5 5.5h17v13h-17zM12 9.2a2 2 0 1 1 0 4 2 2 0 0 1 0-4zM7.5 18.5c.7-2.6 2.4-3.8 4.5-3.8s3.8 1.2 4.5 3.8',
  personCrop:
    'M3.5 5h17v14h-17zM12 8.2a2.3 2.3 0 1 1 0 4.6 2.3 2.3 0 0 1 0-4.6zM7.5 19c.6-2.8 2.3-4.2 4.5-4.2s3.9 1.4 4.5 4.2',
  frame: 'M3.5 3.5h17v17h-17zM7 7h10v10H7z',
  grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  qr: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 18h2v2h-2zM18 14h2M14 18v2',
  halfCircle: 'M12 3.5a8.5 8.5 0 1 1 0 17 8.5 8.5 0 0 1 0-17zM12 3.5v17',
  sliders: 'M4 7h10M18 7h2M4 17h2M10 17h10M16 4.5v5M8 14.5v5',
  altText: 'M4 4.5h16v10H4zM4 12l4.5-4 4 3.5 2.5-2 5 4M4 18h16M4 21h10',
  cursor: 'M9 4h6M9 20h6M12 4v16M4.5 9.5h3M4.5 14.5h3',
  scissors:
    'M6.5 4a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM6.5 15a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM8.6 8.2L20 17M8.6 15.8L20 7',
  split: 'M4 5h4.5v14H4zM9.75 5h4.5v14h-4.5zM15.5 5H20v14h-4.5z',
  stack: 'M6 3.5h12v4H6zM4 9.5h16v11H4zM12 12v6M9 15h6',
  speed: 'M4.5 16a7.5 7.5 0 1 1 15 0M12 16l4-5M3.5 19.5h17',
  photo: 'M3.5 5h17v14h-17zM3.5 15.5l5-4.5 4 3.5 3-2.5 5 4M15.5 8.5h.01',
  captions: 'M3.5 5.5h17v13h-17zM7 11h4M7 14.5h7M13 11h4M16 14.5h1',
  sparkle:
    'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM18.5 15.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z',
  airdrop:
    'M12 11.5a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3zM8.5 17a5 5 0 1 1 7 0M5.6 19.8a9 9 0 1 1 12.8 0',
  share: 'M12 3.5v11M8 7.5l4-4 4 4M8.5 10H6v10.5h12V10h-2.5',
  paperclip:
    'M17.5 11.5l-6.4 6.4a4 4 0 0 1-5.7-5.7l7.1-7.1a2.7 2.7 0 0 1 3.8 3.8l-7 7a1.3 1.3 0 0 1-1.9-1.9l6.4-6.4',
  copy: 'M8.5 8.5h11v12h-11zM15.5 8.5v-5h-11v12h4',
  folder:
    'M3.5 6.5a1.5 1.5 0 0 1 1.5-1.5h4.5l2 2.2H19a1.5 1.5 0 0 1 1.5 1.5v9.3a1.5 1.5 0 0 1-1.5 1.5H5a1.5 1.5 0 0 1-1.5-1.5z',
  path: 'M5.5 3.5h9l4 4v13h-13zM8.5 12h7M8.5 15.5h7M8.5 8.5h3',
  zip: 'M5.5 3.5h13v17h-13zM12 3.5v2M12 7.5v2M12 11.5v2M10.5 15h3v3h-3z',
  terminal: 'M3.5 5h17v14h-17zM7 9.5l3 2.5-3 2.5M12.5 15H17',
  // Finder's sidebar and toolbar
  clock: 'M12 3.5a8.5 8.5 0 1 1 0 17 8.5 8.5 0 0 1 0-17zM12 7.5V12l3 2',
  apps: 'M12 4l7.5 15M12 4L4.5 19M7.5 13.5h9M3.5 19h17',
  desktop: 'M3.5 5h17v12h-17zM3.5 14h17M9 20.5h6',
  doc: 'M6 3.5h8l4.5 4.5v12.5H6zM14 3.5V8h4.5',
  download:
    'M12 3.5a8.5 8.5 0 1 1 0 17 8.5 8.5 0 0 1 0-17zM12 7.5v8M8.5 12.5l3.5 3.5 3.5-3.5',
  cloud: 'M7 18.5a4 4 0 0 1-.6-8 5.5 5.5 0 0 1 10.6-1.2A4.5 4.5 0 0 1 17 18.5z',
  house: 'M3.5 11.5L12 4l8.5 7.5M6 9.5v10h12v-10M10 19.5v-5h4v5',
  chevronLeft: 'M15 5l-7 7 7 7',
  chevronRight: 'M9 5l7 7-7 7',
  grid4: 'M4 4h6.5v6.5H4zM13.5 4H20v6.5h-6.5zM4 13.5h6.5V20H4zM13.5 13.5H20V20h-6.5z',
  ellipsis: 'M5.5 12h.01M12 12h.01M18.5 12h.01',
  search: 'M10.5 4a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13zM15.3 15.3L20.5 20.5',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  disclosure: 'M9 6l6 6-6 6',
};

export function Symbol({ name, className }) {
  const d = SYMBOLS[name];
  if (!d) return null;
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden focusable="false">
      <path
        d={d}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
