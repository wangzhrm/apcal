// 共享前端逻辑：CloudBase SDK、登录、KaTeX 渲染、云函数调用、工具函数
const CFG = window.APP_CONFIG;
const app = window.cloudbase.init({
  env: CFG.ENV_ID,
  region: CFG.REGION,
  accessKey: CFG.PUBLISHABLE_KEY,
  auth: { detectSessionInUrl: true },
});
const auth = app.auth;
const db = app.rdb();          // CloudBase PG 查询客户端（Supabase 风格链式 API）
const TBL = {
  profiles: 'apcal_profiles', kp: 'apcal_knowledge_points',
  questions: 'apcal_questions', drafts: 'apcal_question_drafts',
  templates: 'apcal_exam_templates', instances: 'apcal_exam_instances',
  examQuestions: 'apcal_exam_questions', assignments: 'apcal_student_assignments',
  responses: 'apcal_student_responses', mastery: 'apcal_student_kp_mastery',
};

// ---------- DOM 工具 ----------
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function fmt(dt) {
  if (!dt) return '—';
  return new Date(dt).toLocaleString('zh-CN', { hour12: false });
}
function toast(msg, type = 'info') {
  let box = $('#toast');
  if (!box) {
    box = document.createElement('div');
    box.id = 'toast';
    document.body.appendChild(box);
  }
  box.textContent = msg;
  box.className = `toast show ${type}`;
  clearTimeout(box._t);
  box._t = setTimeout(() => { box.className = 'toast'; }, 3200);
}

// ---------- KaTeX 渲染 Markdown + LaTeX ----------
function renderMath(el) {
  if (!el) return;
  $$('.math-block', el).forEach((node) => {
    const raw = node.textContent.replace(/^\\\[|\\\]$/g, '').trim();
    try {
      katex.render(raw, node, { displayMode: node.dataset.display === '1', throwOnError: false, strict: false });
    } catch (_e) { /* 保留原文 */ }
  });
}
function mdToHtml(text) {
  let s = esc(text ?? '');
  s = s.replace(/\$\$([\s\S]+?)\$\$/g, (_m, e) => `<div class="math-block" data-display="1">\\[${e}\\]</div>`);
  s = s.replace(/\$([^$\n]+?)\$/g, (_m, e) => `<span class="math-block" data-display="0">\\(${e}\\)</span>`);
  s = s.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/`(.+?)`/g, '<code>$1</code>');
  s = s.replace(/\n/g, '<br>');
  return s;
}
function mountMath(html, container) {
  container.innerHTML = html;
  renderMath(container);
}

// ---------- 登录（CloudBase Web SDK v3，用户名+密码）----------
async function getSession() {
  const { data } = await auth.getSession();
  return data?.session ?? null;
}
async function currentUser() {
  const session = await getSession();
  return session?.user ?? null;
}
async function currentProfile() {
  const u = await currentUser();
  if (!u) return null;
  // CloudBase JWT sub 是 user id（text）
  const uid = u.id ?? u.sub ?? u.uid;
  const { data } = await db.from(TBL.profiles).select('*').eq('id', uid).maybeSingle();
  return data ?? null;
}
async function signIn(username, password) {
  const { data, error } = await auth.signInWithPassword({ username, password });
  if (error) throw error;
  if (!data?.session) throw new Error('登录未返回有效会话');
  return data.user;
}
async function signOut() {
  await auth.signOut();
}

// ---------- 云函数调用（CloudBase：用 app.callFunction）----------
async function callFunction(name, body) {
  const session = await getSession();
  if (!session) throw new Error('登录已过期，请重新登录');
  const res = await app.callFunction({ name, data: body ?? {} });
  const out = res?.result ?? res;
  if (!out || out.error) throw new Error(out?.error || `云函数 ${name} 调用失败`);
  return out;
}

// ---------- 存储（CloudBase PG storage）----------
async function uploadFile(bucket, key, file) {
  const { data, error } = await app.storage.from(bucket).upload(key, file);
  if (error) throw new Error('上传失败：' + (error.message || error));
  return data;
}
function publicUrl(bucket, key) {
  const { data } = app.storage.from(bucket).getPublicUrl(key);
  return data?.publicUrl ?? '';
}

// ---------- 倒计时显示 ----------
function tickCountdown(deadline, onTimeout) {
  const el = $('#countdown');
  if (!el) return;
  const end = new Date(deadline).getTime();
  function step() {
    const diff = end - Date.now();
    if (diff <= 0) {
      el.textContent = '已结束';
      el.classList.add('danger');
      if (onTimeout) onTimeout();
      return;
    }
    const h = Math.floor(diff / 3600000);
    const m = Math.floor((diff % 3600000) / 60000);
    const s = Math.floor((diff % 60000) / 1000);
    el.textContent = `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`;
    if (m < 5) el.classList.add('danger');
    setTimeout(step, 1000);
  }
  step();
}

// 暴露给页面
window.AP = {
  $, $$, esc, fmt, toast, mdToHtml, mountMath, renderMath,
  app, auth, db, TBL, getSession, currentUser, currentProfile, signIn, signOut, callFunction, uploadFile, publicUrl, tickCountdown,
};
