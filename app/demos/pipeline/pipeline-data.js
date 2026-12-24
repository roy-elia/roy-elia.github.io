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

// ---------------------------------------------------------------------------------------
// The phone's Telegram review. Everything the bot "says" is copied from the pipeline repo
// (services/telegram.py, approval_worker.py, services/brief_revision.py). The creator's
// handle and the channel ID are left out.

// The Short under review, and the approval it really went through. Title, caption, hashtags
// and privacy are copied from that run's brief (render remotion-756c68318bef, logged in
// runs/com.alcarazattack.pipeline.tiktok-to-youtube.stdout.log); the publish ledger holds
// its approval digest and its publication on 2026-09-07. Not TOP_PIPELINE_SHORT: that run's
// caption named the wrong player, which read as a mistake in this demo. It is on the
// channel's Shorts tab (channel-data.js), where the laptop finds it.
export const REVIEW = {
  id: '_tQXzd9Qklw',
  title: 'Alcaraz slices, Djokovic smashes',
  caption: 'Alcaraz vs Djokovic.\nWho takes this one?',
  hashtags: '#Alcaraz #Djokovic #tennis #tennisedit #shorts',
  duration: '0:30', // duration_seconds 30.0 in the publish ledger
  sizeLabel: '1080×1920',
};

// What each stage did on this run, from the same log (thread fe60750b…, Sep 6, 2026). The
// stage row plays these before the approval reaches the phone. Source handles are left out.
export const RUN_FACTS = {
  scout: 'searched 2 TikTok source accounts; top clip scored 185,645 for engagement',
  strategy: 'one clip, a 30-second cut, hook “Alcaraz slices, Djokovic smashes”',
  render: 're-encoded HEVC to H.264 and rendered seconds 3 to 33 of the source',
  trend_intelligence: 'built a metadata trend profile for tennis Shorts',
  optimize: 'wrote the title, caption, 5 hashtags and 10 tags',
  approval: 'sent the render to Telegram for a person to review',
};

// telegram.py -> _build_approval_caption (YouTube Shorts, queue off, a revision left)
export const APPROVAL_TITLE = '[APPROVAL] Ready to publish for YouTube Shorts';
export const APPROVAL_PREVIEW =
  'Preview: YouTube channel: Alcaraz Attack (@alcarazattack)';
export const APPROVAL_NEXT =
  'The exact post details are in the reply below. Next: Tap Approve to publish, or Reject to choose a reason and say what should change.';

// telegram.py -> _reply_markup
export const APPROVE_LABEL = 'Approve & Publish to YouTube';
export const REJECT_LABEL = 'Reject';

// telegram.py -> _build_approval_text, first lines of the brief summary
export const DETAILS_TITLE = '[APPROVAL] Exact post details';
export const DETAILS_ACTION = 'Approval action: publish to YouTube immediately.';
export const DETAILS_LINES = [
  ['Privacy', 'public'],
  ['Title', REVIEW.title],
  ['Caption', 'Alcaraz vs Djokovic. Who takes this one?'],
  ['Hashtags', REVIEW.hashtags],
];

// telegram.py -> REJECT_REASONS; brief_revision.py -> plan_revision routes each reason
// back to the node that can repair it. "Other" names nothing the pipeline can repair.
export const REJECT_REASONS = [
  {
    id: 'bad_metadata',
    label: 'Bad title/caption',
    route: 'optimize',
    fix: 'Regenerating the title, caption and hashtags',
  },
  { id: 'weak_hook', label: 'Weak hook', route: 'strategy', fix: 'Rewriting the hook' },
  {
    id: 'too_long',
    label: 'Too long',
    route: 'render',
    fix: 'Cutting up to 20% from the tail',
  },
  {
    id: 'source_watermark',
    label: 'Watermark visible',
    route: 'render',
    fix: 'Re-rendering with the creator’s mark removed',
  },
  {
    id: 'weak_moment',
    label: 'Wrong moment',
    route: 'strategy',
    fix: 'Re-cutting the same clip',
  },
  {
    id: 'boring_source',
    label: 'Wrong clip',
    route: 'strategy',
    fix: 'Trying the next clip',
  },
  { id: 'other', label: 'Other', route: null, fix: null },
];

// telegram.py -> answerCallbackQuery texts
export const TOAST = { approved: 'Approved', why: 'Why?', rejected: 'Rejected' };

// approval_worker.py -> _edit_review_status and _review_status_message
export const STATUS = {
  publishing: [
    '[PIPELINE UPDATE] Publishing',
    'Update: Uploading the approved video now.',
  ],
  published: ['[PIPELINE UPDATE] Run complete', 'Update: Published successfully.'],
  revising: [
    '[PIPELINE UPDATE] Revising',
    'Update: Rebuilding the video from your feedback.',
  ],
  rejected: [
    '[PIPELINE UPDATE] Review complete',
    'Update: Rejected. Feedback was saved and nothing was published.',
  ],
  // _review_status_message for a run that stopped at publish
  stopped: ['[PIPELINE UPDATE] Run stopped', 'Update: The pipeline stopped at publish.'],
};

// services/media_integrity.py -> require_matching_sha256: the error when the file about to
// upload no longer hashes to the approved render. The demo's third run shows this case (the
// run under review itself passed the check).
export const HASH_MISMATCH = 'rendered asset changed after it was created or approved';
export const HASH_STEP = 'hash';

// What runs between Approve and "Published successfully", in order (graph.py approval ->
// publish; services/publish_ledger.py claim; services/media_integrity.py
// require_matching_sha256; services/publisher.py). Any failed check stops the run before
// the upload: publishing fails closed.
export const PUBLISH_STEPS = [
  {
    id: 'resume',
    label: 'Approval recorded',
    detail: 'The run resumes from its SQLite checkpoint',
  },
  {
    id: 'claim',
    label: 'Publish claimed',
    detail: 'Ledger reserves this clip once, with SHA-256 content + approval digests',
  },
  {
    id: 'hash',
    label: 'SHA-256 verified',
    detail: 'The file must match the render you approved, or nothing uploads',
  },
  { id: 'upload', label: 'Uploading to YouTube', detail: 'YouTube Data API, public' },
  { id: 'done', label: 'Published', detail: 'Recorded in the publish ledger' },
];
