// Everything the bot "says" in this demo is copied from the real pipeline repo
// (github.com/roy-elia/AlcarazAttackPipeline). Sources are noted per constant.
// Handles of the licensed source creators and the channel ID are left out.

// The LangGraph nodes, in run order (graph.py -> build_graph; README "How a run flows").
export const NODES = [
  { id: 'preflight', note: 'Checks config, credentials, local models and the renderer' },
  { id: 'scout', note: 'Finds recent clips from licensed accounts; filters on motion, OCR, vision' },
  { id: 'strategy', note: 'Writes a grounded CreativeBrief: clip window, hook, edit plan' },
  { id: 'render', note: 'Renders a 1080x1920 edit with Remotion, avoiding creator marks' },
  { id: 'trend_intelligence', note: 'Ranks public metadata signals for the optimizer' },
  { id: 'optimize', note: 'Writes title, caption and tags, then checks platform rules' },
  { id: 'publication_options', note: 'Resolves privacy, disclosure and post settings' },
  { id: 'approval', note: 'interrupt(): checkpoints to SQLite and waits for Telegram' },
  { id: 'publish', note: 'Claims the post in a ledger, uploads, records the result' },
];

// services/telegram.py -> REJECT_REASONS, and services/brief_revision.py -> plan_revision
export const REJECT_REASONS = [
  { id: 'bad_metadata', label: 'Bad title/caption', route: 'optimize', summary: 'regenerating the title, caption and hashtags' },
  { id: 'weak_hook', label: 'Weak hook', route: 'strategy', summary: 'rewriting the hook' },
  { id: 'too_long', label: 'Too long', route: 'render', summary: 'cutting up to 20% from the tail' },
  { id: 'source_watermark', label: 'Watermark visible', route: 'render', summary: "re-rendering with the creator's mark removed" },
  { id: 'weak_moment', label: 'Wrong moment', route: 'strategy', summary: 're-cutting the same clip' },
  { id: 'boring_source', label: 'Wrong clip', route: 'strategy', summary: 'trying the next clip' },
  { id: 'other', label: 'Other', route: 'end', summary: 'that reason names nothing the pipeline can repair' },
];

// Revisions are bounded to two rounds (README, `revision` node).
export const MAX_ROUNDS = 2;

// services/telegram.py -> _build_approval_caption (YouTube Shorts, queue off).
// The preview is the first line of the brief summary, as in the real code.
export function approvalCaption(roundsRemaining) {
  const suffix =
    roundsRemaining > 0
      ? 'The exact post details are in the reply below. Next: Tap Approve to publish, or Reject to choose a reason and say what should change.'
      : 'The exact post details are in the reply below. Next: Tap Approve to publish or Reject to discard.';
  return `[APPROVAL] Ready to publish for YouTube Shorts\n\nPreview: YouTube channel: Alcaraz Attack (@alcarazattack)\n\n${suffix}`;
}

// services/telegram.py -> _reply_markup (YouTube Shorts, queue off, no backup clip)
export const APPROVE_LABEL = 'Approve & Publish to YouTube';

// graph.py -> _brief_summary, as recorded for a real run on the channel
// (the review of "Alcaraz slices forehand crosscourt 🔥"). Handles and the
// channel ID are hidden; every other line and number is as recorded.
export const BRIEF_SUMMARY = `YouTube channel: Alcaraz Attack (@alcarazattack)
Channel ID: (hidden here)
Privacy: public
Altered or synthetic media: no
Disclosure basis: The edit uses recorded source footage with cuts, reframing, and captions only; no generated video, audio, or replacement pixels.

Title: Alcaraz slices forehand crosscourt 🔥
Caption: Alcaraz vs Medvedev.
Alcaraz slices forehand crosscourt.
Hashtags: #Alcaraz #Medvedev #IndianWells #tennis #shorts
Tags: alcaraz medvedev, alcaraz vs medvedev, alcaraz, medvedev, indianwells, wimbledon, tennis edit, tennis highlights, tennis shorts, best tennis points
Source credit: Source: (licensed creator, handle hidden here) on TikTok

Creative format: analysis (analysis-edit-v1)

Edit hook: Alcaraz slices forehand crosscourt.

Original-value analysis: Track the shot exchange

Source checks:
- Account: (licensed creator) on tiktok
- Views: 868,300
- Visible engagement rate: 0.02% (comments + saves / views)
- Technical score: 87.8
- Render risk: low (95/100)
- Clip count: 1
- Target duration: 20.373s

Processing applied:
- Re-encoded the HEVC source to H.264 so the renderer could decode every frame.`;

// services/telegram.py -> _build_approval_text
export function detailsText(roundsRemaining) {
  const rejectNote =
    roundsRemaining > 0
      ? 'Reject will ask for a reason before the review is complete.'
      : 'Reject ends this run; add feedback first if it would help.';
  return `[APPROVAL] Exact post details\n\nApproval action: publish to YouTube immediately.\n\nReply here or tap Add feedback on the video to describe an improvement. ${rejectNote}\n\n${BRIEF_SUMMARY}`;
}

// approval_worker.py -> _run_review_round and _review_status_message
export const STATUS = {
  publishing: '[PIPELINE UPDATE] Publishing\n\nUpdate: Uploading the approved video now.',
  published: '[PIPELINE UPDATE] Run complete\n\nUpdate: Published successfully.',
  revising: '[PIPELINE UPDATE] Revising\n\nUpdate: Rebuilding the video from your feedback.',
  rejected:
    '[PIPELINE UPDATE] Review complete\n\nUpdate: Rejected. Feedback was saved and nothing was published.',
};

// The render under review (its edit hook, from the summary above).
export const REVIEW_HOOK = 'Alcaraz slices forehand crosscourt.';
export const REVIEW_DURATION = '0:21'; // ceil(20.373 s), as sendVideo is given it

// Most viewed Short on youtube.com/@AlcarazAttack (oEmbed author @AlcarazAttack; the watch
// page showed 1,574,440 views on 2026-11-30, published 2025-06-22, before this pipeline ran).
// Set id to null to hide the embed.
export const TOP_SHORT = {
  id: 'E2w-7TV9j4E',
  title: 'Top 10 Federer Shots That Shook the US Open',
  views: 1574440,
  asOf: 'Nov 30, 2026',
  channel: '@AlcarazAttack',
  channelUrl: 'https://www.youtube.com/@AlcarazAttack',
};

// The most viewed Short this pipeline made: first of 31 tracked videos in
// runs/.alcaraz-attack-pipeline-ledgers/youtube_performance.sqlite, in publish_ledger.sqlite,
// published 2026-08-23; the public page showed 25,277 views on 2026-11-30.
export const TOP_PIPELINE_SHORT = {
  id: 'eVsmDPErCvc',
  title: 'Kyrgios slices past Alcaraz!',
  views: 25277,
  published: 'Aug 23, 2026',
};
