(() => {
 const API = window.KINO_API_ORIGIN || '';
 const form = document.getElementById('auth-form');
 if (!form) return;
 const status = document.getElementById('auth-status');
 const login = document.getElementById('auth-username');
 const password = document.getElementById('auth-password');
 const logout = document.getElementById('logout-button');
 const nav = document.getElementById('private-nav');
 const badge = document.getElementById('session-badge');
 const card = document.getElementById('profile-card');
 async function request(url, options={}) {
  const response = await fetch(API + url, { credentials:'include', ...options, headers:{'Content-Type':'application/json',...(options.headers||{})} });
  const data = await response.json().catch(()=>({}));
  if (!response.ok) throw new Error(data.error || 'REQUEST_FAILED');
  return data;
 }
 function setUser(user) {
  window.kinoPrivateUser = user || null;
  nav.hidden = !user;
  badge.textContent = user ? '@' + user.username : 'Гость';
  card.innerHTML = user ? `<div class="inset-box"><strong>${escapeHtml(user.display_name)}</strong><p>Закрытый аккаунт активен.</p><p>Доступ к личной переписке разрешён.</p></div>` : '<p class="muted">Вы не вошли в личный аккаунт.</p>';
  logout.hidden = !user;
  form.querySelector('button[type="submit"]').hidden = !!user;
  login.disabled = !!user; password.disabled = !!user;
 }
 function escapeHtml(s) { return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
 form.addEventListener('submit', async e => {
  e.preventDefault(); status.textContent = 'Проверяем доступ…';
  try { const data = await request('/api/auth/login',{method:'POST',body:JSON.stringify({username:login.value,password:password.value})}); setUser(data.user); password.value=''; status.textContent='Вход выполнен.'; }
  catch { status.textContent='Не удалось войти. Проверь логин и пароль.'; }
 });
 logout.addEventListener('click', async()=>{ try { await request('/api/auth/logout',{method:'POST',body:'{}'}); } finally { setUser(null); status.textContent='Вы вышли из аккаунта.'; } });
 request('/api/auth/me').then(d=>setUser(d.user)).catch(()=>setUser(null));
})();
