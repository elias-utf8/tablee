import { defineConfig, type Plugin } from 'vite';

const CSP = [
  "default-src 'none'", "script-src 'self'", "style-src 'self'", "font-src 'self'", "img-src 'self' data:",
  "worker-src 'self'", "connect-src 'none'", "base-uri 'none'", "form-action 'none'",
].join('; ');

/** Dans le site construit seulement : le serveur de développement a besoin de scripts en ligne et d'une connexion. */
const csp: Plugin = {
  name: 'csp',
  apply: 'build',
  transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP }, injectTo: 'head-prepend' }],
};

export default defineConfig({
  // Chemins relatifs : le site peut être déposé dans n'importe quel dossier.
  base: './',
  // Une police incluse en « data: » serait refusée par la politique ci-dessus.
  build: { assetsInlineLimit: 0 },
  plugins: [csp],
});
