import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const outputArg = process.argv[2];
if (!outputArg) throw new Error('Usage: node scripts/package-pages.mjs <output>');

const output = path.resolve(outputArg);
await mkdir(output, { recursive: true });

for (const file of [
  'app.js', 'index.html', 'manifest.webmanifest', 'pdf-viewer.js',
  'styles.css', 'sw.js',
]) {
  await cp(path.join(ROOT, file), path.join(output, file));
}
for (const directory of ['assets', 'vendor']) {
  await cp(path.join(ROOT, directory), path.join(output, directory), { recursive: true });
}

const indexPath = path.join(output, 'index.html');
const index = await readFile(indexPath, 'utf8');
const localMode = '<meta name="leaf-mode" content="local">';
if (!index.includes(localMode)) throw new Error('The Leaf mode marker is missing from index.html.');
await writeFile(indexPath, index.replace(localMode, '<meta name="leaf-mode" content="static">'), 'utf8');
console.log(`Created static Leaf site in ${output}`);
