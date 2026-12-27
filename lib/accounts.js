'use strict';

const express = require('express');
const path = require('node:path');
const {rateLimit} = require('express-rate-limit');
const {createServerClient, parseCookieHeader, serializeCookieHeader} = require('@supabase/ssr');
const {createClient} = require('@supabase/supabase-js');

const ADMIN_EMAIL = 'elsokkora@gmail.com';
const ACCOUNT_CSP = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";

const providerFetch = (url, options = {}) => fetch(url, {
  ...options,
  signal: options.signal ? AbortSignal.any([options.signal, AbortSignal.timeout(10000)]) : AbortSignal.timeout(10000),
});

function readConfig(env = process.env) {
  const config = {
    enabled: false,
    origin: 'https://azelsokkora.hu',
    url: env.SUPABASE_URL || '',
    publicKey: env.SUPABASE_PUBLISHABLE_KEY || '',
    secretKey: env.SUPABASE_SECRET_KEY || '',
    adminId: env.AUTH_ADMIN_USER_ID || '',
    googleEnabled: env.AUTH_GOOGLE_ENABLED === 'true',
    privacyUrl: '',
    secure: true,
  };
  try {
    const site = new URL(env.AUTH_SITE_URL || config.origin);
    const local = env.NODE_ENV !== 'production' && ['localhost', '127.0.0.1'].includes(site.hostname);
    if (site.username || site.password || site.pathname !== '/' || site.search || site.hash ||
        (site.protocol !== 'https:' && !(local && site.protocol === 'http:'))) return config;
    config.origin = site.origin;
    config.secure = site.protocol === 'https:';
    const provider = new URL(config.url);
    const privacy = new URL(env.AUTH_PRIVACY_URL || '');
    if (provider.protocol !== 'https:' || provider.username || provider.password || provider.search || provider.hash ||
        privacy.origin !== config.origin || privacy.username || privacy.password ||
        !config.publicKey || !config.secretKey) return config;
    config.privacyUrl = privacy.href;
    config.enabled = env.AUTH_ENABLED === 'true';
  } catch { /* Missing setup keeps the public site working and registration closed. */ }
  return config;
}

function isAdmin(user, config) {
  return Boolean(config.adminId && user && user.id === config.adminId &&
    user.email_confirmed_at && user.email?.toLowerCase() === ADMIN_EMAIL);
}

function createAccounts({config = readConfig(), serverClient = createServerClient, adminClient = createClient,
  limit = 20} = {}) {
  const router = express.Router();
  const guard = (req, res, next) => {
    if (!config.enabled) return res.status(503).json({error: 'A regisztráció és a belépés előkészítés alatt áll.'});
    next();
  };
  const headers = (req, res, next) => {
    res.set({
      'Cache-Control': 'private, no-store, max-age=0',
      'Pragma': 'no-cache',
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Content-Security-Policy': ACCOUNT_CSP,
      'X-Robots-Tag': 'noindex, nofollow',
    });
    res.vary('Cookie');
    next();
  };
  router.use(['/api/auth', '/api/admin', '/auth', '/admin', '/admin.html', '/belepes.html', '/fiok.html'], headers);
  router.use(['/api/auth', '/api/admin', '/auth'], rateLimit({
    windowMs: 15 * 60 * 1000, limit, standardHeaders: 'draft-8', legacyHeaders: false,
    message: {error: 'Túl sok próbálkozás. Kérjük, próbáld újra később.'},
    skip: req => req.path === '/config' || req.path === '/me',
  }));
  router.use(['/api/auth', '/api/admin'], (req, res, next) => {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      if (req.get('origin') !== config.origin || req.get('sec-fetch-site') === 'cross-site') {
        return res.status(403).json({error: 'A kérést az Elsők Kora oldaláról indítsd.'});
      }
      if (!req.is('application/json')) return res.status(415).json({error: 'JSON-kérés szükséges.'});
    }
    next();
  });
  router.use(['/api/auth', '/api/admin'], express.json({limit: '8kb'}));

  function client(req, res) {
    return serverClient(config.url, config.publicKey, {
      global: {fetch: providerFetch},
      cookieOptions: {name: 'aek-auth', path: '/', httpOnly: true, secure: config.secure, sameSite: 'lax'},
      cookies: {
        getAll: () => parseCookieHeader(req.headers.cookie || ''),
        setAll: (cookies, cacheHeaders = {}) => {
          for (const {name, value, options} of cookies) {
            // Host-only, HttpOnly sessions; no access/refresh tokens in browser JavaScript.
            const {domain, ...safe} = options || {};
            res.append('Set-Cookie', serializeCookieHeader(name, value, {
              ...safe, path: '/', httpOnly: true, secure: config.secure, sameSite: 'lax',
            }));
          }
          for (const [key, value] of Object.entries(cacheHeaders)) res.setHeader(key, value);
          res.setHeader('Cache-Control', 'private, no-store, max-age=0');
        },
      },
    });
  }
  async function current(req, res) {
    const supabase = client(req, res);
    // getUser validates the session with Auth; never trust a decoded browser claim or user_metadata role.
    const {data, error} = await supabase.auth.getUser();
    return {supabase, user: error ? null : data.user};
  }
  const safe = handler => async (req, res, next) => {
    try { await handler(req, res); } catch { next(new Error('Account provider unavailable')); }
  };
  const email = body => typeof body?.email === 'string' && body.email.length <= 254 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email.trim()) ? body.email.trim().toLowerCase() : null;
  const password = value => typeof value === 'string' && value.length >= 12 && value.length <= 128;
  const sessionUser = user => ({
    name: typeof user.user_metadata?.full_name === 'string' ? user.user_metadata.full_name.slice(0, 100) : '',
    email: user.email || '', confirmed: Boolean(user.email_confirmed_at),
    createdAt: user.created_at || null, lastSignInAt: user.last_sign_in_at || null,
    isAdmin: isAdmin(user, config),
  });

  router.get('/api/auth/config', (req, res) => res.json({
    enabled: config.enabled, googleEnabled: config.enabled && config.googleEnabled,
    privacyUrl: config.enabled ? config.privacyUrl : '',
  }));
  router.get('/api/auth/me', guard, safe(async (req, res) => {
    const {user} = await current(req, res);
    res.json({user: user ? sessionUser(user) : null});
  }));
  router.post('/api/auth/signup', guard, safe(async (req, res) => {
    const address = email(req.body);
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    if (!address || !password(req.body?.password) || name.length < 2 || name.length > 100 ||
        req.body?.privacyAcknowledged !== true) {
      return res.status(400).json({error: 'Adj meg nevet, érvényes e-mail-címet és 12–128 karakteres jelszót, és olvasd el a tájékoztatót.'});
    }
    const supabase = client(req, res);
    const {data, error} = await supabase.auth.signUp({email: address, password: req.body.password,
      options: {emailRedirectTo: config.origin + '/fiok.html', data: {full_name: name}}});
    // Refuse auto-confirmed signup: activation instructions require email confirmation.
    if (data?.session) {
      await supabase.auth.signOut({scope: 'local'});
      return res.status(503).json({error: 'Az e-mailes megerősítés beállítása még nem készült el.'});
    }
    if (error) return res.status(400).json({error: 'A regisztráció most nem sikerült. Ha már van fiókod, lépj be vagy kérj új jelszót.'});
    res.status(202).json({message: 'Ha a regisztráció indítható, megerősítő levelet küldtünk. Nézd meg a beérkező és a levélszemét mappát is.'});
  }));
  router.post('/api/auth/signin', guard, safe(async (req, res) => {
    const address = email(req.body);
    if (!address || typeof req.body?.password !== 'string' || !req.body.password.length || req.body.password.length > 1024) {
      return res.status(400).json({error: 'Add meg az e-mail-címedet és a jelszavadat.'});
    }
    const supabase = client(req, res);
    const {data, error} = await supabase.auth.signInWithPassword({email: address, password: req.body.password});
    if (error || !data?.user) return res.status(401).json({error: 'Nem sikerült belépni. Ellenőrizd az adatokat és az e-mail-cím megerősítését.'});
    if (!data.user.email_confirmed_at) {
      await supabase.auth.signOut({scope: 'local'});
      return res.status(403).json({error: 'Előbb erősítsd meg az e-mail-címedet.'});
    }
    res.json({redirect: isAdmin(data.user, config) ? '/admin.html' : '/fiok.html'});
  }));
  router.post('/api/auth/google', guard, safe(async (req, res) => {
    if (!config.googleEnabled) return res.status(503).json({error: 'A Google-belépés előkészítés alatt áll.'});
    if (req.body?.privacyAcknowledged !== true) return res.status(400).json({error: 'Előbb olvasd el a fiók adatkezelési tájékoztatóját.'});
    const {data, error} = await client(req, res).auth.signInWithOAuth({provider: 'google',
      options: {redirectTo: config.origin + '/auth/callback', skipBrowserRedirect: true, scopes: 'openid email profile'}});
    if (error || !data?.url) return res.status(503).json({error: 'A Google-belépés most nem indítható.'});
    // Redirect only to the configured auth service, never to a user-provided URL.
    const target = new URL(data.url);
    if (target.origin !== new URL(config.url).origin) throw new Error('Unexpected auth redirect');
    res.json({redirect: target.href});
  }));
  router.get('/auth/callback', guard, safe(async (req, res) => {
    const code = req.query.code;
    if (typeof code !== 'string' || !code || code.length > 2048) return res.redirect(303, '/belepes.html?error=callback');
    const supabase = client(req, res);
    const {error} = await supabase.auth.exchangeCodeForSession(code);
    if (error) return res.redirect(303, '/belepes.html?error=callback');
    const {data, error: validationError} = await supabase.auth.getUser();
    if (validationError || !data?.user?.email_confirmed_at) {
      await supabase.auth.signOut({scope: 'local'});
      return res.redirect(303, '/belepes.html?error=callback');
    }
    res.redirect(303, isAdmin(data.user, config) ? '/admin.html' : '/fiok.html');
  }));
  router.get('/auth/confirm', guard, safe(async (req, res) => {
    const {token_hash, type} = req.query;
    if (typeof token_hash !== 'string' || !token_hash || token_hash.length > 2048 ||
        !['email', 'signup', 'recovery'].includes(type)) return res.redirect(303, '/belepes.html?error=confirmation');
    const {error} = await client(req, res).auth.verifyOtp({token_hash, type});
    res.redirect(303, error ? '/belepes.html?error=confirmation' :
      type === 'recovery' ? '/fiok.html?password=reset' : '/fiok.html');
  }));
  router.post('/api/auth/reset', guard, safe(async (req, res) => {
    const address = email(req.body);
    if (!address) return res.status(400).json({error: 'Adj meg érvényes e-mail-címet.'});
    // Same response for existing/unknown addresses. Provider errors never expose account existence.
    await client(req, res).auth.resetPasswordForEmail(address, {redirectTo: config.origin + '/fiok.html?password=reset'});
    res.status(202).json({message: 'Ha tartozik fiók ehhez a címhez, elküldtük a jelszó-visszaállítási tudnivalókat.'});
  }));
  router.post('/api/auth/password', guard, safe(async (req, res) => {
    const {supabase, user} = await current(req, res);
    if (!user?.email_confirmed_at) return res.status(401).json({error: 'Lépj be vagy nyisd meg a visszaállító e-mailben kapott hivatkozást.'});
    if (!password(req.body?.password)) return res.status(400).json({error: 'A jelszó 12–128 karakterből álljon.'});
    const {error} = await supabase.auth.updateUser({password: req.body.password});
    if (error) return res.status(400).json({error: 'A jelszó most nem módosítható. Kérj új visszaállító levelet.'});
    res.json({message: 'A jelszavad megváltozott.'});
  }));
  router.post('/api/auth/signout', guard, safe(async (req, res) => {
    const {error} = await client(req, res).auth.signOut({scope: 'local'});
    if (error) throw new Error('Signout failed');
    res.json({message: 'Sikeresen kijelentkeztél.'});
  }));
  router.get('/api/admin/users', guard, safe(async (req, res) => {
    const {user} = await current(req, res);
    if (!user) return res.status(401).json({error: 'Belépés szükséges.'});
    if (!isAdmin(user, config)) return res.status(403).json({error: 'Ehhez nincs adminjogod.'});
    const page = req.query.page === undefined ? 1 : Number(req.query.page);
    if (!Number.isSafeInteger(page) || page < 1 || page > 100000) return res.status(400).json({error: 'Érvénytelen oldalszám.'});
    // A separate stateless service client is created only AFTER server-side admin authorization.
    const service = adminClient(config.url, config.secretKey, {
      auth: {autoRefreshToken: false, persistSession: false}, global: {fetch: providerFetch},
    });
    const {data, error} = await service.auth.admin.listUsers({page, perPage: 30});
    if (error) throw new Error('User list unavailable');
    res.json({users: data.users.map(u => ({...sessionUser(u),
      providers: Array.isArray(u.app_metadata?.providers) ? u.app_metadata.providers.filter(p => ['email', 'google'].includes(p)) : [],
    })), page, hasNext: data.users.length === 30});
  }));
  router.get(['/admin', '/admin.html'], guard, safe(async (req, res) => {
    const {user} = await current(req, res);
    if (!user) return res.redirect(303, '/belepes.html');
    if (!isAdmin(user, config)) return res.status(403).type('text').send('Ehhez az oldalhoz nincs adminjogod.');
    res.sendFile(path.join(__dirname, '../private/admin.html'));
  }));
  router.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    const status = err.type === 'entity.too.large' ? 413 : err instanceof SyntaxError ? 400 : 503;
    res.status(status).json({error: status === 413 ? 'Túl nagy kérés.' : status === 400 ? 'Hibás kérés.' : 'A belépési szolgáltatás most nem érhető el. Próbáld újra később.'});
  });
  return router;
}

module.exports = {createAccounts, readConfig, isAdmin};
