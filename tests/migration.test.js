const {test, before, after} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {execFileSync} = require('node:child_process');
execFileSync(process.execPath, ['scripts/build-site.js'], {stdio: 'pipe'});
const app = require('../server');
let server, origin;
before(async () => {
  await new Promise(resolve => {server = app.listen(0, '127.0.0.1', resolve)});
  origin = `http://127.0.0.1:${server.address().port}`;
});
after(() => new Promise(resolve => server.close(resolve)));
test('all six factions, card images, playmat and page links survive migration', async () => {
  const cards = await (await fetch(origin + '/data/cards.json')).json();
  assert.equal(new Set(cards.map(c => c.faction)).size, 6);
  assert.ok(cards.length >= 109, "A migrációs alaplistából nem tűnhetnek el kártyák.");
  assert.equal(new Set(cards.map(card => card.image)).size, cards.length);
  for (const card of cards) {
    const response = await fetch(origin + card.image, {method: 'HEAD'});
    assert.equal(response.status, 200, card.image);
    assert.match(response.headers.get('content-type'), /^image\//);
  }
  assert.equal((await fetch(origin + '/images/playmat/playmate.png')).status, 200);
  for (const filename of fs.readdirSync('site').filter(p => p.endsWith('.html'))) {
    const html = await (await fetch(origin + '/' + filename)).text();
    assert.match(html, /<link rel="canonical" href="https:\/\/azelsokkora.hu\//);
    assert.doesNotMatch(html, /redonybot|redönybot|Redonyacc|api\.github/i);
    const markup = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');
    for (const match of markup.matchAll(/(?:href|src)="([^"]+)"/g)) {
      const link = new URL(match[1], origin + '/' + filename);
      if (link.origin === origin) {
        const expected = link.pathname === '/admin.html' ? 503 : 200;
        assert.equal((await fetch(link, {method: 'HEAD'})).status, expected, `${filename}: ${link}`);
      }
    }
    for (const match of html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/gi)) {
      if (match[1].includes('application/ld+json')) JSON.parse(match[2]);
      else if (!match[1].includes('src=')) new vm.Script(match[2]);
    }
  }
});
test('legacy URLs redirect locally and retain search parameters', async () => {
  for (const [from, to] of [['/Elsokora','/'], ['/Elsokora/','/'], ['/Elsokora/lapkereso.html?q=Lyra','/lapkereso.html?q=Lyra'], ['/index.html','/'], ['/playtest.html','/online-play.html'], ['/online-play-szoba-v3-3.html','/online-play.html'], ['/Elsokora//example.com','/example.com']]) {
    const response = await fetch(origin + from, {redirect: 'manual'});
    assert.equal(response.status, 301, from);
    assert.equal(response.headers.get('location'), to, from);
  }
});
test('old calculator, APIs and source files are not served', async () => {
  for (const url of ['/calculate','/products','/motors','/controllers','/extras','/kalkulator.html','/server.js','/.env','/archive/root/index.html']) {
    assert.equal((await fetch(origin + url)).status, 404, url);
  }
  assert.equal((await fetch(origin + '/calculate', {method: 'POST'})).status, 404);
});
test('crawler documents use only the AEK domain', async () => {
  const robots = await (await fetch(origin + '/robots.txt')).text();
  assert.match(robots, /Sitemap: https:\/\/azelsokkora.hu\/sitemap.xml/);
  const sitemap = await (await fetch(origin + '/sitemap.xml')).text();
  const urls = [...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map(m => m[1]);
  assert.equal(urls.length, 7);
  for (const url of urls) {
    assert.equal(new URL(url).origin, 'https://azelsokkora.hu');
    assert.equal((await fetch(origin + new URL(url).pathname)).status, 200);
  }
});
test('canonical host redirect stays disabled until explicitly enabled', async () => {
  assert.equal((await fetch(origin + '/')).status, 200);
  process.env.REDIRECT_TO_CANONICAL = 'true';
  try {
    const response = await fetch(origin + '/lapkereso.html?q=Orion', {redirect: 'manual'});
    assert.equal(response.status, 301);
    assert.equal(response.headers.get('location'), 'https://azelsokkora.hu/lapkereso.html?q=Orion');
  } finally {delete process.env.REDIRECT_TO_CANONICAL;}
});

// Catch missing catalogue assets in the built deployment, not just in source.
test('product catalogue and its assets are included in the deployed site', async () => {
  const products = await (await fetch(origin + '/data/termekek.json')).json();
  assert.ok(Array.isArray(products));
  for (const product of products) {
    const folder = product.mappa ? '/termekeink/' + product.mappa + '/' : '/images/';
    const response = await fetch(origin + folder + encodeURIComponent(product.kep), {method: 'HEAD'});
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /^image\//);
  }
  for (const asset of ['/termekek.js', '/termekek.css']) {
    assert.equal((await fetch(origin + asset)).status, 200, asset);
  }
  const html = await (await fetch(origin + '/termekeink.html')).text();
  assert.equal([...html.matchAll(/rel="canonical"/g)].length, 1);
  assert.doesNotMatch(html, /noindex/);
  assert.match(await (await fetch(origin + '/')).text(), /href="termekeink.html"/);
  new vm.Script(await (await fetch(origin + '/termekek.js')).text());
});


test('featured Aurelyn card is visible on the homepage', async () => {
  const home = await (await fetch(origin + '/')).text();
  assert.match(home, /class="hero-card"/);
  assert.match(home, /src="\/images\/cards\/universum\/Aurelyn\.png"/);
  const featuredImage = await fetch(origin + '/images/cards/universum/Aurelyn.png', {method: 'HEAD'});
  assert.equal(featuredImage.status, 200);
  assert.match(featuredImage.headers.get('content-type'), /^image\//);
});

test('all six original faction emblems are served and displayed on the homepage', async () => {
  const home = await (await fetch(origin + '/')).text();
  const factions = ['fire.webp', 'steel.png', 'wind.png', 'leaf.png', 'universum.webp', 'blackhole.png'];
  assert.equal((home.match(/class="faction-emblem"/g) || []).length, factions.length);
  for (const filename of factions) {
    const imagePath = '/images/factions/' + filename;
    assert.ok(home.includes('src="' + imagePath.slice(1) + '"'), filename);
    const response = await fetch(origin + imagePath, {method: 'HEAD'});
    assert.equal(response.status, 200, imagePath);
    assert.match(response.headers.get('content-type'), /^image\//);
  }
});

test('product folders generate a fresh catalogue from image files only', () => {
  const os = require('node:os');
  const path = require('node:path');
  const {buildProducts} = require('../scripts/build-products');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aek-products-'));
  try {
    const source = path.join(root, 'source'), output = path.join(root, 'output');
    fs.mkdirSync(path.join(source, 'data'), {recursive: true});
    fs.mkdirSync(path.join(output, 'data'), {recursive: true});
    fs.writeFileSync(path.join(source, 'data/termekek.json'), '[]');
    for (const [dir, filename] of [['naptar', '2027 naptár.webp'], ['playmat', 'playmat.png'], ['aktualis-kartyalapok', 'Varkon.JPG'], ['mind', 'egyéb.avif']]) {
      const current = path.join(source, 'termekeink', dir);
      fs.mkdirSync(current, {recursive: true});
      fs.writeFileSync(path.join(current, filename), 'fixture');
      fs.writeFileSync(path.join(current, '.gitkeep'), '');
      fs.writeFileSync(path.join(current, 'readme.txt'), '');
    }
    const products = buildProducts(source, output);
    assert.deepEqual(products.map(p => p.kategoria), ['Naptárak', 'Playmatek', 'Aktuális kártyalapok', 'Egyéb']);
    products.forEach(p => assert.ok(fs.existsSync(path.join(output, 'termekeink', p.mappa, p.kep))));
    fs.unlinkSync(path.join(source, 'termekeink/playmat/playmat.png'));
    assert.equal(buildProducts(source, output).some(p => p.mappa === 'playmat'), false);
  } finally { fs.rmSync(root, {recursive: true, force: true}); }
});
