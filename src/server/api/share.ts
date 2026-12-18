/**
 * Public product page behind the app's "Share" button: /v1/share/p/<slug>.
 * Shows the product (with link-preview tags for WhatsApp etc.), opens it in the app when installed,
 * and otherwise points to the Play Store.
 */
import type { Hono } from 'hono';
import { liveProductIds } from '../repo/catalog-read';
import { appProductsByIds, publicSettings } from '../repo/public-content';

const ANDROID_PACKAGE = process.env.APP_ANDROID_PACKAGE || 'com.saintroman';
const PLAY_URL = `https://play.google.com/store/apps/details?id=${ANDROID_PACKAGE}`;

const esc = (v: unknown) =>
  String(v ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);

export function registerShareRoutes(api: Hono<any, any, any>) {
  // Public Terms / Privacy / Returns pages (Google Play needs a privacy policy URL), from Settings in the panel
  api.get('/legal/:doc', async (c) => {
    const doc = String(c.req.param('doc') || '');
    const titles: Record<string, string> = { privacy: 'Privacy Policy', terms: 'Terms & Conditions', returns: 'Returns & Exchanges' };
    if (!titles[doc]) return c.text('Not found', 404);
    const s: any = await publicSettings();
    const text: string = s?.legal?.[doc] || '';
    const support = [s?.support?.email, s?.support?.phone].filter(Boolean).join(' · ');
    const body = text.trim()
      ? text.split(/\n{2,}/).map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('')
      : '<p>This page is being updated. Please contact us for details.</p>';
    c.header('cache-control', 'public, max-age=300');
    return c.html(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${titles[doc]} · Saint Roman</title><style>body{margin:0;font-family:-apple-system,Segoe UI,Roboto,sans-serif;background:#FBF9F5;color:#1a1a1a;line-height:1.6}
.w{max-width:720px;margin:0 auto;padding:24px}h1{font-family:Georgia,serif;font-weight:400}.b{letter-spacing:3px;color:#A8874F;font-size:13px}</style></head>
<body><div class="w"><div class="b">SAINT ROMAN · PARIS</div><h1>${titles[doc]}</h1>${body}${support ? `<p><b>Contact:</b> ${esc(support)}</p>` : ''}</div></body></html>`);
  });

  api.get('/share/p/:slug', async (c) => {
    const slug = String(c.req.param('slug') || '');
    const ids = /^[a-z0-9-]{1,120}$/.test(slug) ? await liveProductIds({ slug }) : [];
    const product: any = ids.length ? (await appProductsByIds(ids))[0] : null;
    c.header('cache-control', 'public, max-age=300');
    if (!product) {
      return c.html(page('Saint Roman', 'This piece is no longer available.', null, null, PLAY_URL), 404);
    }
    const img = product.image?.uri || null;
    const price = `₹${Number(product.price).toLocaleString('en-IN')}`;
    const deep = `saintroman://product/${encodeURIComponent(slug)}`;
    const intent = `intent://product/${encodeURIComponent(slug)}#Intent;scheme=saintroman;package=${ANDROID_PACKAGE};S.browser_fallback_url=${encodeURIComponent(PLAY_URL)};end`;
    return c.html(page(`${product.brand} ${product.title}`, `${price} • ${product.subtitle || product.description || ''}`.slice(0, 200), img, { deep, intent }, PLAY_URL));
  });
}

function page(title: string, desc: string, img: string | null, links: { deep: string; intent: string } | null, play: string) {
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}">
${img ? `<meta property="og:image" content="${esc(img)}">` : ''}<meta property="og:type" content="product">
<meta name="twitter:card" content="summary_large_image">
<style>
body{margin:0;font-family:-apple-system,Segoe UI,Roboto,sans-serif;background:#FBF9F5;color:#1a1a1a}
.w{max-width:480px;margin:0 auto;padding:20px}
.brand{letter-spacing:3px;color:#A8874F;font-size:13px;text-align:center;margin:8px 0 16px}
img{width:100%;border-radius:18px;background:#F3EEE6;display:block}
h1{font-family:Georgia,serif;font-weight:400;font-size:24px;margin:16px 0 6px}
p{color:#555;margin:0 0 20px;line-height:1.5}
a.b{display:block;text-align:center;padding:15px;border-radius:999px;text-decoration:none;font-weight:700;letter-spacing:1px;font-size:13px;margin-bottom:10px}
.p{background:#0F0F0F;color:#fff}.s{border:1px solid #0F0F0F;color:#0F0F0F}
</style></head><body><div class="w">
<div class="brand">SAINT ROMAN · PARIS</div>
${img ? `<img src="${esc(img)}" alt="${esc(title)}">` : ''}
<h1>${esc(title)}</h1><p>${esc(desc)}</p>
${links ? `<a class="b p" id="open" href="${esc(links.intent)}">OPEN IN THE APP</a>` : ''}
<a class="b s" href="${esc(play)}">GET THE APP</a>
</div>
${links ? `<script>if(!/android/i.test(navigator.userAgent)){document.getElementById('open').href=${JSON.stringify(links.deep)};}</script>` : ''}
</body></html>`;
}
