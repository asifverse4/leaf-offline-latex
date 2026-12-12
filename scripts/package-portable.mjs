import { cp, chmod, copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const [outputArg, nodeDistArg, tectonicBinaryArg, tectonicLicenseArg, platform] = process.argv.slice(2);
if (!outputArg || !nodeDistArg || !tectonicBinaryArg || !tectonicLicenseArg || !platform) {
  throw new Error('Usage: node scripts/package-portable.mjs <output> <node-dist> <tectonic-binary> <tectonic-license> <platform>');
}
if (!['windows-x64', 'macos-arm64', 'macos-x64', 'linux-x64', 'linux-arm64'].includes(platform)) {
  throw new Error(`Unsupported portable target: ${platform}`);
}

const output = path.resolve(outputArg);
const nodeDist = path.resolve(nodeDistArg);
const tectonicBinary = path.resolve(tectonicBinaryArg);
const tectonicLicense = path.resolve(tectonicLicenseArg);
await mkdir(output, { recursive: true });

const sourceFiles = [
  'app.js', 'index.html', 'manifest.webmanifest', 'pdf-viewer.js', 'server.js',
  'styles.css', 'sw.js', 'package.json', 'README.md', 'CHANGELOG.md', 'SECURITY.md',
  'THIRD_PARTY_NOTICES.md', 'launch.mjs', 'launch-windows.cmd', 'launch-unix.sh',
];
for (const file of sourceFiles) await copyFile(path.join(ROOT, file), path.join(output, file));
for (const directory of ['assets', 'vendor']) await cp(path.join(ROOT, directory), path.join(output, directory), { recursive: true });
try { await copyFile(path.join(ROOT, 'LICENSE'), path.join(output, 'LICENSE')); } catch (error) { if (error.code !== 'ENOENT') throw error; }

const runtimeNode = path.join(output, 'runtime', 'node');
await mkdir(path.dirname(runtimeNode), { recursive: true });
await cp(nodeDist, runtimeNode, { recursive: true });
const runtimeTectonic = path.join(output, 'runtime', 'tectonic');
await mkdir(runtimeTectonic, { recursive: true });
const tectonicName = platform === 'windows-x64' ? 'tectonic.exe' : 'tectonic';
await copyFile(tectonicBinary, path.join(runtimeTectonic, tectonicName));
await copyFile(tectonicLicense, path.join(runtimeTectonic, 'LICENSE'));
if (platform !== 'windows-x64') {
  await chmod(path.join(runtimeNode, 'bin', 'node'), 0o755);
  await chmod(path.join(runtimeTectonic, tectonicName), 0o755);
  await chmod(path.join(output, 'launch-unix.sh'), 0o755);
}

const packageJson = JSON.parse(await readFile(path.join(output, 'package.json'), 'utf8'));
const startHere = `LEAF PORTABLE — ${platform}\n\nThis folder contains the Leaf app, Node.js ${process.env.NODE_RUNTIME_VERSION || '22.24.0'}, and Tectonic ${process.env.TECTONIC_RUNTIME_VERSION || '0.17.0'}. You do not need to install Node.js, npm packages, or a TeX distribution.\n\nStart Leaf:\n${platform === 'windows-x64' ? '  Double-click launch-windows.cmd.' : '  Open a terminal in this folder and run: ./launch-unix.sh'}\n\nPDF compilation: the first compile may need an internet connection while Tectonic fetches the LaTeX packages your project uses. Those files are cached in your user data folder; later builds can work offline. Tectonic is a compact compiler, not a complete preloaded TeX Live mirror.\n\nYour browser projects, shared rooms, and compiler cache are stored outside this folder so updates do not erase them. The app server listens only on this computer by default. Read README.md and SECURITY.md before enabling LAN collaboration.\n`;
await writeFile(path.join(output, 'START-HERE.txt'), startHere, 'utf8');
await writeFile(path.join(output, 'runtime', 'README.txt'), [
  `Leaf portable platform: ${platform}`,
  `Node.js ${process.env.NODE_RUNTIME_VERSION || '22.24.0'} — https://nodejs.org/`,
  `Tectonic ${process.env.TECTONIC_RUNTIME_VERSION || '0.17.0'} — https://tectonic-typesetting.github.io/`,
  'The complete Node.js distribution and Tectonic license are included in this folder.',
  '',
].join('\n'), 'utf8');
packageJson.private = false;
await writeFile(path.join(output, 'package.json'), `${JSON.stringify(packageJson, null, 2)}\n`, 'utf8');
console.log(`Created ${platform} portable package in ${output}`);
