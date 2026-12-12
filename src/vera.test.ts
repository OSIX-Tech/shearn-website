import { expect, test } from 'vitest';
import page from '../public/vera/index.html?raw';
import { BUY_URL } from './lib/constants';

// Lazy glob: only the file names are read (keys), the video is never loaded.
const media = Object.keys(import.meta.glob('../public/vera/video/*'));

// /vera is a static page (public/vera), outside the React app, so it can't import the constants.
test('vera sells through the Stripe checkout and links the sale terms', () => {
  expect(page).toContain(`href="${BUY_URL}"`);
  expect(page).toContain('href="/condiciones"');
  expect(page).toContain('id="comprar"'); // Home links to /vera#comprar
});

test('vera has a canonical URL and structured data that match the visible prices', () => {
  expect(page).toContain('<link rel="canonical" href="https://weshearn.com/vera">');
  const blocks = [...page.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
  expect(blocks.length).toBe(1);
  const graph = JSON.parse(blocks[0][1])['@graph'];
  const product = graph.find((n: { '@type': string }) => n['@type'] === 'Product');
  const [pen, subscription] = product.offers.priceSpecification.priceComponent;
  expect(product.offers.price).toBe('89.00');
  expect(product.brand['@type']).toBe('Brand');
  expect(product.brand.name.trim().length).toBeGreaterThan(0);
  expect(product.offers.seller).toEqual({ '@id': 'https://weshearn.com/#organization' });
  expect(product.offers.hasMerchantReturnPolicy.returnFees).toBe(
    'https://schema.org/ReturnFeesCustomerResponsibility',
  );
  expect(pen.price).toBe('89.00');
  expect(subscription.price).toBe('30.00');
  expect(page).toContain('<b>89 €</b> IVA incluido <span>+ suscripción de 30 €/mes</span>');
  const video = graph.find((n: { '@type': string }) => n['@type'] === 'VideoObject');
  expect(video).toBeDefined();
  expect(video.publisher).toEqual({ '@id': 'https://weshearn.com/#organization' });
  for (const url of [video.contentUrl, video.thumbnailUrl, video.caption.contentUrl]) {
    expect(url.startsWith('https://weshearn.com/')).toBe(true);
    expect(media).toContain(`../public${new URL(url).pathname}`);
  }
});
