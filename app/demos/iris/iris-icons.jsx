// Vector art for the Iris recreation: the app's glyph, Finder-style file icons and the
// wheel's tool symbols (stand-ins for the SF Symbols the app uses), so it stays sharp at any size.

// Iris's mark (Sources/FileDropUtility/Design/AppGlyph.swift): twelve half-opacity petals
// around a solid ring and pupil, in the icon's 1024 canvas, cropped as the app crops it
const GLYPH_CENTER = [512, 520];
const glyphPetal = (() => {
  const [b, l, w] = [102, 222, 64];
  const q = (x, y) => `${(GLYPH_CENTER[0] + x).toFixed(1)} ${(GLYPH_CENTER[1] + y).toFixed(1)}`;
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
        d={`M ${cx - 132} ${cy} a 132 132 0 1 0 264 0 a 132 132 0 1 0 -264 0 Z M ${cx - 80} ${cy} a 80 80 0 1 1 160 0 a 80 80 0 1 1 -160 0 Z`}
      />
      <circle cx={cx} cy={cy} r="46" fill="currentColor" />
    </svg>
  );
}

// The beach in the footage's sample photo: sky, sun, sea and sand
function Beach({ id }) {
  return (
    <>
      <defs>
        <linearGradient id={`${id}-sky`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#9fc3dd" />
          <stop offset="1" stopColor="#f4dfbd" />
        </linearGradient>
      </defs>
      <rect width="64" height="44" fill={`url(#${id}-sky)`} />
      <circle cx="49" cy="12" r="4.2" fill="#fff6cf" />
      <path d="M0 27 Q32 25.5 64 27 V33 H0 Z" fill="#3ea6c2" />
      <path d="M0 30.5 Q30 28.5 64 31.5 V44 H0 Z" fill="#f1dfb7" />
      <path d="M0 30.5 Q30 28.5 64 31.5" fill="none" stroke="#fff" strokeOpacity="0.8" strokeWidth="0.8" />
    </>
  );
}

const IMAGE_EXT = /^(heic|heif|jpe?g|png|gif|webp|tiff?|avif|bmp|ico|icns|jp2|tga|exr)$/i;
const VIDEO_EXT = /^(mov|mp4|m4v|webm|mkv|avi)$/i;
const AUDIO_EXT = /^(mp3|m4a|wav|flac|aac|aiff|ogg|opus)$/i;

// A Finder-style icon for a file name: a photo thumbnail for images, a framed clip for
// video, a page with a badge for everything else
export function FileIcon({ name, uid }) {
  const ext = name.includes('.') ? name.slice(name.lastIndexOf('.') + 1) : '';
  const id = `fi-${uid}`;
  if (IMAGE_EXT.test(ext)) {
    return (
      <svg viewBox="-3 -3 70 50" aria-hidden focusable="false">
        <rect x="-1.5" y="-1.5" width="67" height="47" rx="3.5" fill="#fff" />
        <clipPath id={`${id}-c`}>
          <rect width="64" height="44" rx="2.2" />
        </clipPath>
        <g clipPath={`url(#${id}-c)`}>
          <Beach id={id} />
        </g>
      </svg>
    );
  }
  if (VIDEO_EXT.test(ext)) {
    return (
      <svg viewBox="-3 -3 70 50" aria-hidden focusable="false">
        <rect x="-1.5" y="-1.5" width="67" height="47" rx="3.5" fill="#1d1d1f" />
        <clipPath id={`${id}-c`}>
          <rect x="6" y="0" width="52" height="44" />
        </clipPath>
        <g clipPath={`url(#${id}-c)`}>
          <g transform="translate(-2 0)">
            <Beach id={id} />
          </g>
        </g>
        {[2, 10, 18, 26, 34].map(y => (
          <g key={y} fill="#f5f5f7" opacity="0.85">
            <rect x="1" y={y + 1} width="3" height="4" rx="0.8" />
            <rect x="60" y={y + 1} width="3" height="4" rx="0.8" />
          </g>
        ))}
        <circle cx="32" cy="22" r="8" fill="#000" opacity="0.35" />
        <path d="M29.5 17.8v8.4l7-4.2z" fill="#fff" />
      </svg>
    );
  }
  const badge = ext.toUpperCase().slice(0, 5) || 'FILE';
  const color = ext.toLowerCase() === 'pdf' ? '#e5483f' : AUDIO_EXT.test(ext) ? '#e0436b' : ext.toLowerCase() === 'zip' ? '#8e8e93' : '#5a6bd8';
  return (
    <svg viewBox="0 0 48 60" aria-hidden focusable="false">
      <path d="M6 1.5h25l12 12V56a2.5 2.5 0 0 1-2.5 2.5h-34A2.5 2.5 0 0 1 4 56V4a2.5 2.5 0 0 1 2-2.5z" fill="#fff" />
      <path d="M31 1.5v9.5a2.5 2.5 0 0 0 2.5 2.5H43" fill="#e6e6eb" />
      <path
        d="M6.5 1h24.7L43.5 13.3V56a3 3 0 0 1-3 3h-34a3 3 0 0 1-3-3V4a3 3 0 0 1 3-3z"
        fill="none"
        stroke="#000"
        strokeOpacity="0.14"
      />
      {AUDIO_EXT.test(ext) ? (
        <path d="M27 18v13.2a4 4 0 1 1-2-3.4V21l-7 1.6v11a4 4 0 1 1-2-3.4V20z" fill={color} />
      ) : ext.toLowerCase() === 'zip' ? (
        <g fill="#8e8e93">
          {[6, 12, 18, 24, 30].map(y => (
            <rect key={y} x={y % 12 ? 22 : 24} y={y} width="3" height="3" />
          ))}
          <rect x="21" y="34" width="7" height="8" rx="1.5" />
        </g>
      ) : (
        <g fill="#c7c7cc">
          {[19, 24, 29, 34].map(y => (
            <rect key={y} x="11" y={y} width={y === 34 ? 16 : 26} height="2" rx="1" />
          ))}
        </g>
      )}
      <rect x="6" y="44" width="36" height="11" rx="2.5" fill={color} />
      <text
        x="24"
        y="52.3"
        textAnchor="middle"
        fontSize={badge.length > 4 ? 6.4 : 7.6}
        fontWeight="700"
        fill="#fff"
        fontFamily="-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Helvetica Neue', Arial, sans-serif"
      >
        {badge}
      </text>
    </svg>
  );
}

// Tool symbols, drawn on a 24-point grid with a 1.8 stroke like SF Symbols' semibold
const SYMBOLS = {
  compress: 'M14 4v6h6M10 20v-6H4M14 10l6.5-6.5M10 14l-6.5 6.5',
  resize: 'M4 10V4h6M20 14v6h-6M4 4l6.5 6.5M20 20l-6.5-6.5',
  tag: 'M3.5 12.2V4.5a1 1 0 0 1 1-1h7.7l8.3 8.3-8.7 8.7zM8 8h.01',
  pencil: 'M15.5 4.5l4 4L9 19l-5 1 1-5zM13.5 6.5l4 4',
  eyeSlash: 'M3 12s3.3-6 9-6 9 6 9 6-3.3 6-9 6-9-6-9-6zM12 9.3a2.7 2.7 0 1 1 0 5.4 2.7 2.7 0 0 1 0-5.4zM4 4l16 16',
  crop: 'M6 2.5V18h15.5M2.5 6H18v15.5',
  backdrop: 'M3.5 5.5h17v13h-17zM12 9.2a2 2 0 1 1 0 4 2 2 0 0 1 0-4zM7.5 18.5c.7-2.6 2.4-3.8 4.5-3.8s3.8 1.2 4.5 3.8',
  frame: 'M3.5 3.5h17v17h-17zM7 7h10v10H7z',
  grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  qr: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 18h2v2h-2zM18 14h2M14 18v2',
  halfCircle: 'M12 3.5a8.5 8.5 0 1 1 0 17 8.5 8.5 0 0 1 0-17zM12 3.5v17',
  sliders: 'M4 7h10M18 7h2M4 17h2M10 17h10M16 4.5v5M8 14.5v5',
  altText: 'M4 4.5h16v10H4zM4 12l4.5-4 4 3.5 2.5-2 5 4M4 18h16M4 21h10',
  cursor: 'M9 4h6M9 20h6M12 4v16M4.5 9.5h3M4.5 14.5h3',
  scissors: 'M6.5 4a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM6.5 15a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM8.6 8.2L20 17M8.6 15.8L20 7',
  split: 'M4 5h4.5v14H4zM9.75 5h4.5v14h-4.5zM15.5 5H20v14h-4.5z',
  stack: 'M6 3.5h12v4H6zM4 9.5h16v11H4zM12 12v6M9 15h6',
  speed: 'M4.5 16a7.5 7.5 0 1 1 15 0M12 16l4-5M3.5 19.5h17',
  photo: 'M3.5 5h17v14h-17zM3.5 15.5l5-4.5 4 3.5 3-2.5 5 4M15.5 8.5h.01',
  captions: 'M3.5 5.5h17v13h-17zM7 11h4M7 14.5h7M13 11h4M16 14.5h1',
  sparkle: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM18.5 15.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z',
  airdrop: 'M12 11.5a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3zM8.5 17a5 5 0 1 1 7 0M5.6 19.8a9 9 0 1 1 12.8 0',
  share: 'M12 3.5v11M8 7.5l4-4 4 4M8.5 10H6v10.5h12V10h-2.5',
  paperclip: 'M17.5 11.5l-6.4 6.4a4 4 0 0 1-5.7-5.7l7.1-7.1a2.7 2.7 0 0 1 3.8 3.8l-7 7a1.3 1.3 0 0 1-1.9-1.9l6.4-6.4',
  copy: 'M8.5 8.5h11v12h-11zM15.5 8.5v-5h-11v12h4',
  folder: 'M3.5 6.5a1.5 1.5 0 0 1 1.5-1.5h4.5l2 2.2H19a1.5 1.5 0 0 1 1.5 1.5v9.3a1.5 1.5 0 0 1-1.5 1.5H5a1.5 1.5 0 0 1-1.5-1.5z',
  path: 'M5.5 3.5h9l4 4v13h-13zM8.5 12h7M8.5 15.5h7M8.5 8.5h3',
  zip: 'M5.5 3.5h13v17h-13zM12 3.5v2M12 7.5v2M12 11.5v2M10.5 15h3v3h-3z',
  terminal: 'M3.5 5h17v14h-17zM7 9.5l3 2.5-3 2.5M12.5 15H17',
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
