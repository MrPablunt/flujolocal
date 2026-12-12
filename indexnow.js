'use strict';
/**
 * IndexNow: avisar a los buscadores que participan de que estas URLs existen o cambiaron.
 *
 * Qué SÍ hace: notifica a api.indexnow.org, Bing, Naver y Yandex. Bing alimenta Copilot y
 * DuckDuckGo, así que abre un buscador aparte sin gastar un peso.
 * Qué NO hace: Google no participa en IndexNow. Para Google la vía es Search Console
 * (el archivo googlea4d52ca338d10c06.html de este repo es la verificación) y el sitemap.
 *
 *   node indexnow.js                 // todas las URLs del sitemap
 *   node indexnow.js --cambios HEAD^ // sólo las que cambiaron desde una revisión
 *
 * La llave se lee del archivo <32 hex>.txt del propio repo, que es lo que ya valida el buscador.
 */
const fs = require('fs');
const path = require('path');
const https = require('https');
const { execFileSync } = require('child_process');

const RAIZ = __dirname;
const HOST = 'mrpablunt.github.io';
const BASE = `https://${HOST}/flujolocal`;

function llave() {
  const f = fs.readdirSync(RAIZ).find((x) => /^[0-9a-f]{32}\.txt$/.test(x));
  if (!f) throw new Error('no hay archivo de llave IndexNow en el repo');
  const k = f.replace(/\.txt$/, '');
  if (fs.readFileSync(path.join(RAIZ, f), 'utf8').trim() !== k) throw new Error('el contenido de la llave no coincide con su nombre');
  return k;
}

const get = (url) => new Promise((resuelve, rechaza) => {
  https.get(url, (r) => { let d = ''; r.on('data', (c) => { d += c; }); r.on('end', () => resuelve({ status: r.statusCode, body: d })); }).on('error', rechaza);
});

const post = (host, cuerpo) => new Promise((resuelve, rechaza) => {
  const req = https.request({ host, path: '/indexnow', method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(cuerpo) } }, (r) => {
    let d = ''; r.on('data', (c) => { d += c; }); r.on('end', () => resuelve({ status: r.statusCode, body: d.slice(0, 140) }));
  });
  req.on('error', rechaza); req.write(cuerpo); req.end();
});

async function urlsDelSitemap() {
  const local = path.join(RAIZ, 'sitemap.xml');
  let xml = fs.existsSync(local) ? fs.readFileSync(local, 'utf8') : '';
  if (!xml) { const s = await get(`${BASE}/sitemap.xml`); if (s.status === 200) xml = s.body; }
  const set = new Set();
  for (const m of xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)) if (m[1].startsWith(BASE)) set.add(m[1].trim());
  return [...set];
}

// Reenviar URLs que no cambiaron quita cuota de rastreo sin ganar nada: en modo --cambios sólo se
// mandan las páginas tocadas por la revisión. La forma del enlace es la del sitemap: `x/index.html`
// se publica como `/x/` y las demás conservan el `.html`.
function urlDe(f) {
  if (/(^|\/)index\.html$/.test(f)) return `${BASE}/${f.replace(/index\.html$/, '')}`;
  return `${BASE}/${f}`;
}

function urlsDeCambios(desde) {
  return execFileSync('git', ['diff', '--name-only', `${desde}..HEAD`], { cwd: RAIZ, encoding: 'utf8' })
    .split(/\r?\n/).filter((f) => f.endsWith('.html') && !f.startsWith('.github')).map(urlDe);
}

(async () => {
  const k = llave();
  const desde = process.argv.includes('--cambios') ? process.argv[process.argv.indexOf('--cambios') + 1] : null;
  const urls = desde ? urlsDeCambios(desde) : await urlsDelSitemap();
  if (!urls.length) { console.log('0 URLs: no hay nada que avisar'); return; }
  const cuerpo = JSON.stringify({ host: HOST, key: k, keyLocation: `${BASE}/${k}.txt`, urlList: urls });
  console.log(`${urls.length} URLs listas para ${HOST}`);
  let ok = 0;
  for (const servidor of ['api.indexnow.org', 'www.bing.com', 'searchadvisor.naver.com', 'yandex.com']) {
    try {
      const r = await post(servidor, cuerpo);
      const aceptado = r.status === 200 || r.status === 202;
      if (aceptado) ok++;
      // El cuerpo del error puede traer la llave reflejada: se sustituye antes de imprimir.
      console.log(`${servidor}: HTTP ${r.status}${aceptado ? ' (aceptado)' : ' ' + r.body.replace(new RegExp(k, 'g'), '***').replace(/\s+/g, ' ').trim().slice(0, 100)}`);
    } catch (e) { console.log(`${servidor}: error ${e.message}`); }
  }
  console.log(`${ok}/4 buscadores aceptaron el aviso`);
  if (ok === 0) process.exitCode = 1;
})();
