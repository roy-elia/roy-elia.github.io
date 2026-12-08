// Real image work in the visitor's browser: nothing is uploaded.
import { encodeBmp, encodeIco, encodeTga, encodeTiff } from './encode';
import { EngineError } from './errors';

const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', avif: 'image/avif' };

async function decode(source) {
  try {
    return await createImageBitmap(source.blob);
  } catch {
    throw new EngineError(`This browser can’t open ${source.name}`);
  }
}

function canvasOf(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return [canvas, canvas.getContext('2d', { willReadFrequently: true })];
}

async function load(source, { maxSide } = {}) {
  const bitmap = await decode(source);
  const scale = maxSide ? Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height)) : 1;
  const [canvas, ctx] = canvasOf(bitmap.width * scale, bitmap.height * scale);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  return [canvas, ctx];
}

// Where a slow job says what it is doing
let note;

// A canvas silently writes PNG for a type it can't encode, so the type is checked
async function toBlob(canvas, ext, quality = 0.92) {
  const type = MIME[ext];
  let target = canvas;
  if (type === 'image/jpeg') {
    // JPEG has no transparency: lay the picture on white
    const [flat, ctx] = canvasOf(canvas.width, canvas.height);
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, flat.width, flat.height);
    ctx.drawImage(canvas, 0, 0);
    target = flat;
  }
  const blob = await new Promise(resolve => target.toBlob(resolve, type, quality));
  if (blob?.type === type) return blob;
  if (ext === 'webp') {
    const { webpFrom } = await import('./media');
    return webpFrom(await toBlob(canvas, 'png'), quality, note);
  }
  throw new EngineError(`This browser can’t write ${ext.toUpperCase()}. The Mac app can`);
}

const pixels = (canvas, ctx) => ctx.getImageData(0, 0, canvas.width, canvas.height);
const bytes = async blob => new Uint8Array(await blob.arrayBuffer());

async function convertOne(source, ext) {
  if (ext === 'pdf') return imagePdf(source);
  const [canvas, ctx] = await load(source, ext === 'ico' ? { maxSide: 256 } : undefined);
  if (MIME[ext]) return toBlob(canvas, ext);
  if (ext === 'bmp') return new Blob([encodeBmp(pixels(canvas, ctx))], { type: 'image/bmp' });
  if (ext === 'tga') return new Blob([encodeTga(pixels(canvas, ctx))], { type: 'image/x-tga' });
  if (ext === 'tiff') return new Blob([encodeTiff(pixels(canvas, ctx))], { type: 'image/tiff' });
  if (ext === 'ico') {
    const png = await bytes(await toBlob(canvas, 'png'));
    return new Blob([encodeIco(png, canvas.width, canvas.height)], { type: 'image/x-icon' });
  }
  if (ext === 'gif') {
    const { GIFEncoder, quantize, applyPalette } = await import('gifenc');
    const { data, width, height } = pixels(canvas, ctx);
    const palette = quantize(data, 256);
    const gif = GIFEncoder();
    gif.writeFrame(applyPalette(data, palette), width, height, { palette });
    gif.finish();
    return new Blob([gif.bytes()], { type: 'image/gif' });
  }
  throw new EngineError(`${ext.toUpperCase()} is in the Mac app only`);
}

async function imagePdf(source) {
  const { PDFDocument } = await import('pdf-lib');
  const [canvas] = await load(source);
  const doc = await PDFDocument.create();
  const jpeg = /jpe?g$/i.test(source.name);
  const data = await bytes(await toBlob(canvas, jpeg ? 'jpg' : 'png'));
  const picture = jpeg ? await doc.embedJpg(data) : await doc.embedPng(data);
  doc.addPage([canvas.width, canvas.height]).drawImage(picture, {
    x: 0,
    y: 0,
    width: canvas.width,
    height: canvas.height,
  });
  return new Blob([await doc.save()], { type: 'application/pdf' });
}

const extOf = name => name.slice(name.lastIndexOf('.') + 1).toLowerCase();
// The format an edit is saved in: the picture's own where the canvas can write it, else PNG
const keepExt = name => (MIME[extOf(name)] ? extOf(name) : 'png');

async function compress(source) {
  const ext = keepExt(source.name);
  const [canvas, ctx] = await load(source);
  if (ext === 'png') {
    // Fewer distinct colours pack far smaller and stay a PNG
    const { quantize, applyPalette } = await import('gifenc');
    const image = pixels(canvas, ctx);
    const palette = quantize(image.data, 256, { format: 'rgba4444' });
    const index = applyPalette(image.data, palette, 'rgba4444');
    index.forEach((colour, i) => image.data.set(palette[colour].length === 4 ? palette[colour] : [...palette[colour], 255], i * 4));
    ctx.putImageData(image, 0, 0);
  }
  const blob = await toBlob(canvas, ext, 0.6);
  // Never hand back something bigger than what came in
  return blob.size < source.blob.size ? blob : source.blob;
}

function grayscale({ data }) {
  for (let i = 0; i < data.length; i += 4) {
    const light = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    data[i] = data[i + 1] = data[i + 2] = light;
  }
}

// Brightness, contrast and saturation as multipliers around 1
export function adjustPixels({ data }, { brightness = 1, contrast = 1, saturation = 1 }) {
  for (let i = 0; i < data.length; i += 4) {
    const light = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    for (let c = 0; c < 3; c++) {
      let value = light + (data[i + c] - light) * saturation;
      value = (value - 128) * contrast + 128;
      data[i + c] = value * brightness;
    }
  }
}

// Boxes and strokes are shares (0 to 1) of the picture, as the editors report them
async function edit(source, { crop, redact, strokes, adjust }) {
  let [canvas, ctx] = await load(source);
  if (adjust) {
    const image = pixels(canvas, ctx);
    adjustPixels(image, adjust);
    ctx.putImageData(image, 0, 0);
  }
  if (redact?.length) {
    ctx.fillStyle = '#000';
    for (const box of redact)
      ctx.fillRect(
        Math.floor(box.x * canvas.width),
        Math.floor(box.y * canvas.height),
        Math.ceil(box.w * canvas.width),
        Math.ceil(box.h * canvas.height)
      );
  }
  if (strokes?.length) {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(3, canvas.width / 160);
    for (const { color, points } of strokes) {
      ctx.strokeStyle = color;
      ctx.beginPath();
      points.forEach((p, i) => ctx[i ? 'lineTo' : 'moveTo'](p.x * canvas.width, p.y * canvas.height));
      ctx.stroke();
    }
  }
  if (crop) {
    const [cut, cutCtx] = canvasOf(crop.w * canvas.width, crop.h * canvas.height);
    cutCtx.drawImage(canvas, -crop.x * canvas.width, -crop.y * canvas.height);
    canvas = cut;
  }
  return toBlob(canvas, keepExt(source.name));
}

async function frame(source) {
  const [picture] = await load(source);
  const pad = Math.round(Math.max(picture.width, picture.height) * 0.08);
  const [canvas, ctx] = canvasOf(picture.width + pad * 2, picture.height + pad * 2);
  const wash = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
  wash.addColorStop(0, '#c9d6ff');
  wash.addColorStop(1, '#f6d5f7');
  ctx.fillStyle = wash;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.shadowColor = 'rgb(0 0 0 / 0.3)';
  ctx.shadowBlur = pad / 2;
  ctx.shadowOffsetY = pad / 6;
  ctx.drawImage(picture, pad, pad);
  return toBlob(canvas, 'png');
}

async function collage(sources) {
  const cell = 640;
  const columns = Math.ceil(Math.sqrt(sources.length));
  const rows = Math.ceil(sources.length / columns);
  const gap = 16;
  const [canvas, ctx] = canvasOf(columns * cell + (columns + 1) * gap, rows * cell + (rows + 1) * gap);
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  for (const [i, source] of sources.entries()) {
    const [picture] = await load(source);
    const side = Math.min(picture.width, picture.height);
    const x = gap + (i % columns) * (cell + gap);
    const y = gap + Math.floor(i / columns) * (cell + gap);
    ctx.drawImage(picture, (picture.width - side) / 2, (picture.height - side) / 2, side, side, x, y, cell, cell);
  }
  return toBlob(canvas, 'png');
}

export async function readQr(source) {
  const { default: jsQR } = await import('jsqr');
  const [canvas, ctx] = await load(source, { maxSide: 1600 });
  const image = pixels(canvas, ctx);
  return jsQR(image.data, image.width, image.height)?.data ?? null;
}

export async function runImage(item, sources, options) {
  note = options.onNote;
  if (options.edit) return Promise.all(sources.map(source => edit(source, options.edit)));
  if (item.kind === 'convert') return Promise.all(sources.map(source => convertOne(source, item.ext)));
  if (item.id === 'collage') return [await collage(sources)];
  const one = {
    compress,
    frame,
    resize: async source => {
      const [picture] = await load(source);
      const [half, ctx] = canvasOf(picture.width / 2, picture.height / 2);
      ctx.drawImage(picture, 0, 0, half.width, half.height);
      return toBlob(half, keepExt(source.name));
    },
    grayscale: async source => {
      const [canvas, ctx] = await load(source);
      const image = pixels(canvas, ctx);
      grayscale(image);
      ctx.putImageData(image, 0, 0);
      return toBlob(canvas, keepExt(source.name));
    },
  }[item.id];
  return Promise.all(sources.map(one));
}
