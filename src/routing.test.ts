import { expect, test } from 'vitest';
import app from './App.tsx?raw';
import vercel from '../vercel.json';
import sitemap from '../public/sitemap.xml?raw';
import robots from '../public/robots.txt?raw';
import notFound from '../public/404.html?raw';
import shell from '../index.html?raw';

// The SPA routes declared in App.tsx, except '/' (served by index.html itself) and the '*' fallback.
const spa_routes = [...app.matchAll(/path="(\/[^"]+)"/g)].map((m) => m[1]);

// The guides: one static page per folder, public/vera/<slug>/index.html, served at /vera/<slug>.
// Lazy glob: only the file names are read.
const guides = Object.keys(import.meta.glob('../public/vera/*/index.html')).map((f) =>
  f.slice('../public'.length, -'/index.html'.length),
);

// Without a catch-all rewrite, a route missing here would be a 404 in production.
test('vercel rewrites /vera, every guide and every SPA route, and nothing else', () => {
  expect(spa_routes.length).toBeGreaterThan(0);
  expect(guides.length).toBeGreaterThan(0);
  const rewrites = Object.fromEntries(vercel.rewrites.map((r) => [r.source, r.destination]));
  expect(Object.keys(rewrites).sort()).toEqual(['/vera', ...guides, ...spa_routes].sort());
  expect(rewrites['/vera']).toBe('/vera/index.html');
  guides.forEach((guide) => expect(rewrites[guide]).toBe(`${guide}/index.html`));
  spa_routes.forEach((route) => expect(rewrites[route]).toBe('/index.html'));
});

test('the sitemap lists every page and robots.txt points to it', () => {
  const urls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  const expected = ['/', '/vera', ...guides, ...spa_routes].map((p) => `https://weshearn.com${p}`);
  expect(urls.sort()).toEqual(expected.sort());
  expect(robots).toContain('Sitemap: https://weshearn.com/sitemap.xml');
  expect(robots).not.toMatch(/^Disallow:\s*\S/m);
});

test('unknown URLs get a 404 page that leads back to the site', () => {
  expect(notFound).toContain('href="/"');
  expect(notFound).toContain('href="/vera"');
});

// index.html is the shell of every SPA route. A crawler that does not run JavaScript only sees what
// is in the HTML, so <noscript> carries the text and the links to the rest of the site. With
// JavaScript on nothing of it is painted, and #root must stay empty (React fills it).
test('the SPA shell has crawlable text and links in <noscript>, and an empty #root', () => {
  const noscript = shell.match(/<noscript>([\s\S]*?)<\/noscript>/)?.[1] ?? '';
  expect(noscript).toMatch(/<h1>[^<]+<\/h1>/);
  const hrefs = [...noscript.matchAll(/<a href="([^"]+)"/g)].map((m) => m[1]);
  ['/vera', '/vera/guias', '/socratic', '/condiciones', '/privacidad', '/aviso-legal'].forEach((href) =>
    expect(hrefs).toContain(href),
  );
  expect(shell).toMatch(/<div id="root"><\/div>/);
});
