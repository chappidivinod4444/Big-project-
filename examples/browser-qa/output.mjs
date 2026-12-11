import { lstat, mkdir, mkdtemp, readdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

export async function freshOutput(kind, parent = 'output') {
  if (!/^[a-z]+(?:-[a-z]+)*$/.test(kind)) throw new Error('Invalid run directory prefix.');
  const base = resolve(parent);
  await mkdir(base, { recursive: true });
  return mkdtemp(join(base, kind + '-'));
}

export async function reserveOutput(out) {
  const target = resolve(out);
  await mkdir(target, { recursive: true });
  if (!(await lstat(target)).isDirectory()) {
    throw new Error('Output must be a directory, not a file or symbolic link: ' + target);
  }
  const occupied = () => new Error('Output directory is not empty; choose a new --out: ' + target);
  if ((await readdir(target)).length) throw occupied();
  // Exclusive creation makes simultaneous invocations on an empty directory safe.
  // Keep the marker even on a setup failure so later runs never mix with this one.
  try {
    await writeFile(join(target, '.browser-qa-run'), 'Browser QA reserved this directory.\n', { flag: 'wx' });
  } catch (error) {
    if (error.code === 'EEXIST') throw occupied();
    throw error;
  }
  return target;
}
