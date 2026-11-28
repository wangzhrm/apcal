// 学生端逻辑：登录、token 校验、答题、暂存、交卷、成绩
(() => {
  const { $, $$, esc, fmt, toast, mdToHtml, mountMath, db, TBL, currentProfile, signIn, signOut, tickCountdown } = window.AP;
  let profile = null;
  let activeAssignment = null;   // 当前作答的 assignment
  let examQuestions = [];        // 当前试卷题目
  let responses = [];            // 当前作答记录
  const tokenFromUrl = new URLSearchParams(location.search).get('token');

  document.addEventListener('DOMContentLoaded', async () => {
    bindLogin(); bindTabs(); bindExamActions();
    profile = await currentProfile();
    if (!profile) { showLogin(); return; }
    showApp(); await loadAssignments();
    if (tokenFromUrl) await openByToken(tokenFromUrl);
  });

  function showLogin() { $('#loginView').style.display = 'block'; $('#appView').style.display = 'none'; }
  function showApp() {
    $('#loginView').style.display = 'none'; $('#appView').style.display = 'block';
    $('#whoami').textContent = profile.name;
    if (tokenFromUrl) history.replaceState(null, '', location.pathname);
  }
  function bindLogin() {
    $('#loginBtn').onclick = async () => {
      try {
        await signIn($('#loginUsername').value.trim(), $('#loginPassword').value);
        profile = await currentProfile(); showApp(); await loadAssignments();
        if (tokenFromUrl) await openByToken(tokenFromUrl);
      } catch (e) { toast('登录失败：' + e.message, 'error'); }
    };
    $('#logoutBtn').onclick = async () => { await signOut(); location.reload(); };
  }
  function bindTabs() {
    $$('.tab').forEach(t => t.onclick = () => switchTab(t.dataset.tab));
  }
  function switchTab(name) {
    $$('.tab').forEach(t => t.classList.toggle('active', t.dataset.tab === name));
    $$('.panel').forEach(p => p.classList.toggle('active', p.id === `tab-${name}`));
  }

  async function loadAssignments() {
    const { data } = await db.from(TBL.assignments)
      .select('id,token,deadline,submitted_at,final_score,exam_instance:apcal_exam_instances(title,duration_minutes)')
      .eq('student_id', profile.id).order('created_at', { ascending: false });
    const list = $('#assignmentList');
    if (!data?.length) { list.innerHTML = '<div class="empty">暂时没有分配给你的试卷</div>'; return; }
    list.innerHTML = data.map(a => {
      const done = !!a.submitted_at;
      const overdue = !done && new Date(a.deadline) < new Date();
      return `<div class="row">
        <div class="grow"><div class="title">${esc(a.exam_instance?.title ?? '试卷')}</div>
        <div class="sub">截止 ${fmt(a.deadline)} · ${done ? `已交卷${a.final_score != null ? ' · ' + a.final_score + ' 分' : ' · 待老师批阅'}` : overdue ? '已超时' : '未提交'}</div></div>
        <span class="badge ${done ? 'green' : overdue ? 'red' : 'amber'}">${done ? '已完成' : overdue ? '超时' : '待作答'}</span>
        ${done ? `<button class="view-result" data-id="${a.id}">看成绩</button>` : overdue ? '' : `<button class="start-exam primary" data-id="${a.id}">开始答题</button>`}
      </div>`;
    }).join('');
    $$('.start-exam', list).forEach(b => b.onclick = () => openAssignment(b.dataset.id));
    $$('.view-result', list).forEach(b => b.onclick = () => { openResult(b.dataset.id); switchTab('result'); });
  }

  async function openByToken(token) {
    const { data, error } = await db.from(TBL.assignments)
      .select('id,student_id').eq('token', token).maybeSingle();
    if (!data) { toast('链接无效', 'error'); return; }
    if (data.student_id !== profile.id) { toast('此链接不属于你的账号，请用对应学生账号登录', 'error'); return; }
    await openAssignment(data.id);
  }

  async function openAssignment(id) {
    const { data: assign } = await db.from(TBL.assignments)
      .select('*,exam_instance:apcal_exam_instances(title,duration_minutes)').eq('id', id).single();
    if (!assign) return toast('试卷不存在', 'error');
    if (new Date(assign.deadline) < new Date()) return toast('已超过截止时间，无法作答', 'error');
    if (assign.submitted_at) return toast('已交卷', 'error');
    activeAssignment = assign;

    const { data: eqs } = await db.from(TBL.examQuestions)
      .select('question_id,order_index,points,section_label,question:questions(*)')
      .eq('exam_instance_id', assign.exam_instance_id).order('order_index');
    examQuestions = (eqs ?? []).map(e => ({ ...e.question, _points: e.points, _section: e.section_label }));
    if (!examQuestions.length) return toast('试卷没有题目', 'error');

    // 读取已有作答
    const { data: resp } = await db.from(TBL.responses).select('*').eq('assignment_id', id);
    responses = resp ?? [];

    if (assign.status === 'assigned') {
      await db.from(TBL.assignments).update({ status: 'in_progress' }).eq('id', id);
    }

    $('#examTitle').textContent = assign.exam_instance?.title ?? '试卷';
    renderExam();
    tickCountdown(assign.deadline, () => toast('时间到，请尽快交卷', 'error'));
    switchTab('exam');
  }

  function renderExam() {
    const box = $('#examBox');
    let html = '', lastSection = null;
    examQuestions.forEach((q, i) => {
      if (q._section && q._section !== lastSection) {
        html += `<h3 style="margin:20px 0 8px">${esc(q._section)}</h3>`; lastSection = q._section;
      }
      const saved = responses.find(r => r.question_id === q.id);
      let opts = [];
      try { opts = typeof q.options_json === 'string' ? JSON.parse(q.options_json) : (q.options_json ?? []); } catch { opts = []; }
      html += `<div class="question-card" data-qid="${q.id}">
        <div class="qhead"><span class="badge">第 ${i + 1} 题 · ${q.question_type} · ${q._points} 分</span></div>
        <div class="stem" data-math>${mdToHtml(q.stem_md)}</div>`;
      if (q.question_type === 'MCQ') {
        html += opts.map((o, oi) => `<label class="option"><input type="radio" name="q-${q.id}" value="${esc(typeof o === 'string' ? o : o.text ?? '')}" ${saved?.answer_text === (typeof o === 'string' ? o : o.text ?? '') ? 'checked' : ''}>
          <span data-math>${mdToHtml(typeof o === 'string' ? o : o.text ?? '')}</span></label>`).join('');
      } else {
        html += `<textarea class="frq-input" placeholder="在此作答，公式可用 LaTeX，如 $x^2$">${esc(saved?.answer_text ?? '')}</textarea>`;
      }
      html += '</div>';
    });
    box.innerHTML = html;
    $$('.math-block', box).forEach(n => window.AP.renderMath(n.parentElement));
  }

  function collectAnswers() {
    return examQuestions.map(q => {
      let answer = '';
      if (q.question_type === 'MCQ') {
        const checked = $(`input[name="q-${q.id}"]:checked`, $('#examBox'));
        answer = checked ? checked.value : '';
      } else {
        const ta = $(`.question-card[data-qid="${q.id}"] .frq-input`, $('#examBox'));
        answer = ta ? ta.value : '';
      }
      return { question_id: q.id, answer_text: answer || null };
    });
  }

  async function saveAnswers(submit = false) {
    if (!activeAssignment) return toast('请先打开试卷', 'error');
    if (new Date(activeAssignment.deadline) < new Date() && !submit) return toast('已超时', 'error');
    const answers = collectAnswers();
    for (const a of answers) {
      const existing = responses.find(r => r.question_id === a.question_id);
      if (existing) {
        await db.from(TBL.responses).update({ answer_text: a.answer_text, saved_at: new Date().toISOString() }).eq('id', existing.id);
      } else {
        const { data, error } = await db.from(TBL.responses)
          .insert({ assignment_id: activeAssignment.id, question_id: a.question_id, answer_text: a.answer_text }).select().single();
        if (!error && data) responses.push(data);
      }
    }
    if (submit) {
      // 服务端兜底：通过 RPC 校验身份与 deadline，前端时间不可信
      const { data: result, error } = await db.rpc('apcal_submit_assignment', { p_assignment: activeAssignment.id });
      if (error) return toast('交卷失败：' + error.message, 'error');
      if (result?.overdue) { toast('已超时，提交被拒绝', 'error'); await loadAssignments(); return; }
      toast('交卷成功'); activeAssignment.submitted_at = new Date().toISOString();
      openResult(activeAssignment.id); switchTab('result'); await loadAssignments();
    } else {
      toast('答案已暂存');
    }
  }

  function bindExamActions() {
    $('#saveBtn').onclick = () => saveAnswers(false);
    $('#submitBtn').onclick = () => {
      if (confirm('确认交卷？交卷后不能再修改答案。')) saveAnswers(true);
    };
    // 每 60 秒自动暂存
    setInterval(() => { if (activeAssignment && !activeAssignment.submitted_at) saveAnswers(false); }, 60000);
  }

  async function openResult(id) {
    const { data: assign } = await db.from(TBL.assignments)
      .select('*,exam_instance:apcal_exam_instances(title)').eq('id', id).single();
    const box = $('#resultBox');
    if (!assign?.submitted_at) { box.innerHTML = '<div class="empty">尚未交卷</div>'; return; }
    if (assign.final_score == null) {
      box.innerHTML = `<div class="hint">已交卷，老师正在批阅，成绩公布前请耐心等待。</div>`; return;
    }
    const { data: resp } = await db.from(TBL.responses)
      .select('final_score,question_id,question:questions(stem_md,question_type,full_score)')
      .eq('assignment_id', id);
    box.innerHTML = `<div class="hint">本次成绩：<strong>${assign.final_score}</strong> 分</div>
      <table><thead><tr><th>题目</th><th>题型</th><th>得分</th><th>满分</th></tr></thead><tbody>` +
      (resp ?? []).map((r, i) => `<tr><td>第 ${i + 1} 题</td><td>${r.question?.question_type ?? ''}</td>
        <td>${r.final_score ?? '—'}</td><td>${r.question?.full_score ?? ''}</td></tr>`).join('') + '</tbody></table>';
  }
})();
