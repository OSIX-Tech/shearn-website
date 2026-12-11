#!/usr/bin/env node
// Publica las guías de programadas/ cuya fecha ya ha llegado (hora de Madrid). Sin dependencias.
// Por cada una: comprueba la página, mueve la carpeta a public/vera/<slug>/, añade su rewrite a
// vercel.json y su entrada al sitemap, regenera la lista de /vera/guias y la quita del manifiesto.
//
// Salida estándar: una URL por línea (las publicadas, más /vera/guias si hubo alguna); vacía si no
// hay nada que publicar. El resto de mensajes va a la salida de error.
// Uso: node scripts/publicar-programadas.mjs [--raiz <carpeta>] [--hoy AAAA-MM-DD]
import { existsSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SITIO = 'https://weshearn.com';
const RESERVADOS = ['guias']; // slugs que no son guías
const INICIO = '<!-- guias:inicio -->';
const FIN = '<!-- guias:fin -->';
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

export const fechaLarga = (iso) => {
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} de ${MESES[m - 1]} de ${y}`;
};

export const hoyEnMadrid = (ahora = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' }).format(ahora);

const quitarTags = (html) => html.replace(/<[^>]+>/g, '').trim();

// Lee de una guía lo que hace falta para la lista y para validar su fecha.
export function leerGuia(html, slug) {
  const h1 = [...html.matchAll(/<h1[^>]*>([\s\S]*?)<\/h1>/g)].map((m) => quitarTags(m[1]));
  const descripcion = html.match(/<meta name="description" content="([^"]+)">/)?.[1];
  const canonica = html.match(/<link rel="canonical" href="([^"]+)">/)?.[1];
  const bloques = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
  let articulo;
  if (bloques.length === 1) {
    try {
      articulo = JSON.parse(bloques[0][1])['@graph']?.find((n) => n['@type'] === 'Article');
    } catch {
      articulo = undefined;
    }
  }
  const firma = html.match(/<p class="firma">[^<]*Publicado el <time datetime="([^"]+)">([^<]+)<\/time>/);
  const problemas = [];
  if (h1.length !== 1) problemas.push(`debe tener un solo H1 y tiene ${h1.length}`);
  if (!descripcion) problemas.push('falta la meta description');
  if (canonica !== `${SITIO}/vera/${slug}`) problemas.push(`la canonical es ${canonica}, no ${SITIO}/vera/${slug}`);
  if (!articulo) problemas.push('falta el JSON-LD de tipo Article (o hay más de un bloque JSON-LD)');
  if (!firma) problemas.push('falta «Publicado el <time datetime>» en la firma');
  return {
    problemas,
    titulo: h1[0],
    descripcion,
    publicada: articulo?.datePublished,
    modificada: articulo?.dateModified,
    firmaIso: firma?.[1],
    firmaTexto: firma?.[2],
  };
}

// Problemas de una página programada para `fecha` (lista vacía si todo cuadra).
export function problemasProgramada(html, slug, fecha) {
  const g = leerGuia(html, slug);
  const p = [...g.problemas];
  if (g.publicada !== fecha) p.push(`datePublished del JSON-LD es ${g.publicada}, no ${fecha}`);
  if (g.modificada !== fecha) p.push(`dateModified del JSON-LD es ${g.modificada}, no ${fecha}`);
  if (g.firmaIso !== fecha) p.push(`la fecha visible (datetime) es ${g.firmaIso}, no ${fecha}`);
  if (g.firmaTexto !== fechaLarga(fecha)) p.push(`la fecha visible dice «${g.firmaTexto}», no «${fechaLarga(fecha)}»`);
  return p;
}

// El <ul> de /vera/guias con todas las guías publicadas, de la más nueva a la más antigua.
export function listaHtml(guias) {
  const ordenadas = [...guias].sort((a, b) => b.fecha.localeCompare(a.fecha) || a.slug.localeCompare(b.slug));
  const items = ordenadas.map(
    (g) =>
      `  <li>\n    <a href="/vera/${g.slug}">${g.titulo}</a>\n    <p>${g.descripcion}</p>\n    <time datetime="${g.fecha}">${fechaLarga(g.fecha)}</time>\n  </li>`,
  );
  return `<ul class="lista-guias">\n${items.join('\n')}\n</ul>`;
}

export function publicar({ raiz, hoy }) {
  const ruta = (...p) => join(raiz, ...p);
  const manifiesto = JSON.parse(readFileSync(ruta('programadas', 'manifest.json'), 'utf8'));
  if (!Array.isArray(manifiesto)) throw new Error('programadas/manifest.json debe ser una lista');

  const vencidas = manifiesto.filter((e) => e.fecha <= hoy);
  if (vencidas.length === 0) return [];

  // 1. Validar todo antes de tocar nada.
  const errores = [];
  const vistos = new Set();
  for (const { slug, fecha } of vencidas) {
    const quien = `«${slug}»`;
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug ?? '')) errores.push(`${quien}: slug no válido`);
    else if (RESERVADOS.includes(slug)) errores.push(`${quien}: slug reservado`);
    else if (vistos.has(slug)) errores.push(`${quien}: repetido en el manifiesto`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha ?? '')) errores.push(`${quien}: fecha no válida (${fecha})`);
    vistos.add(slug);
    if (errores.some((e) => e.startsWith(quien))) continue;
    const origen = ruta('programadas', slug, 'index.html');
    if (!existsSync(origen)) errores.push(`${quien}: no existe programadas/${slug}/index.html`);
    else for (const p of problemasProgramada(readFileSync(origen, 'utf8'), slug, fecha)) errores.push(`${quien}: ${p}`);
    if (existsSync(ruta('public', 'vera', slug))) errores.push(`${quien}: ya existe public/vera/${slug}`);
  }
  if (errores.length > 0) throw new Error(`No se publica nada:\n- ${errores.join('\n- ')}`);

  // 2. Calcular todos los contenidos nuevos en memoria.
  let vercel = readFileSync(ruta('vercel.json'), 'utf8');
  let sitemap = readFileSync(ruta('public', 'sitemap.xml'), 'utf8');
  for (const { slug, fecha } of vencidas) {
    const linea = `    { "source": "/vera/${slug}", "destination": "/vera/${slug}/index.html" },\n`;
    const reglas = [...vercel.matchAll(/^ {4}\{ "source": "\/vera\/[^"]+", "destination": "[^"]+" \},\n/gm)];
    if (reglas.length === 0) throw new Error('vercel.json: no encuentro dónde añadir el rewrite');
    const ultima = reglas[reglas.length - 1];
    const donde = ultima.index + ultima[0].length;
    vercel = vercel.slice(0, donde) + linea + vercel.slice(donde);

    const entrada = `  <url>\n    <loc>${SITIO}/vera/${slug}</loc>\n    <lastmod>${fecha}</lastmod>\n  </url>\n`;
    const entradas = [...sitemap.matchAll(/ {2}<url>\n {4}<loc>https:\/\/weshearn\.com\/vera\/[^<]+<\/loc>\n {4}<lastmod>[^<]+<\/lastmod>\n {2}<\/url>\n/g)];
    if (entradas.length === 0) throw new Error('public/sitemap.xml: no encuentro dónde añadir la entrada');
    const fin = entradas[entradas.length - 1];
    const dondeSitemap = fin.index + fin[0].length;
    sitemap = sitemap.slice(0, dondeSitemap) + entrada + sitemap.slice(dondeSitemap);
  }

  // La lista de /vera/guias: las ya publicadas más las que se publican ahora.
  const publicadas = readdirSync(ruta('public', 'vera'), { withFileTypes: true })
    .filter((d) => d.isDirectory() && !RESERVADOS.includes(d.name) && existsSync(ruta('public', 'vera', d.name, 'index.html')))
    .map((d) => ({ slug: d.name, origen: ruta('public', 'vera', d.name, 'index.html') }));
  for (const { slug } of vencidas) publicadas.push({ slug, origen: ruta('programadas', slug, 'index.html') });
  const guias = publicadas.map(({ slug, origen }) => {
    const g = leerGuia(readFileSync(origen, 'utf8'), slug);
    if (g.problemas.length > 0) throw new Error(`«${slug}»: ${g.problemas.join('; ')}`);
    return { slug, titulo: g.titulo, descripcion: g.descripcion, fecha: g.publicada };
  });
  const indice = readFileSync(ruta('public', 'vera', 'guias', 'index.html'), 'utf8');
  const a = indice.indexOf(INICIO);
  const b = indice.indexOf(FIN);
  if (a === -1 || b < a) throw new Error('public/vera/guias/index.html: faltan los marcadores de la lista');
  const nuevoIndice = `${indice.slice(0, a + INICIO.length)}\n${listaHtml(guias)}\n${indice.slice(b)}`;

  const recientes = vencidas.map((e) => e.fecha).sort();
  const nueva = recientes[recientes.length - 1];
  const reHub = /(<loc>https:\/\/weshearn\.com\/vera\/guias<\/loc>\n {4}<lastmod>)([^<]+)(<\/lastmod>)/;
  const hub = sitemap.match(reHub);
  if (!hub) throw new Error('public/sitemap.xml: falta la entrada de /vera/guias');
  sitemap = sitemap.replace(reHub, `$1${hub[2] > nueva ? hub[2] : nueva}$3`);

  const restantes = manifiesto.filter((e) => !vencidas.includes(e));

  // 3. Escribir.
  for (const { slug } of vencidas) renameSync(ruta('programadas', slug), ruta('public', 'vera', slug));
  writeFileSync(ruta('vercel.json'), vercel);
  writeFileSync(ruta('public', 'sitemap.xml'), sitemap);
  writeFileSync(ruta('public', 'vera', 'guias', 'index.html'), nuevoIndice);
  writeFileSync(ruta('programadas', 'manifest.json'), restantes.length === 0 ? '[]\n' : `${JSON.stringify(restantes, null, 2)}\n`);
  return vencidas.map((e) => e.slug);
}

function principal() {
  const args = process.argv.slice(2);
  const valor = (nombre) => (args.includes(nombre) ? args[args.indexOf(nombre) + 1] : undefined);
  const raiz = resolve(valor('--raiz') ?? join(dirname(fileURLToPath(import.meta.url)), '..'));
  const hoy = valor('--hoy') ?? hoyEnMadrid();
  try {
    const slugs = publicar({ raiz, hoy });
    if (slugs.length === 0) {
      console.error(`Nada que publicar (hoy en Madrid: ${hoy}).`);
      return;
    }
    console.error(`Publicadas: ${slugs.join(', ')}`);
    for (const slug of slugs) console.log(`${SITIO}/vera/${slug}`);
    console.log(`${SITIO}/vera/guias`);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) principal();
