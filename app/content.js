// One source of truth for every fact, project and link on the site.
// Facts come from the résumé and Roy's own repositories (spec §11).

export const resumeUrl = '/roy-elia-resume.pdf';

export const about = {
  paragraphs: [
    "I'm Roy, a computer science student at McGill in Montréal, specializing in artificial intelligence with a minor in entrepreneurship. I co-founded Casa Di Lumo, a home lighting and décor brand, rebuilt its Shopify store end to end as a custom Liquid theme, and built the Claude support agent that now handles 80% of the replies we used to write by hand.",
    "Right now I'm an AI Product Manager intern at Intact, building AI agent skills that take a feature from idea to launch and teaching the team to work with them. Outside of work I build agent pipelines, like the one behind my tennis Shorts channel, and Mac apps for myself. I'm a constant learner and follow AI research and new model releases closely.",
  ],
};

export const projects = [
  {
    id: 'casa',
    category: 'COMMERCE',
    badge: 'Built on Shopify',
    title: 'Casa Di Lumo',
    description:
      'A Shopify lamp store I co-founded: a custom Liquid theme with a Claude support agent that cut manual replies by 80%.',
    device: 'laptop-phone',
    stack: ['Shopify', 'Liquid', 'Python', 'MCP', 'Claude'],
    links: [{ label: 'Live store', href: 'https://casadilumo.com' }],
    simulated: false,
    note: 'The real product pages from the live store, running inside the frames. Scroll, tap and explore.',
  },
  {
    id: 'pipeline',
    category: 'AGENTS',
    title: 'AlcarazAttack AI pipeline',
    description:
      'A 5-agent LangGraph pipeline that makes tennis Shorts, with SHA-256-bound human approval in Telegram and fail-closed publishing.',
    device: 'phone',
    stack: ['Python', 'LangGraph', 'Qwen2.5-VL', 'Telegram'],
    links: [
      { label: 'Code', href: 'https://github.com/roy-elia/AlcarazAttackPipeline' },
      { label: 'YouTube channel', href: 'https://www.youtube.com/@AlcarazAttack' },
    ],
    simulated: false,
    note: 'The channel’s most-viewed Short, playing inside the frame. Switch to Telegram approval for the review step.',
  },
  {
    id: 'iris',
    category: 'macOS',
    title: 'Iris',
    description:
      'A macOS menu-bar app where you drag a file onto a radial wheel to convert it, with pinned, bundled tools.',
    device: 'laptop',
    stack: ['Swift', 'macOS', 'ffmpeg', 'ExifTool'],
    links: [
      { label: 'Code', href: 'https://github.com/roy-elia/iris' },
      {
        label: 'Latest release',
        href: 'https://github.com/roy-elia/iris/releases/latest',
      },
    ],
    simulated: false,
  },
  {
    id: 'mais',
    category: 'ML',
    title: 'When was this written?',
    description:
      'A RoBERTa model that guesses when a piece of text was written: 85%+ accuracy at telling older comments from newer ones, deployed live.',
    device: 'laptop',
    stack: ['RoBERTa', 'FastAPI', 'Next.js'],
    links: [
      { label: 'Live app', href: 'https://mais-frontend-psi.vercel.app' },
      { label: 'Code', href: 'https://github.com/roy-elia/MAISProject' },
    ],
    simulated: false,
    note: 'The real site, running inside the laptop screen. Scroll to the demo and type your own comment.',
  },
  {
    id: 'roy-flow',
    category: 'VOICE',
    title: 'Dictate',
    description:
      'On-device dictation for the Mac: speech-to-text runs on the Neural Engine and your audio never leaves the device.',
    device: 'laptop',
    stack: ['React 19', 'Electron', 'Swift', 'Parakeet'],
    links: [{ label: 'Code', href: 'https://github.com/roy-elia/dictate' }],
    simulated: false,
    note: 'Inspired by Wispr Flow',
  },
  {
    id: 'clipper',
    category: 'CLIPBOARD',
    title: 'Clipper',
    description:
      'A Mac clipboard manager with pinboards and Paste Stack, and a local MCP server with 11 tools for Claude.',
    device: 'laptop',
    stack: ['Swift', 'macOS', 'MCP'],
    links: [{ label: 'Code', href: 'https://github.com/roy-elia/clipper' }],
    simulated: false,
  },
  {
    id: 'sweep',
    category: 'CLEANUP',
    title: 'Sweep',
    description:
      'A native SwiftUI Mac cleaner with storage cleanup, malware scans and a disk map, which shows you every item before it changes anything.',
    device: 'laptop',
    stack: ['Swift', 'SwiftUI', 'macOS', 'YARA'],
    links: [{ label: 'Code', href: 'https://github.com/roy-elia/sweep' }],
    simulated: false,
  },
];

export const experience = [
  {
    org: 'Intact',
    title: 'AI Product Manager Intern',
    dates: 'Sep 2026 – Present',
    bullets: [
      'Built 7 AI agent skills that take a product feature from idea to launch, cutting a week of PM work to 1–2 days.',
      "Cut PRD writing from 4 hours to 10 minutes (96% faster) with a skill that drafts from the team's strategy docs and flags gaps instead of inventing content.",
      "Placed 2nd of 70 teams at Intact's 3-day Tech hackathon, pair-programming the Java backend of a robot insurance prototype.",
    ],
  },
  {
    org: 'Casa Di Lumo',
    title: 'Co-Founder & Technical Lead',
    dates: 'Aug 2022 – Present',
    bullets: [
      'Rebuilt casadilumo.com end to end as a custom Shopify Liquid theme: 131 product pages, every landing page and a sticky cart for 74% mobile traffic.',
      'Cut manual support replies by 80% and first response time by about 75% with a Claude agent on a custom 8-tool Python MCP server.',
    ],
  },
  {
    org: 'McGill CSUS',
    title: 'Vice-President External',
    dates: 'May 2026 – Present',
    bullets: [
      'Built an automated alumni outreach database that emailed 107 alumni; about 37% replied, leading to partnerships with National Bank, Intact and Amazon.',
      'Bring internships to about 2,000 CS students through events and partnerships, and help manage a $40K budget.',
    ],
  },
];
