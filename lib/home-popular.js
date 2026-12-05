// ============================================================
// home-popular.js — server-rendered "Popular shops" block on the homepage
// ============================================================
//
// Added 2026-10-17. Called by applyFreshness() (lib/freshness.js) after the
// build, so no site repo needs editing.
//
// Why: each homepage loads its "Featured shops" grid with JavaScript, so the
// HTML that crawlers read links to state pages but to no shop page at all.
// This block puts plain <a href> links to the shops Google already shows
// ("winners", gsc_impr_90d from Search Console) and shops with a written
// description on the homepage, which is the strongest internal link a
// directory has.
//
// Where it goes: between <!-- POPULAR-SHOPS:START --> and
// <!-- POPULAR-SHOPS:END --> if a homepage has those markers; otherwise it is
// inserted just before the "Browse by US state" section, and the markers are
// written around it so later builds replace it instead of adding a second one.
// If neither anchor exists the homepage is left alone.
//
// Featured rotation (added 2026-12-05, Mechanic, Closer msg 154 item 3): see
// rotateFeatured() below. It runs first, on every build, even when the
// Popular block is skipped.
//
// Never throws: any error is logged and the homepage stays as built.

const fs = require('fs');
const path = require('path');
const { slugify, escHtml, escAttr, isIndexable } = require('./util');
const { stateName } = require('./states');

const START = '<!-- POPULAR-SHOPS:START -->';
const END = '<!-- POPULAR-SHOPS:END -->';
const ANCHOR = /<section class="block"[^>]*>\s*<div class="section-head"><div><h2>Browse by US state<\/h2>/;

// Each homepage's inline loadHome() fetches `featured=eq.true&limit=6`, which
// always shows the same six Featured shops in table order and, with 1-5
// Featured shops, shows only those few cards. rotateFeatured() rewrites that
// one fetch at build time (no site repo edit) so the browser loads up to 60
// Featured shops, shuffles them on every page view, shows six, and fills any
// empty slots with the same alphabetical shops the old fallback showed.
// With 0 Featured shops the grid is exactly what it was before. If the loader
// text ever changes, the regex misses and the homepage is left as built.
const FEATURED_LOADER = /fetch\(`\$\{SB_URL\}\/rest\/v1\/(\w+)\?select=\*&status=eq\.published&featured=eq\.true&limit=6`,\{headers:H\}\);let shops=await r\.json\(\);if\(!shops\.length\)\{const r2=await fetch\(`\$\{SB_URL\}\/rest\/v1\/\1\?select=\*&status=eq\.published&order=name\.asc&limit=6`,\{headers:H\}\);shops=await r2\.json\(\)\}/;

function rotateFeatured(html) {
  // Replacement function (not a string) so the `$` in `${SB_URL}` is literal.
  return html.replace(FEATURED_LOADER, (m, table) =>
    'fetch(`${SB_URL}/rest/v1/' + table + '?select=*&status=eq.published&featured=eq.true&limit=60`,{headers:H});'
    + 'let shops=await r.json();if(!Array.isArray(shops))shops=[];'
    + 'for(let i=shops.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));const t=shops[i];shops[i]=shops[j];shops[j]=t}'
    + 'shops=shops.slice(0,6);'
    + 'if(shops.length<6){const r2=await fetch(`${SB_URL}/rest/v1/' + table + '?select=*&status=eq.published&order=name.asc&limit=12`,{headers:H});'
    + 'const more=await r2.json();const seen=new Set(shops.map(s=>s.id));'
    + 'shops=shops.concat((Array.isArray(more)?more:[]).filter(s=>!seen.has(s.id))).slice(0,6)}');
}

function applyFeaturedRotation(rootDir) {
  try {
    const file = path.join(rootDir, 'index.html');
    if (!fs.existsSync(file)) return false;
    const html = fs.readFileSync(file, 'utf8');
    const out = rotateFeatured(html);
    if (out === html) { console.log('  home-featured-rotation: skipped (loader not found)'); return false; }
    fs.writeFileSync(file, out);
    console.log('  home-featured-rotation: Featured shops shuffle on every homepage view');
    return true;
  } catch (e) {
    console.log('  home-featured-rotation: skipped (' + (e && e.message ? e.message : e) + ')');
    return false;
  }
}

function num(v) { const n = Number(v); return Number.isFinite(n) ? n : 0; }

// First sentence of the shop's description, trimmed to ~150 chars.
function snippet(desc) {
  const d = String(desc || '').trim();
  if (!d) return '';
  const m = d.match(/^(.{40,220}?[.!?])(\s|$)/);
  let s = m ? m[1] : d;
  if (s.length > 150) s = s.slice(0, 147).replace(/\s+\S*$/, '') + '…';
  return s;
}

function pickShops(shops, n) {
  return shops
    .filter(s => isIndexable(s))
    // Never feature a listing the enrichment loop flagged as not a real shop.
    .filter(s => s.enrich_status !== 'wrong_business')
    .filter(s => num(s.gsc_impr_90d) > 0 || (s.description && String(s.description).trim()))
    .sort((a, b) =>
      (num(b.gsc_impr_90d) - num(a.gsc_impr_90d))
      || ((b.description ? 1 : 0) - (a.description ? 1 : 0))
      || (num(b.reviewsCount != null ? b.reviewsCount : b.reviews_count) - num(a.reviewsCount != null ? a.reviewsCount : a.reviews_count))
      || String(a.name || '').localeCompare(String(b.name || '')))
    .slice(0, n);
}

function renderBlock(picked, config) {
  const niche = config.niche || {};
  const plural = niche.shopTypePluralCapitalized
    ? niche.shopTypePluralCapitalized.toLowerCase()
    : ((niche.shopType || 'shop') + 's');
  const cards = picked.map(s => {
    const st = slugify(stateName(s.state));
    const city = slugify(s.city || 'Other') || 'other';
    const slug = s.slug || slugify((s.name || '') + '-' + (s.city || ''));
    const href = '/shops/' + st + '/' + city + '/' + slug + '/';
    const sn = snippet(s.description);
    return '<a href="' + escAttr(href) + '" class="shop-card"><h3>' + escHtml(s.name) + '</h3>'
      + '<div class="loc">' + escHtml(s.city || '') + ', ' + escHtml(stateName(s.state)) + '</div>'
      + (sn ? '<p style="margin:8px 0 0;font-size:14px;line-height:1.45">' + escHtml(sn) + '</p>' : '')
      + '</a>';
  }).join('\n');
  return START + '\n<section class="block" style="padding-top:20px" id="popular-shops">\n'
    + ' <div class="section-head"><div><h2>Popular ' + escHtml(plural) + ' right now</h2>'
    + '<div class="sub">The ' + escHtml(plural) + ' collectors find most often when they search, with a quick look at what each one carries.</div></div>'
    + '<a href="/shops/" class="view-all">Browse all ' + escHtml(plural) + ' →</a></div>\n'
    + ' <div class="card-grid">' + cards + '</div>\n</section>\n' + END + '\n';
}

function applyHomePopular(rootDir, shops, config, n = 12) {
  applyFeaturedRotation(rootDir);
  try {
    const file = path.join(rootDir, 'index.html');
    if (!fs.existsSync(file)) return false;
    const picked = pickShops(shops, n);
    if (picked.length < 4) { console.log('  home-popular: skipped (only ' + picked.length + ' shops qualify)'); return false; }
    const block = renderBlock(picked, config);
    let html = fs.readFileSync(file, 'utf8');
    const a = html.indexOf(START), b = html.indexOf(END);
    if (a !== -1 && b > a) {
      html = html.slice(0, a) + block.trimEnd() + html.slice(b + END.length);
    } else if (ANCHOR.test(html)) {
      html = html.replace(ANCHOR, m => block + '\n' + m);
    } else {
      console.log('  home-popular: skipped (no anchor on homepage)');
      return false;
    }
    fs.writeFileSync(file, html);
    console.log('  home-popular: ' + picked.length + ' shops linked from the homepage');
    return true;
  } catch (e) {
    console.log('  home-popular: skipped (' + (e && e.message ? e.message : e) + ')');
    return false;
  }
}

module.exports = { applyHomePopular, pickShops, snippet, rotateFeatured, applyFeaturedRotation };
