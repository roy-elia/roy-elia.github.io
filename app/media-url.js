import versions from 'virtual:media-versions';
import { versionKey } from './media-version-key.js';

// The address to load a file under public/media/ from: '/media/iris.mp4' becomes
// '/media/iris.mp4?v=<hash>' (scripts/media-versions.mjs). Every /media/ address
// the site loads goes through here, or a changed file stays stale in caches.
export const mediaUrl = path => {
  const version = versions[versionKey(path.slice('/media/'.length))];
  return version ? `${path}?v=${version}` : path;
};
