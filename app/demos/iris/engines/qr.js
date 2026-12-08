// A real, scannable QR code for the text or link in a file
import qrcode from 'qrcode-generator';
import { linkIn } from './data';
import { EngineError } from './errors';

export async function makeQr(source) {
  const ext = source.name.slice(source.name.lastIndexOf('.') + 1).toLowerCase();
  const text = linkIn(await source.blob.text(), ext);
  qrcode.stringToBytes = value => Array.from(new TextEncoder().encode(value));
  const code = qrcode(0, 'M');
  try {
    code.addData(text);
    code.make();
  } catch {
    throw new EngineError(`${source.name} holds too much text for one QR code`);
  }
  const count = code.getModuleCount();
  // Four empty modules round the edge, which scanners need
  const cell = Math.max(4, Math.floor(640 / (count + 8)));
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = (count + 8) * cell;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#000';
  for (let row = 0; row < count; row++)
    for (let col = 0; col < count; col++)
      if (code.isDark(row, col)) ctx.fillRect((col + 4) * cell, (row + 4) * cell, cell, cell);
  return new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
}
