// The key a file under public/media/ is versioned by (plain ESM, shared with
// scripts/media-versions.mjs). Files made together share one, which keeps the list the home
// page downloads short: a clip's formats, poster and phone copy (iris.mp4, iris.webm, iris.jpg,
// iris-small.mp4: 'iris'), a walkthrough's parts (footage/iris-1.mp4) and a Casa page's tiles.
export const versionKey = path => path.replace(/(-small)?(-\d+)*\.\w+$/, '');
