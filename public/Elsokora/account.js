'use strict';

(() => {
  const page = document.body.dataset.accountPage;
  const status = document.getElementById('account-status');
  const date = value => value ? new Intl.DateTimeFormat('hu-HU', {
    dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Budapest',
  }).format(new Date(value)) : 'Még nem lépett be';
  function message(text, error = false) {
    if (!status) return;
    status.textContent = text;
    status.dataset.error = String(error);
  }
  async function api(url, body) {
    const response = await fetch(url, {method: body === undefined ? 'GET' : 'POST',
      credentials: 'same-origin', cache: 'no-store',
      headers: body === undefined ? {} : {'Content-Type': 'application/json'},
      ...(body === undefined ? {} : {body: JSON.stringify(body)})});
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'A művelet most nem sikerült.');
    return data;
  }
  async function submit(event, action) {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector('button[type="submit"]');
    if (button.disabled) return;
    button.disabled = true;
    try { await action(form); } catch (error) { message(error.message, true); }
    finally { button.disabled = false; }
  }
  async function start() {
    const config = await api('/api/auth/config');
    document.querySelectorAll('[data-account-link]').forEach(link => { link.hidden = !config.enabled; });
    if (!page) return;
    if (!config.enabled) {
      message('A regisztráció és a belépés előkészítés alatt áll. A honlap többi részét addig is böngészheted.');
      return;
    }
    const logout = document.getElementById('account-signout');
    logout?.addEventListener('click', async () => {
      logout.disabled = true;
      try { await api('/api/auth/signout', {}); location.assign('/belepes.html'); }
      catch (error) { message(error.message, true); logout.disabled = false; }
    });
    if (page === 'login') {
      const {user} = await api('/api/auth/me');
      if (user?.confirmed) { location.replace(user.isAdmin ? '/admin.html' : '/fiok.html'); return; }
      document.getElementById('account-controls').disabled = false;
      const privacy = document.getElementById('account-privacy');
      privacy.href = config.privacyUrl;
      privacy.hidden = false;
      document.getElementById('google-section').hidden = !config.googleEnabled;
      const error = new URLSearchParams(location.search).get('error');
      message(error ? 'A belépési hivatkozás lejárt vagy érvénytelen. Indítsd újra a belépést, vagy kérj új levelet.' : '', Boolean(error));
      // Do not retain provider errors or confirmation parameters in the visible URL.
      if (location.search) history.replaceState(null, '', '/belepes.html');
      document.querySelectorAll('[data-mode]').forEach(button => button.addEventListener('click', () => {
        document.querySelectorAll('[data-mode]').forEach(other => other.setAttribute('aria-pressed', String(other === button)));
        for (const mode of ['signin', 'signup', 'reset']) document.getElementById(mode + '-form').hidden = mode !== button.dataset.mode;
        message('');
      }));
      document.getElementById('signin-form').addEventListener('submit', event => submit(event, async form => {
        const values = new FormData(form);
        const data = await api('/api/auth/signin', {email: values.get('email'), password: values.get('password')});
        form.reset(); location.assign(data.redirect);
      }));
      document.getElementById('signup-form').addEventListener('submit', event => submit(event, async form => {
        const values = new FormData(form);
        if (values.get('password') !== document.getElementById('signup-repeat').value) throw new Error('A két jelszó nem egyezik.');
        const data = await api('/api/auth/signup', {name: values.get('name'), email: values.get('email'),
          password: values.get('password'), privacyAcknowledged: values.get('privacy') === 'on'});
        form.reset(); message(data.message);
      }));
      document.getElementById('reset-form').addEventListener('submit', event => submit(event, async form => {
        const data = await api('/api/auth/reset', {email: new FormData(form).get('email')});
        message(data.message);
      }));
      document.getElementById('google-signin').addEventListener('click', async event => {
        const button = event.currentTarget;
        button.disabled = true;
        try {
          const data = await api('/api/auth/google', {privacyAcknowledged: document.getElementById('google-privacy').checked});
          location.assign(data.redirect);
        } catch (error) { message(error.message, true); button.disabled = false; }
      });
    } else if (page === 'profile') {
      const {user} = await api('/api/auth/me');
      if (!user?.confirmed) {
        document.getElementById('login-link').hidden = false;
        message('A fiók megtekintéséhez lépj be egy megerősített e-mail-címmel.'); return;
      }
      document.getElementById('profile-details').hidden = false;
      document.getElementById('profile-name').textContent = user.name || 'Nincs megadva';
      document.getElementById('profile-email').textContent = user.email;
      document.getElementById('profile-created').textContent = date(user.createdAt);
      document.getElementById('profile-last').textContent = date(user.lastSignInAt);
      document.getElementById('admin-link').hidden = !user.isAdmin;
      message('Sikeresen beléptél.');
      if (new URLSearchParams(location.search).get('password') === 'reset') {
        document.getElementById('password-details').open = true;
        message('Add meg az új jelszavadat.');
        history.replaceState(null, '', '/fiok.html');
      }
      document.getElementById('password-form').addEventListener('submit', event => submit(event, async form => {
        const value = new FormData(form).get('password');
        if (value !== document.getElementById('new-password-repeat').value) throw new Error('A két jelszó nem egyezik.');
        const data = await api('/api/auth/password', {password: value});
        form.reset(); message(data.message);
      }));
    } else if (page === 'admin') {
      let pageNumber = 1;
      const previous = document.getElementById('users-prev');
      const next = document.getElementById('users-next');
      const refresh = document.getElementById('users-refresh');
      async function loadUsers(number) {
        for (const button of [previous, next, refresh]) button.disabled = true;
        // Clear old personal data on every reload, including authorization failure.
        document.getElementById('users-body').replaceChildren();
        document.getElementById('users-table').hidden = true;
        document.getElementById('users-pager').hidden = true;
        try {
          const data = await api('/api/admin/users?page=' + number);
          pageNumber = number;
          const rows = data.users.map(user => {
            const row = document.createElement('tr');
            for (const value of [user.name || '—', user.email, date(user.createdAt), date(user.lastSignInAt),
              user.confirmed ? 'Igen' : 'Még nem', user.providers.map(p => p === 'google' ? 'Google' : 'E-mail').join(', ')]) {
              const cell = document.createElement('td'); cell.textContent = value; row.append(cell);
            }
            return row;
          });
          document.getElementById('users-body').replaceChildren(...rows);
          document.getElementById('users-table').hidden = false;
          document.getElementById('users-pager').hidden = false;
          document.getElementById('users-page').textContent = number + '. oldal';
          previous.disabled = number === 1; next.disabled = !data.hasNext;
          message(data.users.length ? 'Ezen az oldalon ' + data.users.length + ' fiók látható.' : 'Még nincs megjeleníthető fiók.');
        } catch (error) { message(error.message, true); }
        finally { refresh.disabled = false; }
      }
      previous.addEventListener('click', () => loadUsers(pageNumber - 1));
      next.addEventListener('click', () => loadUsers(pageNumber + 1));
      refresh.addEventListener('click', () => loadUsers(pageNumber));
      await loadUsers(1);
    }
  }
  start().catch(() => message('A belépési szolgáltatás most nem érhető el. Kérjük, próbáld újra később.', true));
})();
