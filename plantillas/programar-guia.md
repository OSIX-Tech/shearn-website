# Cómo programar una guía

Una guía ya escrita y aprobada puede salir sola en su fecha, sin que nadie tenga que abrir una sesión ni el portátil. La cola está en `programadas/` (fuera de `public/`, así que no se sirve) y un workflow de GitHub Actions publica lo que ha vencido (se ejecuta cada tres horas).

## Programar una guía (3 pasos)

1. Copia `plantillas/guia.html` a `programadas/<slug>/index.html` y complétala como cualquier guía. La fecha de publicación (`datePublished`, `dateModified` y la firma visible «Publicado el …») debe ser la del día en que quieres que salga: `AAAA-MM-DD`.
2. Añade una entrada a `programadas/manifest.json`: `{ "slug": "<slug>", "fecha": "AAAA-MM-DD" }`. La `fecha` es la de la página.
3. `npm test` y abre una pull request. Los tests validan la página en cola igual que una publicada (título, descripción, canonical, un H1, JSON-LD, enlaces, cabecera y pie), más que la fecha del manifiesto coincida con la de la página y que el slug no esté ya publicado.

No hace falta tocar `vercel.json`, el sitemap ni la lista de `/vera/guias`: lo hace el script al publicar. Tampoco enlazar la guía desde otras páginas: `/vera/guias` la lista y el pie de todas las guías enlaza a `/vera/guias`.

## Qué pasa el día de la publicación

El workflow `.github/workflows/publicar-guias.yml` se ejecuta cada tres horas (minuto 17 de las 00, 03, 06… UTC), porque GitHub retrasa las ejecuciones programadas muchas horas; una guía sale en la primera ejecución que empiece después de la medianoche de Madrid de su fecha. Para cada entrada con `fecha` igual o anterior a hoy (hora de Madrid), `scripts/publicar-programadas.mjs`:

- comprueba que la fecha visible y las del JSON-LD son la del manifiesto (si no, falla sin cambiar nada);
- mueve `programadas/<slug>/` a `public/vera/<slug>/`;
- añade el rewrite a `vercel.json` y la entrada al sitemap (`lastmod` = `fecha`);
- regenera la lista de `/vera/guias` (la más nueva primero) y actualiza su `lastmod`;
- quita la entrada del manifiesto.

Después el workflow pasa `npm test`, `node --test scripts/*.test.mjs` y `npm run build`; solo si todo pasa hace commit en `master` como `github-actions[bot]`. Cuando Vercel despliega, comprueba que la URL responde 200 y avisa a IndexNow. Si no hay nada vencido, termina sin hacer nada.

## Publicar a mano

- **Desde GitHub:** Actions › «Publicar guías programadas» › Run workflow (rama `master`). Publica lo que ya haya vencido; para adelantar una guía, cambia antes su fecha (en la página y en el manifiesto) y haz merge.
- **En local:** `npm run publicar` (o `node scripts/publicar-programadas.mjs`). Mueve los ficheros y actualiza `vercel.json`, el sitemap y `/vera/guias`; imprime las URLs publicadas. Después `npm test`, `npm run test:scripts`, `npm run build`, commit y push como cualquier cambio. Para simular otro día: `--hoy AAAA-MM-DD`.

## Quitar una guía de la cola

Borra su entrada de `programadas/manifest.json` y la carpeta `programadas/<slug>/` (el test exige que coincidan). Si el workflow ya la ha publicado, es una guía normal: se despublica borrando `public/vera/<slug>/`, su rewrite en `vercel.json`, su entrada del sitemap y su `<li>` en `/vera/guias`.

Para apagar toda la publicación automática: Actions › «Publicar guías programadas» › ⋯ › Disable workflow.
