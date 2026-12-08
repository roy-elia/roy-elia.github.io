// Runs the table, data, subtitle and archive conversions over the visitor's files
import * as data from './data';
import { EngineError } from './errors';

const TYPES = {
  json: 'application/json',
  csv: 'text/csv',
  xml: 'application/xml',
  plist: 'application/xml',
  vcf: 'text/vcard',
  txt: 'text/plain',
};
const extOf = name => name.slice(name.lastIndexOf('.') + 1).toLowerCase();
const stem = name => name.replace(/\.[^.]+$/, '');
const made = (words, ext) => ({ blob: new Blob([words], { type: TYPES[ext] ?? 'text/plain' }), words });

export async function sheetsOf(source) {
  const ext = extOf(source.name);
  if (ext === 'csv' || ext === 'tsv')
    return [{ name: stem(source.name), rows: data.parseCsv(await source.blob.text(), ext === 'tsv' ? '\t' : ',') }];
  if (ext !== 'xlsx') throw new EngineError(`The browser demo reads XLSX and CSV. The Mac app reads ${ext.toUpperCase()}`);
  return data.readXlsx(new Uint8Array(await source.blob.arrayBuffer()));
}

async function one(ext, source) {
  const from = extOf(source.name);
  if (['srt', 'vtt', 'ass', 'ssa', 'smi', 'lrc'].includes(from))
    return [made(data.writeCues(data.readCues(await source.blob.text(), from), ext), ext)];
  if (['xlsx', 'xls', 'ods', 'numbers'].includes(from)) {
    const sheets = await sheetsOf(source);
    if (ext === 'json') {
      const records = sheets.map(sheet => [sheet.name, data.rowsToObjects(sheet.rows)]);
      return [made(JSON.stringify(sheets.length > 1 ? Object.fromEntries(records) : records[0][1], null, 2), ext)];
    }
    return sheets.map(sheet => ({
      ...made(data.toCsv(sheet.rows), 'csv'),
      ...(sheets.length > 1 && { name: `${stem(source.name)} ${sheet.name.replace(/[/\\:]/g, '-')}.csv` }),
    }));
  }
  const text = await source.blob.text();
  if (ext === 'vcf') return [made(data.toVcard(data.parseCsv(text, from === 'tsv' ? '\t' : ',')), ext)];
  const value = data.readData(text, from);
  const write = {
    json: () => JSON.stringify(value, null, 2),
    csv: () => data.toCsv(data.objectsToRows(value)),
    xml: () => data.toXml(value),
    plist: () => data.toPlist(value),
  }[ext];
  return [made(write(), ext)];
}

export async function convertData(ext, sources) {
  const out = [];
  for (const source of sources) {
    const results = await one(ext, source);
    // Once one output carries its own name, they all must
    out.push(...results.map(result => ({ name: `${stem(source.name)}.${ext}`, ...result })));
  }
  return out;
}

export async function extractArchives(sources) {
  const out = [];
  for (const source of sources) {
    for (const [name, bytes] of data.extract(new Uint8Array(await source.blob.arrayBuffer()), source.name))
      out.push({ name, blob: new Blob([bytes]) });
  }
  return out;
}
