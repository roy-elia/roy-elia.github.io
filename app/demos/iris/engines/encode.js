// The image formats a browser's canvas cannot write, from raw RGBA pixels: { data, width, height }.

export function encodeBmp({ data, width, height }) {
  const body = width * height * 4;
  const out = new Uint8Array(54 + body);
  const view = new DataView(out.buffer);
  out.set([0x42, 0x4d]);
  view.setUint32(2, out.length, true);
  view.setUint32(10, 54, true);
  view.setUint32(14, 40, true);
  view.setInt32(18, width, true);
  // Negative height: rows run top to bottom
  view.setInt32(22, -height, true);
  view.setUint16(26, 1, true);
  view.setUint16(28, 32, true);
  view.setUint32(34, body, true);
  swapRedBlue(data, out, 54);
  return out;
}

export function encodeTga({ data, width, height }) {
  const out = new Uint8Array(18 + width * height * 4);
  const view = new DataView(out.buffer);
  out[2] = 2; // uncompressed true colour
  view.setUint16(12, width, true);
  view.setUint16(14, height, true);
  out[16] = 32;
  out[17] = 0x28; // 8 alpha bits, top-left origin
  swapRedBlue(data, out, 18);
  return out;
}

// Baseline TIFF: little endian, one uncompressed RGBA strip
export function encodeTiff({ data, width, height }) {
  const tags = 11;
  const ifd = 8;
  const bits = ifd + 2 + tags * 12 + 4;
  const pixels = bits + 8;
  const out = new Uint8Array(pixels + data.length);
  const view = new DataView(out.buffer);
  out.set([0x49, 0x49, 42, 0]);
  view.setUint32(4, ifd, true);
  view.setUint16(ifd, tags, true);
  let at = ifd + 2;
  const tag = (id, type, count, value) => {
    view.setUint16(at, id, true);
    view.setUint16(at + 2, type, true);
    view.setUint32(at + 4, count, true);
    if (type === 3 && count === 1) view.setUint16(at + 8, value, true);
    else view.setUint32(at + 8, value, true);
    at += 12;
  };
  tag(256, 4, 1, width);
  tag(257, 4, 1, height);
  tag(258, 3, 4, bits);
  tag(259, 3, 1, 1);
  tag(262, 3, 1, 2);
  tag(273, 4, 1, pixels);
  tag(277, 3, 1, 4);
  tag(278, 4, 1, height);
  tag(279, 4, 1, data.length);
  tag(284, 3, 1, 1);
  tag(338, 3, 1, 2); // unassociated alpha
  for (let i = 0; i < 4; i++) view.setUint16(bits + i * 2, 8, true);
  out.set(data, pixels);
  return out;
}

// An ICO holding one PNG (up to 256 px a side)
export function encodeIco(png, width, height) {
  const out = new Uint8Array(22 + png.length);
  const view = new DataView(out.buffer);
  view.setUint16(2, 1, true);
  view.setUint16(4, 1, true);
  out[6] = width >= 256 ? 0 : width;
  out[7] = height >= 256 ? 0 : height;
  view.setUint16(10, 1, true);
  view.setUint16(12, 32, true);
  view.setUint32(14, png.length, true);
  view.setUint32(18, 22, true);
  out.set(png, 22);
  return out;
}

function swapRedBlue(from, to, offset) {
  for (let i = 0; i < from.length; i += 4) {
    to[offset + i] = from[i + 2];
    to[offset + i + 1] = from[i + 1];
    to[offset + i + 2] = from[i];
    to[offset + i + 3] = from[i + 3];
  }
}
