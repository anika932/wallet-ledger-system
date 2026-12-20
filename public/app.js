const API = '/api';
const PAGE_SIZE = 10;

const state = {
  token: sessionStorage.getItem('token'),
  page: 1,
  isRegister: false,
  transferKey: crypto.randomUUID(),
};

const $ = (id) => document.getElementById(id);

function setMessage(el, text, ok = false) {
  el.textContent = text;
  el.className = ok ? 'msg ok' : 'msg error';
}

function showView(loggedIn) {
  $('auth-view').hidden = loggedIn;
  $('dashboard-view').hidden = !loggedIn;
}

// One helper for every API call
async function api(path, { method = 'GET', body, headers = {} } = {}) {
  const res = await fetch(API + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(state.token ? { Authorization: `Bearer ${state.token}` } : {}),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  const json = await res.json().catch(() => null);

  if (!res.ok) {
    if (res.status === 401 && state.token) logout(); // token expired
    throw new Error(json && json.error ? json.error.message : 'Request failed');
  }
  return json.data;
}

function logout() {
  state.token = null;
  sessionStorage.removeItem('token');
  showView(false);
}

// ---------- Auth ----------
$('auth-toggle').addEventListener('click', () => {
  state.isRegister = !state.isRegister;
  $('auth-name').hidden = !state.isRegister;
  $('auth-name').required = state.isRegister;
  $('auth-title').textContent = state.isRegister ? 'Create account' : 'Login';
  $('auth-submit').textContent = state.isRegister ? 'Register' : 'Login';
  $('auth-toggle').textContent = state.isRegister
    ? 'Already have an account? Login'
    : 'New here? Create an account';
  setMessage($('auth-msg'), '');
});

$('auth-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = $('auth-submit');
  btn.disabled = true;

  try {
    const body = { email: $('auth-email').value, password: $('auth-password').value };
    if (state.isRegister) body.name = $('auth-name').value;

    const data = await api(state.isRegister ? '/auth/register' : '/auth/login', {
      method: 'POST',
      body,
    });

    state.token = data.token;
    sessionStorage.setItem('token', data.token);
    $('auth-form').reset();
    await loadDashboard();
  } catch (err) {
    setMessage($('auth-msg'), err.message);
  } finally {
    btn.disabled = false;
  }
});

$('logout-btn').addEventListener('click', logout);

// ---------- Dashboard ----------
async function loadDashboard() {
  const [profile, wallet] = await Promise.all([api('/auth/me'), api('/wallet')]);
  $('user-name').textContent = profile.name;
  $('balance').textContent = wallet.balance;
  showView(true);
  await loadHistory();
}

async function refreshBalance() {
  const wallet = await api('/wallet');
  $('balance').textContent = wallet.balance;
}

async function loadHistory() {
  const data = await api(`/wallet/transactions?page=${state.page}&limit=${PAGE_SIZE}`);
  const body = $('history-body');
  body.replaceChildren();

  data.entries.forEach((row) => {
    const tr = document.createElement('tr');
    const isCredit = row.entry_type === 'CREDIT';

    const cells = [
      new Date(row.created_at).toLocaleString(),
      `${row.type} (${row.entry_type})`,
      `${isCredit ? '+' : '-'}${row.amount}`,
      row.balance_after,
      row.description || '',
    ];

    cells.forEach((text, i) => {
      const td = document.createElement('td');
      td.textContent = text; // textContent, never innerHTML: prevents XSS
      if (i === 2) td.className = isCredit ? 'credit' : 'debit';
      tr.appendChild(td);
    });
    body.appendChild(tr);
  });

  $('history-empty').hidden = data.entries.length > 0;
  $('page-label').textContent = `Page ${state.page}`;
  $('prev-btn').disabled = state.page === 1;
  $('next-btn').disabled = data.entries.length < PAGE_SIZE;
}

$('prev-btn').addEventListener('click', () => {
  state.page -= 1;
  loadHistory();
});
$('next-btn').addEventListener('click', () => {
  state.page += 1;
  loadHistory();
});

// ---------- Top-up ----------
$('topup-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const msg = $('topup-msg');
  try {
    const data = await api('/wallet/topup', {
      method: 'POST',
      body: { amount: Number($('topup-amount').value) },
    });
    setMessage(msg, `Added ${data.amount}. New balance: ${data.balance}`, true);
    $('topup-form').reset();
    state.page = 1;
    await Promise.all([refreshBalance(), loadHistory()]);
  } catch (err) {
    setMessage(msg, err.message);
  }
});

// ---------- Transfer ----------
// A new Idempotency-Key is created when the form changes or after success.
// If the network fails and the user clicks Send again, the SAME key is reused,
// so the server can never charge twice.
$('transfer-form').addEventListener('input', () => {
  state.transferKey = crypto.randomUUID();
});

$('transfer-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const msg = $('transfer-msg');
  const btn = e.target.querySelector('button');
  btn.disabled = true;

  try {
    const data = await api('/wallet/transfer', {
      method: 'POST',
      headers: { 'Idempotency-Key': state.transferKey },
      body: {
        toEmail: $('transfer-email').value,
        amount: Number($('transfer-amount').value),
        description: $('transfer-note').value,
      },
    });

    setMessage(
      msg,
      `Sent ${data.amount} to ${data.to}. Balance: ${data.balance}` +
        (data.replayed ? ' (duplicate request ignored)' : ''),
      true
    );
    $('transfer-form').reset();
    state.transferKey = crypto.randomUUID();
    state.page = 1;
    await Promise.all([refreshBalance(), loadHistory()]);
  } catch (err) {
    setMessage(msg, err.message);
  } finally {
    btn.disabled = false;
  }
});

// ---------- Start ----------
if (state.token) {
  loadDashboard().catch(() => logout());
} else {
  showView(false);
}