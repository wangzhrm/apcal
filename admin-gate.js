// AP Calculus 管理端登录门禁：凭据校验全部在云端，前端不保存明文密码。
// 同一域名下三个管理页共用 localStorage 令牌 => 一次登录，其余两页免登录。
(function () {
  'use strict';

  const ENV_ID = 'civil-prawn-d0gflguvzee35fad8';
  const PUBLISHABLE_KEY = 'eyJhbGciOiJSUzI1NiIsImtpZCI6IjZkN2IyMmIyLWI4NjktNDNjNy04NGY0LWY0NTE2MDgxNDRhNSJ9.eyJpc3MiOiJodHRwczovL2NpdmlsLXByYXduLWQwZ2ZsZ3V2emVlMzVmYWQ4LmFwLXNoYW5naGFpLnRjYi1hcGkudGVuY2VudGNsb3VkYXBpLmNvbSIsInN1YiI6ImFub24iLCJhdWQiOiJjaXZpbC1wcmF3bi1kMGdmbGd1dnplZTM1ZmFkOCIsImV4cCI6NDA5ODg1NDQzMywiaWF0IjoxNzk1MTcxMjMzLCJub25jZSI6IlpOYXlDMXJ5VERxTmg1UFpFM0pxN3ciLCJhdF9oYXNoIjoiWk5heUMxcnlURHFOaDVQWkUzSnE3dyIsIm5hbWUiOiJBbm9ueW1vdXMiLCJzY29wZSI6ImFub255bW91cyIsInByb2plY3RfaWQiOiJjaXZpbC1wcmF3bi1kMGdmbGd1dnplZTM1ZmFkOCIsIm1ldGEiOnsicGxhdGZvcm0iOiJQdWJsaXNoYWJsZUtleSJ9LCJyb2xlIjoiYW5vbiIsImlzX2Fub255bW91cyI6dHJ1ZSwiYXBwX21ldGFkYXRhIjp7InByb3ZpZGVyIjoiYW5vbnltb3VzIiwicHJvdmlkZXJzIjpbImFub255bW91cyJdfSwidXNlcl9tZXRhZGF0YSI6eyJuYW1lIjoiQW5vbnltb3VzIn0sInVzZXJfdHlwZSI6IiIsImNsaWVudF90eXBlIjoiY2xpZW50X3VzZXIiLCJpc19zeXN0ZW1fYWRtaW4iOmZhbHNlfQ.udoyytgC9Z6QZjHnz7-v9rtM7K2C6PVYhVX9KgOrx76Q_j4phvYpItbrMc8eAfRiewAzXvyW2heL2U3mTofad8-q10i5R8TyJ6ZsR80qzsTs6CcAk699o3uAhB0E5QTa7GqEDrhlnVtu9Bi9-DroWgMMgV6CXgLCz-d0h1YQq1AReBNe1JNJv7MYMQG08YGmUEqgfgGlKwB-G7YJ5Ya6b3WLEVNLRBAPHOCMa8ExCiy9fAK1oDRyBlLq4ieH7pOaMriPYm7Y7C0XyemeLQ_0E5PDRPg9QNTCenwDG3usKCKV9hZGeiVmTKZHPYFBMgwM-iBlOslXPAjDW3Au8u85Jw';
  const SERVICE_USER = 'apcal_svc';
  const SERVICE_PASS = 'SvC@2026Calc!';
  const TOKEN_KEY = 'apcal_admin_token_v1';

  const app = window.cloudbase.init({
    env: ENV_ID,
    region: 'ap-shanghai',
    accessKey: PUBLISHABLE_KEY,
    auth: { detectSessionInUrl: true },
  });
  let ready = false;

  async function signIn() {
    try { await app.auth.signOut(); } catch (_) {}
    await app.auth.signInWithPassword({ username: SERVICE_USER, password: SERVICE_PASS });
    ready = true;
  }

  async function rawCall(data) {
    if (!ready) await signIn();
    const invoke = async () => {
      const res = await app.callFunction({ name: 'apAdminAuth', data });
      const out = res && res.result;
      if (!out) throw new Error('验证服务无返回');
      if (out.error) throw new Error(out.error);
      return out;
    };
    try {
      return await invoke();
    } catch (e) {
      const info = String((e && (e.code || e.name)) || '') + ' ' + String((e && e.message) || '');
      if (/EXCEED_AUTHORITY|403|权限/i.test(info)) {
        ready = false;
        await signIn();
        return invoke();
      }
      throw e;
    }
  }

  let resolveGate;
  const gate = new Promise(resolve => { resolveGate = resolve; });
  window.adminReady = gate;

  // 登录前先遮住页面内容，避免未授权时闪现数据
  const style = document.createElement('style');
  style.textContent = 'html.admin-locked header, html.admin-locked main { visibility: hidden !important; }';
  document.head.appendChild(style);
  document.documentElement.classList.add('admin-locked');

  function unlock() {
    document.documentElement.classList.remove('admin-locked');
    const box = document.getElementById('adminGateBox');
    if (box) box.remove();
  }

  function showLogin(message) {
    document.documentElement.classList.add('admin-locked');
    let box = document.getElementById('adminGateBox');
    if (!box) {
      box = document.createElement('div');
      box.id = 'adminGateBox';
      box.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#f5f7fb;display:flex;align-items:center;justify-content:center;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Hiragino Sans GB","Microsoft YaHei","Noto Sans CJK SC",sans-serif;font-size:13px;line-height:1.45;color:#1b2432';
      box.innerHTML =
        '<div style="background:#fff;border-radius:10px;box-shadow:0 8px 32px #1f2d3d22;padding:28px 30px;width:min(390px,92vw)">' +
        '<div style="font-size:16px;font-weight:650;color:#1b2432;margin-bottom:3px">AP Calculus · 管理入口</div>' +
        '<div style="font-size:11px;color:#667085;margin-bottom:13px">请输入管理员账号以继续</div>' +
        '<label for="adminGateUser" style="display:block;font-size:12px;color:#445;margin-bottom:4px">用户名</label>' +
        '<input id="adminGateUser" autocomplete="username" style="width:100%;box-sizing:border-box;padding:6px 9px;border:1px solid #cdd5e0;border-radius:5px;font-size:13px;margin-bottom:10px">' +
        '<label for="adminGatePass" style="display:block;font-size:12px;color:#445;margin-bottom:4px">密码</label>' +
        '<input id="adminGatePass" type="password" autocomplete="current-password" style="width:100%;box-sizing:border-box;padding:6px 9px;border:1px solid #cdd5e0;border-radius:5px;font-size:13px">' +
        '<div id="adminGateMsg" style="min-height:16px;color:#c53030;font-size:11px;margin-top:6px"></div>' +
        '<button id="adminGateBtn" style="width:100%;background:#2563eb;color:#fff;border:0;border-radius:5px;padding:7px;font-size:13px;cursor:pointer;margin-top:5px">登录</button>' +
        '</div>';
      document.body.appendChild(box);
      document.getElementById('adminGateBtn').addEventListener('click', submit);
      document.getElementById('adminGatePass').addEventListener('keydown', e => { if (e.key === 'Enter') submit(); });
      document.getElementById('adminGateUser').addEventListener('keydown', e => {
        if (e.key === 'Enter') document.getElementById('adminGatePass').focus();
      });
      setTimeout(() => { const u = document.getElementById('adminGateUser'); if (u) u.focus(); }, 50);
    }
    if (message) document.getElementById('adminGateMsg').textContent = message;
  }

  async function submit() {
    const u = document.getElementById('adminGateUser').value.trim();
    const p = document.getElementById('adminGatePass').value;
    const btn = document.getElementById('adminGateBtn');
    const msg = document.getElementById('adminGateMsg');
    msg.textContent = '';
    btn.disabled = true;
    btn.textContent = '登录中…';
    try {
      const r = await rawCall({ action: 'login', username: u, password: p });
      if (!r.ok) throw new Error(r.error || '登录失败');
      localStorage.setItem(TOKEN_KEY, r.token);
      unlock();
      resolveGate(true);
    } catch (e) {
      msg.textContent = '登录失败：' + (e.message || e);
      btn.disabled = false;
      btn.textContent = '登录';
    }
  }

  async function start() {
    const token = localStorage.getItem(TOKEN_KEY);
    if (token) {
      try {
        const r = await rawCall({ action: 'verify', token });
        if (r.ok) {
          if (r.expiresAt && r.expiresAt - Date.now() < 86400000) {
            try {
              const rr = await rawCall({ action: 'refresh', token });
              if (rr.ok && rr.token) localStorage.setItem(TOKEN_KEY, rr.token);
            } catch (_) {}
          }
          unlock();
          resolveGate(true);
          return;
        }
      } catch (_) {}
      localStorage.removeItem(TOKEN_KEY);
    }
    showLogin();
  }

  document.addEventListener('DOMContentLoaded', start);

  window.adminGate = {
    logout: function () {
      try { localStorage.removeItem(TOKEN_KEY); } catch (_) {}
      location.reload();
    },
    token: function () { return localStorage.getItem(TOKEN_KEY); },
  };

  // 在另一个标签页退出登录时，本页同步回到登录界面
  window.addEventListener('storage', function (e) {
    if (e.key === TOKEN_KEY && !e.newValue) location.reload();
  });
})();
