// Tables, data files, subtitles, archives and links. The parsing is pure so it can be unit tested.
import { gunzipSync, strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { EngineError } from './errors';

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decode = text =>
  text.replace(/&(#x?[0-9a-f]+|\w+);/gi, (all, code) => {
    if (code[0] === '#') return String.fromCodePoint(code[1] === 'x' ? parseInt(code.slice(2), 16) : Number(code.slice(1)));
    return ENTITIES[code] ?? all;
  });
const escape = value => String(value).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// --- Tables: rows of strings ---

export function parseCsv(text, separator = ',') {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  const source = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    if (quoted) {
      if (c === '"' && source[i + 1] === '"') cell += source[++i];
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && !cell) quoted = true;
    else if (c === separator) {
      row.push(cell);
      cell = '';
    } else if (c === '\n') {
      rows.push([...row, cell]);
      row = [];
      cell = '';
    } else if (c !== '\r') cell += c;
  }
  if (cell || row.length) rows.push([...row, cell]);
  return rows;
}

const csvCell = value => (/[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value);
export const toCsv = rows => `${rows.map(row => row.map(csvCell).join(',')).join('\r\n')}\r\n`;

export function rowsToObjects([head = [], ...body]) {
  const keys = head.map((key, i) => key || `column ${i + 1}`);
  return body.map(row => Object.fromEntries(keys.map((key, i) => [key, row[i] ?? ''])));
}

export function objectsToRows(value) {
  const list = Array.isArray(value) ? value : [value];
  if (!list.length || list.some(item => !item || typeof item !== 'object' || Array.isArray(item)))
    throw new EngineError('CSV needs a list of records, such as [{ "name": "Ada" }]');
  const keys = [...new Set(list.flatMap(Object.keys))];
  const cell = v => (v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v));
  return [keys, ...list.map(item => keys.map(key => cell(item[key])))];
}

export const tableBlocks = (rows, title) => [
  ...(title ? [{ type: 'h2', text: title }] : []),
  ...rows.map(row => ({ type: 'p', text: row.join('  |  ') })).filter(block => block.text.trim()),
];

// --- vCard ---

const vText = value => String(value).replace(/([\\,;])/g, '\\$1').replace(/\r?\n/g, '\\n');
const unVText = value => value.replace(/\\n/gi, '\n').replace(/\\([\\,;])/g, '$1');
const VCARD = [
  ['name', 'FN', /^(full ?name|name|fn)$/i],
  ['email', 'EMAIL', /^e-?mail/i],
  ['phone', 'TEL', /^(phone|tel|mobile)/i],
  ['company', 'ORG', /^(company|organi[sz]ation|org)$/i],
  ['title', 'TITLE', /^(title|role|job ?title)$/i],
];

export function toVcard(rows) {
  const records = rowsToObjects(rows);
  const column = pattern => Object.keys(records[0] ?? {}).find(key => pattern.test(key));
  const found = VCARD.map(([, tag, pattern]) => [tag, column(pattern)]).filter(([, key]) => key);
  if (!found.some(([tag]) => tag === 'FN')) throw new EngineError('A vCard needs a “name” column');
  return records
    .map(record => {
      const lines = found.filter(([, key]) => record[key]).map(([tag, key]) => `${tag}:${vText(record[key])}`);
      return ['BEGIN:VCARD', 'VERSION:3.0', ...lines, 'END:VCARD'].join('\r\n');
    })
    .join('\r\n')
    .concat('\r\n');
}

export function readVcard(text) {
  const cards = [...text.replace(/\r?\n[ \t]/g, '').matchAll(/BEGIN:VCARD([\s\S]*?)END:VCARD/gi)];
  if (!cards.length) throw new EngineError('No contacts found in that vCard');
  return cards.map(([, body]) => {
    const record = {};
    for (const line of body.split(/\r?\n/)) {
      const match = /^(?:[\w-]+\.)?([A-Z]+)[^:]*:(.*)$/i.exec(line);
      const field = match && VCARD.find(([, tag]) => tag === match[1].toUpperCase());
      if (field) record[field[0]] ??= unVText(match[2]);
    }
    return record;
  });
}

// --- XML and property lists ---

const tagName = key => key.replace(/[^\w.-]/g, '_').replace(/^(?![A-Za-z_])/, '_');

function xmlNode(name, value, depth) {
  const pad = '  '.repeat(depth);
  if (Array.isArray(value)) return value.map(item => xmlNode(name, item, depth)).join('');
  if (value && typeof value === 'object')
    return `${pad}<${name}>\n${Object.entries(value).map(([k, v]) => xmlNode(tagName(k), v, depth + 1)).join('')}${pad}</${name}>\n`;
  return `${pad}<${name}>${escape(value ?? '')}</${name}>\n`;
}
export const toXml = value =>
  `<?xml version="1.0" encoding="UTF-8"?>\n${xmlNode('root', Array.isArray(value) ? { item: value } : value, 0)}`;

function plistNode(value) {
  if (Array.isArray(value)) return `<array>${value.map(plistNode).join('')}</array>`;
  if (value && typeof value === 'object')
    return `<dict>${Object.entries(value).map(([k, v]) => `<key>${escape(k)}</key>${plistNode(v)}`).join('')}</dict>`;
  if (typeof value === 'boolean') return value ? '<true/>' : '<false/>';
  if (typeof value === 'number') return Number.isInteger(value) ? `<integer>${value}</integer>` : `<real>${value}</real>`;
  return `<string>${escape(value ?? '')}</string>`;
}
export const toPlist = value =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0">${plistNode(value)}</plist>\n`;

// The browser's own XML parser reads these two
function parseXml(text) {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.querySelector('parsererror')) throw new EngineError('That XML doesn’t parse');
  return doc.documentElement;
}

function fromXml(node) {
  const children = [...node.children];
  if (!children.length) return node.textContent;
  const out = {};
  for (const child of children) {
    const value = fromXml(child);
    if (!(child.tagName in out)) out[child.tagName] = value;
    else out[child.tagName] = [].concat(out[child.tagName], value);
  }
  return out;
}

function fromPlist(node) {
  const children = [...node.children];
  if (node.tagName === 'dict') {
    const out = {};
    for (let i = 0; i + 1 < children.length; i += 2) out[children[i].textContent] = fromPlist(children[i + 1]);
    return out;
  }
  if (node.tagName === 'array') return children.map(fromPlist);
  if (node.tagName === 'integer' || node.tagName === 'real') return Number(node.textContent);
  if (node.tagName === 'true' || node.tagName === 'false') return node.tagName === 'true';
  return node.textContent;
}

export function readData(text, ext) {
  if (ext === 'csv' || ext === 'tsv') return rowsToObjects(parseCsv(text, ext === 'tsv' ? '\t' : ','));
  if (ext === 'vcf') return readVcard(text);
  if (ext === 'json') {
    try {
      return JSON.parse(text);
    } catch (error) {
      throw new EngineError(`That JSON doesn’t parse: ${error.message}`);
    }
  }
  if (ext === 'plist') {
    if (text.startsWith('bplist')) throw new EngineError('That is a binary property list. The Mac app reads it');
    const root = parseXml(text);
    return fromPlist(root.firstElementChild);
  }
  const root = parseXml(text);
  return { [root.tagName]: fromXml(root) };
}

// --- Excel ---

const column = ref => [...ref.replace(/\d+$/, '')].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
const texts = xml => decode([...xml.matchAll(/<t(?: [^>]*)?>([\s\S]*?)<\/t>/g)].map(m => m[1]).join(''));
const attribute = (tag, name) => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];

// Every sheet's cells as text. Number formats are not applied, so a date shows as its serial number
export function readXlsx(data) {
  let files;
  try {
    files = unzipSync(data);
  } catch {
    throw new EngineError('That file doesn’t open as an Excel workbook');
  }
  const read = path => (files[path] ? strFromU8(files[path]) : '');
  const shared = [...read('xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => texts(m[1]));
  const targets = Object.fromEntries(
    [...read('xl/_rels/workbook.xml.rels').matchAll(/<Relationship\b[^>]*>/g)].map(([tag]) => [attribute(tag, 'Id'), attribute(tag, 'Target')])
  );
  const sheets = [...read('xl/workbook.xml').matchAll(/<sheet\b[^>]*>/g)].map(([tag]) => {
    const target = targets[attribute(tag, 'r:id')] ?? '';
    const xml = read(target.startsWith('/') ? target.slice(1) : `xl/${target}`);
    const rows = [...xml.matchAll(/<row\b[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)].map(([, body = '']) => {
      const cells = [];
      for (const [, open, inner = ''] of body.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const type = attribute(open, 't');
        const raw = /<v>([\s\S]*?)<\/v>/.exec(inner)?.[1] ?? '';
        const value = type === 's' ? shared[Number(raw)] ?? '' : type === 'inlineStr' ? texts(inner) : type === 'b' ? (raw === '1' ? 'TRUE' : 'FALSE') : decode(raw);
        const ref = attribute(open, 'r');
        cells[ref ? column(ref) : cells.length] = value;
      }
      return Array.from(cells, value => value ?? '');
    });
    return { name: decode(attribute(tag, 'name') ?? 'Sheet'), rows: rows.filter(row => row.some(Boolean)) };
  });
  if (!sheets.some(sheet => sheet.rows.length)) throw new EngineError('That workbook has no cells to convert');
  return sheets.filter(sheet => sheet.rows.length);
}

// --- Subtitles: cues of { start, end, text } in seconds ---

const seconds = stamp => stamp.trim().replace(',', '.').split(':').reduce((total, part) => total * 60 + Number(part), 0);
const stamp = (value, comma, hourDigits = 2, places = 3) => {
  const scale = 10 ** places;
  const units = Math.round(value * scale);
  const whole = Math.floor(units / scale);
  const pad = (n, width = 2) => String(n).padStart(width, '0');
  return `${pad(Math.floor(whole / 3600), hourDigits)}:${pad(Math.floor(whole / 60) % 60)}:${pad(whole % 60)}${comma ? ',' : '.'}${pad(units % scale, places)}`;
};
const plain = text => text.replace(/<[^>]*>|\{\\[^}]*\}/g, '').trim();

const READ_CUES = {
  srt: text =>
    text.split(/\r?\n\s*\r?\n/).flatMap(block => {
      const lines = block.trim().split(/\r?\n/);
      const at = lines.findIndex(line => line.includes('-->'));
      if (at < 0) return [];
      const [start, end] = lines[at].split('-->');
      return [{ start: seconds(start), end: seconds(end.trim().split(/\s+/)[0]), text: plain(lines.slice(at + 1).join('\n')) }];
    }),
  ass: text =>
    [...text.matchAll(/^Dialogue:\s*(.*)$/gm)].map(([, line]) => {
      const parts = line.split(',');
      return { start: seconds(parts[1]), end: seconds(parts[2]), text: plain(parts.slice(9).join(',').replace(/\\N/gi, '\n')) };
    }),
  smi: text => {
    const marks = [...text.matchAll(/<SYNC\s+Start=(\d+)[^>]*>([\s\S]*?)(?=<SYNC|<\/BODY|$)/gi)];
    return marks
      .map(([, at, body], i) => ({
        start: Number(at) / 1000,
        end: Number(marks[i + 1]?.[1] ?? Number(at) + 3000) / 1000,
        text: decode(plain(body.replace(/<br\s*\/?>/gi, '\n').replace(/&nbsp;/gi, ' '))),
      }))
      .filter(cue => cue.text);
  },
  lrc: text => {
    const cues = [...text.matchAll(/^\[(\d+):(\d+(?:\.\d+)?)\](.*)$/gm)].map(([, m, s, line]) => ({ start: Number(m) * 60 + Number(s), text: line.trim() }));
    return cues.map((cue, i) => ({ ...cue, end: cues[i + 1]?.start ?? cue.start + 3 })).filter(cue => cue.text);
  },
};
READ_CUES.vtt = READ_CUES.srt;
READ_CUES.ssa = READ_CUES.ass;

export function readCues(text, ext) {
  const cues = READ_CUES[ext]?.(text.replace(/^\uFEFF/, '')) ?? [];
  if (!cues.length) throw new EngineError(`No captions found in that ${ext.toUpperCase()} file`);
  return cues;
}

const ass = (cues, ssa) => {
  const time = value => stamp(value, false, 1, 2);
  return [
    '[Script Info]',
    `ScriptType: v4.00${ssa ? '' : '+'}`,
    '',
    '[Events]',
    `Format: ${ssa ? 'Marked' : 'Layer'}, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text`,
    ...cues.map(c => `Dialogue: ${ssa ? 'Marked=0' : '0'},${time(c.start)},${time(c.end)},Default,,0,0,0,,${c.text.replace(/\n/g, '\\N')}`),
    '',
  ].join('\n');
};

const WRITE_CUES = {
  srt: cues => cues.map((c, i) => `${i + 1}\n${stamp(c.start, true)} --> ${stamp(c.end, true)}\n${c.text}\n`).join('\n'),
  vtt: cues => `WEBVTT\n\n${cues.map(c => `${stamp(c.start)} --> ${stamp(c.end)}\n${c.text}\n`).join('\n')}`,
  ass: cues => ass(cues, false),
  ssa: cues => ass(cues, true),
  smi: cues =>
    `<SAMI>\n<BODY>\n${cues.map(c => `<SYNC Start=${Math.round(c.start * 1000)}><P>${escape(c.text).replace(/\n/g, '<br>')}\n<SYNC Start=${Math.round(c.end * 1000)}><P>&nbsp;`).join('\n')}\n</BODY>\n</SAMI>\n`,
  lrc: cues =>
    `${cues.map(c => `[${String(Math.floor(c.start / 60)).padStart(2, '0')}:${(c.start % 60).toFixed(2).padStart(5, '0')}]${c.text.replace(/\n/g, ' ')}`).join('\n')}\n`,
};
export const writeCues = (cues, ext) => WRITE_CUES[ext](cues);

// --- Archives ---

const MAX_ENTRIES = 12;
const MAX_UNPACKED = 100_000_000;

function readTar(data) {
  const entries = [];
  const field = (at, length) => strFromU8(data.subarray(at, at + length)).split('\0')[0];
  for (let at = 0; at + 512 <= data.length && data[at]; ) {
    const size = parseInt(field(at + 124, 12).trim(), 8) || 0;
    const type = field(at + 156, 1);
    if (type === '' || type === '0') entries.push([field(at, 100), data.subarray(at + 512, at + 512 + size)]);
    at += 512 + Math.ceil(size / 512) * 512;
  }
  return entries;
}

// [[name, bytes]] with folders dropped from the names. Sizes are checked before unpacking
export function extract(data, fileName) {
  const lower = fileName.toLowerCase();
  const tooBig = () => new EngineError(`${fileName} unpacks to more than ${MAX_UNPACKED / 1e6} MB, too big for the browser demo`);
  const junk = name => name.endsWith('/') || /(^|\/)(__MACOSX\/|\.DS_Store$|\._)/.test(name);
  let entries;
  try {
    if (lower.endsWith('.zip') || lower.endsWith('.cbz')) {
      let total = 0;
      entries = Object.entries(
        unzipSync(data, {
          filter: file => {
            if (junk(file.name)) return false;
            total += file.originalSize;
            if (total > MAX_UNPACKED) throw tooBig();
            return true;
          },
        })
      );
    } else if (/\.(tar|tgz|gz)$/.test(lower)) {
      let bytes = data;
      if (/gz$/.test(lower)) {
        // A gzip file ends with its unpacked size
        const size = new DataView(data.buffer, data.byteOffset + data.length - 4, 4).getUint32(0, true);
        if (size > MAX_UNPACKED) throw tooBig();
        bytes = gunzipSync(data);
      }
      entries = /\.(tar|tgz|tar\.gz)$/.test(lower) ? readTar(bytes).filter(([name]) => !junk(name)) : [[fileName.replace(/\.gz$/i, ''), bytes]];
    }
  } catch (error) {
    if (error instanceof EngineError) throw error;
    throw new EngineError(`${fileName} doesn’t open as an archive`);
  }
  if (!entries) throw new EngineError('The browser demo opens ZIP, TAR and GZ. The Mac app opens more');
  if (!entries.length) throw new EngineError(`${fileName} is empty`);
  if (entries.length > MAX_ENTRIES) throw new EngineError(`${fileName} holds ${entries.length} files; the demo shows up to ${MAX_ENTRIES}`);
  return entries.map(([name, bytes]) => [name.split('/').pop(), bytes]);
}

// --- Links ---

export function linkIn(text, ext) {
  const link =
    ext === 'url'
      ? /^URL=(.+)$/im.exec(text)?.[1]
      : ext === 'webloc' || ext === 'inetloc'
        ? decode(/<string>([\s\S]*?)<\/string>/.exec(text)?.[1] ?? '')
        : text;
  const trimmed = link?.trim();
  if (!trimmed) throw new EngineError('There is no text or link in that file');
  return trimmed;
}

// --- Example files for the new wheels ---

const workbook = rows => {
  const cell = (value, r, c) => {
    const ref = `${String.fromCharCode(65 + c)}${r + 1}`;
    return typeof value === 'number' ? `<c r="${ref}"><v>${value}</v></c>` : `<c r="${ref}" t="inlineStr"><is><t>${escape(value)}</t></is></c>`;
  };
  const xml = body => strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n${body}`);
  const ns = 'http://schemas.openxmlformats.org';
  return zipSync({
    '[Content_Types].xml': xml(`<Types xmlns="${ns}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`),
    '_rels/.rels': xml(`<Relationships xmlns="${ns}/package/2006/relationships"><Relationship Id="rId1" Type="${ns}/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`),
    'xl/workbook.xml': xml(`<workbook xmlns="${ns}/spreadsheetml/2006/main" xmlns:r="${ns}/officeDocument/2006/relationships"><sheets><sheet name="Trip budget" sheetId="1" r:id="rId1"/></sheets></workbook>`),
    'xl/_rels/workbook.xml.rels': xml(`<Relationships xmlns="${ns}/package/2006/relationships"><Relationship Id="rId1" Type="${ns}/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`),
    'xl/worksheets/sheet1.xml': xml(`<worksheet xmlns="${ns}/spreadsheetml/2006/main"><sheetData>${rows.map((row, r) => `<row r="${r + 1}">${row.map((v, c) => cell(v, r, c)).join('')}</row>`).join('')}</sheetData></worksheet>`),
  });
};

export function exampleFiles() {
  const file = (data, name, type = 'text/plain') => new File([data], name, { type });
  return [
    file(workbook([['Item', 'Cost'], ['Flights', 640], ['Hotel', 410], ['Food', 220]]), 'budget.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'),
    file('name,email,company\r\nAda Park,ada@example.com,Northwind\r\nSam Lee,sam@example.com,"Lee, Inc."\r\n', 'contacts.csv', 'text/csv'),
    file('{\n  "trip": "Lisbon",\n  "days": 4,\n  "booked": true\n}\n', 'trip.json', 'application/json'),
    file('1\n00:00:00,500 --> 00:00:02,500\nThe sun goes down over the water.\n\n2\n00:00:03,000 --> 00:00:05,000\nAnd the lights come on.\n', 'captions.srt'),
    file('[InternetShortcut]\nURL=https://roy-elia.com\n', 'portfolio.url'),
    file(zipSync({ 'hello.txt': strToU8('Hello from inside the zip.\n'), 'list.csv': strToU8('item,done\r\ncamera,yes\r\n') }), 'bundle.zip', 'application/zip'),
  ];
}
