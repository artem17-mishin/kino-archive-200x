(() => {
  const form = document.getElementById('auth-form');
  const nav = document.getElementById('private-nav');
  const badge = document.getElementById('session-badge');
  const card = document.getElementById('profile-card');
  const logout = document.getElementById('logout-button');

  window.kinoPrivateUser = null;
  if (nav) nav.hidden = true;
  if (badge) badge.textContent = 'Гость';
  if (card) card.innerHTML = '<p class="muted">Локальный режим E2EE без серверной сессии.</p>';
  if (logout) logout.hidden = true;
  if (form) {
    const status = document.getElementById('auth-status');
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (status) status.textContent = 'Серверный вход отключён; используйте локальный ключ чата.';
    });
  }
})();
