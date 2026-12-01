// Reads the public tabs of youtube.com/@AlcarazAttack and writes
// app/demos/pipeline/channel-listing.json for the laptop's channel page.
//   node scripts/fetch-channel.mjs
// Needs yt-dlp on PATH (flat listings only: nothing is downloaded). View counts are as
// YouTube shows them on the listing (rounded, "1.5M views"); never edit one by hand.
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const CHANNEL = 'https://www.youtube.com/@AlcarazAttack';
const OUT = fileURLToPath(
  new URL('../app/demos/pipeline/channel-listing.json', import.meta.url)
);

const flat = url =>
  JSON.parse(
    execFileSync('yt-dlp', ['-q', '--flat-playlist', '-J', url], {
      maxBuffer: 64 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'ignore'],
    })
  );

const items = {};
const keep = entry => {
  items[entry.id] ??= [entry.title, entry.view_count ?? 0];
  return entry.id;
};

// Shorts and Videos tabs list newest first
const shorts = flat(`${CHANNEL}/shorts`).entries.map(keep);
const videos = flat(`${CHANNEL}/videos`).entries.map(entry => ({
  id: keep(entry),
  duration: entry.duration ?? null,
}));
const playlists = flat(`${CHANNEL}/playlists`).entries.map(({ id }) => {
  const list = flat(`https://www.youtube.com/playlist?list=${id}`);
  return {
    id,
    title: list.title,
    description: (list.description ?? '').trim(),
    items: list.entries.map(keep),
  };
});

// Posts: yt-dlp has no community tab, so read the page's own data
const html = execFileSync(
  'curl',
  ['-s', '-A', 'Mozilla/5.0', '-H', 'Accept-Language: en', `${CHANNEL}/posts`],
  {
    maxBuffer: 16 * 1024 * 1024,
  }
).toString();
const data = JSON.parse(html.match(/var ytInitialData = (\{.*?\});<\/script>/s)[1]);
const found = (node, key, out = []) => {
  if (Array.isArray(node)) node.forEach(child => found(child, key, out));
  else if (node && typeof node === 'object')
    for (const [name, value] of Object.entries(node)) {
      if (name === key) out.push(value);
      found(value, key, out);
    }
  return out;
};
const text = runs =>
  (runs?.runs ?? []).map(run => run.text).join('') || runs?.simpleText || '';
const posts = found(data, 'backstagePostRenderer').map(post => {
  const poll = post.backstageAttachment?.pollRenderer;
  return {
    id: post.postId,
    text: text(post.contentText),
    published: text(post.publishedTimeText),
    likes: post.voteCount?.simpleText ?? '0',
    poll: poll
      ? {
          votes: text(poll.totalVotes),
          choices: poll.choices.map(choice => text(choice.text)),
        }
      : null,
  };
});
const meta = found(data, 'contentMetadataViewModel')[0]
  ?.metadataRows?.flatMap(row => row.metadataParts.map(part => part.text?.content))
  .filter(Boolean);

// Videos whose owner (or a rights claim) turned off playback on other sites: YouTube's
// oEmbed answers 401 for them, and the page sends them to YouTube instead of embedding
const blocked = [];
const ids = Object.keys(items);
for (let start = 0; start < ids.length; start += 16) {
  await Promise.all(
    ids.slice(start, start + 16).map(async id => {
      const answer = await fetch(
        `https://www.youtube.com/oembed?format=json&url=https://www.youtube.com/watch?v=${id}`
      );
      if (answer.status === 401 || answer.status === 403) blocked.push(id);
    })
  );
}
blocked.sort();

const asOf = new Date().toLocaleDateString('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
});
writeFileSync(
  OUT,
  `${JSON.stringify({ asOf, meta, shorts, videos, playlists, posts, items, blocked })}\n`
);
console.log(
  `${shorts.length} Shorts, ${videos.length} videos, ${playlists.length} playlists, ${posts.length} posts, ${blocked.length} not embeddable -> ${OUT}`
);
