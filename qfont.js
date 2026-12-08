// 题目字号调节（三页共享）：只作用于「题干 / 选项 / 解答」，不影响导航、表格、统计等其他区域。
// 字号存 localStorage，三个页面（题库 / 组卷 / 阅卷）以及同源多标签页之间自动同步。
(function () {
  var KEY = 'apcal_qfont_px', DEF = 13, MIN = 10, MAX = 22, STEP = 1;

  function read() {
    try { var v = parseInt(localStorage.getItem(KEY), 10); return isFinite(v) ? v : DEF; }
    catch (e) { return DEF; }
  }
  function write(v) { try { localStorage.setItem(KEY, String(v)); } catch (e) {} }
  function clamp(v) { return Math.max(MIN, Math.min(MAX, v)); }

  function apply(v) {
    v = clamp(v);
    document.documentElement.style.setProperty('--qfont', v + 'px');
    var bs = document.querySelectorAll('.qfont-btn');
    for (var i = 0; i < bs.length; i++) {
      var d = bs[i].getAttribute('data-dir');
      bs[i].title = (d === '+' ? '放大' : '缩小') + '题目/选项/解答字号（当前 ' + v + 'px）';
    }
  }

  window.qfontStep = function (dir) {
    var v = clamp(read() + dir * STEP);
    write(v);
    apply(v);
  };

  // 注入样式：作用域严格限定在题目卡片 / 组卷题池 / 阅卷详情里的题干、选项、解答
  var css = ':root{--qfont:' + DEF + 'px}' +
    '#libList .card .rendered,' +
    '#libList .card .choice,' +
    '#reviewDraft .card .rendered,' +
    '#reviewDraft .card .choice,' +
    '#poolBox .rendered,' +
    '#poolBox .choice,' +
    '#previewList .rendered,' +
    '#detailBox .rendered{font-size:var(--qfont)}' +
    'header nav a.qfont-btn{font-weight:700;min-width:20px;text-align:center;cursor:pointer}';
  var st = document.createElement('style');
  st.setAttribute('data-qfont', '1');
  st.textContent = css;
  document.head.appendChild(st);

  function addButtons() {
    var nav = document.querySelector('header nav');
    if (!nav || nav.querySelector('.qfont-btn')) return;
    var plus = document.createElement('a');
    plus.href = 'javascript:void(0)';
    plus.className = 'qfont-btn';
    plus.setAttribute('data-dir', '+');
    plus.textContent = '+';
    plus.onclick = function () { window.qfontStep(1); };
    var minus = document.createElement('a');
    minus.href = 'javascript:void(0)';
    minus.className = 'qfont-btn';
    minus.setAttribute('data-dir', '-');
    minus.textContent = '\u2212';
    minus.onclick = function () { window.qfontStep(-1); };
    nav.appendChild(plus);
    nav.appendChild(minus);
    apply(read());
  }

  // 尽早应用字号，避免首屏闪动；按钮等 DOM 就绪后再插入
  apply(read());
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addButtons);
  else addButtons();

  // 同源其它标签页改动字号时同步
  window.addEventListener('storage', function (e) { if (e.key === KEY) apply(read()); });
})();
