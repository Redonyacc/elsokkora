# Az Elsők Kora

A működő weboldal: https://azelsokkora.hu/

## Hol kell szerkeszteni?

| Hely | Tartalom |
| --- | --- |
| `public/Elsokora/` | A weboldal szerkeszthető HTML-, CSS- és JavaScript-fájljai |
| `public/Elsokora/index.html` | Főoldal és a főoldali menü |
| `public/Elsokora/online-play.html` | A korábbi virtuális játékasztal megőrzött forrása; nem része a nyilvános oldalnak |
| `public/Elsokora/data/termekek.json` | Terméknevek, kategóriák, leírások, állapotok, méret és kivitel |
| `public/Elsokora/images/` | Termék- és történetképek |
| `public/images/`, `public/blackhole/`, `public/fire/`, `public/leaf/`, `public/steel/`, `public/wind/` | Meglévő kártyaképek és playmat; a helyük megmarad |
| `scripts/build-site.js` | Az éles oldal összeállítása és keresőadatai |
| `server.js` | A kész oldal kiszolgálása és régi címek átirányítása |
| `tests/` | A működés automatikus ellenőrzése |
| `archive/` | Régi, már nem használt változatok; innen semmi nem kerül az éles oldalra |

## Termék hozzáadása

A `public/Elsokora/data/termekek.json` listába adj új elemet a meglévők mintájára.
A `kep` mezőbe az `images/` mappába feltöltött kép fájlneve kerülhet, például `naptar.webp`.
Üres képmezőnél „A termékkép hamarosan érkezik” felirat látszik.
A felület bemutató: nincs kosár, rendelés vagy fizetés. A JSON szerkesztése és a kép GitHubra feltöltése után új telepítés szükséges; külön adminisztrációs feltöltőfelület nincs.

## Telepítés és ellenőrzés

```sh
npm ci
npm run build
npm test
npm start
```

A build a `public/Elsokora/` és a meglévő képmappák alapján létrehozza a `site/` mappát.
A keresőadatokat, az oldaltérképet és a robots fájlt is ez állítja elő. A régi Playtest és a korábbi karaktertörténetek nem épülnek be a nyilvános oldalba; a régi címek a főoldalra irányítanak. A Fejlesztői műhely és A játék története (fejlesztői filozófia) megmarad.
Ezért a forrás HTML és az élő oldal HTML-je eltérhet. A `site/` tartalmát ne szerkeszd kézzel és ne töltsd fel GitHubra.
Az `npm start` automatikusan újraépíti, majd kiszolgálja az oldalt.

A `node_modules/` telepített függőségeket tartalmaz: nem kerül GitHubra, az `npm ci` hozza létre a `package-lock.json` alapján.
A főágba összevonás a tárhely beállításaitól függően automatikus élesítést indíthat.
A domainbeállításokról a `MIGRATION.md` ír.
