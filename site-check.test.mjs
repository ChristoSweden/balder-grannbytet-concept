// Site integrity checks for the static Kvartersbyte build.
// Runs after scripts/build-funnel.mjs in the Vercel buildCommand, so a broken
// image path, a missing alt text or an English network error blocks the deploy.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const dist = 'dist';
const pages = ['index.html', 'privacy.html', 'for-arrangorer/index.html', 'moderator/index.html'];
const read = (f) => fs.readFileSync(path.join(dist, f), 'utf8');

// Collect every same-site URL a page references (src, href, srcset entries).
function localRefs(html) {
  const refs = [];
  for (const m of html.matchAll(/\s(?:src|href)="([^"]+)"/g)) refs.push(m[1]);
  for (const m of html.matchAll(/\ssrcset="([^"]+)"/g)) for (const part of m[1].split(',')) refs.push(part.trim().split(/\s+/)[0]);
  return refs.filter((u) => !/^(https?:|mailto:|tel:|#|data:)/.test(u));
}

test('build output exists', () => {
  for (const p of pages) assert.ok(fs.existsSync(path.join(dist, p)), `${p} missing from dist`);
});

for (const page of pages) {
  test(`${page}: every local link, script, style and image resolves`, () => {
    const base = path.posix.dirname('/' + page);
    for (const ref of localRefs(read(page))) {
      const clean = ref.split(/[?#]/)[0];
      if (!clean) continue;
      let target = clean.startsWith('/') ? clean : path.posix.join(base, clean);
      if (target.endsWith('/')) target += 'index.html';
      // Vercel rewrites in vercel.json map these landlord paths to the app shell.
      if (['/finnvedsbostader', '/balder', '/nivika', '/heimstaden', '/varnamo', '/all', '/other'].includes(target)) continue;
      assert.ok(fs.existsSync(path.join(dist, target)), `${page} references ${ref}, which is not in the build`);
    }
  });

  test(`${page}: every image has alt text`, () => {
    for (const m of read(page).matchAll(/<img\b[^>]*>/g)) assert.match(m[0], /\salt="[^"]*"/, `image without alt: ${m[0].slice(0, 80)}`);
  });
}

test('hero photo is local, so the strict CSP (img-src self) allows it', () => {
  const csp = JSON.parse(fs.readFileSync('vercel.json', 'utf8')).headers[0].headers.find((h) => h.key === 'Content-Security-Policy').value;
  assert.match(csp, /img-src 'self'/);
  const html = read('index.html');
  assert.match(html, /\/img\/kb-1600\.webp/);
  assert.doesNotMatch(html, /<img[^>]+src="https?:/);
});

test('images stay light enough for phones (each under 450 KB)', () => {
  for (const f of fs.readdirSync(path.join(dist, 'img'))) {
    const kb = fs.statSync(path.join(dist, 'img', f)).size / 1024;
    assert.ok(kb < 450, `${f} is ${Math.round(kb)} KB`);
  }
});

test('residents never see the raw English "Failed to fetch" message', () => {
  const src = fs.readFileSync('community.js', 'utf8');
  assert.doesNotMatch(src, /textContent=e\.message/);
  const line = src.split('\n').find((l) => l.startsWith('const friendlyError='));
  assert.ok(line, 'friendlyError helper missing');
  const friendlyError = vm.runInNewContext(line.replace(/^const friendlyError=/, '').replace(/;$/, ''));
  assert.match(friendlyError(new TypeError('Failed to fetch')), /^Vi når inte Kvartersbyte/);
  assert.match(friendlyError(new TypeError('Load failed')), /^Vi når inte Kvartersbyte/);
  assert.equal(friendlyError(new Error('Annonsen är reserverad.')), 'Annonsen är reserverad.');
});

test('landlords pay only once the area is open and at least 30 neighbours take part', () => {
  const html = read('for-arrangorer/index.html');
  assert.match(html, /minst 30 grannar i området är med/);
  assert.match(html, /Ingen avgift förrän minst 30 grannar/);
  assert.doesNotMatch(html, /buy\.stripe\.com/);
});
