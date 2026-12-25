/* TL Pathak Group — Website builder: the site generator.
   One site definition goes in, a complete static website comes out (pages, SEO tags,
   sitemap, robots, enquiry cart). Nothing here talks to a server, so the same code
   makes the live preview, the SEO score and the published files. */
(function (root) {
'use strict';

const esc = s => String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cap = s => { s = String(s || '').trim(); return s ? s.charAt(0).toUpperCase() + s.slice(1) : ''; };
const words = s => String(s || '').trim().split(/\s+/).filter(Boolean);
const slugify = s => (String(s || '').toLowerCase().normalize('NFKD').replace(/[^\x00-\x7F]/g, '').replace(/&/g, ' and ')
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 70).replace(/-+$/, '')) || 'page';
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const digits = s => String(s || '').replace(/\D/g, '');
const paras = t => String(t || '').split(/\n\s*\n|\r\n\s*\r\n/).map(x => x.trim()).filter(Boolean).map(x => '<p>' + esc(x).replace(/\n/g, '<br>') + '</p>').join('');
const clip = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); if (s.length <= n) return s; const c = s.slice(0, n - 1); return c.slice(0, Math.max(c.lastIndexOf(' '), n - 25)).replace(/[\s,;:.|-]+$/, '') + '…'; };

/* Buying rates and prices never go on a public page, whatever the catalogue holds. */
const PRIVATE_SPEC = /\b(price|cost|purchase|dealer|landed|mrp|discount|margin|gst|hsn|supplier|vendor|buying|commission)\b|^\s*rate\s*$|rate\s*\(|₹|\brs\.?\s*\d|\binr\b/i;
function publicSpecs(specs) {
  const out = [];
  Object.keys(specs || {}).forEach(k => {
    const v = specs[k]; if (v === null || v === undefined) return;
    const val = String(v).trim(), label = String(k).trim();
    if (!label || !val || val === '-' || PRIVATE_SPEC.test(label) || /₹|\brs\.?\s*\d|\binr\b/i.test(val)) return;
    out.push([label.slice(0, 80), val.slice(0, 300)]);
  });
  return out.slice(0, 40);
}

const DESIGNS = [
  { id: 'blueprint', name: 'Blueprint', note: 'Dark blue, technical drawing feel' },
  { id: 'showroom', name: 'Showroom', note: 'Big machine photos first' },
  { id: 'finder', name: 'Machine finder', note: 'Customer searches and filters the models' }
];
const SECTIONS = [
  ['banner', 'Top banner'], ['trust', 'Company facts'], ['range', 'Machine range'], ['why', 'Why TL Pathak Group'], ['uses', 'Applications'],
  ['cities', 'Cities'], ['videos', 'Videos'], ['faq', 'Questions and answers'], ['enquiry', 'Enquiry band']
];
const CITY_QUESTIONS = [
  ['customers', 'Who buys this machine in {city}? (kind of workshops, industries)'],
  ['delivery', 'How do you deliver and install in {city}? (from which branch, how many days)'],
  ['service', 'Who gives service in {city}? (engineer, branch, response time)']
];
const DEFAULT_CITIES = [
  ['Bhubaneswar', ''], ['Cuttack', 'Plot No. 133, Phase 1, New Industrial Estate, Jagatpur, Cuttack, Odisha'], ['Kolkata', ''],
  ['Howrah', '116, 117 G.T. Road, Salkia, Howrah, West Bengal 711106'], ['Bengaluru', ''], ['Coimbatore', ''], ['Ludhiana', '']
];
const DEFAULT_FAQS = ['Do you install the machine and train our operator?', 'Which model suits my job?', 'How do I get service after the sale?'];

function newSite(o) {
  o = o || {};
  const plural = String(o.plural || 'machines').trim(), singular = String(o.singular || 'machine').trim();
  return {
    v: 1, id: uid(), name: cap(plural) + ' website', createdAt: new Date().toISOString(), updatedAt: '', publishedAt: '', publishedPaths: [],
    type: { category: o.category || '', subcategory: o.subcategory || '', contains: o.contains || '', plural, singular, short: cap(o.short || plural) },
    design: o.design || 'blueprint',
    host: { owner: '', repo: slugify(o.repo || plural + ' site'), domain: String(o.domain || '').trim() },
    brand: { name: 'TL Pathak Group', tagline: 'Machines for Future', slogan: 'Think Machines, Think Us.', parentUrl: 'https://tlpathakgroup.com',
      address: '116, 117 G.T. Road, Salkia, Howrah, West Bengal 711106', locality: 'Howrah', region: 'West Bengal', postcode: '711106',
      whatsapp: digits(o.whatsapp) || '919681929247', email: 'info@pathak.in' },
    home: {
      heading: cap(plural) + ' for your workshop', sub: '', seoTitle: '', seoDesc: '', hero: null,
      sections: SECTIONS.map(s => ({ id: s[0], on: true })),
      trust: [['60+ years', 'in industrial machines'], ['60+ countries', 'receive our machines'], ['ISO 9001:2008', 'certified company'], ['7 cities', 'with our own presence']],
      whyText: '', whyPoints: ['ISO 9001:2008 certified company', 'Machines exported to 60+ countries', 'Service engineers in major cities', '60+ years in industrial machines'],
      uses: [], videos: [], faqs: DEFAULT_FAQS.map(q => ({ q, a: '' }))
    },
    products: [],
    cities: DEFAULT_CITIES.map(c => ({ id: uid(), name: c[0], slug: '', on: false, address: c[1], phone: '', gbp: '', customers: '', delivery: '', service: '', seoTitle: '', seoDesc: '' })),
    seo: { gsc: '', ga: '', hook: '' }, redirects: []
  };
}

function productFromCatalogue(c, site) {
  const specs = publicSpecs(c.specs);
  return { key: String(c.key || ''), on: true, name: String(c.name || '').trim(), slug: '', series: String(c.subcategory || '').trim(), intro: '', points: [],
    specs, images: c.image ? [{ id: uid(), src: String(c.image) }] : [], video: String(c.video || ''), seoTitle: '', seoDesc: '', sub: String(c.subcategory || '').trim() };
}

/* ---------- addresses ---------- */
function baseUrl(site) {
  const h = site.host || {}, d = String(h.domain || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  if (d) return 'https://' + d;
  return 'https://' + (String(h.owner || 'your-github-name').toLowerCase()) + '.github.io/' + (h.repo || 'website');
}
function uniqueSlugs(site) {
  const used = { contact: 1, assets: 1, img: 1, _builder: 1 };
  const take = (want) => { let s = slugify(want), n = 2; const b = s; while (used[s]) s = b + '-' + n++; used[s] = 1; return s; };
  site.products.forEach(p => { p._slug = take(p.slug || p.name); });
  site.cities.forEach(c => { c._slug = take(c.slug || (site.type.singular + ' in ' + c.name)); });
}
const liveProducts = site => site.products.filter(p => p.on !== false && String(p.name || '').trim());
const cityReady = c => !!(c.on && String(c.name || '').trim() && CITY_QUESTIONS.every(q => words(c[q[0]]).length >= 6));
const liveCities = site => site.cities.filter(cityReady);

/* ---------- words that are filled in for him, until he writes his own ---------- */
function autoIntro(p, site) {
  const b = site.brand.name, top = p.specs.slice(0, 3).map(s => s[0] + ' ' + s[1]).join(', ');
  return 'The ' + p.name + ' is a ' + site.type.singular + ' supplied and serviced by ' + b + '.' + (top ? ' Main details: ' + top + '.' : '');
}
const introOf = (p, site) => String(p.intro || '').trim() || autoIntro(p, site);
function titles(site) {
  const t = site.type, b = site.brand.name;
  return {
    home: () => site.home.seoTitle || clip(cap(t.plural) + ' in India | ' + b, 65),
    homeDesc: () => site.home.seoDesc || clip(cap(t.plural) + ' from ' + b + ', ' + site.brand.locality + '. 60+ years in machines, service engineers in major cities. Send your requirement on WhatsApp.', 160),
    product: p => p.seoTitle || (() => { const long = p.name + ' | ' + cap(t.singular) + ' | ' + b; return long.length <= 62 ? long : clip(p.name + ' | ' + b, 65); })(),
    productDesc: p => p.seoDesc || clip(p.name + (p.specs.length ? ': ' + p.specs.slice(0, 3).map(s => s[0] + ' ' + s[1]).join(', ') + '.' : '.') + ' Supplied and serviced by ' + b + '. Ask for a quotation on WhatsApp.', 160),
    city: c => c.seoTitle || clip(cap(t.singular) + ' in ' + c.name + ' | ' + b, 65),
    cityDesc: c => c.seoDesc || clip(cap(t.singular) + ' in ' + c.name + ' from ' + b + '. ' + liveProducts(site).length + ' models, installation and service. Ask for a quotation on WhatsApp.', 160),
    contact: () => 'Contact and enquiry | ' + cap(t.short) + ' | ' + b,
    contactDesc: () => clip('Send your ' + t.singular + ' enquiry to ' + b + ' on WhatsApp. Branch addresses, phone and email.', 160)
  };
}

/* ---------- pictures ---------- */
function imgSrc(img, rootPath, o) {
  if (!img) return '';
  if (o && o.resolve) { const u = o.resolve(img); if (u) return u; }
  if (img.file) return rootPath + img.file;
  return /^https:\/\//i.test(img.src || '') ? img.src : '';
}
function imgTag(img, alt, rootPath, o, extra) {
  const src = imgSrc(img, rootPath, o); if (!src) return '';
  const wh = img.w && img.h ? ' width="' + (+img.w) + '" height="' + (+img.h) + '"' : '';
  return '<img src="' + esc(src) + '" alt="' + esc(alt) + '"' + wh + (extra && extra.eager ? ' fetchpriority="high"' : ' loading="lazy"') + ' decoding="async">';
}
const ytId = u => { const m = String(u || '').match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/))([\w-]{11})/); return m ? m[1] : ''; };
const waLink = (site, text) => 'https://wa.me/' + digits(site.brand.whatsapp) + '?text=' + encodeURIComponent(text);
const waShow = site => { const d = digits(site.brand.whatsapp); return d.length === 12 && d.slice(0, 2) === '91' ? '+91 ' + d.slice(2) : '+' + d; };
const ld = o => '<script type="application/ld+json">' + JSON.stringify(o).replace(/</g, '\\u003c') + '</script>';

/* ---------- the stylesheet and the small script every page shares ---------- */
const CSS = `:root{--blue:#0F6CB0;--blue-d:#0B4F82;--navy:#0B2C4D;--red:#C8170A;--red-d:#A31206;--ink:#16202E;--mute:#4A5565;--line:#D5DCE8;--soft:#F1F5FB;--tint:#E3EEF9;--green:#1A6841}
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%;scroll-behavior:smooth}
body{margin:0;font:400 16px/1.6 system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;color:var(--ink);background:#fff}
img{max-width:100%;height:auto;display:block}a{color:var(--blue-d)}a:hover{color:var(--navy)}
h1,h2,h3{line-height:1.15;margin:0;letter-spacing:-.01em}h1{font-size:clamp(30px,5vw,50px)}h2{font-size:clamp(24px,3.2vw,32px)}h3{font-size:19px}
p{margin:0 0 14px}:focus-visible{outline:3px solid var(--blue);outline-offset:2px}
.skip{position:absolute;left:-999px}.skip:focus{left:12px;top:12px;background:#fff;padding:10px 14px;z-index:20}
.w{max-width:1180px;margin:0 auto;padding:0 24px}
.strip{background:var(--red);color:#fff;font-size:13.5px}.strip .w{display:flex;flex-wrap:wrap;justify-content:space-between;gap:4px 16px;padding-top:7px;padding-bottom:7px}.strip a{color:#fff}
.hd{border-bottom:1px solid var(--line);background:#fff;position:sticky;top:0;z-index:10}.hd .w{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px 18px;padding-top:10px;padding-bottom:10px}
.logo{display:flex;align-items:center;gap:12px;text-decoration:none;color:var(--ink)}.logo img{height:46px;width:auto}.logo b{font-size:15px;font-weight:700;color:var(--mute);border-left:2px solid var(--line);padding-left:12px}
.nav{display:flex;flex-wrap:wrap;align-items:center;gap:2px;font-size:15.5px;font-weight:500}.nav a{padding:11px 10px;color:var(--ink);text-decoration:none}.nav a:hover{color:var(--blue-d)}
.nav a.enq{border:2px solid var(--blue-d);border-radius:8px;padding:9px 14px;font-weight:700;color:var(--blue-d);margin-left:6px}.nav a.enq.has{border-color:var(--red);color:var(--red-d)}
.btn{display:inline-flex;align-items:center;justify-content:center;min-height:48px;padding:0 22px;border-radius:8px;font:inherit;font-weight:700;font-size:16px;text-decoration:none;cursor:pointer;border:2px solid transparent}
.btn.red{background:var(--red);color:#fff}.btn.red:hover{background:var(--red-d);color:#fff}.btn.line{border-color:currentColor;background:transparent}.btn.wa{background:var(--green);color:#fff}.btn.wa:hover{background:#12502F;color:#fff}
.btn.sm{min-height:44px;padding:0 16px;font-size:14.5px}.btn.on{background:#fff;color:var(--green);border-color:var(--green)}
.hero{padding:64px 0}.hero .w{display:flex;flex-wrap:wrap;align-items:center;gap:40px}.hero .tx{flex:1 1 380px;display:flex;flex-direction:column;gap:18px}.hero .ph{flex:1 1 380px}
.hero .ph img,.hero .ph .noimg{width:100%;aspect-ratio:4/3;object-fit:contain;border-radius:12px;background:#fff}.hero .eyebrow{font-size:13px;letter-spacing:.14em;text-transform:uppercase;font-weight:600}
.hero p{font-size:18px;margin:0}.hero .cta{display:flex;flex-wrap:wrap;gap:12px}
.d-blueprint .hero{color:#fff;background-color:var(--navy);background-image:linear-gradient(rgba(143,187,230,.13) 1px,transparent 1px),linear-gradient(90deg,rgba(143,187,230,.13) 1px,transparent 1px);background-size:32px 32px}
.d-blueprint .hero p,.d-blueprint .hero .eyebrow{color:#D5E6F7}.d-blueprint .hero .btn.line{color:#fff}
.d-showroom .hero{background:var(--soft)}.d-showroom .hero .w{flex-direction:row-reverse}.d-showroom .hero .ph{flex:1.4 1 440px}.d-showroom .hero .eyebrow{color:var(--blue-d)}.d-showroom .hero p{color:var(--mute)}
.d-finder .hero{background:var(--tint);padding:48px 0}.d-finder .hero .eyebrow{color:var(--blue-d)}.d-finder .hero p{color:var(--mute)}
.noimg{display:flex;align-items:center;justify-content:center;background:var(--tint);color:var(--mute);font-size:14px;aspect-ratio:4/3;border-radius:8px}
.facts{background:var(--soft);padding:22px 0}.facts .w{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:14px}.facts b{display:block;font-size:24px;color:var(--blue-d);line-height:1.2}.facts span{color:var(--mute);font-size:15px}
.sec{padding:56px 0}.sec.alt{background:var(--soft)}.sec>.w{display:flex;flex-direction:column;gap:22px}.sec .lead{color:var(--mute);margin:0;max-width:760px}
.tools{display:flex;flex-wrap:wrap;gap:10px;align-items:center}.chip{min-height:44px;padding:0 16px;border-radius:24px;border:2px solid var(--line);background:#fff;font:inherit;font-size:14.5px;cursor:pointer;color:var(--ink)}.chip[aria-pressed=true]{background:var(--blue-d);border-color:var(--blue-d);color:#fff;font-weight:700}
.find{flex:1 1 240px;max-width:420px;min-height:48px;padding:0 16px;border:2px solid var(--blue-d);border-radius:8px;font:inherit}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:22px}
.card{border:1px solid var(--line);border-radius:12px;overflow:hidden;display:flex;flex-direction:column;background:#fff}.card>a.pic{display:block;background:var(--soft);text-decoration:none}.card img,.card .noimg{width:100%;aspect-ratio:4/3;object-fit:contain;border-radius:0}
.card .bd{padding:16px 18px 18px;display:flex;flex-direction:column;gap:8px;flex:1}.card h3 a{color:var(--ink);text-decoration:none}.card h3 a:hover{color:var(--blue-d)}.card .sp{color:var(--mute);font-size:14.5px;margin:0}.card .ac{display:flex;flex-wrap:wrap;gap:8px 14px;align-items:center;margin-top:auto;padding-top:8px}.card .ac a{font-weight:700;font-size:14.5px;padding:10px 0}
.cols{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:40px}.ticks{margin:0;padding:0;list-style:none;display:grid;gap:10px}.ticks li{padding-left:30px;position:relative}.ticks li:before{content:"";position:absolute;left:4px;top:8px;width:12px;height:7px;border-left:3px solid var(--green);border-bottom:3px solid var(--green);transform:rotate(-45deg)}
.uses{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:18px}.uses div{border:1px solid var(--line);border-radius:10px;padding:18px;background:#fff}.uses p{margin:6px 0 0;color:var(--mute);font-size:15px}
.links{display:flex;flex-wrap:wrap;gap:10px}.links a{padding:11px 18px;background:#fff;border:1px solid var(--line);border-radius:8px;font-weight:600;text-decoration:none}.links a:hover{border-color:var(--blue-d)}
.vids{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:16px}.vids a{position:relative;display:block;border-radius:10px;overflow:hidden;background:#000}.vids img{width:100%;aspect-ratio:16/9;object-fit:cover;opacity:.9}.vids a:after{content:"";position:absolute;left:50%;top:50%;margin:-14px 0 0 -9px;border-left:24px solid #fff;border-top:14px solid transparent;border-bottom:14px solid transparent}
.faq{display:grid;gap:0;max-width:820px}.faq div{border-bottom:1px solid var(--line);padding:16px 0}.faq h3{font-size:17px}.faq p{margin:8px 0 0;color:var(--mute)}
.band{background:var(--navy);color:#fff;padding:44px 0}.band .w{display:flex;flex-wrap:wrap;gap:18px 40px;align-items:center;justify-content:space-between}.band h2{font-size:26px}.band p{margin:6px 0 0;color:#D5E6F7}
.crumb{font-size:14.5px;color:var(--mute);padding-top:18px;display:flex;flex-wrap:wrap;gap:6px}.crumb a{padding:2px 0}
.pd{display:flex;flex-wrap:wrap;gap:32px;padding:20px 0 8px}.pd .gal{flex:1 1 340px;display:flex;flex-direction:column;gap:12px}.pd .gal>img,.pd .gal>.noimg{width:100%;aspect-ratio:4/3;object-fit:contain;border-radius:12px;background:var(--soft)}.pd .th{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}.pd .th img{aspect-ratio:4/3;object-fit:contain;border-radius:8px;background:var(--soft);width:100%}
.pd .inf{flex:1 1 340px;display:flex;flex-direction:column;gap:14px}.pd h1{font-size:clamp(28px,4vw,38px)}.tag{align-self:flex-start;font-size:12.5px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--blue-d);background:var(--tint);padding:5px 10px;border-radius:4px}
.pd .inf p{margin:0;color:var(--mute)}.pd .cta{display:flex;flex-wrap:wrap;gap:12px}.note{font-size:14px;color:var(--mute);margin:0}
table.spec{width:100%;max-width:860px;border-collapse:separate;border-spacing:0;border:1px solid var(--line);border-radius:10px;overflow:hidden;font-size:15.5px}table.spec th,table.spec td{text-align:left;padding:12px 16px;border-bottom:1px solid var(--line);vertical-align:top}table.spec th{width:40%;background:var(--soft);font-weight:600}table.spec tr:last-child th,table.spec tr:last-child td{border-bottom:0}
.addr{display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:18px}.addr div{border:1px solid var(--line);border-radius:10px;padding:18px;background:#fff}.addr p{margin:6px 0 0;color:var(--mute);font-size:15px}
.enqw{display:flex;flex-wrap:wrap;gap:32px;align-items:flex-start}.enqw .box{flex:1 1 340px;max-width:460px;border:2px solid var(--blue-d);border-radius:14px;padding:22px;display:flex;flex-direction:column;gap:14px}.enqw .side{flex:1 1 340px;display:flex;flex-direction:column;gap:18px}
.enqw label{display:flex;flex-direction:column;gap:6px;font-weight:600;font-size:14.5px}.enqw input,.enqw textarea{font:inherit;padding:12px;border:1px solid #8795AA;border-radius:8px;min-height:48px}
.item{display:flex;align-items:center;justify-content:space-between;gap:10px;border:1px solid var(--line);border-radius:10px;padding:10px 14px}.item b{font-size:15px}.item button{font:inherit;font-size:14px;background:none;border:0;color:var(--red-d);text-decoration:underline;cursor:pointer;min-height:44px;padding:0 8px}
.ft{background:#0A2440;color:#D5E6F7;padding:40px 0;font-size:15px}.ft .w{display:flex;flex-wrap:wrap;gap:28px 48px;justify-content:space-between}.ft b{color:#fff;font-size:18px;display:block;margin-bottom:8px}.ft a{color:#fff}.ft p{margin:0 0 6px}.ft ul{list-style:none;margin:0;padding:0;columns:2;column-gap:32px}.ft li{margin-bottom:6px}
.fab{position:fixed;right:16px;bottom:16px;z-index:9;background:var(--green);color:#fff;border-radius:28px;padding:0 20px;min-height:52px;display:flex;align-items:center;font-weight:700;text-decoration:none;box-shadow:0 4px 14px rgba(0,0,0,.25)}.fab:hover{color:#fff;background:#12502F}
[hidden]{display:none!important}[id]{scroll-margin-top:90px}
@media(max-width:640px){.hd{position:static}[id]{scroll-margin-top:12px}.w{padding:0 16px}.hero{padding:40px 0}.sec{padding:40px 0}.logo img{height:38px}.logo b{display:none}.nav{font-size:14.5px}.nav a{padding:10px 7px}.ft ul{columns:1}}
@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}}
@media print{.hd,.fab,.strip,.band{display:none}}`;

const JS = `(function(){'use strict';var K='tlp_enquiry',B=document.body,wa=B.getAttribute('data-wa'),site=B.getAttribute('data-site')||'',hook=B.getAttribute('data-hook')||'';
function read(){try{var l=JSON.parse(localStorage.getItem(K)||'[]');return Array.isArray(l)?l:[]}catch(e){return[]}}
function write(l){try{localStorage.setItem(K,JSON.stringify(l.slice(0,40)))}catch(e){}paint()}
function has(n){return read().some(function(x){return x.n===n})}
function paint(){var l=read();[].forEach.call(document.querySelectorAll('.enq-count'),function(e){e.textContent=l.length});
[].forEach.call(document.querySelectorAll('a.enq'),function(e){e.classList.toggle('has',l.length>0)});
[].forEach.call(document.querySelectorAll('[data-add]'),function(b){var on=has(b.getAttribute('data-add'));b.classList.toggle('on',on);b.textContent=on?'Added to enquiry list':'Add to enquiry';b.setAttribute('aria-pressed',on?'true':'false')});
var box=document.getElementById('enq-list');if(box){box.innerHTML='';if(!l.length){var p=document.createElement('p');p.className='note';p.textContent='No machine added yet. You can still send your requirement below.';box.appendChild(p)}
l.forEach(function(x){var d=document.createElement('div');d.className='item';var b=document.createElement('b');b.textContent=x.n;var r=document.createElement('button');r.type='button';r.textContent='Remove';r.addEventListener('click',function(){write(read().filter(function(y){return y.n!==x.n}))});d.appendChild(b);d.appendChild(r);box.appendChild(d)})}}
document.addEventListener('click',function(e){var b=e.target.closest&&e.target.closest('[data-add]');if(b){var n=b.getAttribute('data-add'),l=read();if(has(n))l=l.filter(function(x){return x.n!==n});else l.push({n:n,u:b.getAttribute('data-url')||location.href});write(l);return}
var c=e.target.closest&&e.target.closest('[data-chip]');if(c){[].forEach.call(document.querySelectorAll('[data-chip]'),function(x){x.setAttribute('aria-pressed',x===c?'true':'false')});filter()}});
function filter(){var q=(document.getElementById('find')||{}).value||'',c=document.querySelector('[data-chip][aria-pressed=true]'),g=c?c.getAttribute('data-chip'):'',n=0;q=q.toLowerCase().trim();
[].forEach.call(document.querySelectorAll('.card[data-name]'),function(k){var ok=(!g||k.getAttribute('data-sub')===g)&&(!q||k.getAttribute('data-name').indexOf(q)>=0);k.hidden=!ok;if(ok)n++});var z=document.getElementById('none');if(z)z.hidden=n>0}
var f=document.getElementById('find');if(f)f.addEventListener('input',filter);
var form=document.getElementById('enq-form');if(form)form.addEventListener('submit',function(e){e.preventDefault();var v=function(i){return(form.elements[i]&&form.elements[i].value||'').trim()},l=read();
var t='Enquiry from '+site+'\\n';if(l.length){t+='Machines:\\n';l.forEach(function(x,i){t+=(i+1)+'. '+x.n+'\\n'})}
t+='Name: '+v('name')+'\\nMobile: '+v('mobile')+'\\nCity: '+v('city')+(v('job')?'\\nJob: '+v('job'):'')+'\\nPage: '+(l[0]&&l[0].u||location.href);
if(hook){try{fetch(hook,{method:'POST',mode:'no-cors',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify({source:'Website',site:site,name:v('name'),mobile:v('mobile'),city:v('city'),requirement:v('job'),machines:l.map(function(x){return x.n}),page:location.href})})}catch(x){}}
window.open('https://wa.me/'+wa+'?text='+encodeURIComponent(t),'_blank','noopener')});
paint();window.addEventListener('storage',paint)})();`;

/* ---------- page parts ---------- */
function ctx(site, depth, o) {
  const r = depth ? '../' : '';
  return { site, r, o: o || {}, base: baseUrl(site), t: titles(site), home: r || './', products: liveProducts(site), cities: liveCities(site) };
}
function card(c, p) {
  const s = c.site, url = c.r + p._slug + '/', top = p.specs.slice(0, 2).map(x => esc(x[0]) + ': ' + esc(x[1])).join(' | ');
  const pic = imgTag(p.images[0], p.name + ' ' + s.type.singular, c.r, c.o) || '<div class="noimg">Photo coming soon</div>';
  return '<article class="card" data-name="' + esc((p.name + ' ' + p.sub).toLowerCase()) + '" data-sub="' + esc(p.sub) + '"><a class="pic" href="' + url + '" tabindex="-1" aria-hidden="true">' + pic + '</a><div class="bd">' +
    '<h3><a href="' + url + '">' + esc(p.name) + '</a></h3>' + (top ? '<p class="sp">' + top + '</p>' : '') +
    '<div class="ac"><button type="button" class="btn red sm" data-add="' + esc(p.name) + '" data-url="' + esc(c.base + '/' + p._slug + '/') + '">Add to enquiry</button><a href="' + url + '">View details</a></div></div></article>';
}
function faqHtml(list) { return list.length ? '<div class="faq">' + list.map(f => '<div><h3>' + esc(f.q) + '</h3>' + paras(f.a) + '</div>').join('') + '</div>' : ''; }
const answered = faqs => (faqs || []).filter(f => String(f.q || '').trim() && words(f.a).length >= 3);
function faqLd(list) { return list.length ? ld({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: list.map(f => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) }) : ''; }
function crumbs(c, trail) {
  const items = [['Home', c.home, c.base + '/']].concat(trail);
  return { html: '<nav class="crumb w" aria-label="You are here">' + items.map((x, i) => i < items.length - 1 ? '<a href="' + esc(x[1]) + '">' + esc(x[0]) + '</a><span aria-hidden="true">/</span>' : '<span>' + esc(x[0]) + '</span>').join('') + '</nav>',
    ld: ld({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: items.map((x, i) => ({ '@type': 'ListItem', position: i + 1, name: x[0], item: x[2] })) }) };
}
function orgLd(c) {
  const b = c.site.brand;
  return { '@type': 'Organization', '@id': c.base + '/#org', name: b.name, url: b.parentUrl || c.base + '/', logo: c.base + '/assets/logo.png', email: b.email, slogan: b.slogan,
    address: { '@type': 'PostalAddress', streetAddress: b.address, addressLocality: b.locality, addressRegion: b.region, postalCode: b.postcode, addressCountry: 'IN' },
    contactPoint: { '@type': 'ContactPoint', telephone: '+' + digits(b.whatsapp), contactType: 'sales', areaServed: 'IN', availableLanguage: ['en', 'hi'] } };
}

function layout(c, pg) {
  const s = c.site, b = s.brand, url = c.base + '/' + pg.path, ogImg = pg.image || c.base + '/assets/logo.png';
  const gsc = (String(s.seo.gsc || '').match(/content=["']([^"']+)["']/) || [])[1] || (/^[\w-]{20,}$/.test(String(s.seo.gsc || '').trim()) ? String(s.seo.gsc).trim() : '');
  const ga = /^G-[A-Z0-9]{4,}$/.test(String(s.seo.ga || '').trim()) ? String(s.seo.ga).trim() : '';
  const hook = /^https:\/\/[^\s"'<>]+$/.test(String(s.seo.hook || '').trim()) ? String(s.seo.hook).trim() : '';
  const cssTag = c.o.inlineCss ? '<style>' + CSS + (c.o.preview ? 'a,button{pointer-events:none}.hd{position:static}.fab{position:absolute}' : '') + '</style>' : '<link rel="stylesheet" href="' + c.r + 'assets/site.css?v=' + c.o.stamp + '">';
  const logo = c.o.logoUrl || c.r + 'assets/logo.png';
  const nav = '<a href="' + c.home + '#models">Models</a>' + (c.cities.length ? '<a href="' + c.home + '#cities">Cities</a>' : '') + '<a href="' + c.r + 'contact/">Contact</a>' +
    '<a class="enq" href="' + c.r + 'contact/#enquiry">Enquiry list (<span class="enq-count">0</span>)</a>';
  return '<!doctype html>\n<html lang="en-IN">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width,initial-scale=1">\n' +
    '<title>' + esc(pg.title) + '</title>\n<meta name="description" content="' + esc(pg.desc) + '">\n' + (pg.noindex ? '<meta name="robots" content="noindex">\n' : '<link rel="canonical" href="' + esc(url) + '">\n') +
    '<meta property="og:type" content="' + (pg.kind === 'product' ? 'product' : 'website') + '">\n<meta property="og:site_name" content="' + esc(cap(s.type.short) + ' | ' + b.name) + '">\n<meta property="og:title" content="' + esc(pg.title) + '">\n' +
    '<meta property="og:description" content="' + esc(pg.desc) + '">\n<meta property="og:url" content="' + esc(url) + '">\n<meta property="og:image" content="' + esc(ogImg) + '">\n<meta property="og:locale" content="en_IN">\n<meta name="twitter:card" content="summary_large_image">\n' +
    '<meta name="theme-color" content="#0B2C4D">\n<link rel="icon" href="' + c.r + 'assets/icon-180.png">\n<link rel="apple-touch-icon" href="' + c.r + 'assets/icon-180.png">\n' +
    (gsc ? '<meta name="google-site-verification" content="' + esc(gsc) + '">\n' : '') + cssTag + '\n' + (pg.ld || []).filter(Boolean).join('\n') + '\n' +
    (ga && !c.o.preview ? '<script async src="https://www.googletagmanager.com/gtag/js?id=' + ga + '"></script>\n<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag("js",new Date());gtag("config","' + ga + '");</script>\n' : '') +
    '</head>\n<body class="d-' + esc(s.design) + '" data-wa="' + esc(digits(b.whatsapp)) + '" data-site="' + esc(cap(s.type.short) + ' | ' + b.name) + '" data-hook="' + esc(hook) + '">\n' +
    '<a class="skip" href="#main">Skip to content</a>\n<div class="strip"><div class="w"><span>A ' + esc(b.name) + ' website. ' + esc(b.slogan) + '</span><span>WhatsApp <a href="' + esc(waLink(s, 'Hello, I want details of your ' + s.type.plural + '.')) + '">' + esc(waShow(s)) + '</a> | <a href="mailto:' + esc(b.email) + '">' + esc(b.email) + '</a></span></div></div>\n' +
    '<header class="hd"><div class="w"><a class="logo" href="' + c.home + '"><img src="' + esc(logo) + '" alt="' + esc(b.name) + '" width="900" height="461"><b>' + esc(cap(s.type.short)) + '</b></a><nav class="nav" aria-label="Main">' + nav + '</nav></div></header>\n' +
    '<main id="main">\n' + pg.body + '\n</main>\n' +
    '<footer class="ft"><div class="w"><div><b>' + esc(b.name) + '</b><p>' + esc(b.address) + '</p><p>WhatsApp ' + esc(waShow(s)) + ' | <a href="mailto:' + esc(b.email) + '">' + esc(b.email) + '</a></p>' +
    (b.parentUrl ? '<p><a href="' + esc(b.parentUrl) + '">This site is part of ' + esc(b.name) + '</a></p>' : '') + '</div>' +
    '<div><b>' + esc(cap(s.type.plural)) + '</b><ul>' + c.products.slice(0, 12).map(p => '<li><a href="' + c.r + p._slug + '/">' + esc(p.name) + '</a></li>').join('') + '</ul></div>' +
    (c.cities.length ? '<div><b>Cities</b><ul>' + c.cities.map(x => '<li><a href="' + c.r + x._slug + '/">' + esc(x.name) + '</a></li>').join('') + '</ul></div>' : '') + '</div></footer>\n' +
    '<a class="fab" href="' + esc(waLink(s, 'Hello, I want details of your ' + s.type.plural + '. ' + url)) + '" rel="noopener">WhatsApp us</a>\n' +
    (c.o.preview ? '' : '<script src="' + c.r + 'assets/site.js?v=' + c.o.stamp + '" defer></script>\n') + '</body>\n</html>\n';
}

/* ---------- the pages ---------- */
function homePage(site, o) {
  const c = ctx(site, 0, o), s = site, h = s.home, b = s.brand, faqs = answered(h.faqs);
  const subs = c.products.map(p => p.sub).filter((x, i, a) => x && a.indexOf(x) === i);
  const sub = String(h.sub || '').trim() || cap(s.type.plural) + ' supplied and serviced by ' + b.name + ', ' + b.locality + '.';
  const vids = (h.videos || []).map(ytId).filter(Boolean).concat(c.products.map(p => ytId(p.video)).filter(Boolean)).filter((x, i, a) => a.indexOf(x) === i).slice(0, 6);
  const uses = (h.uses || []).filter(u => String(u.title || '').trim());
  const part = {
    banner: () => '<section class="hero"><div class="w"><div class="tx"><span class="eyebrow">' + esc(b.tagline) + '</span><h1>' + esc(h.heading) + '</h1><p>' + esc(sub) + '</p><div class="cta"><a class="btn red" href="#models">See all models</a>' +
      '<a class="btn line" href="' + esc(waLink(s, 'Hello, I want details of your ' + s.type.plural + '.')) + '" rel="noopener">Ask on WhatsApp</a></div></div><div class="ph">' +
      (imgTag(h.hero || (c.products[0] && c.products[0].images[0]), cap(s.type.singular) + ' from ' + b.name, c.r, c.o, { eager: true }) || '<div class="noimg">Main machine photo</div>') + '</div></div></section>',
    trust: () => { const l = (h.trust || []).filter(t => t[0]); return l.length ? '<section class="facts" aria-label="About ' + esc(b.name) + '"><div class="w">' + l.map(t => '<div><b>' + esc(t[0]) + '</b><span>' + esc(t[1]) + '</span></div>').join('') + '</div></section>' : ''; },
    range: () => '<section class="sec" id="models"><div class="w"><h2>' + esc(cap(s.type.singular)) + ' models</h2>' +
      ((subs.length > 1 || s.design === 'finder') ? '<div class="tools">' + (s.design === 'finder' ? '<input class="find" id="find" type="search" placeholder="Type a model or size" aria-label="Search models">' : '') +
        (subs.length > 1 ? '<button type="button" class="chip" data-chip="" aria-pressed="true">All models</button>' + subs.map(x => '<button type="button" class="chip" data-chip="' + esc(x) + '" aria-pressed="false">' + esc(x) + '</button>').join('') : '') + '</div>' : '') +
      '<div class="grid">' + c.products.map(p => card(c, p)).join('') + '</div><p class="note" id="none" hidden>No model matches. Send us your requirement on WhatsApp.</p></div></section>',
    why: () => { const pts = (h.whyPoints || []).filter(Boolean); return (pts.length || h.whyText) ? '<section class="sec alt"><div class="w"><h2>Why ' + esc(b.name) + '</h2><div class="cols"><div>' + (paras(h.whyText) || '<p>' + esc(b.name) + ' is an industrial machinery company from ' + esc(b.locality) + ', ' + esc(b.region) + '.</p>') + '</div>' +
      (pts.length ? '<ul class="ticks">' + pts.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul>' : '') + '</div></div></section>' : ''; },
    uses: () => uses.length ? '<section class="sec"><div class="w"><h2>What you can make</h2><div class="uses">' + uses.map(u => '<div><h3>' + esc(u.title) + '</h3>' + (u.text ? '<p>' + esc(u.text) + '</p>' : '') + '</div>').join('') + '</div></div></section>' : '',
    cities: () => c.cities.length ? '<section class="sec alt" id="cities"><div class="w"><h2>' + esc(cap(s.type.plural)) + ' near you</h2><div class="links">' + c.cities.map(x => '<a href="' + x._slug + '/">' + esc(x.name) + '</a>').join('') + '</div></div></section>' : '',
    videos: () => vids.length ? '<section class="sec"><div class="w"><h2>See it working</h2><div class="vids">' + vids.map(id => '<a href="https://www.youtube.com/watch?v=' + id + '" rel="noopener"><img src="https://i.ytimg.com/vi/' + id + '/hqdefault.jpg" alt="Video of ' + esc(s.type.singular) + ' working" width="480" height="360" loading="lazy"></a>').join('') + '</div></div></section>' : '',
    faq: () => faqs.length ? '<section class="sec"><div class="w"><h2>Questions buyers ask</h2>' + faqHtml(faqs) + '</div></section>' : '',
    enquiry: () => '<section class="band"><div class="w"><div><h2>Tell us your job. We suggest the model.</h2><p>No payment on this site. We send you a quotation.</p></div><a class="btn red" href="contact/#enquiry">Send enquiry</a></div></section>'
  };
  const body = h.sections.filter(x => x.on !== false && part[x.id]).map(x => part[x.id]()).join('\n');
  const first = c.products[0] && imgSrc(c.products[0].images[0], c.base + '/', null);
  return { id: 'home', kind: 'home', path: '', depth: 0, title: c.t.home(), desc: c.t.homeDesc(), h1: h.heading, body, image: imgSrc(h.hero, c.base + '/', null) || first || '',
    ld: [ld({ '@context': 'https://schema.org', '@graph': [orgLd(c), { '@type': 'WebSite', '@id': c.base + '/#site', url: c.base + '/', name: cap(s.type.short) + ' | ' + b.name, publisher: { '@id': c.base + '/#org' }, inLanguage: 'en-IN' },
      { '@type': 'ItemList', name: cap(s.type.singular) + ' models', itemListElement: c.products.map((p, i) => ({ '@type': 'ListItem', position: i + 1, name: p.name, url: c.base + '/' + p._slug + '/' })) }] }), faqLd(faqs)], _c: c };
}

function productPage(site, p, o) {
  const c = ctx(site, 1, o), s = site, b = s.brand, url = c.base + '/' + p._slug + '/', intro = introOf(p, s);
  const cr = crumbs(c, [[cap(s.type.singular) + ' models', c.home + '#models', c.base + '/#models'], [p.name, '', url]]);
  const alt = p.name + ' ' + s.type.singular, pts = (p.points || []).filter(Boolean), id = ytId(p.video);
  const others = c.products.filter(x => x !== p).slice(0, 4);
  const h1 = new RegExp(s.type.singular.split(/\s+/)[0].replace(/[^a-z0-9]/gi, ''), 'i').test(p.name) ? p.name : p.name + ' ' + s.type.singular;
  const body = cr.html + '<div class="w"><div class="pd"><div class="gal">' + (imgTag(p.images[0], alt, c.r, c.o, { eager: true }) || '<div class="noimg">Photo coming soon</div>') +
    (p.images.length > 1 ? '<div class="th">' + p.images.slice(1, 4).map((im, i) => imgTag(im, alt + ' view ' + (i + 2), c.r, c.o)).join('') + '</div>' : '') + '</div>' +
    '<div class="inf"><span class="tag">' + esc(b.name) + (p.series ? ' | ' + esc(p.series) : '') + '</span><h1>' + esc(h1) + '</h1>' + paras(intro) +
    (pts.length ? '<ul class="ticks">' + pts.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul>' : '') + '<p><strong>Price on request. We reply on WhatsApp.</strong></p>' +
    '<div class="cta"><button type="button" class="btn red" data-add="' + esc(p.name) + '" data-url="' + esc(url) + '">Add to enquiry</button>' +
    '<a class="btn wa" href="' + esc(waLink(s, 'Hello, I want details and price of ' + p.name + '. ' + url)) + '" rel="noopener">Ask on WhatsApp</a></div></div></div></div>' +
    (p.specs.length ? '<section class="sec"><div class="w"><h2>Specifications</h2><table class="spec"><tbody>' + p.specs.map(x => '<tr><th scope="row">' + esc(x[0]) + '</th><td>' + esc(x[1]) + '</td></tr>').join('') + '</tbody></table></div></section>' : '') +
    (id ? '<section class="sec alt"><div class="w"><h2>See it working</h2><div class="vids"><a href="https://www.youtube.com/watch?v=' + id + '" rel="noopener"><img src="https://i.ytimg.com/vi/' + id + '/hqdefault.jpg" alt="Video of ' + esc(p.name) + '" width="480" height="360" loading="lazy"></a></div></div></section>' : '') +
    (c.cities.length ? '<section class="sec"><div class="w"><h2>Supplied and serviced in</h2><div class="links">' + c.cities.map(x => '<a href="' + c.r + x._slug + '/">' + esc(x.name) + '</a>').join('') + '</div></div></section>' : '') +
    (others.length ? '<section class="sec alt"><div class="w"><h2>Other ' + esc(s.type.singular) + ' models</h2><div class="grid">' + others.map(x => card(c, x)).join('') + '</div></div></section>' : '') +
    '<section class="band"><div class="w"><div><h2>Want a quotation for ' + esc(p.name) + '?</h2><p>Add it to your enquiry list and send it in one message.</p></div><a class="btn red" href="' + c.r + 'contact/#enquiry">Open enquiry list</a></div></section>';
  const imgs = p.images.map(im => imgSrc(im, c.base + '/', null)).filter(Boolean);
  return { id: 'p:' + p.key, kind: 'product', path: p._slug + '/', depth: 1, title: c.t.product(p), desc: c.t.productDesc(p), h1, body, image: imgs[0] || '',
    ld: [ld(Object.assign({ '@context': 'https://schema.org', '@type': 'Product', name: p.name, description: clip(intro, 400), url, category: cap(s.type.plural), brand: { '@type': 'Brand', name: b.name } },
      imgs.length ? { image: imgs } : {}, p.specs.length ? { additionalProperty: p.specs.map(x => ({ '@type': 'PropertyValue', name: x[0], value: x[1] })) } : {})), cr.ld], _c: c };
}

function cityPage(site, city, o) {
  const c = ctx(site, 1, o), s = site, b = s.brand, url = c.base + '/' + city._slug + '/', h1 = cap(s.type.singular) + ' in ' + city.name;
  const cr = crumbs(c, [[h1, '', url]]);
  const body = cr.html + '<section class="sec"><div class="w"><h1>' + esc(h1) + '</h1><p class="lead">' + esc(b.name) + ' supplies and services ' + esc(s.type.plural) + ' in ' + esc(city.name) + '. ' + c.products.length + ' models, listed below.</p>' +
    '<div class="cols"><div><h2>Who buys in ' + esc(city.name) + '</h2>' + paras(city.customers) + '<h2>Delivery and installation</h2>' + paras(city.delivery) + '<h2>Service in ' + esc(city.name) + '</h2>' + paras(city.service) + '</div>' +
    '<div class="addr"><div><h3>' + esc(b.name) + (city.address ? ', ' + esc(city.name) : '') + '</h3><p>' + esc(city.address || b.address) + '</p>' + (city.address ? '' : '<p>' + esc(city.name) + ' is served from our ' + esc(b.locality) + ' office.</p>') +
    '<p>WhatsApp ' + esc(waShow(s)) + (city.phone ? ' | Phone ' + esc(city.phone) : '') + '</p><p><a href="https://www.google.com/maps/search/?api=1&amp;query=' + encodeURIComponent(b.name + ' ' + (city.address || city.name)) + '" rel="noopener">Open in Google Maps</a></p>' +
    '<p><a class="btn wa sm" href="' + esc(waLink(s, 'Hello, I want a ' + s.type.singular + ' in ' + city.name + '. ' + url)) + '" rel="noopener">Ask on WhatsApp</a></p></div></div></div></div></section>' +
    '<section class="sec alt" id="models"><div class="w"><h2>' + esc(cap(s.type.singular)) + ' models available in ' + esc(city.name) + '</h2><div class="grid">' + c.products.map(p => card(c, p)).join('') + '</div></div></section>' +
    '<section class="band"><div class="w"><div><h2>Need a ' + esc(s.type.singular) + ' in ' + esc(city.name) + '?</h2><p>Tell us your job. We suggest the model.</p></div><a class="btn red" href="' + c.r + 'contact/#enquiry">Send enquiry</a></div></section>';
  const lds = [cr.ld];
  if (String(city.address || '').trim()) lds.push(ld(Object.assign({ '@context': 'https://schema.org', '@type': 'LocalBusiness', name: b.name + ', ' + city.name, url, image: c.base + '/assets/logo.png',
    telephone: '+' + (digits(city.phone).length >= 10 ? (digits(city.phone).length === 10 ? '91' : '') + digits(city.phone) : digits(b.whatsapp)),
    address: { '@type': 'PostalAddress', streetAddress: city.address, addressLocality: city.name, addressCountry: 'IN' }, parentOrganization: { '@type': 'Organization', name: b.name, url: b.parentUrl } },
    /^https:\/\//.test(city.gbp || '') ? { sameAs: [city.gbp] } : {})));
  return { id: 'c:' + city.id, kind: 'city', path: city._slug + '/', depth: 1, title: c.t.city(city), desc: c.t.cityDesc(city), h1, body, ld: lds, _c: c };
}

function contactPage(site, o) {
  const c = ctx(site, 1, o), s = site, b = s.brand, url = c.base + '/contact/', cr = crumbs(c, [['Contact and enquiry', '', url]]);
  const branches = site.cities.filter(x => String(x.address || '').trim());
  const body = cr.html + '<section class="sec" id="enquiry"><div class="w"><h1>Contact and enquiry</h1><div class="enqw"><form class="box" id="enq-form"><h2>Your enquiry list</h2><p class="note">No payment here. We send you a quotation.</p><div id="enq-list" style="display:grid;gap:10px"></div>' +
    '<label>Your name<input name="name" autocomplete="name" required></label><label>Mobile number<input name="mobile" type="tel" autocomplete="tel" inputmode="tel" required></label><label>City<input name="city" autocomplete="address-level2" required></label>' +
    '<label>What job will you do on it?<textarea name="job" rows="3"></textarea></label><button class="btn wa" type="submit">Send enquiry on WhatsApp</button><p class="note">This opens WhatsApp with your message ready. Press send there.</p></form>' +
    '<div class="side"><div><h2>' + esc(b.name) + '</h2><p>' + esc(b.address) + '</p><p>WhatsApp <a href="' + esc(waLink(s, 'Hello, I want details of your ' + s.type.plural + '.')) + '" rel="noopener">' + esc(waShow(s)) + '</a><br>Email <a href="mailto:' + esc(b.email) + '">' + esc(b.email) + '</a></p></div>' +
    (branches.length ? '<div><h2>Our locations</h2><div class="addr">' + branches.map(x => '<div><h3>' + esc(x.name) + '</h3><p>' + esc(x.address) + '</p><p><a href="https://www.google.com/maps/search/?api=1&amp;query=' + encodeURIComponent(b.name + ' ' + x.address) + '" rel="noopener">Open in Google Maps</a></p></div>').join('') + '</div></div>' : '') +
    '</div></div></div></section>';
  return { id: 'contact', kind: 'contact', path: 'contact/', depth: 1, title: c.t.contact(), desc: c.t.contactDesc(), h1: 'Contact and enquiry', body, ld: [cr.ld, ld(Object.assign({ '@context': 'https://schema.org' }, orgLd(c)))], _c: c };
}

function pages(site, o) {
  uniqueSlugs(site);
  return [homePage(site, o)].concat(liveProducts(site).map(p => productPage(site, p, o)), liveCities(site).map(x => cityPage(site, x, o)), [contactPage(site, o)]);
}
function pageById(site, id, o) {
  uniqueSlugs(site);
  if (id === 'home') return homePage(site, o);
  if (id === 'contact') return contactPage(site, o);
  if (id.slice(0, 2) === 'p:') { const p = site.products.find(x => 'p:' + x.key === id); return p ? productPage(site, p, o) : null; }
  if (id.slice(0, 2) === 'c:') { const x = site.cities.find(y => 'c:' + y.id === id); return x ? cityPage(site, x, o) : null; }
  return null;
}
/* The page as one self-contained document, for the preview box in the builder. */
function preview(site, id, o) {
  const pg = pageById(site, id, Object.assign({ inlineCss: true, preview: true, stamp: '0' }, o || {}));
  return pg ? layout(pg._c, pg) : '';
}

/* Every file of the finished site. Pictures kept in the browser are listed in `binaries`
   (path + picture id) for the publisher to fill in. */
function build(site, o) {
  o = Object.assign({ stamp: Date.now().toString(36) }, o || {});
  const list = pages(site, o), base = baseUrl(site), files = {}, binaries = [], today = new Date().toISOString().slice(0, 10), seen = {};
  list.forEach(pg => { files[pg.path + 'index.html'] = layout(pg._c, pg); });
  files['assets/site.css'] = CSS; files['assets/site.js'] = JS; files['.nojekyll'] = '';
  const h = site.host || {}, dom = String(h.domain || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  if (dom) files['CNAME'] = dom + '\n';
  files['robots.txt'] = 'User-agent: *\nAllow: /\nDisallow: /_builder/\n\nSitemap: ' + base + '/sitemap.xml\n';
  files['sitemap.xml'] = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    list.map(pg => '<url><loc>' + esc(base + '/' + pg.path) + '</loc><lastmod>' + today + '</lastmod></url>').join('\n') + '\n</urlset>\n';
  const c0 = ctx(site, 0, Object.assign({}, o));
  files['404.html'] = layout(Object.assign({}, c0, { r: base + '/', home: base + '/' }), { path: '404.html', kind: 'other', noindex: true, title: 'Page not found | ' + site.brand.name, desc: 'This page is not available.',
    body: '<section class="sec"><div class="w"><h1>This page is not here</h1><p class="lead">The page may have moved. See all ' + esc(site.type.plural) + ' on the home page.</p><p><a class="btn red" href="' + esc(base) + '/">Go to home page</a></p></div></section>', ld: [] });
  const livePaths = {}; list.forEach(pg => { livePaths[pg.path] = 1; });
  (site.redirects || []).forEach(r => {
    const from = String(r.from || ''), to = String(r.to || ''); if (!from || livePaths[from] || files[from + 'index.html'] || !livePaths[to]) return;
    files[from + 'index.html'] = '<!doctype html>\n<html lang="en-IN"><head><meta charset="utf-8"><title>Moved</title><meta name="robots" content="noindex"><link rel="canonical" href="' + esc(base + '/' + to) + '"><meta http-equiv="refresh" content="0; url=' + esc(base + '/' + to) + '"></head><body><p><a href="' + esc(base + '/' + to) + '">This page has moved. Open the new page.</a></p></body></html>\n';
  });
  const addImg = im => { if (im && im.file && im.id && !seen[im.file]) { seen[im.file] = 1; binaries.push({ path: im.file, id: im.id }); } };
  addImg(site.home.hero); liveProducts(site).forEach(p => p.images.forEach(addImg));
  const keep = JSON.parse(JSON.stringify(site, (k, v) => k.charAt(0) === '_' ? undefined : v));
  files['_builder/site.json'] = JSON.stringify(keep, null, 1);
  return { files, binaries, pages: list.map(pg => ({ id: pg.id, kind: pg.kind, path: pg.path, title: pg.title })), base };
}

/* ---------- the SEO score ---------- */
function audit(site, id) {
  const pg = pageById(site, id, { inlineCss: true, preview: true, stamp: '0' }); if (!pg) return { score: 0, checks: [] };
  const kw = site.type.singular.toLowerCase(), kwHead = kw.split(/\s+/).slice(0, 2).join(' '), has = t => String(t || '').toLowerCase().indexOf(kwHead) !== -1, out = [];
  const add = (pts, ok, good, bad, level) => out.push({ pts, ok: !!ok, level: ok ? 'ok' : (level || 'improve'), text: ok ? good : bad });
  const tl = pg.title.length, dl = pg.desc.length;
  add(10, tl >= 25 && tl <= 65, 'Google title length is right', tl < 25 ? 'Google title is too short. Use 25 to 65 letters.' : 'Google title is too long. Keep it under 65 letters.');
  add(10, has(pg.title) || pg.kind === 'contact', 'Title has your search words', 'Put "' + kwHead + '" in the Google title', 'fix');
  add(10, dl >= 90 && dl <= 165, 'Google description length is right', dl < 90 ? 'Google description is too short. Use 90 to 160 letters.' : 'Google description is too long. Keep it under 160 letters.');
  add(5, has(pg.h1) || pg.kind === 'contact' || pg.kind === 'product', 'Page heading has your search words', 'Put "' + kwHead + '" in the page heading');
  if (pg.kind === 'home') {
    const h = site.home, n = liveProducts(site).length, fq = answered(h.faqs).length, own = words(h.sub).length + words(h.whyText).length;
    add(15, n >= 3, n + ' machine pages on this site', n ? 'Only ' + n + ' machine page' + (n === 1 ? '' : 's') + '. A product website needs at least 3.' : 'No machine is ticked for this site yet', 'fix');
    add(15, own >= 40, 'Has your own write-up', 'Write 40 or more words of your own (banner line and Why TL Pathak Group)', own ? 'improve' : 'fix');
    add(10, !!(h.hero || (liveProducts(site)[0] && liveProducts(site)[0].images[0])), 'Banner has a machine photo', 'Add a machine photo to the banner');
    add(15, fq >= 3, fq + ' questions answered', fq ? 'Answer ' + (3 - fq) + ' more question' + (3 - fq === 1 ? '' : 's') : 'Answer at least 3 buyer questions', fq ? 'improve' : 'fix');
    add(10, (h.uses || []).filter(u => String(u.title || '').trim()).length >= 2, 'Applications are listed', 'List 2 or more jobs this machine does (Applications)');
  } else if (pg.kind === 'product') {
    const p = site.products.find(x => 'p:' + x.key === id), own = words(p.intro).length, stored = p.images.filter(im => im.file).length;
    add(20, own >= 40, 'Has your own write-up', own ? 'Write-up is short. Use 40 or more words of your own.' : 'This write-up is made automatically. Write 2 or 3 lines in your own words.', own ? 'improve' : 'fix');
    add(15, p.images.length > 0, p.images.length + ' photo' + (p.images.length === 1 ? '' : 's'), 'Add a machine photo', 'fix');
    add(10, p.images.length > 0 && stored === p.images.length, 'Photos are compressed and stored on the site', p.images.length ? 'Photo is still loaded from the catalogue link. Press "Store photos" so it opens fast.' : 'No photo to store yet');
    add(10, p.specs.length >= 4, p.specs.length + ' specification rows', 'Add at least 4 specification rows');
    add(10, (p.points || []).filter(Boolean).length >= 2, 'Key points are listed', 'Add 2 or 3 key points');
  } else if (pg.kind === 'city') {
    const c = site.cities.find(x => 'c:' + x.id === id), w = CITY_QUESTIONS.reduce((n, q) => n + words(c[q[0]]).length, 0);
    add(30, w >= 60, 'The three city answers are detailed', 'Give fuller answers to the three city questions (60 words or more in total)');
    add(20, !!String(c.address || '').trim(), 'Has a branch address in this city', 'No branch address here. Add one if you have it, so Google can show the location.');
    add(15, liveProducts(site).length >= 3, 'Lists the machine models', 'Tick at least 3 machines for this site');
  } else {
    add(35, digits(site.brand.whatsapp).length >= 11, 'WhatsApp number is set', 'Set the WhatsApp number in Settings', 'fix');
    add(30, site.cities.filter(x => String(x.address || '').trim()).length >= 1, 'Branch addresses are shown', 'Add branch addresses under City pages');
  }
  const total = out.reduce((n, x) => n + x.pts, 0), got = out.reduce((n, x) => n + (x.ok ? x.pts : 0), 0);
  return { score: Math.round(got * 100 / total), checks: out, title: pg.title, desc: pg.desc, path: pg.path, kind: pg.kind };
}
function pageList(site) {
  uniqueSlugs(site);
  return [{ id: 'home', kind: 'home', label: 'Home' }].concat(liveProducts(site).map(p => ({ id: 'p:' + p.key, kind: 'product', label: p.name })),
    site.cities.filter(c => c.on).map(c => ({ id: 'c:' + c.id, kind: 'city', label: cap(site.type.singular) + ' in ' + c.name, draft: !cityReady(c) })), [{ id: 'contact', kind: 'contact', label: 'Contact and enquiry' }]);
}

const G = { esc, cap, words, slugify, uid, digits, clip, publicSpecs, DESIGNS, SECTIONS, CITY_QUESTIONS, newSite, productFromCatalogue, baseUrl, uniqueSlugs, liveProducts, liveCities, cityReady,
  autoIntro, titles, pages, pageById, preview, build, audit, pageList, ytId, CSS, JS };
if (typeof module !== 'undefined' && module.exports) module.exports = G; else root.TLPGen = G;
})(typeof self !== 'undefined' ? self : this);
