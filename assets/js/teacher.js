// 老师端逻辑：门户切换 + 6 个工作区
(() => {
  const { $, $$, esc, fmt, toast, mdToHtml, mountMath, db, TBL, currentProfile, signIn, signOut, callFunction, uploadFile, publicUrl } = window.AP;
  let profile = null;
  let drafts = [], questions = [], students = [], exams = [], kps = [];

  // ---------- 启动 ----------
  document.addEventListener('DOMContentLoaded', async () => {
    bindPortal();
    bindLogin();
    bindAll();
    profile = await currentProfile();
    if (!profile) { showLogin(); return; }
    if (profile.role !== 'teacher') {
      $('#loginView').innerHTML = '<h1>权限不足</h1><p>当前账号不是老师。请用老师账号登录，或在 CloudBase 数据库的 apcal_profiles 表中把该账号 role 改为 teacher。</p><a href="student.html">前往学生端</a>';
      $('#loginView').style.display = 'block';
      return;
    }
    showApp();
    await loadAll();
    switchPanel('students');
  });

  function showLogin() { $('#loginView').style.display = 'block'; $('#appView').style.display = 'none'; }
  function showApp() {
    $('#loginView').style.display = 'none';
    $('#appView').style.display = 'block';
    $('#whoami').textContent = profile.name;
  }

  function bindLogin() {
    $('#loginBtn').onclick = async () => {
      try {
        await signIn($('#loginUsername').value.trim(), $('#loginPassword').value);
        profile = await currentProfile();
        if (profile?.role !== 'teacher') { toast('该账号不是老师', 'error'); return; }
        showApp(); await loadAll(); switchPanel('students');
      } catch (e) { toast('登录失败：' + e.message, 'error'); }
    };
    $('#logoutBtn').onclick = async () => { await signOut(); location.reload(); };
  }

  function bindPortal() {
    $$('.portal-card').forEach((c) => {
      c.onclick = () => switchPanel(c.dataset.panel);
    });
  }
  function switchPanel(name) {
    $$('.portal-card').forEach((c) => c.classList.toggle('active', c.dataset.panel === name));
    $$('.panel').forEach((p) => p.classList.toggle('active', p.id === `panel-${name}`));
  }

  async function loadAll() {
    const [d, q, s, e, k] = await Promise.all([
      db.from(TBL.drafts).select('*').order('created_at', { ascending: false }),
      db.from(TBL.questions).select('*').order('created_at', { ascending: false }).limit(200),
      db.from(TBL.profiles).select('*').eq('role', 'student').order('name'),
      db.from(TBL.instances).select('*').order('created_at', { ascending: false }),
      db.from(TBL.kp).select('*'),
    ]);
    drafts = d.data ?? []; questions = q.data ?? []; students = s.data ?? []; exams = e.data ?? []; kps = k.data ?? [];
    renderStudents(); renderDrafts(); renderQuestions(); renderAssignExams(); renderGradeSelect(); renderMasteryStudentFilter();
  }

  function bindAll() {
    // 学生名册
    $('#addStudentBtn').onclick = () => { $('#studentForm').style.display = 'block'; $('#bulkForm').style.display = 'none'; };
    $('#cancelStudentBtn').onclick = () => { $('#studentForm').style.display = 'none'; };
    $('#saveStudentBtn').onclick = async () => {
      const name = $('#newStuName').value.trim(), username = $('#newStuUsername').value.trim(), password = $('#newStuPwd').value;
      if (!name || !username || !password) return toast('请填完整', 'error');
      try {
        await callFunction('apcalCreateStudent', { name, username, password });
        toast('学生账号已创建'); $('#studentForm').style.display = 'none'; await loadAll();
      } catch (e) { toast('创建失败：' + e.message, 'error'); }
    };
    $('#bulkStudentBtn').onclick = () => { $('#bulkForm').style.display = 'block'; $('#studentForm').style.display = 'none'; };
    $('#bulkCancelBtn').onclick = () => { $('#bulkForm').style.display = 'none'; };
    $('#bulkSaveBtn').onclick = async () => {
      const lines = $('#bulkText').value.split('\n').map(x => x.trim()).filter(Boolean);
      let ok = 0;
      for (const line of lines) {
        const [name, username] = line.split(',').map(x => x?.trim());
        if (!name || !username) continue;
        try { await callFunction('apcalCreateStudent', { name, username, password: 'ApCalc@2026' }); ok++; }
        catch (e) { toast(`${name} 创建失败：${e.message}`, 'error'); }
      }
      toast(`成功创建 ${ok} 个学生`); await loadAll();
    };

    // 题库管理
    $('#uploadPdfBtn').onclick = () => $('#pdfFile').click();
    $('#pdfFile').onchange = async (ev) => {
      const file = ev.target.files[0]; if (!file) return;
      const pdfKey = `${Date.now()}_${file.name}`;
      const path = `apcal-pdfs/${pdfKey}`;
      try {
        toast('正在上传 PDF…');
        await uploadFile('apcal-pdfs', pdfKey, file);

        toast('正在把 PDF 转成图片…');
        const imageUrls = await pdfToImages(file);
        if (!imageUrls.length) throw new Error('PDF 转图片失败');
        toast(`AI 正在识别 ${imageUrls.length} 页，可能需要几十秒…`);
        const res = await callFunction('apcalParsePdf', {
          imageUrls, sourcePdfPath: path,
          chapterHint: $('#pdfChapter').value.trim(), sectionHint: $('#pdfSection').value.trim(),
        });
        toast(`提取 ${res.extracted} 题，AI 补答案 ${res.aiAnswered} 题`); await loadAll();
      } catch (e) { toast('解析失败：' + e.message, 'error'); }
      ev.target.value = '';
    };
    $('#draftFilter').onchange = renderDrafts;

    // 组卷
    $('#paperMode').onchange = () => {
      const c = $('#paperMode').value === 'custom';
      $('#customPaper').style.display = c ? 'block' : 'none';
      $('#officialPaper').style.display = c ? 'none' : 'block';
    };
    $('#buildBtn').onclick = buildExam;
    $('#aiFillBtn').onclick = () => { $('#aiFillBox').style.display = 'block'; };
    $('#aiFillClose').onclick = () => { $('#aiFillBox').style.display = 'none'; };
    $('#aiFillRun').onclick = async () => {
      toast('AI 正在生成草稿…');
      try {
        const res = await callFunction('apcalGenerateQuestions', {
          count: Number($('#aiCount').value) || 5,
          chapter: $('#aiChapter').value.trim() || null,
          knowledgePoint: $('#aiKp').value.trim() || null,
          questionType: $('#aiType').value || null,
        });
        toast(`已生成 ${res.count} 道草稿，请到题库管理校验`); await loadAll();
      } catch (e) { toast('AI 生成失败：' + e.message, 'error'); }
    };

    // 发放试卷
    $('#assignBtn').onclick = assignExam;

    // 阅卷
    $('#gradeAssignment').onchange = renderGradeArea;
    $('#aiGradeBtn').onclick = async () => {
      const id = $('#gradeAssignment').value; if (!id) return toast('请先选择答卷', 'error');
      toast('AI 正在预打分…');
      try {
        const res = await callFunction('apcalAiGrade', { assignmentId: id });
        toast(`已给 ${res.graded} 道 FRQ 建议分，请核对`); await renderGradeArea();
      } catch (e) { toast('AI 判分失败：' + e.message, 'error'); }
    };

    // 学情
    $('#masteryStudent').onchange = renderMastery;
  }

  // PDF → 逐页图片（pdf.js 动态加载），上传到公开 bucket 供 VL 识别
  async function pdfToImages(file) {
    const pdfjsLib = await import('https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs');
    pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs';
    const buf = await file.arrayBuffer();
    const pdf = await pdfjsLib.getDocument({ data: buf }).promise;
    const urls = [];
    const maxPages = Math.min(pdf.numPages, 60);
    for (let p = 1; p <= maxPages; p++) {
      const page = await pdf.getPage(p);
      const viewport = page.getViewport({ scale: 1.6 });
      const canvas = document.createElement('canvas');
      canvas.width = Math.min(viewport.width, 1800);
      canvas.height = canvas.width * viewport.height / viewport.width;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport: page.getViewport({ scale: canvas.width / viewport.width }) }).promise;
      const blob = await new Promise(r => canvas.toBlob(r, 'image/jpeg', 0.85));
      const key = `pages/${Date.now()}_${p}.jpg`;
      await uploadFile('apcal-images', key, blob);
      urls.push(publicUrl('apcal-images', key));
    }
    return urls;
  }

  // ---------- 学生名册 ----------
  function renderStudents() {
    const el = $('#studentsList');
    if (!students.length) { el.innerHTML = '<div class="empty">还没有学生，点「添加学生」创建账号</div>'; return; }
    el.innerHTML = students.map(s => `<div class="row">
      <div class="grow"><div class="title">${esc(s.name)}</div><div class="sub">${esc(s.username ?? '')}</div></div>
      <span class="badge green">学生</span></div>`).join('');
  }

  // ---------- 题库草稿 ----------
  function renderDrafts() {
    const filter = $('#draftFilter').value;
    const list = drafts.filter(d => filter === 'all' || d.status === filter);
    $('#draftCount').textContent = drafts.filter(d => d.status === 'pending').length;
    const el = $('#draftsList');
    if (!list.length) { el.innerHTML = '<div class="empty">暂无草稿</div>'; return; }
    el.innerHTML = list.map(d => `<div class="question-card" data-id="${d.id}">
      <div class="qhead"><span class="badge ${d.status === 'approved' ? 'green' : 'amber'}">${d.status === 'approved' ? '已通过' : d.status === 'rejected' ? '已拒绝' : '待校验'}</span>
      <span class="muted">${esc(d.chapter_hint ?? '')} ${esc(d.section_hint ?? '')} · ${d.question_type}</span></div>
      <div class="stem" data-math>${mdToHtml(d.stem_md)}</div>
      <details><summary>查看/编辑（含答案）</summary>
        <div class="field"><label>题干（Markdown + LaTeX）</label><textarea class="d-stem">${esc(d.stem_md)}</textarea></div>
        <div class="field"><label>选项（MCQ，每行一个）</label><textarea class="d-options">${esc((d.options_json ?? []).join('\n'))}</textarea></div>
        <div class="field"><label>答案</label><textarea class="d-answer">${esc(d.answer_md ?? '')}</textarea></div>
        <div class="field"><label>解析</label><textarea class="d-solution">${esc(d.solution_md ?? '')}</textarea></div>
        <div class="grid-3">
          <div class="field"><label>知识点</label><input class="d-kp" value="${esc(d.kp_hint ?? '')}"></div>
          <div class="field"><label>难度 1-5</label><input class="d-diff" type="number" min="1" max="5" value="${d.difficulty}"></div>
          <div class="field"><label>分值</label><input class="d-score" type="number" step="0.5" value="${d.full_score}"></div>
        </div>
        <div class="btn-row"><button class="d-approve primary">校验通过并入库</button><button class="d-reject danger">拒绝</button></div>
      </details>
    </div>`).join('');
    $$('.math-block', el).forEach(n => window.AP.renderMath(n.parentElement));
    $$('.question-card', el).forEach(card => {
      const id = card.dataset.id;
      $('.d-approve', card).onclick = async () => {
        const patch = {
          stem_md: $('.d-stem', card).value,
          options_json: $('.d-options', card).value ? $('.d-options', card).value.split('\n').map(x => x.trim()).filter(Boolean) : null,
          answer_md: $('.d-answer', card).value || null,
          solution_md: $('.d-solution', card).value || null,
          kp_hint: $('.d-kp', card).value || null,
          difficulty: Number($('.d-diff', card).value) || 3,
          full_score: Number($('.d-score', card).value) || 1,
        };
        const d = drafts.find(x => x.id === id);
        // 匹配/创建知识点
        let kpId = d.kp_id;
        if (patch.kp_hint) {
          const { data: found } = await db.from(TBL.kp).select('id').ilike('name', `%${patch.kp_hint}%`).maybeSingle();
          if (found) kpId = found.id;
          else {
            const { data: created } = await db.from(TBL.kp)
              .insert({ name: patch.kp_hint, chapter: d.chapter_hint ?? '未分类', section: d.section_hint }).select('id').single();
            kpId = created?.id ?? null;
          }
        }
        const { error } = await db.from(TBL.questions).insert({
          kp_id: kpId, question_type: d.question_type, stem_md: patch.stem_md, options_json: patch.options_json,
          answer_md: patch.answer_md, solution_md: patch.solution_md, difficulty: patch.difficulty,
          calc_flag: d.calc_flag, full_score: patch.full_score, source: d.source, ap_topic: d.ap_topic,
          reviewed: true, created_by: profile.id,
        });
        if (error) return toast('入库失败：' + error.message, 'error');
        await db.from(TBL.drafts).update({ status: 'approved', ...patch }).eq('id', id);
        toast('已入库'); await loadAll();
      };
      $('.d-reject', card).onclick = async () => {
        await db.from(TBL.drafts).update({ status: 'rejected' }).eq('id', id);
        toast('已拒绝'); await loadAll();
      };
    });
  }

  function renderQuestions() {
    $('#qCount').textContent = questions.length;
    const el = $('#questionsList');
    if (!questions.length) { el.innerHTML = '<div class="empty">题库为空，请上传 PDF 或用 AI 补题</div>'; return; }
    el.innerHTML = questions.slice(0, 50).map(q => `<div class="row">
      <div class="grow"><div class="title">${q.question_type} · ${esc((q.stem_md ?? '').slice(0, 80))}…</div>
      <div class="sub">${esc(kps.find(k => k.id === q.kp_id)?.name ?? '未分类')} · ${esc(q.source ?? '')} · 难度 ${q.difficulty}</div></div>
      <span class="badge ${q.answer_md ? 'green' : 'amber'}">${q.answer_md ? '有答案' : '缺答案'}</span></div>`).join('');
  }

  // ---------- 组卷 ----------
  async function buildExam() {
    const mode = $('#paperMode').value;
    const title = $('#paperTitle').value.trim() || 'AP Calculus 练习卷';
    let picks = [], structure = [];

    if (mode === 'custom') {
      const chapter = $('#fChapter').value.trim(), kpText = $('#fKp').value.trim();
      const count = Math.max(1, Number($('#fCount').value) || 10);
      const type = $('#fType').value, calc = $('#fCalc').value, minutes = Number($('#fMinutes').value) || 60;
      let query = db.from(TBL.questions).select('*').eq('reviewed', true);
      if (type) query = query.eq('question_type', type);
      if (calc) query = query.eq('calc_flag', calc === 'true');
      const { data: pool } = await query;
      let filtered = (pool ?? []).filter(q => {
        const kp = kps.find(k => k.id === q.kp_id);
        if (chapter && !(kp?.chapter ?? '').toLowerCase().includes(chapter.toLowerCase())) return false;
        if (kpText && !((kp?.name ?? '').includes(kpText) || (q.ap_topic ?? '').includes(kpText))) return false;
        return true;
      });
      if ($('#fWeak').checked) {
        const { data: mastery } = await db.from(TBL.mastery).select('student_id,kp_id,total_questions,correct_questions');
        const weak = new Set((mastery ?? []).filter(m => m.total_questions > 0 && m.correct_questions / m.total_questions < 0.6).map(m => m.kp_id));
        filtered.sort((a, b) => (weak.has(b.kp_id) ? 1 : 0) - (weak.has(a.kp_id) ? 1 : 0));
      } else {
        filtered.sort(() => Math.random() - 0.5);
      }
      picks = filtered.slice(0, count);
      structure = [{ label: '练习题', count: picks.length, minutes }];
      if (picks.length < count) toast(`题库只找到 ${picks.length} 题，不足 ${count} 题，可点 AI 补题`, 'error');
    } else {
      const chapter = $('#oChapter').value.trim(), minutes = Number($('#oMinutes').value) || 195;
      const { data: tpl } = await db.from(TBL.templates).select('*').eq('is_official_bc', true).maybeSingle();
      if (!tpl) return toast('未找到官方模板，请先在 CloudBase 执行 apcal 模板初始化 SQL', 'error');
      structure = tpl.structure_json.sections;
      const { data: pool } = await db.from(TBL.questions).select('*').eq('reviewed', true);
      for (const sec of structure) {
        const candidates = (pool ?? []).filter(q => {
          if (q.question_type !== sec.type) return false;
          if (q.calc_flag !== sec.calc) return false;
          if (chapter) {
            const kp = kps.find(k => k.id === q.kp_id);
            if (!((kp?.chapter ?? '').includes(chapter))) return false;
          }
          return true;
        });
        candidates.sort(() => Math.random() - 0.5);
        picks.push(...candidates.slice(0, sec.count).map(q => ({ ...q, _section: sec.label })));
      }
      toast(`全真卷抽到 ${picks.length} 题（目标 51 题），不足部分可点 AI 补题`);
    }

    if (!picks.length) return toast('没有可用题目', 'error');
    const { data: exam, error } = await db.from(TBL.instances).insert({
      title, config_json: { mode, structure },
      duration_minutes: mode === 'custom' ? (Number($('#fMinutes').value) || 60) : (Number($('#oMinutes').value) || 195),
      created_by: profile.id,
    }).select().single();
    if (error) return toast('建卷失败：' + error.message, 'error');

    const rows = picks.map((q, i) => ({
      exam_instance_id: exam.id, question_id: q.id,
      section_label: q._section ?? (structure[0]?.label ?? null), order_index: i, points: q.full_score,
    }));
    const { error: eqErr } = await db.from(TBL.examQuestions).insert(rows);
    if (eqErr) return toast('写入题目失败：' + eqErr.message, 'error');

    $('#paperResult').innerHTML = `<div class="hint">已生成试卷「${esc(title)}」，共 ${picks.length} 题。请到「发放试卷」选学生生成链接。</div>`;
    exams.unshift(exam); renderAssignExams(); renderGradeSelect();
    switchPanel('assign');
  }

  // ---------- 发放试卷 ----------
  function renderAssignExams() {
    $('#assignExam').innerHTML = exams.map(e => `<option value="${e.id}">${esc(e.title)}（${fmt(e.created_at)}）</option>`).join('');
  }
  function renderAssignStudents() {
    $('#assignStudents').innerHTML = students.length
      ? students.map(s => `<label class="row" style="cursor:pointer"><input type="checkbox" class="as-stu" value="${s.id}" style="width:auto"> <div class="grow"><div class="title">${esc(s.name)}</div><div class="sub">${esc(s.username ?? '')}</div></div></label>`).join('')
      : '<div class="empty">请先到「学生名册」添加学生</div>';
  }
  // 进入发放面板时刷新学生勾选列表
  $$('.portal-card').forEach(c => { if (c.dataset.panel === 'assign') c.addEventListener('click', renderAssignStudents); });

  async function assignExam() {
    const examId = $('#assignExam').value; if (!examId) return toast('请先生成试卷', 'error');
    const ids = $$('.as-stu:checked').map(x => x.value);
    if (!ids.length) return toast('请至少选一个学生', 'error');
    const minutes = Math.max(1, Number($('#assignMinutes').value) || 60);
    const deadline = new Date(Date.now() + minutes * 60000).toISOString();
    const rows = ids.map(sid => ({ exam_instance_id: examId, student_id: sid, deadline }));
    const { data, error } = await db.from(TBL.assignments).insert(rows).select('id,token,student_id,deadline');
    if (error) return toast('发放失败：' + error.message, 'error');
    const base = location.origin + location.pathname.replace(/[^/]*$/, '') + 'student.html';
    $('#assignResult').innerHTML = `<h3>已生成 ${data.length} 条专属链接</h3><div class="list">` + data.map(a => {
      const s = students.find(x => x.id === a.student_id);
      const url = `${base}?token=${a.token}`;
      return `<div class="row"><div class="grow"><div class="title">${esc(s?.name ?? '')}</div><div class="sub" style="word-break:break-all">${esc(url)}</div></div>
        <button class="copy-link" data-url="${esc(url)}">复制</button></div>`;
    }).join('') + '</div>';
    $$('.copy-link').forEach(b => b.onclick = () => {
      navigator.clipboard.writeText(b.dataset.url).then(() => toast('链接已复制'));
    });
  }

  // ---------- 阅卷 ----------
  async function renderGradeSelect() {
    const { data } = await db.from(TBL.assignments)
      .select('id,token,submitted_at,student_id,exam_instance:exam_instances(title)')
      .not('submitted_at', 'is', null).order('submitted_at', { ascending: false });
    const opts = (data ?? []).map(a => {
      const s = students.find(x => x.id === a.student_id);
      return `<option value="${a.id}">${esc(s?.name ?? '')} · ${esc(a.exam_instance?.title ?? '')} · ${fmt(a.submitted_at)}</option>`;
    }).join('');
    $('#gradeAssignment').innerHTML = opts || '<option value="">暂无已提交答卷</option>';
    renderGradeArea();
  }
  async function renderGradeArea() {
    const id = $('#gradeAssignment').value; const area = $('#gradeArea');
    if (!id) { area.innerHTML = '<div class="empty">暂无答卷</div>'; return; }
    const { data: responses } = await db.from(TBL.responses)
      .select('id,question_id,answer_text,ai_score,ai_comment,final_score,question:questions(question_type,stem_md,answer_md,solution_md,full_score)')
      .eq('assignment_id', id);
    const { data: assign } = await db.from(TBL.assignments).select('final_score,status').eq('id', id).single();
    if (!responses?.length) { area.innerHTML = '<div class="empty">该答卷没有作答记录</div>'; return; }
    area.innerHTML = `<div class="hint">AI 建议分仅供参考，最终分数以你修改后提交的为准。学情统计只使用最终分。</div>
      <div class="list">` + responses.map(r => {
        const q = r.question;
        return `<div class="question-card">
          <div class="qhead"><span class="badge">${q.question_type}</span><span class="muted">满分 ${q.full_score}</span></div>
          <div data-math>${mdToHtml(q.stem_md)}</div>
          <div class="field" style="margin-top:10px"><label>学生作答</label><div data-math>${mdToHtml(r.answer_text || '(空白)')}</div></div>
          <details><summary>参考答案 / 得分点</summary><div data-math>${mdToHtml(q.answer_md ?? '无')}</div><div data-math>${mdToHtml(q.solution_md ?? '')}</div></details>
          <div class="grid-3" style="margin-top:10px">
            <div class="field"><label>AI 建议分</label><input value="${r.ai_score ?? '—'}" disabled></div>
            <div class="field"><label>最终得分</label><input class="final-score" type="number" step="0.5" min="0" max="${q.full_score}" value="${r.final_score ?? r.ai_score ?? ''}"></div>
            <div class="field"><label>评语</label><input value="${esc(r.ai_comment ?? '')}" disabled></div>
          </div>
          <button class="save-score" data-id="${r.id}" data-fid="${id}" data-full="${q.full_score}">保存分数</button>
        </div>`;
      }).join('') + `</div>
      <div class="btn-row" style="margin-top:16px"><button id="finalizeBtn" class="primary" ${assign?.status !== 'submitted' && assign?.final_score != null ? 'disabled' : ''}>确认提交成绩并刷新学情</button>
      <span class="muted">当前总分：${assign?.final_score ?? '未确认'}</span></div>`;
    $$('.math-block', area).forEach(n => window.AP.renderMath(n.parentElement));
    $$('.save-score', area).forEach(b => b.onclick = async () => {
      const val = Number($(`.final-score`, b.closest('.question-card')).value);
      if (isNaN(val) || val < 0 || val > Number(b.dataset.full)) return toast('分数超出范围', 'error');
      const { error } = await db.from(TBL.responses).update({
        final_score: val, graded_by: profile.id, graded_at: new Date().toISOString(),
      }).eq('id', b.dataset.id);
      if (error) toast('保存失败：' + error.message, 'error'); else toast('已保存');
    });
    $('#finalizeBtn').onclick = async () => {
      const { data: rows } = await db.from(TBL.responses).select('final_score').eq('assignment_id', id);
      if (rows.some(r => r.final_score == null)) return toast('还有题目未给分', 'error');
      const total = rows.reduce((s, r) => s + Number(r.final_score), 0);
      const { error } = await db.rpc('apcal_refresh_mastery', { p_assignment: id });
      if (error) return toast('刷新学情失败：' + error.message, 'error');
      await db.from(TBL.assignments).update({ final_score: total }).eq('id', id);
      toast('成绩已确认，学情已更新'); renderGradeSelect();
    };
  }

  // ---------- 学情 ----------
  function renderMasteryStudentFilter() {
    $('#masteryStudent').innerHTML = '<option value="">全部学生</option>' + students.map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join('');
  }
  async function renderMastery() {
    const sid = $('#masteryStudent').value;
    let q = db.from(TBL.mastery).select('*,student:apcal_profiles(name),kp:apcal_knowledge_points(name,chapter)');
    if (sid) q = q.eq('student_id', sid);
    const { data } = await q.order('last_test_at', { ascending: false });
    const area = $('#masteryArea');
    if (!data?.length) { area.innerHTML = '<div class="empty">暂无学情数据，先确认一份成绩</div>'; return; }
    area.innerHTML = `<table><thead><tr><th>学生</th><th>章节</th><th>知识点</th><th>正确率</th><th>得分率</th><th>题数</th><th>最近测试</th></tr></thead><tbody>` +
      data.map(m => {
        const acc = m.total_questions ? Math.round(m.correct_questions / m.total_questions * 100) : 0;
        const rate = m.full_score ? Math.round(m.earned_score / m.full_score * 100) : 0;
        const cls = acc < 60 ? 'red' : acc < 80 ? 'amber' : 'green';
        return `<tr><td>${esc(m.student?.name ?? '')}</td><td>${esc(m.kp?.chapter ?? '')}</td><td>${esc(m.kp?.name ?? '')}</td>
          <td><span class="badge ${cls}">${acc}%</span></td><td>${rate}%</td><td>${m.total_questions}</td><td>${fmt(m.last_test_at)}</td></tr>`;
      }).join('') + '</tbody></table>';
  }
})();
