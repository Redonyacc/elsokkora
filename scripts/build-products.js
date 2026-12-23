const fs = require('node:fs');
const path = require('node:path');
const categories = [
  ['naptar', 'Naptárak'],
  ['playmat', 'Playmatek'],
  ['aktualis-kartyalapok', 'Aktuális kártyalapok'],
  ['mind', 'Egyéb']
];
const imagePattern = /\.(png|jpe?g|webp|avif|gif)$/i;

function buildProducts(source, output) {
  const folder = path.join(source, 'termekeink');
  const catalogue = path.join(output, 'data/termekek.json');
  const templates = JSON.parse(fs.readFileSync(path.join(source, 'data/termekek.json'), 'utf8'));
  // Keep existing explicitly configured legacy products, but blank images are templates.
  const products = templates.filter(p => p.kep && /^[^/\\]+$/.test(p.kep) && imagePattern.test(p.kep));
  for (const [slug, label] of categories) {
    const dir = path.join(folder, slug);
    if (!fs.existsSync(dir)) continue;
    const dest = path.join(output, 'termekeink', slug);
    fs.mkdirSync(dest, {recursive: true});
    const files = fs.readdirSync(dir, {withFileTypes: true})
      .filter(f => f.isFile() && !f.name.startsWith('.') && imagePattern.test(f.name))
      .map(f => f.name).sort((a, b) => a.localeCompare(b, 'hu', {numeric: true}));
    for (const filename of files) {
      fs.copyFileSync(path.join(dir, filename), path.join(dest, filename));
      const name = filename.replace(imagePattern, '').replace(/[_-]+/g, ' ').trim();
      const template = templates.find(p => p.kategoria === label && !p.kep);
      products.push({
        ...(template || {}),
        nev: /^(naptar|naptár|playmat|playmate)$/i.test(name) && template ? template.nev : name,
        kategoria: label,
        kep: filename,
        mappa: slug,
        allapot: template?.allapot || 'Bemutató'
      });
    }
  }
  fs.writeFileSync(catalogue, JSON.stringify(products, null, 2) + '\n');
  return products;
}
module.exports = {buildProducts};
