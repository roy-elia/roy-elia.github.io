// The public page of youtube.com/@AlcarazAttack: every Short, video, playlist and post,
// read by scripts/fetch-channel.mjs into channel-listing.json. Views are as YouTube shows
// them on its listings (rounded). Refresh with `node scripts/fetch-channel.mjs`; never edit
// a count by hand.
import { mediaUrl } from '~/media-url';
import listing from './channel-listing.json';

const [handle, subscribers, videoCount] = listing.meta;

export const CHANNEL = {
  name: 'Alcaraz Attack',
  handle,
  url: 'https://www.youtube.com/@AlcarazAttack',
  subscribers,
  videos: videoCount,
  description: 'Daily ATP Edits | Powered by @AlcarazAttack',
  asOf: listing.asOf,
  avatar: mediaUrl('/media/pipeline-avatar.jpg'),
  banner: mediaUrl('/media/pipeline-banner.jpg'),
};

// 1500000 -> "1.5M", 541000 -> "541K", 1100 -> "1.1K", 176 -> "176", as YouTube writes them
export function formatViews(count) {
  const short = (value, unit) =>
    `${value < 10 ? Math.round(value * 10) / 10 : Math.round(value)}${unit}`;
  if (count >= 1e9) return short(count / 1e9, 'B');
  if (count >= 1e6) return short(count / 1e6, 'M');
  if (count >= 1e3) return short(count / 1e3, 'K');
  return String(count);
}

// Owner turned off playback on other sites for these: they open on YouTube instead
const blocked = new Set(listing.blocked ?? []);

const item = (id, kind = 'short') => {
  const [title, count] = listing.items[id];
  return {
    id,
    title,
    count,
    views: formatViews(count),
    kind,
    embeddable: !blocked.has(id),
  };
};
const byViews = list => [...list].sort((a, b) => b.count - a.count);

// Shorts tab: newest first as listed; Popular is most to least viewed
export const LATEST = listing.shorts.map(id => item(id));
export const OLDEST = [...LATEST].reverse();
export const POPULAR = byViews(LATEST);

export const VIDEOS = byViews(
  listing.videos.map(({ id, duration }) => ({ ...item(id, 'video'), duration }))
);

// Each playlist's items ranked by views; the cover is its first item, as on YouTube
export const PLAYLISTS = byViews(
  listing.playlists.map(list => {
    const items = byViews(list.items.map(id => item(id)));
    return {
      id: list.id,
      title: list.title,
      description: list.description,
      cover: list.items[0],
      items,
      count: items.reduce((sum, short) => sum + short.count, 0),
    };
  })
);

export const POSTS = listing.posts;
