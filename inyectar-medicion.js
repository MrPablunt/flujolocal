'use strict';
// Inyecta el beacon de intención en todas las páginas publicadas (site/ y su espejo en deploy/).
//
// Por qué hace falta: los enlaces wa.me salen del navegador directo a Meta sin pasar por ningún
// servidor nuestro, así que hasta hoy era imposible saber si una página no convierte porque nadie la
// ve o porque la ven y no dan clic. Este script mide las dos cosas contra /px del bot.
//
// La pieza es idéntica en las 628 páginas: la página se toma de location.pathname en tiempo de
// ejecución, así que no hay que regenerar el clúster ni mantener 628 versiones del enlace.
const fs = require('fs');
const path = require('path');

const BOT = 'https://flujolocal-bot-production.up.railway.app';
const HOSTS = ['mrpablunt.github.io', 'flujolocal-whfd6cmkk69.qoder.website'];
const MARCA = 'data-flujo-medicion';

// `replace(/^\/flujolocal/,'')` quita el prefijo de GitHub Pages para que la misma página cuente como
// la misma clave en el host canónico (sin prefijo) y en el espejo de Pages (con prefijo).
const CODIGO = `<script ${MARCA}>`
  + '(function(){var B="' + BOT + '";'
  + 'if([' + HOSTS.map((h) => '"' + h + '"').join(',') + '].indexOf(location.hostname)<0)return;'
  + 'var Q="p="+encodeURIComponent(location.pathname.replace(/^\\/flujolocal/,""))+"&h="+encodeURIComponent(location.hostname);'
  + 'function s(e){try{new Image().src=B+"/px?"+Q+"&e="+e}catch(x){}}'
  + 's("i");'
  + 'document.addEventListener("click",function(ev){for(var n=ev.target;n;n=n.parentNode){'
  + 'if(n.tagName==="A"&&/wa\\.me|api\\.whatsapp\\.com/.test(n.href||"")){'
  + 'try{navigator.sendBeacon?navigator.sendBeacon(B+"/px?"+Q+"&e=c"):s("c")}catch(x){}break}}},true);'
  + '})();</script>\n';

const roots = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const destinos = (roots.length ? roots : ['.', path.join('..', 'deploy')]).map((d) => path.resolve(__dirname, d));

function htmls(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === '.git' || e.name === 'assets' || e.name === 'img') continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...htmls(p));
    else if (e.name.endsWith('.html')) out.push(p);
  }
  return out;
}

let tocadas = 0, yaIban = 0, sinCierre = [];
for (const raiz of destinos) {
  if (!fs.existsSync(raiz)) { console.log(`(sin ${raiz})`); continue; }
  let a = 0, b = 0;
  for (const f of htmls(raiz)) {
    const s = fs.readFileSync(f, 'utf8');
    if (s.includes(MARCA)) { b++; continue; }
    const i = s.lastIndexOf('</body>');
    if (i < 0) { sinCierre.push(path.relative(raiz, f)); continue; }
    fs.writeFileSync(f, s.slice(0, i) + CODIGO + s.slice(i));
    a++;
  }
  tocadas += a; yaIban += b;
  console.log(`${raiz}: ${a} inyectadas, ${b} ya lo traían`);
}
// El archivo de verificación de Google Search Console es texto plano por diseño: si se le pone
// cualquier etiqueta deja de verificar la propiedad, así que quedarse fuera es lo correcto.
if (sinCierre.length) console.log(`SIN </body> (${sinCierre.length}): ${[...new Set(sinCierre)].join(', ')}`);
console.log(`beacon en ${tocadas + yaIban} páginas · bot ${BOT}`);
