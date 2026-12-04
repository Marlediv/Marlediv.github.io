import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const check = fileURLToPath(new URL('./check-pages-export.mjs', import.meta.url));
// Vollständiges 1 × 1 PNG, unabhängig von Next.js und Netzwerkzugriff.
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aVCsAAAAASUVORK5CYII=', 'base64');

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'pages-export-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  function write(path, value) {
    const file = join(root, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, value);
  }
  write('index.html', '<a href="/projekte/">Projekte</a><a href="https://example.com/fehlend">Extern</a><script src="/_next/static/main.js"></script>');
  write('projekte/index.html', '<a href="./beispiel/?sort=neu#detail">Beispiel</a>');
  write('projekte/beispiel/index.html', '<a href="/kontakt">Kontakt</a>');
  write('kontakt/index.html', '<a href="mailto:test@example.com">Kontakt</a>');
  write('_next/static/main.js', 'void 0;');
  write('sitemap.xml', '<urlset/>');
  write('robots.txt', 'User-agent: *');
  write('og-image.png', png);
  const run = () => spawnSync(process.execPath, [check, root], { encoding: 'utf8' });
  return { root, run, write };
}

test('erkennt einen gültigen Export ohne externe Aufrufe', (t) => {
  const { run } = fixture(t);
  const result = run();
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /4 HTML-Seiten/);
});

test('weist ein fehlendes PNG und einen defekten lokalen Link mit Quellenpfad aus', (t) => {
  const { root, run, write } = fixture(t);
  rmSync(join(root, 'og-image.png'));
  write('kontakt/index.html', '<a href="/fehlt/">Defekt</a>');
  const result = run();
  assert.equal(result.status, 1);
  assert.match(result.stderr, /og-image\.png: Datei fehlt/);
  assert.match(result.stderr, /kontakt\/index\.html: \/fehlt\/.*fehlt im Export/);
});

test('weist ein abgeschnittenes PNG und ein fehlendes Skript aus', (t) => {
  const { root, run, write } = fixture(t);
  rmSync(join(root, '_next/static/main.js'));
  write('og-image.png', png.subarray(0, -12));
  const result = run();
  assert.equal(result.status, 1);
  assert.match(result.stderr, /og-image\.png: Kein vollständiges PNG/);
  assert.match(result.stderr, /index\.html: \/_next\/static\/main\.js.*fehlt im Export/);
});

test('verlangt mindestens eine echte Projekt-Detailseite', (t) => {
  const { root, run } = fixture(t);
  rmSync(join(root, 'projekte/beispiel'), { recursive: true });
  const result = run();
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Keine nicht leere Projekt-Detailseite/);
});
