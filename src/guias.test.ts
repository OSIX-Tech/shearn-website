import { describe, expect, test } from 'vitest';
import template from '../plantillas/guia.html?raw';
import vera from '../public/vera/index.html?raw';
import app from './App.tsx?raw';
import sitemap from '../public/sitemap.xml?raw';

// Guides are hand-written static pages next to /vera (public/vera/<slug>/index.html), copied from
// plantillas/guia.html. The routing test checks their rewrite and sitemap entry; this one checks
// each page itself. No node:fs here: tsc type-checks the tests and there is no @types/node.
const guides = import.meta.glob('../public/vera/*/index.html', { as: 'raw', eager: true });
// Lazy glob: only the names of the files served from public/ are read.
const files = Object.keys(import.meta.glob('../public/**/*')).map((f) => f.slice('../public'.length));
const pathOf = (file: string) => file.slice('../public'.length, -'/index.html'.length);
const routes = [
  '/',
  '/vera',
  ...[...app.matchAll(/path="(\/[^"]+)"/g)].map((m) => m[1]),
  ...Object.keys(guides).map(pathOf),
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

for (const [file, html] of Object.entries(guides)) {
  const path = pathOf(file);
  const url = `https://weshearn.com${path}`;
  const title = html.match(/<title>([^<]+)<\/title>/)?.[1] ?? '';
  const description = html.match(/<meta name="description" content="([^"]+)">/)?.[1] ?? '';

  describe(path, () => {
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

      // The same dates in the byline, the JSON-LD and the sitemap.
      expect(html).toContain(`<p class="firma">Equipo de Vera (Shearn) · Publicado el <time datetime="${article.datePublished}">`);
      for (const date of [article.datePublished, article.dateModified]) {
        expect(date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        expect(html).toContain(`<time datetime="${date}">${longDate(date)}</time>`);
      }
      const entry = sitemap.split('<url>').find((u) => u.includes(`<loc>${url}</loc>`));
      expect(entry).toContain(`<lastmod>${article.dateModified}</lastmod>`);
    });

    test('links only to pages, sections and files that exist', () => {
      for (const [, link] of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
        if (/^(https:|mailto:)/.test(link)) continue;
        const [target, fragment] = link.split('#');
        if (target === '') {
          expect(html, link).toContain(`id="${fragment}"`);
          continue;
        }
        expect(routes.includes(target) || files.includes(target), link).toBe(true);
        if (fragment && target === '/vera') expect(vera, link).toContain(`id="${fragment}"`);
      }
    });

    test('shares the header, «Vera en breve» and the footer with the template', () => {
      SHARED.forEach((block) => expect(html.match(block)?.[0]).toBe(template.match(block)?.[0]));
    });

    test('has no placeholders or leftover notes', () => {
      expect(html).not.toMatch(/\{\{|TODO|XXX|TBD|<!--/);
      expect(html).not.toMatch(/lorem ipsum/i);
    });
  });
}
