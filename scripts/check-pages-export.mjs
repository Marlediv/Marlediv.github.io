import { readFileSync, readdirSync, statSync } from 'node:fs';
import { isAbsolute, relative, resolve, sep } from 'node:path';

const root = resolve(process.argv[2] ?? 'out');
const origin = new URL(process.env.NEXT_PUBLIC_SITE_URL || 'https://marlediv.github.io').origin;
const errors = new Set();

function nonEmptyFile(path) {
  try {
    const stat = statSync(path);
    return stat.isFile() && stat.size > 0;
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return false;
    throw error;
  }
}

function requireFile(path) {
  const fullPath = resolve(root, path);
  if (!nonEmptyFile(fullPath)) {
    errors.add(`${path}: Datei fehlt oder ist leer.`);
    return false;
  }
  return true;
}

function hasPngStructure(data) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  if (data.length < 45 || !data.subarray(0, 8).equals(signature)) return false;
  if (data.readUInt32BE(8) !== 13 || data.toString('ascii', 12, 16) !== 'IHDR') return false;
  if (data.readUInt32BE(16) === 0 || data.readUInt32BE(20) === 0) return false;

  let hasImageData = false;
  for (let offset = 33; offset + 12 <= data.length;) {
    const length = data.readUInt32BE(offset);
    const type = data.toString('ascii', offset + 4, offset + 8);
    const next = offset + length + 12;
    if (next > data.length) return false;
    if (type === 'IDAT' && length > 0) hasImageData = true;
    if (type === 'IEND') return length === 0 && next === data.length && hasImageData;
    offset = next;
  }
  return false;
}

function localTarget(raw, base) {
  const value = raw.trim();
  if (!value || value.startsWith('#')) return null;
  let url;
  try {
    url = new URL(value.replaceAll('&amp;', '&'), base);
  } catch {
    return null;
  }
  if (url.origin !== origin || !['http:', 'https:'].includes(url.protocol)) return null;
  return url.pathname;
}

function checkTarget(source, raw, target) {
  try {
    const path = resolve(root, `.${decodeURIComponent(target)}`);
    const fromRoot = relative(root, path);
    if (fromRoot === '..' || fromRoot.startsWith(`..${sep}`) || isAbsolute(fromRoot)) {
      errors.add(`${source}: ${raw} liegt außerhalb des Exports.`);
      return;
    }
    const candidates = target.endsWith('/') ? [resolve(path, 'index.html')] : [path, resolve(path, 'index.html')];
    if (!candidates.some(nonEmptyFile)) {
      errors.add(`${source}: ${raw} → ${target} fehlt im Export oder ist leer.`);
    }
  } catch (error) {
    if (!(error instanceof URIError)) throw error;
    errors.add(`${source}: ${raw} hat einen ungültig kodierten Pfad.`);
  }
}

// Bewusst nur direkte, statische Referenzen aus dem generierten HTML prüfen:
// Navigation, Skripte und Styles/Preloads; weder externes Netz noch JS-Laufzeit.
function checkReferences(source) {
  const path = '/' + source.replace(/index\.html$/, '');
  const base = new URL(path, origin);
  const html = readFileSync(resolve(root, source), 'utf8');
  for (const match of html.matchAll(/<!--[^]*?-->|<(?<tag>a|link|script|img)\b(?<attrs>(?:"[^"]*"|'[^']*'|[^'">])*)>/gi)) {
    if (!match.groups.tag) continue;
    const tag = match.groups.tag.toLowerCase();
    const attrs = new Map(
      Array.from(match.groups.attrs.matchAll(/(?:^|\s)([\w:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=`<>]+)))?/g),
        ([, key, double, single, plain]) => [key.toLowerCase(), double ?? single ?? plain ?? '']),
    );
    if (tag === 'link' && !['stylesheet', 'preload', 'modulepreload', 'icon'].some(
      (rel) => (attrs.get('rel') ?? '').toLowerCase().split(/\s+/).includes(rel),
    )) continue;
    const raw = attrs.get(tag === 'script' || tag === 'img' ? 'src' : 'href');
    if (raw === undefined) continue;
    const target = localTarget(raw, base);
    if (target !== null) checkTarget(source, raw, target);
  }
}

const pages = ['index.html', 'projekte/index.html', 'kontakt/index.html'];
try {
  const detail = readdirSync(resolve(root, 'projekte'), { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('_'))
    .map((entry) => `projekte/${entry.name}/index.html`)
    .sort()
    .find((path) => nonEmptyFile(resolve(root, path)));
  if (detail) pages.push(detail);
  else errors.add('projekte/: Keine nicht leere Projekt-Detailseite im Export gefunden.');
} catch (error) {
  if (error.code !== 'ENOENT' && error.code !== 'ENOTDIR') throw error;
  errors.add('projekte/: Exportverzeichnis für Projekt-Details fehlt.');
}
for (const page of pages) if (requireFile(page)) checkReferences(page);
for (const file of ['sitemap.xml', 'robots.txt']) requireFile(file);
if (requireFile('og-image.png') && !hasPngStructure(readFileSync(resolve(root, 'og-image.png')))) {
  errors.add('og-image.png: Kein vollständiges PNG mit Bilddaten.');
}

if (errors.size > 0) {
  console.error(`Pages-Export fehlerhaft (${root}):\n- ${[...errors].join('\n- ')}`);
  process.exitCode = 1;
} else {
  console.log(`Pages-Export OK: ${pages.length} HTML-Seiten und lokale Referenzen, Sitemap, robots.txt und PNG geprüft.`);
}
