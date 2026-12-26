// ============================================================
// util.js — small helpers used everywhere
// ============================================================

const fs = require('fs');
const path = require('path');

function slugify(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/['']/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 120);
}

function escHtml(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escAttr(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

// Title-case a string ("coin shop" → "Coin Shop", "comic book store" →
// "Comic Book Store"). Lower-cases short connector words like "of"/"and".
function titleCase(s) {
  const small = new Set(['of', 'and', 'the', 'a', 'an', 'in', 'on', 'at', 'to', 'for']);
  return String(s || '')
    .split(/(\s+)/)
    .map((token, i) => {
      if (/^\s+$/.test(token)) return token;
      if (i > 0 && small.has(token.toLowerCase())) return token.toLowerCase();
      return token.charAt(0).toUpperCase() + token.slice(1).toLowerCase();
    })
    .join('');
}

// Truncate a title to maxLen at a word boundary, never leaving a dangling
// comma, connector, or partial word. Title-tag SEO best practice: keep
// under ~60 chars to avoid Google truncation.
function truncateTitle(s, maxLen = 60) {
  s = String(s || '').trim();
  if (s.length <= maxLen) return s;
  const cut = s.slice(0, maxLen);
  const lastSpace = cut.lastIndexOf(' ');
  const out = lastSpace > maxLen - 15 ? cut.slice(0, lastSpace) : cut;
  // Also strip a dangling separator left by the cut ("Coin Show 2026 |"), seen on
  // 82 event-page titles (SEO audit 2026-10-20).
  return out.replace(/[\s,;:.\-–—&|/·]+$/, '');
}

// US state and Canadian province abbreviations, used only to shorten titles.
const STATE_ABBR = {
  alabama:'AL',alaska:'AK',arizona:'AZ',arkansas:'AR',california:'CA',colorado:'CO',connecticut:'CT',delaware:'DE',
  'district of columbia':'DC',florida:'FL',georgia:'GA',hawaii:'HI',idaho:'ID',illinois:'IL',indiana:'IN',iowa:'IA',
  kansas:'KS',kentucky:'KY',louisiana:'LA',maine:'ME',maryland:'MD',massachusetts:'MA',michigan:'MI',minnesota:'MN',
  mississippi:'MS',missouri:'MO',montana:'MT',nebraska:'NE',nevada:'NV','new hampshire':'NH','new jersey':'NJ',
  'new mexico':'NM','new york':'NY','north carolina':'NC','north dakota':'ND',ohio:'OH',oklahoma:'OK',oregon:'OR',
  pennsylvania:'PA','puerto rico':'PR','rhode island':'RI','south carolina':'SC','south dakota':'SD',tennessee:'TN',
  texas:'TX',utah:'UT',vermont:'VT',virginia:'VA',washington:'WA','west virginia':'WV',wisconsin:'WI',wyoming:'WY',
  alberta:'AB','british columbia':'BC',manitoba:'MB','new brunswick':'NB','newfoundland and labrador':'NL',
  'nova scotia':'NS',ontario:'ON','prince edward island':'PE',quebec:'QC',saskatchewan:'SK',
};

// Build an SEO title for a shop page. The shop's full name always comes first,
// because people search for shops by name (changed 2026-11-03: this used to
// drop words from the name to keep the location, giving titles like
// "Lost World of — Comic Book Store in Milwaukee, Wisconsin").
// The first version that fits wins:
//   Name — Type in City, State
//   Name — Type in City, ST
//   Name in City, ST
//   Name in City
// If none fits and the name is a run of sales phrases ("Eagle Coins - Cash for
// Gold, Cash for Silver"), the same steps are tried with the part before the
// first separator. Otherwise the title is the name alone, shortened only if
// the name itself is over the limit.
function buildShopTitle(name, shopType, city, state, maxLen = 60) {
  name = String(name || '').trim();
  city = String(city || '').trim();
  state = String(state || '').trim();
  const st = STATE_ABBR[state.toLowerCase()] || state;
  const versions = n => [
    n + ' — ' + shopType + ' in ' + city + ', ' + state,
    n + ' — ' + shopType + ' in ' + city + ', ' + st,
    n + ' in ' + city + ', ' + st,
    n + ' in ' + city,
  ];
  const fit = list => list.find(t => t.length <= maxLen);
  const full = fit(versions(name));
  if (full) return full;
  const lead = name.split(/\s+[-–—|•·]+\s+|\s*\|+\s*/)[0].trim();
  if (lead.length >= 4 && lead.length < name.length) {
    const short = fit(versions(lead));
    if (short) return short;
  }
  return truncateTitle(name, maxLen);
}

// Titles for all shops in one city, with clashes resolved (Q251, 2026-12-22).
// buildShopTitle() shortens long names, which drops the branch ("Coliseum of
// Comics Millenia" and "... - East Colonial" both became "Coliseum of Comics
// — Comic Book Store in Orlando, Florida"). Only shops whose titles clash are
// changed: first the full name with a short location, then name + street.
// Same name at the same street (a duplicate row) keeps the normal title.
// Returns Map(shop -> title) holding only the changed ones.
function uniqueShopTitles(shops, shopType, city, stateFull, stateCode) {
  const base = new Map();
  const groups = new Map();
  for (const s of shops) {
    const t = buildShopTitle(s.name, shopType, city, stateFull);
    base.set(s, t);
    const k = t.toLowerCase();
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(s);
  }
  const out = new Map();
  const taken = new Set(groups.keys());
  const place = ' — ' + String(city || '').trim() + ', ' + String(stateCode || stateFull || '').trim();
  const clean = v => String(v || '').replace(/\s+/g, ' ').trim();
  const street = s => clean(String(s.address || '').split(',')[0]);
  const options = [
    s => clean(s.name) + place,
    s => (street(s) ? clean(s.name) + ', ' + street(s) + place : ''),
  ];
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    let left = group;
    for (const make of options) {
      const n = new Map();
      for (const s of left) { const t = make(s).toLowerCase(); n.set(t, (n.get(t) || 0) + 1); }
      left = left.filter(s => {
        const t = make(s);
        const k = t.toLowerCase();
        if (!t || n.get(k) > 1 || taken.has(k)) return true;
        out.set(s, t);
        taken.add(k);
        return false;
      });
    }
  }
  return out;
}

// Truncate prose for a <meta name="description">. Never ends mid-word or on a
// dangling comma/connector. Prefers a sentence boundary when one falls in a
// sensible range; otherwise cuts at a word boundary and appends an ellipsis.
function clampText(s, maxLen = 160) {
  s = String(s || '').replace(/\s+/g, ' ').trim();
  if (s.length <= maxLen) return s;
  const cut = s.slice(0, maxLen);
  const lastPeriod = cut.lastIndexOf('. ');
  if (lastPeriod >= maxLen * 0.55) return cut.slice(0, lastPeriod + 1);
  let out = cut.slice(0, cut.lastIndexOf(' '));
  out = out.replace(/[\s,;:.\-–—&]+$/, '');
  out = out.replace(/\s+\b(and|or|the|a|an|with|to|for|of|in|on|at|by)\b$/i, '');
  return out + '…';
}

function mkdirp(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function writeFile(filepath, content) {
  mkdirp(path.dirname(filepath));
  fs.writeFileSync(filepath, content, 'utf8');
}

// Count "interesting" data fields on a shop. Used to filter out
// shops that would render as thin/useless pages.
function countDataFields(s) {
  let c = 0;
  if (s.website) c++;
  if (s.phone) c++;
  if (s.address) c++;
  if (s.description) c++;
  if (s.hours) c++;
  if (s.services && s.services.length > 0) c++;
  if (s.totalScore || s.total_score) c++;
  return c;
}

// isIndexable — decides whether a shop page earns a place in the index.
// Tier A (indexable): vertical-confirmed, has a street address, and carries at
// least one trust signal a searcher can't get from the city page (real review
// volume, or its own website). Everything else is Tier B: still generated and
// still linked, but noindex,follow and out of the sitemap.
function isIndexable(s) {
  const vs = s.vertical_status || s.verticalStatus;
  if (vs !== 'confirmed') return false;
  if (!s.address || String(s.address).trim() === '') return false;
  const reviews = Number(s.reviewsCount != null ? s.reviewsCount : s.reviews_count) || 0;
  const hasSite = s.website && String(s.website).trim() !== '';
  return reviews >= 5 || !!hasSite;
}

// Normalize fieldnames between repos (CSNM uses camelCase for some,
// CNM uses snake_case). Returns a shallow-copied shop with both forms.
function normalizeShop(s) {
  const out = Object.assign({}, s);
  out.totalScore = s.totalScore != null ? s.totalScore : s.total_score;
  out.reviewsCount = s.reviewsCount != null ? s.reviewsCount : s.reviews_count;
  out.googleMaps = s.googleMaps || s.google_maps;
  out.ownerVerified = s.ownerVerified != null ? s.ownerVerified : s.owner_verified;
  out.stateFull = s.stateFull || s.state_full;
  return out;
}

// ------------------------------------------------------------
// Marketplace links — eBay store / Whatnot channel
// ------------------------------------------------------------
// Featured shops can list an eBay store and a Whatnot channel (see the
// Featured Shop tier on /advertise). The URLs are validated at submit time,
// but they are validated again here so a row hand-edited in Supabase can
// never render a link to an arbitrary host. Anything that isn't https:// on
// the expected domain is dropped silently — no placeholder, no broken link.

const EBAY_HOST = /(^|\.)ebay\.(com|co\.uk|com\.au|ca|de|fr|it|es|nl|be|at|ch|ie|pl|ph|com\.sg|com\.my|com\.hk|co\.jp|cn)$/;
const WHATNOT_HOST = /(^|\.)whatnot\.com$/;
// Amazon storefronts (added 2026-11-19, Featured perks, closer msg 56).
const AMAZON_HOST = /(^|\.)amazon\.(com|ca|co\.uk|com\.au|de|fr|it|es|co\.jp|com\.mx|in)$|(^|\.)amzn\.to$/;

function marketplaceUrl(raw, kind) {
  if (!raw) return null;
  let u;
  try {
    u = new URL(String(raw).trim());
  } catch (e) {
    return null;
  }
  if (u.protocol !== 'https:') return null;
  const host = u.hostname.toLowerCase();
  const re = kind === 'ebay' ? EBAY_HOST : kind === 'amazon' ? AMAZON_HOST : WHATNOT_HOST;
  const ok = re.test(host);
  return ok ? u.href : null;
}

// marketplaceLinks — the single gate for eBay/Whatnot display.
// Returns null unless the shop is FEATURED and has at least one valid link.
// A non-featured shop with links stored renders nothing: the gating is the
// product, not a display detail. Every caller must go through this.
function marketplaceLinks(shop) {
  if (!shop || !shop.featured) return null;
  const ebay = marketplaceUrl(shop.ebay_url || shop.ebayUrl, 'ebay');
  const whatnot = marketplaceUrl(shop.whatnot_url || shop.whatnotUrl, 'whatnot');
  const amazon = marketplaceUrl(shop.amazon_url || shop.amazonUrl, 'amazon');
  if (!ebay && !whatnot && !amazon) return null;
  return { ebay: ebay, whatnot: whatnot, amazon: amazon };
}

// featuredExtras — Featured-only listing extras (added 2026-11-19).
// photo: https image URL (photo_url / image_url); profile: the Featured Shop
// write-up (featured_profile, ~150 words); buyingNow: the owner-editable
// "Buying now" line (buying_now). Returns null for non-featured shops, so a
// free listing with these columns filled renders nothing. Columns a site's
// table does not have yet are simply undefined -> nothing renders.
function featuredExtras(shop) {
  if (!shop || !shop.featured) return null;
  let photo = null;
  const rawPhoto = shop.photo_url || shop.image_url || shop.photoUrl || null;
  if (rawPhoto) {
    try {
      const u = new URL(String(rawPhoto).trim());
      if (u.protocol === 'https:') photo = u.href;
    } catch (e) { photo = null; }
  }
  const clean = v => (v == null ? '' : String(v).replace(/\s+/g, ' ').trim());
  return {
    photo: photo,
    profile: clean(shop.featured_profile || shop.featuredProfile).slice(0, 1400),
    buyingNow: clean(shop.buying_now || shop.buyingNow).slice(0, 200),
    blurb: clean(shop.featured_profile || shop.description),
  };
}

module.exports = {
  slugify,
  escHtml,
  escAttr,
  titleCase,
  truncateTitle,
  buildShopTitle,
  uniqueShopTitles,
  clampText,
  mkdirp,
  writeFile,
  countDataFields,
  normalizeShop,
  isIndexable,
  marketplaceUrl,
  marketplaceLinks,
  featuredExtras,
};
