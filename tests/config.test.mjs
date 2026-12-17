import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();

describe('Deployment config & SEO integrity', () => {
  it('vercel.json includes production security and cache headers', () => {
    const vercel = JSON.parse(fs.readFileSync(path.join(root, 'vercel.json'), 'utf8'));
    assert.ok(Array.isArray(vercel.headers) && vercel.headers.length >= 4);

    const globalRule = vercel.headers.find((h) => h.source === '/(.*)');
    assert.ok(globalRule, 'Global /(.*) header rule missing');

    const headerKeys = new Set(globalRule.headers.map((x) => x.key));
    for (const required of [
      'X-Content-Type-Options',
      'X-Frame-Options',
      'Referrer-Policy',
      'Strict-Transport-Security',
      'Content-Security-Policy',
    ]) {
      assert.ok(headerKeys.has(required), `Missing header ${required}`);
    }

    const swRule = vercel.headers.find((h) => h.source === '/sw.js');
    assert.ok(swRule, 'Missing /sw.js cache header rule');
  });

  it('sitemap.xml excludes removed Home Cook route', () => {
    const sitemap = fs.readFileSync(path.join(root, 'public', 'sitemap.xml'), 'utf8');
    assert.equal(sitemap.includes('service=cook'), false);
    assert.ok(sitemap.includes('service=cleaner'));
  });

  it('index.html and prerender script do not advertise removed Home Cook category', () => {
    const indexHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
    const prerender = fs.readFileSync(path.join(root, 'scripts', 'prerender-seo.mjs'), 'utf8');
    assert.equal(indexHtml.includes('Home Cook'), false);
    assert.equal(prerender.includes('Home Cook'), false);
  });
});
