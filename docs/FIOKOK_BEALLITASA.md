# Belépés, regisztráció és adminlista

## Elkészült működés

- E-mail + jelszó regisztráció, megerősítő e-maillel.
- Google-belépés, első alkalommal fióklétrehozással.
- Elfelejtett jelszó, visszaállító e-mail és jelszómódosítás.
- Saját fiókoldal és kijelentkezés.
- Védett `/admin.html`: név vagy becenév, e-mail, regisztráció ideje, utolsó bejelentkezés, megerősítés és belépési mód. Lapozható, csak olvasásra szolgáló lista.
- Az admin címe `elsokkora@gmail.com`. Ezen felül a fiók megváltoztathatatlan Supabase Auth azonosítóját is rögzíteni kell a szerveren; e-mail-egyezés önmagában nem ad adminjogot.

A lista regisztrált fiókokat mutat. Nem azonosítja a vendégeket, nem méri az online jelenlétet és nem rögzít minden oldalmegnyitást. Az `Utolsó belépés` a Supabase `last_sign_in_at` mezője; nem az utolsó látogatás vagy aktivitás időpontja. Az alkalmazás nem épít külön IP-/böngésző-/helyadatokat gyűjtő látogatói adatbázist. A tárhely és az Auth szolgáltató saját biztonsági naplóit a szolgáltatói beállítások kezelik.

## Még nincs aktiválva

A merge önmagában nem nyitja meg a regisztrációt: alapállapotban le van tiltva, és a Belépés / Regisztráció menüpont rejtve marad. A szolgáltatói fiókok, e-mail-küldés, Google OAuth és a publikált adatkezelési tájékoztató beállítása után aktiválható. Ne használj éles felhasználói adatokat tesztprojektben.

## 1. Supabase Auth

Hozz létre egy ehhez a weboldalhoz elkülönített Supabase projektet, a tulajdonos által kiválasztott régióban és díjcsomaggal. A fiókokat a projekt tartós Auth adatbázisa tárolja; nem Render helyi fájlban és nem GitHubban vannak. Külön SQL-tábla/migráció ehhez a feladathoz nem szükséges.

Authentication beállítások:

1. Az e-mailes belépés legyen engedélyezett, **Confirm email** legyen bekapcsolva. A jelszóminimum legyen legalább 12 karakter. A jelszóvédelmi és rate limit beállításokat a saját projektben is állítsd be; az alkalmazás ezen felül helyi limitet használ.
2. Site URL: `https://azelsokkora.hu`.
3. Engedélyezett átirányítások: `https://azelsokkora.hu/auth/callback`, `https://azelsokkora.hu/fiok.html`, `https://azelsokkora.hu/fiok.html?password=reset`. Ne használj tág wildcardot az éles oldalhoz.
4. Állíts be saját SMTP-levélküldést a nyilvános regisztrációhoz, és teszteld a kézbesítést külső címre is. A szolgáltatói alapértelmezett levélküldési korlátozások nem alkalmasak automatikusan nyilvános indulásra.
5. A megerősítő és a jelszó-visszaállító e-mail sablonjának linkjét cseréld a következőre. Ez token hash alapú szerveres visszaigazolást használ, ezért másik böngészőben megnyitott e-maillel is használható.

Megerősítő e-mail:

```html
<a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email">E-mail-címem megerősítése</a>
```

Jelszó-visszaállítás:

```html
<a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery">Új jelszó megadása</a>
```

## 2. Google-belépés

A saját Google Cloud / Google Auth Platform projektben állíts be webes OAuth klienst, a weboldal arculati és kapcsolattartási adataival. Csak `openid`, `email`, `profile` jogosultság kell. A Google-fiók leveleihez nincs szükség hozzáférésre.

Az engedélyezett Google redirect URI a **Supabase projekt Google provider oldalán megadott callback**, jellemzően `https://PROJEKT.supabase.co/auth/v1/callback`. Ne találj ki projektazonosítót: a ténylegesen kijelzett URL-t használd. A kliensazonosítót és a kliens titkos kulcsát a Supabase Google provider beállításában add meg, ne GitHubban vagy böngészőkódban. Kapcsold be a Google providert. Teszt módban add hozzá a tesztelőket; a nyilvános belépéshez a Google publikálási követelményeit is teljesíteni kell.

Az alkalmazás `/auth/callback` útvonala a Supabase utáni visszatérés. A Supabase SSR csomag kezeli a PKCE verifier cookie-ját és a kódcserét.

## 3. Adatkezelési tájékoztató

Az indulás előtt publikálj a saját domainen jóváhagyott adatkezelési tájékoztatót, és annak URL-jét állítsd be az `AUTH_PRIVACY_URL` értékeként. A kód nem állítja, hogy a rövid fiókoldali magyarázat teljes jogi tájékoztató. A saját üzemeltetési helyzethez tartozó adatkezelői adatokat, célokat, jogalapot, szolgáltatókat/régiót, megőrzést és kérelmek kezelését tisztázni kell.

A kód nem használ opcionális analitikai sütiket. A belépés munkamenetéhez host-only, HttpOnly, Secure, SameSite=Lax cookie-kat használ. A fióktörlési kérelmek kapcsolattartási címe `elsokkora@gmail.com`; a tulajdonos a Supabase felületén kezelheti az igazolt kérelmeket.

## 4. Render környezeti változók

| Változó | Beállítás |
| --- | --- |
| `AUTH_ENABLED` | `true`, csak a szolgáltatói tesztek és tájékoztató után |
| `AUTH_GOOGLE_ENABLED` | `true`, a Google provider beállítása után |
| `AUTH_SITE_URL` | `https://azelsokkora.hu` |
| `AUTH_PRIVACY_URL` | A saját domainen publikált, jóváhagyott tájékoztató URL-je |
| `SUPABASE_URL` | A saját Supabase projekt URL-je |
| `SUPABASE_PUBLISHABLE_KEY` | A projekt publishable kulcsa |
| `SUPABASE_SECRET_KEY` | A projekt szerveroldali secret kulcsa, vagy régi service_role kulcsa; titkos Render változó |
| `AUTH_ADMIN_USER_ID` | Az ellenőrzött tulajdonosi fiók Supabase UUID-je |
| `TRUST_PROXY_HOPS` | Render egyetlen ingress proxyja mögött `1`; más hosztingnál külön ellenőrizendő |

Csak a saját weboldalhoz tartozó Supabase projekt kulcsait add meg. A szerveroldali kulcs az Auth admin API-jához szükséges, kizárólag a szerveren marad, és csak ellenőrzött admin hozzáférés után használjuk. Az API konfigurációs végpontja semmilyen kulcsot nem ad ki.

Admin beállítása:

1. Az összes szolgáltatói beállítás után engedélyezd a belépést.
2. A tulajdonos lépjen be Google-lel az `elsokkora@gmail.com` fiókjával.
3. A Supabase Authentication / Users nézetben ellenőrizd a Google-identitást és a megerősített e-mailt, majd másold ki ennek a felhasználónak az UUID-jét.
4. Ezt állítsd be `AUTH_ADMIN_USER_ID` értékként Renderen, és telepítsd újra. Üres azonosítóval senki sem kap adminjogot. Később ugyanahhoz az ellenőrzött fiókhoz tartozó jelszavas belépés is használható.

## 5. Éles kipróbálás

- E-mailes regisztráció külön tesztcímmel, megerősítés előtt nem enged belépni.
- Megerősítő levél, Google-belépés és jelszó-visszaállítás valódi szolgáltatóval.
- Kijelentkezés után a fiók és az adminlista nem hozzáférhető.
- A normál felhasználó közvetlenül az `/api/admin/users` címen is tiltást kap.
- Az `elsokkora@gmail.com` ellenőrzött és UUID-vel rögzített fiókja látja a listát.
- Új Render telepítés után a fiókok megmaradnak a Supabase projektben.

Automatikus tesztek: `npm test`. Az Auth végpontokat szolgáltatói helyettesítőkkel teszteljük; ezek nem helyettesítik a saját Google/Supabase/SMTP környezetben végzett éles belépési próbát.

Dokumentáció: [Supabase SSR](https://supabase.com/docs/guides/auth/server-side/creating-a-client), [jelszavas belépés](https://supabase.com/docs/guides/auth/passwords), [Google-belépés](https://supabase.com/docs/guides/auth/social-sign-in/auth-google), [szerveres felhasználólista](https://supabase.com/docs/reference/javascript/auth-admin-listusers).
