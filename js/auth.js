// Account UI for the SQLite-backed authentication API.
(() => {
  const apiBase = String(window.CASER_API_BASE_URL || '').replace(/\/$/, '');
  const authButton = document.getElementById('auth-open-button');
  const authLabel = document.getElementById('auth-user-label');
  const adminButton = document.getElementById('admin-open-button');
  const logoutButton = document.getElementById('logout-button');
  const authModal = document.getElementById('auth-modal');
  const adminModal = document.getElementById('admin-modal');
  const authForm = document.getElementById('auth-form');
  const authError = document.getElementById('auth-error');
  const authTitle = document.getElementById('auth-title');
  const authSubmit = document.getElementById('auth-submit');
  const usernameInput = document.getElementById('auth-username');
  const passwordInput = document.getElementById('auth-password');
  const adminRows = document.getElementById('admin-users-rows');
  const adminCount = document.getElementById('admin-users-count');
  let mode = 'login';
  let currentUser = null;

  async function request(path, options = {}) {
    let response;
    try {
      response = await fetch(`${apiBase}/api${path}`, {
        ...options,
        credentials: 'include',
        headers: {
          ...(options.body ? { 'Content-Type': 'application/json' } : {}),
          ...options.headers
        }
      });
    } catch {
      throw new Error('Сервер аккаунтов недоступен. Запустите backend или укажите его адрес в js/config.js.');
    }

    const result = await response.json().catch(() => ({}));
    if (!response.headers.get('content-type')?.includes('application/json')) {
      throw new Error('API не настроен. GitHub Pages не запускает backend; настройте сервер аккаунтов.');
    }
    if (!response.ok) throw new Error(result.error || 'Не удалось выполнить запрос.');
    return result;
  }

  function updateHeader(user) {
    currentUser = user;
    authLabel.textContent = user ? user.username : 'Войти / регистрация';
    authButton.title = user ? `Аккаунт: ${user.username}` : 'Войти или создать аккаунт';
    adminButton.hidden = !user || user.role !== 'admin';
    logoutButton.hidden = !user;
  }

  function showAuthError(message = '') {
    authError.textContent = message;
    authError.hidden = !message;
  }

  function setMode(nextMode) {
    mode = nextMode;
    authTitle.textContent = mode === 'register' ? 'Создать аккаунт' : 'Войти в аккаунт';
    authSubmit.textContent = mode === 'register' ? 'Зарегистрироваться' : 'Войти';
    passwordInput.autocomplete = mode === 'register' ? 'new-password' : 'current-password';
    passwordInput.minLength = mode === 'register' ? 10 : 1;
    document.querySelectorAll('[data-auth-mode]').forEach(button => {
      button.classList.toggle('active', button.dataset.authMode === mode);
    });
    showAuthError();
  }

  function openModal(modal) {
    modal.classList.add('open');
    modal.setAttribute('aria-hidden', 'false');
    document.body.classList.add('modal-locked');
  }

  function closeModal(modal) {
    modal.classList.remove('open');
    modal.setAttribute('aria-hidden', 'true');
    if (!document.querySelector('.modal-overlay.open')) {
      document.body.classList.remove('modal-locked');
    }
  }

  authButton.addEventListener('click', () => {
    if (currentUser) return;
    setMode('login');
    authForm.reset();
    openModal(authModal);
    usernameInput.focus();
  });

  document.querySelectorAll('[data-auth-mode]').forEach(button => {
    button.addEventListener('click', () => setMode(button.dataset.authMode));
  });

  document.querySelectorAll('[data-close-modal]').forEach(button => {
    button.addEventListener('click', () => {
      const modal = button.closest('.modal-overlay');
      if (modal) closeModal(modal);
    });
  });

  [authModal, adminModal].forEach(modal => {
    modal.addEventListener('click', event => {
      if (event.target === modal) closeModal(modal);
    });
  });

  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      [authModal, adminModal].forEach(modal => {
        if (modal.classList.contains('open')) closeModal(modal);
      });
    }
  });

  authForm.addEventListener('submit', async event => {
    event.preventDefault();
    showAuthError();
    authSubmit.disabled = true;
    try {
      const result = await request(`/${mode}`, {
        method: 'POST',
        body: JSON.stringify({
          username: usernameInput.value.trim(),
          password: passwordInput.value
        })
      });
      authForm.reset();
      updateHeader(result.user);
      closeModal(authModal);
    } catch (error) {
      showAuthError(error.message);
    } finally {
      authSubmit.disabled = false;
    }
  });

  logoutButton.addEventListener('click', async () => {
    try {
      await request('/logout', { method: 'POST', body: '{}' });
      updateHeader(null);
    } catch (error) {
      window.alert(error.message);
    }
  });

  async function loadUsers() {
    adminRows.replaceChildren();
    adminCount.textContent = 'Загрузка…';
    try {
      const result = await request('/admin/users');
      adminCount.textContent = `Всего зарегистрировано: ${result.users.length}`;
      if (!result.users.length) {
        const row = document.createElement('tr');
        const cell = document.createElement('td');
        cell.colSpan = 2;
        cell.textContent = 'Пока никто не зарегистрировался.';
        row.appendChild(cell);
        adminRows.appendChild(row);
        return;
      }
      result.users.forEach(user => {
        const row = document.createElement('tr');
        const username = document.createElement('td');
        const registered = document.createElement('td');
        username.textContent = user.username;
        registered.textContent = new Date(user.createdAt).toLocaleString('ru-RU');
        row.append(username, registered);
        adminRows.appendChild(row);
      });
    } catch (error) {
      adminCount.textContent = error.message;
    }
  }

  adminButton.addEventListener('click', () => {
    if (!currentUser || currentUser.role !== 'admin') return;
    openModal(adminModal);
    loadUsers();
  });
  document.getElementById('admin-refresh-button').addEventListener('click', loadUsers);

  request('/session')
    .then(result => updateHeader(result.user))
    .catch(() => updateHeader(null));
})();
