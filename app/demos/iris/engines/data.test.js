import { strToU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import * as data from './data';

describe('tables', () => {
  it('reads and writes quoted CSV', () => {
    const rows = data.parseCsv('name,company\r\nSam,"Lee, ""Inc"""\r\n');
    expect(rows).toEqual([['name', 'company'], ['Sam', 'Lee, "Inc"']]);
    expect(data.parseCsv(data.toCsv(rows))).toEqual(rows);
  });
  it('turns records into a vCard and back', () => {
    const card = data.toVcard([['name', 'email', 'company'], ['Ada', 'ada@example.com', 'A; B']]);
    expect(card).toContain('FN:Ada');
    expect(data.readVcard(card)).toEqual([{ name: 'Ada', email: 'ada@example.com', company: 'A; B' }]);
  });
  it('refuses a vCard without names and CSV without records', () => {
    expect(() => data.toVcard([['a'], ['1']])).toThrow(/name/);
    expect(() => data.objectsToRows([1, 2])).toThrow(/records/);
  });
  it('reads the example workbook', async () => {
    const [book] = data.exampleFiles();
    const [sheet] = data.readXlsx(new Uint8Array(await book.arrayBuffer()));
    expect(sheet.name).toBe('Trip budget');
    expect(sheet.rows[1]).toEqual(['Flights', '640']);
  });
});

describe('subtitles', () => {
  const srt = '1\n00:00:01,500 --> 00:01:02,000\nHello <i>there</i>\n';
  const cue = { start: 1.5, end: 62, text: 'Hello there' };
  it('round-trips every format', () => {
    for (const ext of ['srt', 'vtt', 'ass', 'ssa', 'smi', 'lrc']) {
      const [back] = data.readCues(data.writeCues(data.readCues(srt, 'srt'), ext), ext);
      expect(back.start, ext).toBe(cue.start);
      expect(back.text, ext).toBe(cue.text);
    }
  });
  it('says when there are no captions', () => {
    expect(() => data.readCues('nothing', 'srt')).toThrow(/No captions/);
  });
});

describe('archives and links', () => {
  it('extracts the example zip', async () => {
    const zip = data.exampleFiles().at(-1);
    const entries = data.extract(new Uint8Array(await zip.arrayBuffer()), zip.name);
    expect(entries.map(([name]) => name)).toEqual(['hello.txt', 'list.csv']);
  });
  it('reads a tar and refuses what it cannot open', () => {
    const tar = new Uint8Array(2048);
    tar.set(strToU8('dir/a.txt'), 0);
    tar.set(strToU8('00000000002'), 124);
    tar[156] = 48;
    tar.set(strToU8('hi'), 512);
    expect(data.extract(tar, 'a.tar').map(([name, bytes]) => [name, bytes.length])).toEqual([['a.txt', 2]]);
    expect(() => data.extract(new Uint8Array(10), 'a.7z')).toThrow(/Mac app/);
    expect(() => data.extract(new Uint8Array(10), 'a.zip')).toThrow(/archive/);
  });
  it('finds the link in a shortcut', () => {
    expect(data.linkIn('[InternetShortcut]\r\nURL=https://roy-elia.com\r\n', 'url')).toBe('https://roy-elia.com');
    expect(() => data.linkIn('  ', 'txt')).toThrow();
  });
});
