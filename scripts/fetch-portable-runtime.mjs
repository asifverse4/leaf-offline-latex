import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdir, readFile, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const NODE_VERSION = '22.24.0';
const TECTONIC_VERSION = '0.17.0';
const tectonicAssets = new Set([
  `tectonic-${TECTONIC_VERSION}-x86_64-pc-windows-msvc.zip`,
  `tectonic-${TECTONIC_VERSION}-aarch64-apple-darwin.tar.gz`,
  `tectonic-${TECTONIC_VERSION}-x86_64-apple-darwin.tar.gz`,
  `tectonic-${TECTONIC_VERSION}-x86_64-unknown-linux-musl.tar.gz`,
  `tectonic-${TECTONIC_VERSION}-aarch64-unknown-linux-musl.tar.gz`,
]);

const nodeArchive = process.env.NODE_ARCHIVE;
const tectonicAsset = process.env.TECTONIC_ASSET;
const outputDir = path.resolve(process.env.RUNTIME_DOWNLOAD_DIR || 'runtime-downloads');
if (!nodeArchive || !/^node-v22\.24\.0-[a-z0-9-]+\.(zip|tar\.xz|tar\.gz)$/.test(nodeArchive)) {
  throw new Error('NODE_ARCHIVE must name a pinned Node.js 22.24.0 archive.');
}
if (!tectonicAssets.has(tectonicAsset)) throw new Error('TECTONIC_ASSET is not an approved Tectonic 0.17.0 release asset.');

await mkdir(outputDir, { recursive: true });
const timeout = AbortSignal.timeout(10 * 60 * 1000);

async function fetchResponse(url, headers = {}) {
  const response = await fetch(url, { headers: { 'user-agent': 'Leaf-portable-release', ...headers }, signal: timeout, redirect: 'follow' });
  if (!response.ok) throw new Error(`Download failed (${response.status}): ${url}`);
  return response;
}

async function fetchText(url, headers = {}, limit = 2 * 1024 * 1024) {
  const response = await fetchResponse(url, headers);
  const declared = Number(response.headers.get('content-length') || 0);
  if (declared > limit) throw new Error(`Unexpectedly large metadata response from ${url}`);
  const text = await response.text();
  if (Buffer.byteLength(text, 'utf8') > limit) throw new Error(`Metadata response exceeded the limit from ${url}`);
  return text;
}

async function download(url, destination, maxBytes) {
  const response = await fetchResponse(url, { accept: 'application/octet-stream' });
  const declared = Number(response.headers.get('content-length') || 0);
  if (declared > maxBytes) throw new Error(`Refusing oversized runtime archive (${declared} bytes).`);
  if (!response.body) throw new Error(`Missing response body from ${url}`);
  const partial = `${destination}.partial`;
  let received = 0;
  const limiter = new TransformStream({
    transform(chunk, controller) {
      received += chunk.byteLength;
      if (received > maxBytes) throw new Error(`Runtime archive exceeded ${maxBytes} bytes.`);
      controller.enqueue(chunk);
    },
  });
  try {
    await pipeline(Readable.fromWeb(response.body.pipeThrough(limiter)), createWriteStream(partial, { flags: 'w' }));
    await rename(partial, destination);
  } catch (error) {
    await rm(partial, { force: true });
    throw error;
  }
  return received;
}

async function sha256(file) {
  const hash = createHash('sha256');
  const data = await readFile(file);
  hash.update(data);
  return hash.digest('hex');
}

const nodeBase = `https://nodejs.org/dist/v${NODE_VERSION}`;
const shasums = await fetchText(`${nodeBase}/SHASUMS256.txt`, {}, 1024 * 1024);
const nodeLine = shasums.split(/\r?\n/).find(line => {
  const filename = line.slice(66).trim().replace(/^\*/, '');
  return filename === nodeArchive;
});
if (!nodeLine || !/^[a-f0-9]{64}\s/.test(nodeLine)) throw new Error(`Node.js did not publish a SHA-256 entry for ${nodeArchive}.`);
const expectedNodeHash = nodeLine.slice(0, 64);
const nodePath = path.join(outputDir, nodeArchive);
await download(`${nodeBase}/${nodeArchive}`, nodePath, 150 * 1024 * 1024);
if (await sha256(nodePath) !== expectedNodeHash) throw new Error(`Node.js archive checksum mismatch: ${nodeArchive}`);

const releaseApi = 'https://api.github.com/repos/tectonic-typesetting/tectonic/releases/tags/tectonic%400.17.0';
const release = JSON.parse(await fetchText(releaseApi, {
  accept: 'application/vnd.github+json',
  'x-github-api-version': '2022-11-28',
  ...(process.env.GH_TOKEN ? { authorization: `Bearer ${process.env.GH_TOKEN}` } : {}),
}));
const asset = release.assets?.find(entry => entry.name === tectonicAsset && entry.state === 'uploaded');
const digest = asset?.digest?.match(/^sha256:([a-f0-9]{64})$/i)?.[1]?.toLowerCase();
if (!digest) throw new Error(`GitHub did not provide a SHA-256 digest for Tectonic asset ${tectonicAsset}.`);
if (asset.size > 100 * 1024 * 1024) throw new Error(`Refusing oversized Tectonic asset: ${asset.size} bytes.`);
const tectonicPath = path.join(outputDir, tectonicAsset);
await download(asset.browser_download_url, tectonicPath, 100 * 1024 * 1024);
if (await sha256(tectonicPath) !== digest) throw new Error(`Tectonic archive checksum mismatch: ${tectonicAsset}`);

const licenseUrl = 'https://raw.githubusercontent.com/tectonic-typesetting/tectonic/tectonic%400.17.0/LICENSE';
const license = await fetchText(licenseUrl, {}, 64 * 1024);
if (!/MIT License/i.test(license) || !/Permission is hereby granted/i.test(license)) throw new Error('Could not verify the Tectonic MIT license text.');
await import('node:fs/promises').then(({ writeFile }) => writeFile(path.join(outputDir, 'TECTONIC-LICENSE.txt'), license, 'utf8'));

console.log(`Verified Node.js ${NODE_VERSION}: ${nodeArchive} (${expectedNodeHash})`);
console.log(`Verified Tectonic ${TECTONIC_VERSION}: ${tectonicAsset} (${digest})`);
