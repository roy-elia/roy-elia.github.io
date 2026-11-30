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
    device: 'phone',
    stack: ['Shopify', 'Liquid', 'Python', 'MCP', 'Claude'],
    links: [{ label: 'Live store', href: 'https://casadilumo.com' }],
    simulated: true,
    note: 'Built with the Casa Di Lumo team',
  },
  {
    id: 'pipeline',
    category: 'AGENTS',
    title: 'AlcarazAttack AI pipeline',
    description:
      'A 5-agent LangGraph pipeline that makes tennis Shorts, with SHA-256-bound human approval in Telegram and fail-closed publishing.',
    device: 'phone',
    stack: ['Python', 'LangGraph', 'Qwen2.5-VL', 'Telegram'],
    links: [],
    simulated: true,
    note: 'The repository is private.',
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
    simulated: true,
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
    simulated: true,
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
    simulated: true,
  },
];

export const experience = [
  {
    org: 'Intact',
    title: 'AI Product Manager Intern',
    dates: 'Sep 2026 – Present',
    bullets: [
      'Built 7 AI agent skills.',
      'Cut PRD writing from 4 hours to 10 minutes (96%).',
      'Wrote an eval harness with 17 prompts per skill.',
      'Ran 5 workshops of about 30 people each.',
      'Placed 2nd of 70 teams at the hackathon.',
    ],
  },
  {
    org: 'Casa Di Lumo',
    title: 'Co-Founder & Technical Lead',
    dates: 'Aug 2022 – Present',
    bullets: [
      'Built a custom Liquid theme with 131 product pages and a sticky cart, for a store with 74% mobile traffic.',
      'Built a Claude support agent on an 8-tool Python MCP server.',
      'Cut manual replies by 80% and first response time by about 75%.',
    ],
  },
  {
    org: 'McGill CSUS',
    title: 'Vice-President External',
    dates: 'May 2026 – Present',
    bullets: [
      'Reached out to 107 alumni and got about a 37% reply rate.',
      'Built partnerships with National Bank, Intact and Amazon.',
    ],
  },
];
