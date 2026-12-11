// Pruebas del script de publicación: node --test scripts/*.test.mjs
// Trabajan sobre una copia mínima del repositorio en temporal/ (ignorada por git), nunca en /tmp.
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { afterEach, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { hoyEnMadrid, publicar } from './publicar-programadas.mjs';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = join(REPO, 'scripts', 'publicar-programadas.mjs');
const creadas = [];
afterEach(() => creadas.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

const guia = (slug, { fecha, jsonLd = fecha, visible = fecha, visibleTexto } = {}) => `<!doctype html>
<html lang="es"><head>
<title>Guía de prueba ${slug}</title>
<meta name="description" content="Descripción de prueba de ${slug}, con texto suficiente.">
<link rel="canonical" href="https://weshearn.com/vera/${slug}">
<script type="application/ld+json">
{"@context":"https://schema.org","@graph":[{"@type":"Article","datePublished":"${jsonLd}","dateModified":"${jsonLd}"}]}
</script></head><body><main><article class="guia">
<h1>Título de ${slug}</h1>
<p class="firma">Equipo de Vera (Shearn) · Publicado el <time datetime="${visible}">${visibleTexto ?? '1 de enero de 2030'}</time></p>
</article></main></body></html>
`;

// Copia mínima: vercel.json, sitemap, hub, una guía ya publicada y la cola indicada.
function entorno(cola) {
  mkdirSync(join(REPO, 'temporal'), { recursive: true });
  const raiz = mkdtempSync(join(REPO, 'temporal', 'prueba-publicar-'));
  creadas.push(raiz);
  cpSync(join(REPO, 'vercel.json'), join(raiz, 'vercel.json'));
  mkdirSync(join(raiz, 'public', 'vera', 'guias'), { recursive: true });
  cpSync(join(REPO, 'public', 'sitemap.xml'), join(raiz, 'public', 'sitemap.xml'));
  cpSync(join(REPO, 'public', 'vera', 'guias', 'index.html'), join(raiz, 'public', 'vera', 'guias', 'index.html'));
  cpSync(join(REPO, 'public', 'vera', 'suspenso-matematicas'), join(raiz, 'public', 'vera', 'suspenso-matematicas'), { recursive: true });
  mkdirSync(join(raiz, 'programadas'));
  writeFileSync(join(raiz, 'programadas', 'manifest.json'), `${JSON.stringify(cola.map(({ slug, fecha }) => ({ slug, fecha })), null, 2)}\n`);
  for (const { slug, html } of cola) {
    mkdirSync(join(raiz, 'programadas', slug));
    writeFileSync(join(raiz, 'programadas', slug, 'index.html'), html);
  }
  return raiz;
}

const leer = (raiz, ...p) => readFileSync(join(raiz, ...p), 'utf8');
const estado = (raiz) => ['vercel.json', 'public/sitemap.xml', 'public/vera/guias/index.html', 'programadas/manifest.json'].map((f) => leer(raiz, f));

test('hoyEnMadrid usa la fecha de Madrid, no la de UTC', () => {
  assert.equal(hoyEnMadrid(new Date('2026-12-10T23:30:00Z')), '2026-12-11'); // 00:30 en Madrid (invierno)
  assert.equal(hoyEnMadrid(new Date('2026-07-10T21:30:00Z')), '2026-07-10'); // 23:30 en Madrid (verano)
  assert.equal(hoyEnMadrid(new Date('2026-07-10T22:30:00Z')), '2026-07-11'); // 00:30 en Madrid (verano)
});

test('sin nada vencido no cambia nada y no imprime URLs', () => {
  const raiz = entorno([{ slug: 'futura', fecha: '2030-01-01', html: guia('futura', { fecha: '2030-01-01' }) }]);
  const antes = estado(raiz);
  assert.deepEqual(publicar({ raiz, hoy: '2029-12-31' }), []);
  assert.deepEqual(estado(raiz), antes);
  assert.ok(existsSync(join(raiz, 'programadas', 'futura', 'index.html')));
  const sin = entorno([]);
  assert.deepEqual(publicar({ raiz: sin, hoy: '2030-01-01' }), []);
});

test('una vencida: mueve la carpeta, añade rewrite, sitemap y lista, y vacía el manifiesto; repetir no hace nada', () => {
  const raiz = entorno([{ slug: 'nueva-guia', fecha: '2030-01-01', html: guia('nueva-guia', { fecha: '2030-01-01', visibleTexto: '1 de enero de 2030' }) }]);
  assert.deepEqual(publicar({ raiz, hoy: '2030-01-01' }), ['nueva-guia']);

  assert.ok(existsSync(join(raiz, 'public', 'vera', 'nueva-guia', 'index.html')));
  assert.ok(!existsSync(join(raiz, 'programadas', 'nueva-guia')));
  assert.deepEqual(JSON.parse(leer(raiz, 'programadas', 'manifest.json')), []);

  const vercel = JSON.parse(leer(raiz, 'vercel.json'));
  const regla = vercel.rewrites.filter((r) => r.source === '/vera/nueva-guia');
  assert.deepEqual(regla, [{ source: '/vera/nueva-guia', destination: '/vera/nueva-guia/index.html' }]);
  assert.equal(vercel.rewrites.length, JSON.parse(leer(REPO, 'vercel.json')).rewrites.length + 1);

  const sitemap = leer(raiz, 'public', 'sitemap.xml');
  assert.match(sitemap, /<loc>https:\/\/weshearn\.com\/vera\/nueva-guia<\/loc>\n {4}<lastmod>2030-01-01<\/lastmod>/);
  assert.match(sitemap, /<loc>https:\/\/weshearn\.com\/vera\/guias<\/loc>\n {4}<lastmod>2030-01-01<\/lastmod>/);

  const hub = leer(raiz, 'public', 'vera', 'guias', 'index.html');
  const enlaces = [...hub.matchAll(/<a href="(\/vera\/[^"]+)">/g)].map((m) => m[1]);
  assert.ok(enlaces.indexOf('/vera/nueva-guia') >= 0);
  assert.ok(enlaces.indexOf('/vera/nueva-guia') < enlaces.indexOf('/vera/suspenso-matematicas'), 'la más nueva va primero');
  assert.match(hub, /<h1>Guías de Vera<\/h1>/); // el resto de la página no se toca

  const despues = estado(raiz);
  assert.deepEqual(publicar({ raiz, hoy: '2030-01-02' }), []);
  assert.deepEqual(estado(raiz), despues);
});

test('una fecha que no cuadra falla y no deja cambios a medias, ni siquiera con otra guía válida en la cola', () => {
  const raiz = entorno([
    { slug: 'buena', fecha: '2030-01-01', html: guia('buena', { fecha: '2030-01-01', visibleTexto: '1 de enero de 2030' }) },
    { slug: 'mala', fecha: '2030-01-01', html: guia('mala', { fecha: '2030-01-01', jsonLd: '2030-01-02', visibleTexto: '1 de enero de 2030' }) },
  ]);
  const antes = estado(raiz);
  assert.throws(() => publicar({ raiz, hoy: '2030-01-01' }), /«mala».*datePublished/s);
  assert.deepEqual(estado(raiz), antes);
  assert.ok(existsSync(join(raiz, 'programadas', 'buena', 'index.html')));
  assert.ok(existsSync(join(raiz, 'programadas', 'mala', 'index.html')));
  assert.ok(!existsSync(join(raiz, 'public', 'vera', 'buena')));
});

test('falla si la fecha visible no coincide, si el slug ya está publicado o si es el del hub', () => {
  const visible = entorno([{ slug: 'x', fecha: '2030-01-01', html: guia('x', { fecha: '2030-01-01', visible: '2030-01-03' }) }]);
  assert.throws(() => publicar({ raiz: visible, hoy: '2030-01-01' }), /fecha visible/);
  const repetida = entorno([{ slug: 'suspenso-matematicas', fecha: '2030-01-01', html: guia('suspenso-matematicas', { fecha: '2030-01-01', visibleTexto: '1 de enero de 2030' }) }]);
  assert.throws(() => publicar({ raiz: repetida, hoy: '2030-01-01' }), /ya existe/);
  const hub = entorno([{ slug: 'guias', fecha: '2030-01-01', html: guia('guias', { fecha: '2030-01-01', visibleTexto: '1 de enero de 2030' }) }]);
  assert.throws(() => publicar({ raiz: hub, hoy: '2030-01-01' }), /reservado/);
});

test('desde la línea de órdenes imprime solo las URLs y sale con 1 si falla', async () => {
  const { spawnSync } = await import('node:child_process');
  const ok = entorno([{ slug: 'por-cli', fecha: '2030-01-01', html: guia('por-cli', { fecha: '2030-01-01', visibleTexto: '1 de enero de 2030' }) }]);
  const bien = spawnSync('node', [SCRIPT, '--raiz', ok, '--hoy', '2030-01-01'], { encoding: 'utf8' });
  assert.equal(bien.status, 0);
  assert.equal(bien.stdout, 'https://weshearn.com/vera/por-cli\nhttps://weshearn.com/vera/guias\n');
  const nada = spawnSync('node', [SCRIPT, '--raiz', ok, '--hoy', '2030-01-01'], { encoding: 'utf8' });
  assert.equal(nada.status, 0);
  assert.equal(nada.stdout, '');
  const mal = entorno([{ slug: 'rota', fecha: '2030-01-01', html: guia('rota', { fecha: '2030-01-01', jsonLd: '2029-12-31' }) }]);
  const fallo = spawnSync('node', [SCRIPT, '--raiz', mal, '--hoy', '2030-01-01'], { encoding: 'utf8' });
  assert.equal(fallo.status, 1);
  assert.equal(fallo.stdout, '');
});
