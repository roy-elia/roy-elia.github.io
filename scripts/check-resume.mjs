// Fails (exit 1) if the served résumé still contains a phone number, a tel:
// link, or a claim Roy has not confirmed.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const pdf = fileURLToPath(new URL('../public/roy-elia-resume.pdf', import.meta.url));
const text = execFileSync('pdftotext', ['-layout', pdf, '-'], { encoding: 'utf8' });
const raw = readFileSync(pdf, 'latin1');

const PHONE = /\+?1?\s*\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}/;
const UNCONFIRMED = /5\.4M|290\+|3D product graphics/;

if (PHONE.test(text) || /tel:/i.test(raw)) {
  console.error('Phone number still present in public/roy-elia-resume.pdf');
  process.exit(1);
}
if (UNCONFIRMED.test(text)) {
  console.error('Unconfirmed claim still present in public/roy-elia-resume.pdf');
  process.exit(1);
}
if (!text.includes('Roy Elia')) {
  console.error('Résumé text missing; is the PDF empty?');
  process.exit(1);
}
console.log('Résumé is clean.');
