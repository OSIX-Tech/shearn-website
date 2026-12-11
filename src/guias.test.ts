import { describe, expect, test } from 'vitest';
import template from '../plantillas/guia.html?raw';
import vera from '../public/vera/index.html?raw';
import app from './App.tsx?raw';
import sitemap from '../public/sitemap.xml?raw';
import manifest from '../programadas/manifest.json';

// Guides are hand-written static pages next to /vera (public/vera/<slug>/index.html), copied from
// plantillas/guia.html. The routing test checks their rewrite and sitemap entry; this one checks
// each page itself. No node:fs here: tsc type-checks the tests and there is no @types/node.
// Queued guides (programadas/<slug>/index.html, listed in programadas/manifest.json) get every check
// except the rewrite and the sitemap, so a bad page is caught when it is queued, not the day it goes live.
const HUB = '/vera/guias'; // the list of guides: same template and styles, but not a guide
const pages = import.meta.glob('../public/vera/*/index.html', { as: 'raw', eager: true });
const guides = Object.fromEntries(Object.entries(pages).filter(([file]) => pathOf(file) !== HUB));
const queued = import.meta.glob('../programadas/*/index.html', { as: 'raw', eager: true });
const queue: { slug: string; fecha: string }[] = manifest;
// Lazy glob: only the names of the files served from public/ are read.
const files = Object.keys(import.meta.glob('../public/**/*')).map((f) => f.slice('../public'.length));
// '../public/vera/<slug>/index.html' and '../programadas/<slug>/index.html' are both served at /vera/<slug>.
function pathOf(file: string) {
  return `/vera/${file.split('/').slice(-2, -1)[0]}`;
}
const routes = [
  '/',
  '/vera',
  ...[...app.matchAll(/path="(\/[^"]+)"/g)].map((m) => m[1]),
  ...Object.keys(pages).map(pathOf),
];

const ORG = 'https://weshearn.com/#organization';
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const longDate = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} de ${MONTHS[m - 1]} de ${y}`;
};
const text = (html: string) => html.replace(/<[^>]+>/g, '').trim();

// Copied verbatim from the template into every guide: change them there and in every guide at once.
const SHARED = [
  /<header class="bar">[\s\S]*?<\/header>/,
  /<aside class="breve"[\s\S]*?<\/aside>/,
  /<footer class="foot">[\s\S]*?<\/footer>/,
];

type Node = Record<string, any>;

test('there are guides, and the template has the shared blocks', () => {
  expect(Object.keys(guides).length).toBeGreaterThan(0);
  SHARED.forEach((block) => expect(template).toMatch(block));
});

const slugOf = (path: string) => path.slice('/vera/'.length);

function checkPage(path: string, html: string, fecha?: string) {
  const url = `https://weshearn.com${path}`;
  const title = html.match(/<title>([^<]+)<\/title>/)?.[1] ?? '';
  const description = html.match(/<meta name="description" content="([^"]+)">/)?.[1] ?? '';
  const isQueued = fecha !== undefined;

  describe(`${isQueued ? 'programada ' : ''}${path}`, () => {
    test('has its own title, description, canonical and Open Graph, and no JavaScript', () => {
      expect(title.length).toBeGreaterThan(20);
      expect(title.length).toBeLessThanOrEqual(65);
      expect(vera).not.toContain(`<title>${title}</title>`);
      expect(description.length).toBeGreaterThan(50);
      expect(description.length).toBeLessThanOrEqual(155);
      expect(html).toContain(`<link rel="canonical" href="${url}">`);
      expect(html).toContain(`<meta property="og:url" content="${url}">`);
      expect(html).toContain(`<meta property="og:title" content="${title}">`);
      expect(html).toContain(`<meta property="og:description" content="${description}">`);
      expect(html).toMatch(/<meta property="og:image" content="https:\/\/weshearn\.com\/[^"]+">/);
      expect(html.match(/<script\b[^>]*>/g)).toEqual(['<script type="application/ld+json">']);
    });

    test('has one H1, its author and dates in view, and structured data that matches the page', () => {
      const h1s = [...html.matchAll(/<h1[^>]*>([\s\S]*?)<\/h1>/g)].map((m) => text(m[1]));
      expect(h1s.length).toBe(1);
      const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
      expect(blocks.length).toBe(1);
      const graph: Node[] = JSON.parse(blocks[0][1])['@graph'];
      expect(graph.map((n) => n['@type'])).not.toContain('FAQPage');
      expect(graph.find((n) => n['@id'] === ORG)?.['@type']).toBe('Organization');

      const article = graph.find((n) => n['@type'] === 'Article')!;
      expect(article.headline).toBe(h1s[0]);
      expect(article.description).toBe(description);
      expect(article.mainEntityOfPage).toEqual({ '@id': url });
      expect(article.author).toEqual({ '@id': ORG });
      expect(article.publisher).toEqual({ '@id': ORG });
      const page = graph.find((n) => n['@type'] === 'WebPage')!;
      expect(page['@id']).toBe(url);
      expect(page.name).toBe(title);

      const crumbs: Node[] = graph.find((n) => n['@type'] === 'BreadcrumbList')!.itemListElement;
      expect(crumbs.map((c) => c.item)).toEqual(['https://weshearn.com/vera', url]);
      const nav = html.match(/<nav class="migas"[\s\S]*?<\/nav>/)?.[0] ?? '';
      crumbs.forEach((c) => expect(nav).toContain(c.name));

      // The same dates in the byline and the JSON-LD; published guides also in the sitemap,
      // queued ones also in the manifest (the date the script will check on the day).
      expect(html).toContain(`<p class="firma">Equipo de Vera (Shearn) · Publicado el <time datetime="${article.datePublished}">`);
      for (const date of [article.datePublished, article.dateModified]) {
        expect(date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        expect(html).toContain(`<time datetime="${date}">${longDate(date)}</time>`);
      }
      if (isQueued) {
        expect(article.datePublished).toBe(fecha);
        expect(article.dateModified).toBe(fecha);
      } else {
        const entry = sitemap.split('<url>').find((u) => u.includes(`<loc>${url}</loc>`));
        expect(entry).toContain(`<lastmod>${article.dateModified}</lastmod>`);
      }
    });

    test('links only to pages, sections and files that exist', () => linksExist(html, fecha));

    test('shares the header, «Vera en breve» and the footer with the template', () => {
      SHARED.forEach((block) => expect(html.match(block)?.[0]).toBe(template.match(block)?.[0]));
    });

    test('has no placeholders or leftover notes', () => {
      expect(html).not.toMatch(/\{\{|TODO|XXX|TBD|<!--/);
      expect(html).not.toMatch(/lorem ipsum/i);
    });
  });
}

// A queued page may also link to another queued page that goes live on an earlier date.
const liveBefore = (target: string, fecha?: string) =>
  fecha !== undefined && queue.some((e) => `/vera/${e.slug}` === target && e.fecha < fecha);

function linksExist(html: string, fecha?: string) {
  for (const [, link] of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
    if (/^(https:|mailto:)/.test(link)) continue;
    const [target, fragment] = link.split('#');
    if (target === '') {
      expect(html, link).toContain(`id="${fragment}"`);
      continue;
    }
    expect(routes.includes(target) || files.includes(target) || liveBefore(target, fecha), link).toBe(true);
    if (fragment && target === '/vera') expect(vera, link).toContain(`id="${fragment}"`);
  }
}

for (const [file, html] of Object.entries(guides)) checkPage(pathOf(file), html);

// The queue: programadas/manifest.json lists the pages in programadas/<slug>/ and the day each goes live.
describe('programadas', () => {
  test('the manifest and the folders match, with valid slugs and dates, and nothing already published', () => {
    const slugs = queue.map((e) => e.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    expect(Object.keys(queued).map((f) => slugOf(pathOf(f))).sort()).toEqual([...slugs].sort());
    for (const { slug, fecha } of queue) {
      expect(slug, slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      expect(slug).not.toBe(slugOf(HUB));
      expect(Object.keys(pages).map(pathOf), `${slug} is already published`).not.toContain(`/vera/${slug}`);
      expect(fecha).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(new Date(`${fecha}T00:00:00Z`).toISOString().slice(0, 10), fecha).toBe(fecha);
    }
  });
});

for (const [file, html] of Object.entries(queued)) {
  const path = pathOf(file);
  checkPage(path, html, queue.find((e) => e.slug === slugOf(path))?.fecha ?? 'missing-from-manifest');
}

// /vera/guias: the list between the markers is regenerated by scripts/publicar-programadas.mjs.
describe(HUB, () => {
  const html = pages['../public/vera/guias/index.html'];
  const title = html.match(/<title>([^<]+)<\/title>/)?.[1] ?? '';
  const description = html.match(/<meta name="description" content="([^"]+)">/)?.[1] ?? '';
  const url = `https://weshearn.com${HUB}`;

  test('is a plain page with its own title, description, canonical and one H1', () => {
    expect(title.length).toBeGreaterThan(20);
    expect(title.length).toBeLessThanOrEqual(65);
    expect(description.length).toBeGreaterThan(50);
    expect(description.length).toBeLessThanOrEqual(155);
    expect(html).toContain(`<link rel="canonical" href="${url}">`);
    expect(html).toContain(`<meta property="og:url" content="${url}">`);
    expect([...html.matchAll(/<h1[^>]*>/g)].length).toBe(1);
    expect(html.match(/<script\b[^>]*>/g)).toEqual(['<script type="application/ld+json">']);
    const graph: Node[] = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)![1])['@graph'];
    expect(graph.find((n) => n['@type'] === 'CollectionPage')?.['@id']).toBe(url);
    expect(graph.map((n) => n['@type'])).not.toContain('Article');
  });

  test('lists every published guide, newest first, with its title, description and date', () => {
    const expected = Object.entries(guides)
      .map(([file, page]) => {
        const article = JSON.parse(page.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)![1])['@graph'].find(
          (n: Node) => n['@type'] === 'Article',
        );
        const slug = slugOf(pathOf(file));
        return { slug, headline: article.headline, description: article.description, date: article.datePublished };
      })
      .sort((a, b) => b.date.localeCompare(a.date) || a.slug.localeCompare(b.slug));
    const list = html.match(/<!-- guias:inicio -->\n([\s\S]*?)\n<!-- guias:fin -->/)?.[1] ?? '';
    const items = [...list.matchAll(/<li>\s*<a href="([^"]+)">([^<]+)<\/a>\s*<p>([^<]+)<\/p>\s*<time datetime="([^"]+)">([^<]+)<\/time>\s*<\/li>/g)];
    expect(items.length).toBe(expected.length);
    expect(items.map((m) => [m[1], m[2], m[3], m[4], m[5]])).toEqual(
      expected.map((g) => [`/vera/${g.slug}`, g.headline, g.description, g.date, longDate(g.date)]),
    );
  });

  test('links to existing pages, shares the header, «Vera en breve» and the footer, and has no placeholders', () => {
    linksExist(html);
    SHARED.forEach((block) => expect(html.match(block)?.[0]).toBe(template.match(block)?.[0]));
    expect(html.replace(/<!-- guias:(inicio|fin) -->/g, '')).not.toMatch(/\{\{|TODO|XXX|TBD|<!--/);
  });

  test('is linked from /vera and from the footer shared by every guide', () => {
    expect(vera).toContain(`href="${HUB}"`);
    expect(template).toContain(`<a href="${HUB}">Guías</a>`);
  });
});
