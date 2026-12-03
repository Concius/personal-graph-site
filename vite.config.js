import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import site from './site.config.js';

const escapeAttr = (value) => String(value)
  .replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Structured data that tells search engines who the site is about. */
export function personJsonLd() {
  const data = {
    '@context': 'https://schema.org',
    '@type': 'Person',
    name: site.name,
    url: `${site.url}/`,
    description: site.description,
    ...(site.jobTitle ? { jobTitle: site.jobTitle } : {}),
    ...(site.affiliation ? { affiliation: { '@type': 'CollegeOrUniversity', name: site.affiliation } } : {}),
    ...(site.sameAs?.length ? { sameAs: site.sameAs } : {}),
  };
  // "<" is escaped so the JSON can never close the <script> element.
  return JSON.stringify(data).replace(/</g, '\\u003c');
}

/** Fills the %SITE_*% placeholders in index.html from site.config.js. */
function siteMeta() {
  const values = {
    SITE_LOCALE: site.locale || 'en',
    SITE_TITLE: site.title,
    SITE_DESCRIPTION: site.description,
    SITE_URL: site.url.replace(/\/$/, ''),
    SITE_NAME: site.name,
  };
  return {
    name: 'site-meta',
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        return html
          .replace('%SITE_JSONLD%', personJsonLd())
          .replace(/%(SITE_[A-Z]+)%/g, (match, key) => (key in values ? escapeAttr(values[key]) : match));
      },
    },
  };
}

export default defineConfig({
  plugins: [siteMeta()],
  resolve: {
    alias: [
      // See src/vendor/three-webgpu-stub.js.
      { find: /^three\/webgpu$/, replacement: fileURLToPath(new URL('./src/vendor/three-webgpu-stub.js', import.meta.url)) },
    ],
  },
  build: {
    target: 'es2022',
    // three.js is one ~700 KB chunk, loaded on demand after the page is usable.
    chunkSizeWarningLimit: 800,
  },
});
