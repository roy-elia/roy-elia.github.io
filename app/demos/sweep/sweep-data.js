// Sample data for the Sweep recreation. Every file, folder and size here is invented for the demo;
// the totals follow the app's own snapshot screens (15.2 MB of junk; the Disk Map's home folders).

const KB = 1000;
const MB = 1000 * KB;

// Sizes as macOS shows them (ByteCountFormatter, decimal units): "401 KB", "11.1 MB", "3 MB"
export function formatBytes(bytes) {
  if (bytes < KB) return `${Math.round(bytes)} bytes`;
  if (bytes < MB) return `${Math.round(bytes / KB)} KB`;
  const units = ['MB', 'GB', 'TB'];
  let value = bytes / MB;
  let unit = 0;
  while (value >= 1000 && unit < units.length - 1) {
    value /= 1000;
    unit++;
  }
  const rounded = value >= 100 ? Math.round(value) : Math.round(value * 10) / 10;
  return `${String(rounded).replace(/\.0$/, '')} ${units[unit]}`;
}

// "224.0K": one decimal past a thousand (MalwareCard.count)
export function formatCount(n) {
  if (n < 1000) return String(n);
  if (n < 1_000_000) return `${(n / 1000).toFixed(1)}K`;
  return `${(n / 1_000_000).toFixed(1)}M`;
}

const item = (id, name, path, size) => ({ id, name, path, size });

// Cleanup's tools, with the titles and blurbs the app uses. `action: 'reveal'` tools are listed
// for review only: Sweep reports their size and never removes them.
export const tools = [
  {
    id: 'junk',
    title: 'System Junk',
    icon: 'archive',
    blurb: 'Caches, logs, developer leftovers, broken preferences and login items.',
    action: 'trash',
    groups: [
      {
        title: 'User Caches',
        items: [
          item('c1', 'com.apple.Safari', '~/Library/Caches/com.apple.Safari', 2.6 * MB),
          item(
            'c2',
            'com.spotify.client',
            '~/Library/Caches/com.spotify.client',
            1.9 * MB
          ),
          item(
            'c3',
            'com.microsoft.VSCode',
            '~/Library/Caches/com.microsoft.VSCode',
            1.2 * MB
          ),
          item('c4', 'com.figma.Desktop', '~/Library/Caches/com.figma.Desktop', 0.8 * MB),
        ],
      },
      {
        title: 'Xcode Junk',
        items: [
          item('x1', 'DerivedData', '~/Library/Developer/Xcode/DerivedData', 2.4 * MB),
          item('x2', 'Archives', '~/Library/Developer/Xcode/Archives', 0.9 * MB),
        ],
      },
      {
        title: 'User Logs',
        items: [
          item('l1', 'DiagnosticReports', '~/Library/Logs/DiagnosticReports', 640 * KB),
          item('l2', 'sample-helper.log', '~/Library/Logs/sample-helper.log', 310 * KB),
        ],
      },
      {
        title: 'Language Files',
        items: [
          item('g1', 'Sample Editor.app', '/Applications/Sample Editor.app', 346 * KB),
        ],
      },
      {
        title: 'Preferences',
        items: [
          item(
            'p1',
            'com.old-sample.app.plist',
            '~/Library/Preferences/com.old-sample.app.plist',
            4 * KB
          ),
        ],
      },
    ],
  },
  {
    id: 'ai',
    title: 'AI App Leftovers',
    icon: 'sparkles',
    blurb:
      'Cache, log and temporary files left by AI tools, plus models you no longer use.',
    action: 'trash',
    groups: [
      {
        title: 'Caches',
        items: [
          item(
            'a1',
            'Claude',
            '~/Library/Caches/com.anthropic.claudefordesktop',
            0.9 * MB
          ),
          item('a2', 'ChatGPT', '~/Library/Caches/com.openai.chat', 0.4 * MB),
        ],
      },
      {
        title: 'Temporary Files',
        items: [
          item('a3', 'ollama-sample.tmp', '~/.ollama/tmp/ollama-sample.tmp', 0.2 * MB),
        ],
      },
    ],
  },
  {
    id: 'mail',
    title: 'Mail Attachments',
    icon: 'paperclip',
    blurb:
      'Copies of attachments Mail keeps on this Mac and files you opened from messages.',
    action: 'trash',
    groups: [
      {
        title: 'Mail Attachments',
        items: [
          item(
            'm1',
            'invoice-sample.pdf',
            '~/Library/Mail Downloads/invoice-sample.pdf',
            220 * KB
          ),
          item(
            'm2',
            'photo-sample.jpg',
            '~/Library/Mail Downloads/photo-sample.jpg',
            181 * KB
          ),
        ],
      },
    ],
  },
  {
    id: 'trash',
    title: 'Trash Folders',
    icon: 'trash',
    blurb: 'What is already in the Trash on this Mac, on your other disks and in Photos.',
    action: 'trash',
    groups: [
      {
        title: 'Trash',
        items: [
          item('t1', 'old-draft-sample.key', '~/.Trash/old-draft-sample.key', 1.4 * MB),
          item('t2', 'screenshot-sample.png', '~/.Trash/screenshot-sample.png', 0.8 * MB),
        ],
      },
    ],
  },
  {
    id: 'binaries',
    title: 'Unused Architectures',
    icon: 'cpu',
    blurb:
      'Apps that ship code for both Apple silicon and Intel. Sweep reports the size; it never modifies signed apps.',
    action: 'reveal',
    groups: [
      {
        title: 'Dual-Architecture Apps',
        items: [
          item('b1', 'Sample Editor.app', '/Applications/Sample Editor.app', 1.8 * MB),
          item('b2', 'Sample Player.app', '/Applications/Sample Player.app', 1.2 * MB),
        ],
      },
    ],
  },
];

export const toolItems = tool => tool.groups.flatMap(group => group.items);
export const sumSize = items => items.reduce((total, { size }) => total + size, 0);

// Every removable item starts ticked; the report-only ones can't be ticked at all
export const initialTicked = () =>
  new Set(
    tools.filter(t => t.action === 'trash').flatMap(t => toolItems(t).map(i => i.id))
  );

// Paths the summary row shows while a scan reads them
export const scanPaths = [
  '~/Library/Caches/com.apple.Safari/fsCachedData',
  '~/Library/Caches/com.spotify.client/Data',
  '~/Library/Developer/Xcode/DerivedData',
  '~/Library/Logs/DiagnosticReports',
  '~/Library/Preferences/com.old-sample.app.plist',
  '~/Library/Caches/com.anthropic.claudefordesktop',
  '~/.ollama/tmp',
  '~/Library/Mail Downloads',
  '~/.Trash',
  '/Applications/Sample Editor.app/Contents/MacOS',
];

export const malwarePaths = [
  '/Applications/Sample Editor.app/Contents/MacOS/Sample Editor',
  '~/Downloads/installer-sample.dmg',
  '~/Library/LaunchAgents/com.sample.updater.plist',
  '~/Library/Application Support/Sample/helper',
  '/Applications/Sample Player.app/Contents/Frameworks',
  '~/Downloads/archive-sample.zip',
  '~/Library/Safari/Extensions',
  '~/Documents/notes-sample.pdf',
];

export const MALWARE_FILES = 18_642;

// The Disk Map's test home folder (sizes as in the app's own snapshot)
const file = (name, size) => ({ name, size });
const folder = (name, children) => ({ name, children });

export const home = folder('home', [
  folder('Library', [
    folder('Caches', [
      file('com.apple.Safari', 4.9 * MB),
      file('com.spotify.client', 4.3 * MB),
    ]),
    folder('Application Support', [
      file('Sample Editor', 3.6 * MB),
      file('Sample Player', 2.5 * MB),
    ]),
    folder('Logs', [
      file('DiagnosticReports', 1.2 * MB),
      file('sample-helper.log', 0.7 * MB),
    ]),
    folder('Containers', [file('com.apple.mail', 1.3 * MB)]),
  ]),
  folder('Movies', [
    file('trip-sample.mov', 7.4 * MB),
    file('screen-recording-sample.mov', 4.6 * MB),
  ]),
  folder('Downloads', [
    file('installer-sample.dmg', 3.1 * MB),
    file('archive-sample.zip', 1.8 * MB),
    file('notes-sample.pdf', 0.8 * MB),
  ]),
  folder('.ollama', [folder('models', [file('sample-model.gguf', 4 * MB)])]),
  folder('Documents', [
    file('thesis-sample.pages', 1.5 * MB),
    file('budget-sample.numbers', 0.7 * MB),
    file('letter-sample.docx', 0.4 * MB),
  ]),
  folder('.Trash', [
    file('old-draft-sample.key', 1.4 * MB),
    file('screenshot-sample.png', 0.8 * MB),
  ]),
  folder('Pictures', [
    file('scan-sample.jpg', 389 * KB),
    file('icon-sample.png', 250 * KB),
  ]),
]);

export const nodeSize = node =>
  node.children
    ? node.children.reduce((total, child) => total + nodeSize(child), 0)
    : node.size;
export const nodeCount = node =>
  node.children ? node.children.reduce((total, child) => total + nodeCount(child), 0) : 1;

export function nodeAt(root, path) {
  let node = root;
  for (const name of path)
    node = node.children?.find(child => child.name === name) ?? node;
  return node;
}

// Packs circles of the given areas around the origin: each one goes where it touches two placed
// circles (or the first one) closest to the centre without overlapping any. Small n, so the
// O(n³) search is fine. Returns [{ x, y, r }] in input order.
export function packCircles(areas, gap = 0) {
  const order = areas.map((area, index) => ({ index, r: Math.sqrt(Math.max(area, 0)) }));
  order.sort((a, b) => b.r - a.r);
  const placed = [];
  const fits = (x, y, r) =>
    placed.every(p => Math.hypot(p.x - x, p.y - y) >= p.r + r + gap - 1e-6);

  for (const circle of order) {
    const { r } = circle;
    if (!placed.length) {
      placed.push({ ...circle, x: 0, y: 0 });
      continue;
    }
    const candidates = [];
    for (const a of placed) {
      // Beside one circle, at a few angles
      for (let k = 0; k < 12; k++) {
        const angle = (k / 12) * Math.PI * 2 + 0.3;
        const d = a.r + r + gap;
        candidates.push([a.x + Math.cos(angle) * d, a.y + Math.sin(angle) * d]);
      }
      // Touching two circles
      for (const b of placed) {
        if (a === b) continue;
        const ra = a.r + r + gap;
        const rb = b.r + r + gap;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        if (d === 0 || d > ra + rb || d < Math.abs(ra - rb)) continue;
        const along = (ra * ra - rb * rb + d * d) / (2 * d);
        const h = Math.sqrt(Math.max(ra * ra - along * along, 0));
        const mx = a.x + (dx * along) / d;
        const my = a.y + (dy * along) / d;
        candidates.push([mx + (dy * h) / d, my - (dx * h) / d]);
        candidates.push([mx - (dy * h) / d, my + (dx * h) / d]);
      }
    }
    let best = null;
    for (const [x, y] of candidates) {
      if (!fits(x, y, r)) continue;
      const score = Math.hypot(x, y * 1.25);
      if (!best || score < best.score) best = { x, y, score };
    }
    placed.push({ ...circle, x: best.x, y: best.y });
  }

  const result = [];
  for (const p of placed) result[p.index] = { x: p.x, y: p.y, r: p.r };
  return result;
}

// Fits packed circles into a width × height box with some padding
export function fitCircles(circles, width, height, padding = 8) {
  if (!circles.length) return [];
  const minX = Math.min(...circles.map(c => c.x - c.r));
  const maxX = Math.max(...circles.map(c => c.x + c.r));
  const minY = Math.min(...circles.map(c => c.y - c.r));
  const maxY = Math.max(...circles.map(c => c.y + c.r));
  const scale = Math.min(
    (width - padding * 2) / (maxX - minX || 1),
    (height - padding * 2) / (maxY - minY || 1)
  );
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  return circles.map(c => ({
    x: width / 2 + (c.x - cx) * scale,
    y: height / 2 + (c.y - cy) * scale,
    r: c.r * scale,
  }));
}
