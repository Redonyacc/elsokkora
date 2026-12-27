# Az Elsők Kora

A működő weboldal: https://azelsokkora.hu/

## Hol kell szerkeszteni?

| Hely | Tartalom |
| --- | --- |
| `public/Elsokora/` | A weboldal szerkeszthető HTML-, CSS- és JavaScript-fájljai |
| `public/Elsokora/index.html` | Főoldal és a főoldali menü |
| `public/Elsokora/online-play.html` | A használt virtuális játékasztal forrása |
| `public/Elsokora/data/termekek.json` | Opcionális meglévő termékadatok és kategóriasablonok |
| `public/Elsokora/termekeink/` | A termékfotók automatikusan beolvasott mappái |
| `public/Elsokora/images/` | Termék- és történetképek |
| `public/images/`, `public/blackhole/`, `public/fire/`, `public/leaf/`, `public/steel/`, `public/wind/` | Meglévő kártyaképek és playmat; a helyük megmarad |
| `scripts/build-site.js` | Az éles oldal összeállítása és keresőadatai |
| `server.js` | A kész oldal kiszolgálása és régi címek átirányítása |
| `tests/` | A működés automatikus ellenőrzése |
| `archive/` | Régi, már nem használt változatok; innen semmi nem kerül az éles oldalra |

## Termék hozzáadása

Töltsd fel a termékfotókat a megfelelő mappába a GitHubon:
- `public/Elsokora/termekeink/naptar/` — Naptárak
- `public/Elsokora/termekeink/playmat/` — Playmatek
- `public/Elsokora/termekeink/aktualis-kartyalapok/` — Aktuális kártyalapok
- `public/Elsokora/termekeink/mind/` — egyéb termékek, a Mind fülön

A Mind fül az összes mappa képeit megjeleníti; nem kell ugyanazt a képet kétszer feltölteni. A képekből (PNG, JPG, WEBP, AVIF, GIF) az összeállítás automatikusan terméklistát generál. Egy képfájl egy termékkártya, a fájlnév adja a nevet. Kép törlésekor a termék eltűnik a következő telepítés után. A felület bemutató: nincs kosár, rendelés vagy fizetés. A GitHubra feltöltés után új telepítés szükséges; a JSON és HTML kézi szerkesztése nem szükséges.

## Telepítés és ellenőrzés

```sh
npm ci
npm run build
npm test
npm start
```

A build a `public/Elsokora/` és a meglévő képmappák alapján létrehozza a `site/` mappát.
A keresőadatokat, az oldaltérképet és a robots fájlt is ez állítja elő. A régi Játékasztal menüpont nem jelenik meg; a Fejlesztői műhely hivatkozása megmarad.
Ezért a forrás HTML és az élő oldal HTML-je eltérhet. A `site/` tartalmát ne szerkeszd kézzel és ne töltsd fel GitHubra.
Az `npm start` automatikusan újraépíti, majd kiszolgálja az oldalt.

A `node_modules/` telepített függőségeket tartalmaz: nem kerül GitHubra, az `npm ci` hozza létre a `package-lock.json` alapján.
A főágba összevonás a tárhely beállításaitól függően automatikus élesítést indíthat.
A domainbeállításokról a `MIGRATION.md` ír.

## Regisztráció és adminlista

E-mailes és Google-belépés, megerősítő és jelszó-visszaállító e-mail, saját fiók és védett felhasználólista készült. Alapállapotban nincs aktiválva; a weboldal fiók nélkül továbbra is használható. A fiókok Supabase Authban tárolódnak, nem ebben a tárolóban.

A szolgáltatói bekötés, az adminazonosító és a Render-beállítások leírása: [Fiókok beállítása](docs/FIOKOK_BEALLITASA.md).
