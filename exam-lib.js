// AP Calculus 考试系统页面公共库（CloudBase 新 SDK + 自动登录 + 渲染）
const ENV_ID = 'civil-prawn-d0gflguvzee35fad8';
const PUBLISHABLE_KEY = 'eyJhbGciOiJSUzI1NiIsImtpZCI6IjZkN2IyMmIyLWI4NjktNDNjNy04NGY0LWY0NTE2MDgxNDRhNSJ9.eyJpc3MiOiJodHRwczovL2NpdmlsLXByYXduLWQwZ2ZsZ3V2emVlMzVmYWQ4LmFwLXNoYW5naGFpLnRjYi1hcGkudGVuY2VudGNsb3VkYXBpLmNvbSIsInN1YiI6ImFub24iLCJhdWQiOiJjaXZpbC1wcmF3bi1kMGdmbGd1dnplZTM1ZmFkOCIsImV4cCI6NDA5ODg1NDQzMywiaWF0IjoxNzk1MTcxMjMzLCJub25jZSI6IlpOYXlDMXJ5VERxTmg1UFpFM0pxN3ciLCJhdF9oYXNoIjoiWk5heUMxcnlURHFOaDVQWkUzSnE3dyIsIm5hbWUiOiJBbm9ueW1vdXMiLCJzY29wZSI6ImFub255bW91cyIsInByb2plY3RfaWQiOiJjaXZpbC1wcmF3bi1kMGdmbGd1dnplZTM1ZmFkOCIsIm1ldGEiOnsicGxhdGZvcm0iOiJQdWJsaXNoYWJsZUtleSJ9LCJyb2xlIjoiYW5vbiIsImlzX2Fub255bW91cyI6dHJ1ZSwiYXBwX21ldGFkYXRhIjp7InByb3ZpZGVyIjoiYW5vbnltb3VzIiwicHJvdmlkZXJzIjpbImFub255bW91cyJdfSwidXNlcl9tZXRhZGF0YSI6eyJuYW1lIjoiQW5vbnltb3VzIn0sInVzZXJfdHlwZSI6IiIsImNsaWVudF90eXBlIjoiY2xpZW50X3VzZXIiLCJpc19zeXN0ZW1fYWRtaW4iOmZhbHNlfQ.udoyytgC9Z6QZjHnz7-v9rtM7K2C6PVYhVX9KgOrx76Q_j4phvYpItbrMc8eAfRiewAzXvyW2heL2U3mTofad8-q10i5R8TyJ6ZsR80qzsTs6CcAk699o3uAhB0E5QTa7GqEDrhlnVtu9Bi9-DroWgMMgV6CXgLCz-d0h1YQq1AReBNe1JNJv7MYMQG08YGmUEqgfgGlKwB-G7YJ5Ya6b3WLEVNLRBAPHOCMa8ExCiy9fAK1oDRyBlLq4ieH7pOaMriPYm7Y7C0XyemeLQ_0E5PDRPg9QNTCenwDG3usKCKV9hZGeiVmTKZHPYFBMgwM-iBlOslXPAjDW3Au8u85Jw';
const LOGIN_USER = 'apcal_svc';
const LOGIN_PASS = 'SvC@2026Calc!';
const app = window.cloudbase.init({
  env: ENV_ID,
  region: 'ap-shanghai',
  accessKey: PUBLISHABLE_KEY,
  auth: { detectSessionInUrl: true },
});
let _ready = false;
async function ensureLogin() {
  if (_ready) return true;
  try { await app.auth.signOut(); } catch (_) {}
  for (let i = 0; i < 2; i++) {
    try {
      await app.auth.signInWithPassword({ username: LOGIN_USER, password: LOGIN_PASS });
      _ready = true;
      return true;
    } catch (_) {}
  }
  throw new Error('无法连接题库服务，请刷新重试');
}
async function call(action, payload = {}) {
  await ensureLogin();
  let res;
  try {
    res = await app.callFunction({ name: 'apExamSystem', data: { action, ...payload } });
  } catch (e) {
    const code = String((e && (e.code || e.name)) || '');
    if (/EXCEED_AUTHORITY|403|权限/i.test(code + ' ' + (e.message || ''))) {
      _ready = false;
      await ensureLogin();
      res = await app.callFunction({ name: 'apExamSystem', data: { action, ...payload } });
    } else throw e;
  }
  const out = res && res.result;
  if (!out) throw new Error('云函数无返回');
  if (out.error) throw new Error(out.error);
  return out;
}
function esc(v) {
  return String(v == null ? '' : v).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
}
// FRQ 手写照片答案：答案字符串以 photo: 开头，后面是云端图片直链
function isPhotoAnswer(v) { return typeof v === 'string' && v.startsWith('photo:'); }
function photoUrlOf(v) { return isPhotoAnswer(v) ? v.slice(6) : ''; }
function answerPhotoHtml(v, cls) {
  const url = photoUrlOf(v);
  if (!url) return '';
  const safe = esc(url);
  // 缩略图 + 「显示图片」按钮：都在当前页内打开大图，不再只跳新标签页
  return `<span class="ans-photo-box" data-url="${safe}">` +
    `<img class="${cls || 'ans-photo'}" src="${safe}" alt="学生手写答案" title="点击查看大图" ` +
      `onclick="openAnswerPhoto(this.closest('.ans-photo-box').dataset.url)">` +
    `<span class="ans-photo-actions">` +
      `<button type="button" class="small" onclick="openAnswerPhoto(this.closest('.ans-photo-box').dataset.url)">显示图片</button>` +
      `<a class="small" href="${safe}" target="_blank" rel="noopener">新标签页打开</a>` +
    `</span></span>`;
}
// 当前页内的大图查看器
let answerPhotoLightbox = null;
function openAnswerPhoto(url) {
  if (!url) return;
  if (!answerPhotoLightbox) {
    answerPhotoLightbox = document.createElement('div');
    answerPhotoLightbox.className = 'photo-lightbox';
    answerPhotoLightbox.innerHTML =
      '<button type="button" class="photo-lightbox-close" onclick="closeAnswerPhoto()">关闭 ✕</button>' +
      '<img alt="学生手写答案大图">';
    answerPhotoLightbox.addEventListener('click', e => {
      if (e.target === answerPhotoLightbox) closeAnswerPhoto();
    });
    document.body.appendChild(answerPhotoLightbox);
  }
  answerPhotoLightbox.querySelector('img').src = url;
  answerPhotoLightbox.style.display = 'flex';
  document.body.style.overflow = 'hidden';
}
function closeAnswerPhoto() {
  if (answerPhotoLightbox) answerPhotoLightbox.style.display = 'none';
  document.body.style.overflow = '';
}
function fmtTime(v) {
  if (!v) return '—';
  const d = new Date(v);
  if (isNaN(d)) return String(v);
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
function mmss(sec) {
  sec = Math.max(0, Math.floor(sec));
  return String(Math.floor(sec / 60)).padStart(2, '0') + ':' + String(sec % 60).padStart(2, '0');
}

function renderMath(el) {
  renderMathInElement(el, {
    delimiters: [
      { left: '$$', right: '$$', display: true },
      { left: '\\[', right: '\\]', display: true },
      { left: '$', right: '$', display: false },
      { left: '\\(', right: '\\)', display: false },
    ],
    throwOnError: false,
  });
}

// 把裸 LaTeX 命令包成 $...$；已有 $...$ / $$...$$ / \[...\] / \(...\) 的原样保留
function wrapBareLatex(text) {
  if (!text) return '';
  // 修正 AI 识别常把 \lim\limits 误写成 \limlimits（KaTeX 不认识会红字原样显示）
  let s = String(text).replace(/\\limlimits/g, '\\lim\\limits');
  const holds = [];
  const hold = m => { holds.push(m); return `\u0000${holds.length - 1}\u0000`; };
  // 1) 已有数学定界符块先保护，长定界符在前。\[...\] 里的 \frac/\left 等不能再被拆成 inline math
  s = s.replace(/(\$\$[\s\S]*?\$\$|\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\)|\$[^$\n]*?\$)/g, hold);
  // 2) \begin{env}...\end{env} 整段（cases/align 等环境）
  s = s.replace(/\\begin\{([^}]+)\}[\s\S]*?\\end\{\1\}/g, m => hold(`$${m}$`));
  // 3) \left ... \right 成对整体保护，避免 \left( 和 \right) 被拆进两个数学块
  s = s.replace(/\\left[\s\S]*?\\right/g, m => hold(`$${m}$`));
  // 4) 其余裸命令整体加 $...$；用 [a-zA-Z]+ 一次吃完整命令名，避免 \left 被 \le 截成 $\le$ft
  s = s.replace(/\\[a-zA-Z]+(?:\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\})*/g, m => hold(`$${m}$`));
  // 还原保护段
  s = s.replace(/\u0000(\d+)\u0000/g, (_, n) => holds[Number(n)]);
  // 极限下标强制显示在 lim 正下方：\lim_{...} → \lim\limits_{...}（已带 limits 的跳过）
  s = s.replace(/\\lim(?!\\limits)\s*_/g, m => m.replace(/_/, '\\limits_'));
  return s;
}

// Markdown 表格转 HTML 表格
function markdownTablesToHtml(text) {
  if (!text) return '';
  const lines = String(text).split('\n');
  const out = [];
  let i = 0;
  const isRow = l => /^\s*\|.*\|\s*$/.test(l);
  const isSep = l => /^\s*\|[\s:\-|]+\|\s*$/.test(l) && l.includes('-');
  while (i < lines.length) {
    if (isRow(lines[i]) && i + 1 < lines.length && isSep(lines[i + 1])) {
      const cells = l => l.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim());
      const head = cells(lines[i]);
      i += 2;
      const rows = [];
      while (i < lines.length && isRow(lines[i])) { rows.push(cells(lines[i])); i++; }
      out.push('<table class="md-table"><thead><tr>' +
        head.map(h => `<th>${esc(h)}</th>`).join('') +
        '</tr></thead><tbody>' +
        rows.map(r => '<tr>' + r.map(c => `<td>${esc(c)}</td>`).join('') + '</tr>').join('') +
        '</tbody></table>');
    } else {
      out.push(lines[i]);
      i++;
    }
  }
  return out.join('\n');
}

// 裸文本转义：题千里出现 $1<x<b$ 时，< 会被浏览器当成标签开头，把后面的内容全吞掉。
// markdownTablesToHtml 生成的 <table> 是合法 HTML，先占位保护，只转义用户文本里的 & < >。
function escapeLooseHtml(s) {
  const tables = [];
  let out = String(s).replace(/(<table class="md-table">[\s\S]*?<\/table>)/g, m => {
    tables.push(m);
    return `\u0001${tables.length - 1}\u0001`;
  });
  out = out.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return out.replace(/\u0001(\d+)\u0001/g, (_, n) => tables[Number(n)]);
}

// 题干/答案/选项的统一显示文本：先转表格，转义裸文本，再包裸 LaTeX（与 pdf-import.html 完全一致）
function displayText(text) {
  if (!text) return '';
  let s = markdownTablesToHtml(text);
  // 转义后 $...$ 里的 &lt; 会在 KaTeX 读取 textContent 时还原为 <，公式渲染不受影响
  s = escapeLooseHtml(s);
  // 压缩 Markdown 段落留下的空行：pre-wrap 下每个 \n\n 都会撑出一整行空白
  s = s.replace(/\n{2,}/g, '\n');
  return wrapBareLatex(s);
}

// 按 [[FIGn]] 占位符就地插图，未使用的图片附在末尾（与 pdf-import.html 一致）
function displayWithFigures(text, figures = []) {
  let html = displayText(text);
  const list = Array.isArray(figures) ? figures : [];
  const imgHtml = f => `<img src="${esc(f.url)}" alt="figure" style="max-width:420px;border:1px solid var(--line);display:block;margin:8px 0">`;
  const used = new Set();
  html = html.replace(/\[\[FIG(\d+)\]\]/g, (_, n) => {
    const i = Number(n);
    if (!list[i] || !list[i].url) return '';
    used.add(i);
    return imgHtml(list[i]);
  });
  const leftover = list.map((f, i) => ({ f, i })).filter(({ f, i }) => f.url && !used.has(i));
  if (leftover.length) {
    html += '<div class="figs">' + leftover.map(({ f }) => imgHtml(f)).join('') + '</div>';
  }
  return html;
}


// ---------- 左侧悬停抽屉 ----------
let _edgeTimer = null;
let _edgePinned = false;   // 固定后不随鼠标离开自动收起
function renderEdgePinBtn() {
  document.querySelectorAll('[data-edge-pin]').forEach(btn => {
    btn.textContent = _edgePinned ? '已固定' : '固定';
    btn.classList.toggle('primary', _edgePinned);
  });
}
function toggleEdgePin() {
  _edgePinned = !_edgePinned;
  if (_edgePinned) {
    clearTimeout(_edgeTimer);
    const drawer = document.querySelector('.edge-drawer');
    const handle = document.querySelector('.edge-handle');
    if (drawer) drawer.classList.add('open');
    if (handle) handle.classList.add('hidden');
  }
  renderEdgePinBtn();
}
function initEdgeDrawer() {
  _edgePinned = false;
  renderEdgePinBtn();
  const hot = document.querySelector('.edge-hotzone');
  const handle = document.querySelector('.edge-handle');
  const drawer = document.querySelector('.edge-drawer');
  if (!drawer) return;
  const open = () => {
    clearTimeout(_edgeTimer);
    drawer.classList.add('open');
    if (handle) handle.classList.add('hidden');
  };
  const scheduleClose = () => {
    if (_edgePinned) return;   // 已固定：鼠标移开不收起
    clearTimeout(_edgeTimer);
    _edgeTimer = setTimeout(() => {
      drawer.classList.remove('open');
      if (handle) handle.classList.remove('hidden');
    }, 320);
  };
  [hot, handle].forEach(el => {
    if (!el) return;
    el.addEventListener('mouseenter', open);
    el.addEventListener('click', open);
    el.addEventListener('mouseleave', scheduleClose);
  });
  drawer.addEventListener('mouseenter', () => clearTimeout(_edgeTimer));
  drawer.addEventListener('mouseleave', scheduleClose);
}
function closeEdgeDrawer(force = false) {
  if (_edgePinned && !force) return;   // 固定状态下，仅「收起」按钮可强制收起
  clearTimeout(_edgeTimer);
  document.querySelectorAll('.edge-drawer').forEach(d => d.classList.remove('open'));
  document.querySelectorAll('.edge-handle').forEach(h => h.classList.remove('hidden'));
  if (force) { _edgePinned = false; renderEdgePinBtn(); }
}
function setEdgeDrawerVisible(visible) {
  const hot = document.querySelector('.edge-hotzone');
  const handle = document.querySelector('.edge-handle');
  if (!visible) {
    if (hot) hot.classList.add('hidden');
    if (handle) handle.classList.add('hidden');
    closeEdgeDrawer(true);   // 切到无抽屉的标签页时强制收起并取消固定
  } else {
    if (hot) hot.classList.remove('hidden');
    if (handle && !document.querySelector('.edge-drawer.open')) handle.classList.remove('hidden');
  }
}
