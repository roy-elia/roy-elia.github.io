import { zip } from 'fflate';

export async function zipFiles(sources) {
  const entries = {};
  for (const { name, blob } of sources) entries[name] = new Uint8Array(await blob.arrayBuffer());
  const data = await new Promise((resolve, reject) =>
    zip(entries, { level: 6 }, (error, out) => (error ? reject(error) : resolve(out)))
  );
  return new Blob([data], { type: 'application/zip' });
}
