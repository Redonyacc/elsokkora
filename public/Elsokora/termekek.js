"use strict";
const list = document.getElementById("productsList");
const statusLine = document.getElementById("productsStatus");
const filters = document.getElementById("productFilters");
const dialog = document.getElementById("productImageDialog");
const largeImage = document.getElementById("productImageLarge");
const categories = ["Mind", "Naptárak", "Playmatek", "Aktuális kártyalapok"];
const productFolders = new Set(["naptar", "playmat", "aktualis-kartyalapok", "mind"]);
document.getElementById("closeProductImage").addEventListener("click", () => dialog.close());

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}
function render(products, category) {
  list.replaceChildren();
  const visible = products.filter(p => category === "Mind" || p.kategoria === category);
  for (const product of visible) {
    const card = element("article", "", "product-card");
    // Only local filenames in known product folders (or legacy images/) are accepted.
    if (product.kep && /^[^/\\\\]+\.(png|jpe?g|webp|avif|gif)$/i.test(product.kep)) {
      const button = element("button", "", "product-picture");
      button.type = "button";
      button.setAttribute("aria-label", product.nev + " – kép nagyítása");
      const image = element("img");
      image.src = (productFolders.has(product.mappa) ? "termekeink/" + product.mappa + "/" : "images/") + encodeURIComponent(product.kep);
      image.alt = product.nev;
      image.loading = "lazy";
      image.addEventListener("error", () => button.replaceWith(element("div", "A termékkép hamarosan érkezik", "placeholder-img")));
      button.append(image);
      button.addEventListener("click", () => {
        largeImage.src = image.src;
        largeImage.alt = image.alt;
        dialog.showModal();
      });
      card.append(button);
    } else {
      card.append(element("div", "A termékkép hamarosan érkezik", "placeholder-img"));
    }
    card.append(element("p", product.kategoria, "product-category"),
      element("h3", product.nev),
      element("p", product.allapot || "Bemutató", "product-state"));
    if (product.leiras) card.insertBefore(element("p", product.leiras), card.lastChild);
    const details = element("details");
    details.append(element("summary", "Termékadatok"));
    const data = element("dl");
    for (const [label, value] of [["Méret", product.meret], ["Kivitel", product.kivitel]]) {
      data.append(element("dt", label), element("dd", value || "Egyeztetés alatt"));
    }
    details.append(data);
    if (product.meret || product.kivitel) card.append(details);
    list.append(card);
  }
  statusLine.textContent = visible.length ? visible.length + " készülő termék · Jelenleg nem rendelhető" : "Ebben a kategóriában még nincs termék.";
}
async function loadCatalogue() {
  try {
    const response = await fetch("data/termekek.json");
    if (!response.ok) throw new Error("Betöltési hiba");
    const products = await response.json();
    if (!Array.isArray(products) || products.some(p => !p || typeof p.nev !== "string" || typeof p.kategoria !== "string")) throw new Error("Hibás terméklista");
    for (const category of categories) {
      const button = element("button", category);
      button.type = "button";
      button.setAttribute("aria-pressed", String(category === "Mind"));
      button.addEventListener("click", () => {
        for (const sibling of filters.children) sibling.setAttribute("aria-pressed", String(sibling === button));
        render(products, category);
      });
      filters.append(button);
    }
    filters.hidden = false;
    render(products, "Mind");
  } catch {
    statusLine.textContent = "A terméklista most nem tölthető be. Kérjük, próbáld újra később.";
  }
}
loadCatalogue();
