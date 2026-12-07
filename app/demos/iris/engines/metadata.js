// Reads and writes a picture's own tags in the browser
import { EngineError } from './errors';

const show = value => {
  if (value instanceof Date) return value.toISOString().slice(0, 19).replace('T', ' ');
  if (value instanceof Uint8Array) return `${value.length} bytes`;
  return Array.isArray(value) ? value.join(', ') : String(value);
};

// The date as the tag itself stores it: "2025:06:14 18:42:07"
const exifDate = value =>
  value instanceof Date
    ? `${value.getFullYear()}:${[value.getMonth() + 1, value.getDate()].map(pad).join(':')} ${[value.getHours(), value.getMinutes(), value.getSeconds()].map(pad).join(':')}`
    : value ?? '';
const pad = n => String(n).padStart(2, '0');

export async function readMetadata(blob) {
  const { default: exifr } = await import('exifr');
  const tags = (await exifr.parse(blob, { tiff: true, exif: true, gps: true, xmp: true, iptc: true, mergeOutput: false }).catch(() => null)) ?? {};
  const fields = [['File', 'Size', `${blob.size.toLocaleString('en-US')} bytes`]];
  try {
    const bitmap = await createImageBitmap(blob);
    fields.push(['Image', 'Pixel width', String(bitmap.width)], ['Image', 'Pixel height', String(bitmap.height)]);
    bitmap.close?.();
  } catch {
    // A format this browser can't draw still lists its tags
  }
  for (const [group, values] of Object.entries(tags))
    for (const [key, value] of Object.entries(values ?? {}))
      if (value !== undefined && typeof value !== 'function') fields.push([group.toUpperCase(), key, show(value)]);
  return { fields, dateTaken: exifDate(tags.exif?.DateTimeOriginal) };
}

const binary = async blob => {
  const data = new Uint8Array(await blob.arrayBuffer());
  let out = '';
  for (let i = 0; i < data.length; i += 0x8000) out += String.fromCharCode(...data.subarray(i, i + 0x8000));
  return out;
};
const utf8 = text => unescape(encodeURIComponent(text));
const ucs2 = text => [...`${text}\0`].flatMap(c => [c.charCodeAt(0) & 255, c.charCodeAt(0) >> 8]);

// A copy of a JPEG with the edited tags
export async function writeMetadata(source, { values, removeLocation }) {
  if (!/\.jpe?g$/i.test(source.name)) throw new EngineError('Editing tags works on JPEG files here');
  const { default: piexif } = await import('piexifjs');
  const data = await binary(source.blob);
  const exif = piexif.load(data);
  const set = (ifd, tag, value, encode = utf8) => {
    if (value) exif[ifd][tag] = encode(value);
  };
  set('0th', 269, values.Title);
  set('0th', 270, values.Description);
  set('0th', 315, values.Artist);
  set('0th', 33432, values.Copyright);
  set('0th', 40094, values.Keywords, ucs2);
  set('Exif', 36867, values['Date taken']);
  if (removeLocation) exif.GPS = {};
  const out = piexif.insert(piexif.dump(exif), data);
  return new Blob([Uint8Array.from(out, c => c.charCodeAt(0))], { type: 'image/jpeg' });
}
