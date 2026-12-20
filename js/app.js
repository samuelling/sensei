import { EXERCISES } from './core/exercises.js';
import { CURRICULUM, TIERS, PATH } from './core/curriculum.js';
import { PROJECTS, QUESTIONS, HABITS, projectById } from './core/studio.js';
import { MODELS, liveLessons } from './core/critique.js';
import { claudeSettings, critique, testKey, askTeacher, askExaminer } from './ui/claude.js';
import { hydrateRefs } from './ui/artrefs.js';
import * as T from './core/teacher.js';
import { putPhoto, getPhoto, shrink, dataUrlToBlob } from './ui/photos.js';
import { dropbox, connect as dbxConnect, finishConnect, upload, download, disconnect as dbxDisconnect } from './ui/dropbox.js';
import { DEMOS, promptDemo } from './core/demos.js';
import { WHY, WHY_STAGE, WHY_STEP, WHY_STUDIO } from './core/why.js';
import { DemoPlayer } from './ui/demo.js';
import { pathLength } from './core/geometry.js';
import * as P from './core/progress.js';
import { Pad } from './ui/pad.js';

const KEY = 'freehands.v1';
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------------------------------------------------------------- state
let state = load();
function load() {
  try { const t = localStorage.getItem(KEY); return t ? P.deserialize(t) : P.freshState(); }
  catch { return P.freshState(); }
}
function save() {
  queueSync();
  try { localStorage.setItem(KEY, P.serialize(state)); }
  catch (e) {
    // Out of space: drop the oldest sketch thumbnails and try again.
    if (state.sketches.length > 10) { state.sketches.splice(0, 10); save(); }
    else console.warn('save failed', e);
  }
}

// A project is either one of the fixed studio projects or one the teacher wrote.
const projBy = id => projectById(id) || state.teacher?.projects?.find(p => p.id === id) || null;
const today = () => new Date().toISOString().slice(0, 10);

// ---------------------------------------------------------------- nav
let view = 'today';
document.querySelectorAll('nav button').forEach(b => b.addEventListener('click', () => show(b.dataset.view)));
// Looping demo canvases on the current page. Stopped whenever the page changes.
let pagePlayers = [];
function stopPageDemos() { pagePlayers.forEach(p => p.stop()); pagePlayers = []; }
function mountDemo(canvas, make, opts) { const p = new DemoPlayer(canvas, make, opts); pagePlayers.push(p); return p; }
function demoForStep(step) {
  if (step.kind === 'sketch') return step.prompt.demo ? promptDemo(step.prompt.demo) : null;
  return DEMOS[step.exercise || step.exercises?.[0]] || null;
}

function show(v) {
  stopPageDemos();
  view = v;
  document.querySelectorAll('nav button').forEach(b => b.classList.toggle('on', b.dataset.view === v));
  document.querySelectorAll('.view').forEach(s => s.classList.toggle('on', s.id === 'view-' + v));
  ({ today: renderToday, curriculum: renderCurriculum, teacher: renderTeacher, sketchbook: renderSketchbook, workshop: renderWorkshop })[v]();
  window.scrollTo(0, 0);
}

// ---------------------------------------------------------------- Today
let todayPlan = null, useStandard = false;
function renderToday() {
  const t = T.teacherOf(state);
  const fromTeacher = teacherOn() && !useStandard && t.plan && !t.plan.used ? T.planSteps(state) : null;
  todayPlan = fromTeacher || P.planSession(state);
  const nSessions = state.sessions.filter(s => s.done).length;
  const el = $('#view-today');
  const date = new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  el.innerHTML = `
    <div class="hero">
      <div>
        <div class="muted small">${esc(date)}</div>
        <h1>${fromTeacher ? 'Today, from your teacher' : 'Today’s session'}${state.settings.unlockAll || state.settings.freezeLevel ? `<span class="banner-dbg">Testing: ${[state.settings.unlockAll && 'all lessons open', state.settings.freezeLevel && 'levels frozen'].filter(Boolean).join(' · ')}</span>` : ''}</h1>
        <div class="muted">${fromTeacher ? esc(t.plan.plan.headline) : `About 15 minutes. ${nSessions ? `Session ${nSessions + 1}.` : 'Your first session sets your starting levels.'}`}</div>
      </div>
      <div class="start-row"><button class="primary" id="start">Start session</button></div>
    </div>
    ${teacherPanel(fromTeacher)}
    <ol class="steps">
      ${todayPlan.map((s, i) => `
        <li class="step">
          <div class="thumb">${demoForStep(s) ? `<canvas data-step="${i}"></canvas>` : ''}<span class="n">${i + 1}</span></div>
          <div>
            <div class="what">${esc(s.title)}</div>
            <div class="why">${esc(s.kind === 'sketch' ? s.prompt.text : s.why)}</div>
            ${s.teacher ? `<div class="tfocus">${esc(s.kind === 'sketch' ? s.why : s.focus ? 'Focus: ' + s.focus : '')}</div>` : ''}
          </div>
          <div class="reps">${s.reps ? s.reps + (EXERCISES[s.exercise]?.multiStroke ? ' sets' : ' reps') : s.prompt.minutes + ' min'}</div>
        </li>`).join('')}
    </ol>
    ${studioPanel()}
    <div class="cards">
      ${['hand', 'seeing', 'technique', 'form', 'composition'].map(tid => {
        const track = CURRICULUM.tracks.find(t => t.id === tid);
        const l = P.currentLesson(state, tid);
        if (!l) return `<div class="card"><div class="k">${esc(track.name)}</div><h3>Locked</h3><div class="muted small">Opens as earlier lessons pass.</div><div class="bar"><i style="width:0"></i></div></div>`;
        const prog = P.masteryProgress(state, l);
        const ex = l.exercises[0];
        const st = state.exercises[ex];
        const th = st?.log?.length ? st.log.at(-1).threshold : null;
        return `<div class="card"><div class="k">${esc(track.name)} · ${TIERS[l.tier]}</div><h3>${esc(l.name)}</h3>
          <div class="muted small">${th == null ? 'Not started' : `Level ${th.toFixed(1)} of ${EXERCISES[ex].masteryLevel} to pass`}</div>
          <div class="bar"><i style="width:${Math.round(prog * 100)}%"></i></div></div>`;
      }).join('')}
    </div>`;
  el.querySelectorAll('.steps .thumb canvas').forEach(cv => mountDemo(cv, demoForStep(todayPlan[+cv.dataset.step])));
  const sp = $('#start-proj');
  if (sp) sp.onclick = () => runProject(projBy(sp.dataset.proj));
  const pc = el.querySelector('.studio canvas');
  if (pc) mountDemo(pc, promptDemo(pc.dataset.demo));
  $('#start').onclick = () => runSession(todayPlan, { kind: 'session', planId: fromTeacher ? t.plan.id : null });
  bindTeacherControls(el);
  const us = $('#use-std'); if (us) us.onclick = () => { useStandard = !useStandard; show('today'); };
}

// ---------------------------------------------------------------- Teacher
// The teacher plans between sessions (core/teacher.js). On by default once a key is set.
const teacherOn = () => state.settings.teacherOn !== false && claudeSettings.ready;
let teacherBusy = '';
function setTeacherStatus(msg) { teacherBusy = msg; document.querySelectorAll('.t-status').forEach(e => { e.textContent = msg; e.hidden = !msg; }); }

function teacherPanel(fromTeacher) {
  const t = T.teacherOf(state);
  if (!claudeSettings.ready) return state.settings.teacherHint === false ? '' : `<div class="tpanel quiet"><p class="small muted">With your Claude API key (Workshop → Claude critique), a teacher can plan each session from your record and your drawings. Until then, sessions follow the Path.</p></div>`;
  if (state.settings.teacherOn === false) return '';
  const status = `<p class="t-status small" ${teacherBusy ? '' : 'hidden'}>${esc(teacherBusy)}</p>`;
  if (fromTeacher) {
    const pl = t.plan.plan, proj = pl.project && projBy(pl.project.id);
    return `<div class="tpanel">
      <p class="t-msg">${esc(pl.message)}</p>
      ${pl.path_note ? `<p class="small muted">${esc(pl.path_note)}</p>` : ''}
      ${proj ? `<div class="tproj"><div><div class="k">Studio project from your teacher</div><b>${esc(proj.title)}</b><div class="small muted">${esc(pl.project.why || proj.brief)}</div></div><button data-proj="${proj.id}">Start project</button></div>` : ''}
      ${status}
      <div class="t-actions"><button class="linkish" id="use-std">Use the standard session instead</button> · <button class="linkish" data-view-go="teacher">Notebook and route</button></div>
    </div>`;
  }
  const pend = t.pending ? `<p class="small crit-q">Waiting to reach your teacher: the plan is written when you are back online.</p>` : '';
  const err = t.lastError ? `<p class="small" style="color:var(--bad)">Last try failed: ${esc(t.lastError)}</p>` : '';
  return `<div class="tpanel">
    <p class="small">${t.plan ? 'You have done your teacher’s last plan.' : 'Your teacher has not planned a session yet.'} ${useStandard ? 'Showing the standard session.' : 'The standard session is below.'}</p>
    <textarea class="t-note" placeholder="Anything your teacher should know? Time you have, what you want, what is not working. (optional)"></textarea>
    <div class="btns"><button class="primary" data-t-plan>Ask your teacher for today’s plan</button>${useStandard && t.plan && !t.plan.used ? '<button id="use-std">Back to the teacher’s plan</button>' : ''}</div>
    ${status}${pend}${err}
  </div>`;
}

function bindTeacherControls(root) {
  root.querySelectorAll('[data-t-plan]').forEach(b => b.onclick = () => { useStandard = false; runTeacher({ note: root.querySelector('.t-note')?.value.trim() || '' }); });
  root.querySelectorAll('[data-t-review]').forEach(b => b.onclick = () => runTeacher({ reviewOnly: true }));
  root.querySelectorAll('[data-view-go]').forEach(b => b.onclick = () => show(b.dataset.viewGo));
  root.querySelectorAll('.tpanel [data-proj]').forEach(b => b.onclick = () => runProject(projBy(b.dataset.proj)));
}

// Asks the examiner first when a review is due, then the teacher. Offline, it waits.
async function runTeacher({ note = '', reviewOnly = false, forceReview = false } = {}) {
  const t = T.teacherOf(state);
  if (!claudeSettings.ready || teacherBusy) return;
  if (!isOnline()) { if (!reviewOnly) { t.pending = { note }; save(); } renderNet(); refreshTeacherViews(); return; }
  try {
    if (reviewOnly || forceReview || T.reviewDue(state)) {
      setTeacherStatus('The examiner is reviewing your route…');
      T.adoptReview(state, await askExaminer(state, { resolveProject: projBy })); save();
    }
    if (!reviewOnly) {
      setTeacherStatus('Your teacher is reading your record and writing the next plan…');
      const ids = T.recentImages(state, 3).map(x => x.subjectId).filter(Boolean);
      const photos = Object.fromEntries((await Promise.all(ids.map(async id => [id, await getPhoto(id)]))).filter(([, u]) => u));
      T.adoptPlan(state, await askTeacher(state, { note, resolveProject: projBy, photos }), note); save();
      useStandard = false;
      toast('Your teacher has written the next plan.' + (view !== 'today' ? ' <button id="toast-go">Open Today</button>' : ''), 7000);
      const g = $('#toast-go'); if (g) g.onclick = () => { $('#toast').hidden = true; show('today'); };
    }
  } catch (e) {
    if (!navigator.onLine && !reviewOnly) t.pending = { note };
    t.lastError = e.message; save();
    toast(`Teacher: ${esc(e.message)}`, 8000);
  } finally {
    setTeacherStatus('');
    renderNet(); refreshTeacherViews();
  }
}
function refreshTeacherViews() { if (sessEl.hidden && (view === 'today' || view === 'teacher' || view === 'curriculum')) show(view); }

function renderTeacher() {
  const el = $('#view-teacher'), t = T.teacherOf(state), nb = t.notebook, rv = t.reviews.at(-1);
  const li = a => a.map(x => `<li>${esc(x)}</li>`).join('');
  const due = T.reviewDue(state);
  const head = `<h1>Teacher</h1>
    <p class="muted">Between sessions, your teacher reads your levels, your drawings and what you write, keeps a notebook, and plans the next session. An independent examiner checks the route against the Path’s goals every few weeks, without seeing the teacher’s notebook. Only measurement can pass a lesson; neither of them can.</p>`;
  if (!claudeSettings.ready) { el.innerHTML = head + `<div class="tpanel"><p>Add your Claude API key in Workshop → Claude critique to turn the teacher on.</p></div>`; return; }
  const pl = t.plan?.plan;
  const planHtml = pl ? `<div class="tcard">
      <div class="k">Plan of ${esc(t.plan.date)}${t.plan.used ? ' · done' : ' · up next'}</div><h2>${esc(pl.headline)}</h2>
      <p>${esc(pl.message)}</p>
      <ol class="tsteps">${pl.drills.map(d => { const l = CURRICULUM.tracks.flatMap(x => x.lessons).find(x => x.id === d.lesson);
        return `<li><b>${esc(l?.name || d.lesson)}</b> · ${d.reps}${EXERCISES[l?.exercises?.[0]]?.multiStroke ? ' sets' : ' reps'}<div class="small">${esc(d.why)}</div>${d.focus ? `<div class="tfocus">Focus: ${esc(d.focus)}</div>` : ''}</li>`; }).join('')}
        ${pl.study ? `<li><b>Free study:</b> ${esc(pl.study.subject)} · ${pl.study.minutes} min<div class="small">${esc(pl.study.focus)}</div><div class="tfocus">${esc(pl.study.why)}</div></li>` : ''}
        ${pl.project ? `<li><b>Studio project:</b> ${esc(projBy(pl.project.id)?.title || '')}<div class="small">${esc(pl.project.why)}</div></li>` : ''}</ol>
      ${pl.path_note ? `<p class="small"><b>On the path:</b> ${esc(pl.path_note)}</p>` : ''}
      ${t.plan.note ? `<p class="small muted">You told the teacher: “${esc(t.plan.note)}”</p>` : ''}
      ${t.plan.dropped?.length ? `<p class="small muted">Left out because the app cannot run them yet: ${esc(t.plan.dropped.join('; '))}.</p>` : ''}
    </div>` : `<div class="tcard"><p>No plan yet.</p></div>`;
  const talk = `<div class="tcard">
      <div class="k">Talk to your teacher</div>
      <textarea class="t-note" placeholder="Not that today, I have ten minutes, I want to draw people, the hatching drill feels pointless…"></textarea>
      <div class="btns"><button class="primary" data-t-plan>Write a new plan</button><button data-t-review>Ask the examiner for a review now</button></div>
      <p class="t-status small" ${teacherBusy ? '' : 'hidden'}>${esc(teacherBusy)}</p>
      ${t.pending ? '<p class="small crit-q">A plan is waiting to be written when you are back online.</p>' : ''}
      ${t.lastError ? `<p class="small" style="color:var(--bad)">Last try failed: ${esc(t.lastError)}</p>` : ''}
      <label class="small chk"><input type="checkbox" id="t-on" ${state.settings.teacherOn !== false ? 'checked' : ''}> Let the teacher plan my sessions (off: sessions follow the Path)</label>
    </div>`;
  const nbHtml = nb ? `<div class="section-h"><h2>Notebook</h2></div>
    <div class="tcard"><div class="k">Diagnosis</div><p>${esc(nb.diagnosis)}</p>
      ${nb.goals.length ? `<div class="k">Goals</div><ul class="tgoals">${nb.goals.map(g => `<li><b>${esc(g.goal)}</b> <span class="badge b-open">${esc(g.horizon)}</span><div class="small muted">Met when: ${esc(g.evidence)}</div></li>`).join('')}</ul>` : ''}
      ${nb.hypotheses.length ? `<div class="k">Testing</div><ul>${li(nb.hypotheses)}</ul>` : ''}
      ${nb.watch.length ? `<div class="k">Watching</div><ul>${li(nb.watch)}</ul>` : ''}
      ${nb.directives_response.length ? `<div class="k">Answering the examiner</div><ul>${nb.directives_response.map(d => `<li><b>${esc(d.directive)}</b><div class="small">${esc(d.action)}</div></li>`).join('')}</ul>` : ''}
    </div>
    ${nb.build_requests.length ? `<div class="tcard"><div class="k">Your teacher wants these built</div>
      <p class="small muted">Drills the app cannot run yet. Copy them and bring them to Claude to have them built into Freehands.</p>
      <ul>${nb.build_requests.map(b => `<li><b>${esc(b.title)}</b><div class="small">${esc(b.what)}</div><div class="small muted">${esc(b.why)}</div></li>`).join('')}</ul>
      <button id="t-copy">Copy as a message</button></div>` : ''}` : '';
  const verdictCls = { 'on track': 'b-mastered', drifting: 'b-current', stalled: 'b-locked' };
  const rvHtml = `<div class="section-h"><h2>Examiner</h2></div>` + (rv ? `<div class="tcard">
      <div class="k">Review of ${esc(rv.date)} <span class="badge ${verdictCls[rv.review.on_track]}">${esc(rv.review.on_track)}</span> <span class="badge b-open">stage ${rv.review.stage_estimate}</span></div>
      <p>${esc(rv.review.assessment)}</p>
      ${rv.review.keep.length ? `<div class="k">Keep</div><ul>${li(rv.review.keep)}</ul>` : ''}
      ${rv.review.drift.length ? `<div class="k">Drift</div><ul>${li(rv.review.drift)}</ul>` : ''}
      ${rv.review.neglected.length ? `<div class="k">Neglected</div><ul>${li(rv.review.neglected)}</ul>` : ''}
      ${rv.review.directives.length ? `<div class="k">Directives to the teacher</div><ol>${li(rv.review.directives)}</ol>` : ''}
      ${rv.review.student_note ? `<p class="small"><b>To you:</b> ${esc(rv.review.student_note)}</p>` : ''}
    </div>` : `<div class="tcard"><p class="small muted">No review yet. The first comes after three plans, then every ${T.REVIEW_EVERY.plans} plans, ${T.REVIEW_EVERY.sessions} sessions or ${T.REVIEW_EVERY.days} days.</p></div>`)
    + `<p class="small muted">${due ? 'A review is due: it runs before the next plan.' : ''}</p>`;
  const hist = t.plans.length ? `<details class="thist"><summary>Route so far (${t.plans.length} plans, ${t.reviews.length} reviews)</summary><ol>
      ${[...t.plans].reverse().map(e => `<li><b>${esc(e.date)}</b> ${esc(e.plan.headline)} <span class="small muted">· ${e.plan.drills.map(d => esc(d.lesson)).join(', ')}${e.plan.study ? ' · study: ' + esc(e.plan.study.subject) : ''} · ran ${state.sessions.filter(s => s.planId === e.id).length}×</span></li>`).join('')}
    </ol></details>` : '';
  el.innerHTML = head + planHtml + talk + nbHtml + rvHtml + hist;
  bindTeacherControls(el);
  $('#t-on').onchange = e => { state.settings.teacherOn = e.target.checked; save(); };
  const cp = $('#t-copy');
  if (cp) cp.onclick = async () => {
    const txt = 'Freehands: my teacher wants these drills built.\n\n' + nb.build_requests.map(b => `${b.title}\n${b.what}\nWhy: ${b.why}`).join('\n\n');
    try { await navigator.clipboard.writeText(txt); cp.textContent = 'Copied'; } catch { cp.textContent = 'Copy failed'; }
  };
}

// ---------------------------------------------------------------- Curriculum
function studioPanel() {
  const tp = T.teacherOf(state).plan;
  if (teacherOn() && !useStandard && tp && !tp.used && tp.plan.project) return '';
  const sug = P.suggestedProject(state);
  if (!sug) return '';
  const p = sug.project, h = P.projectHistory(state, p.id);
  return `<div class="studio">
    <div class="thumb">${p.demo ? `<canvas data-demo="${p.demo}"></canvas>` : '<div class="glyph">✎</div>'}</div>
    <div><div class="k">${sug.again ? 'Then and now' : 'This week in the studio'}</div><h3>${esc(p.title)}</h3>
      <div class="muted small">${sug.again ? `You made this on ${esc(h[h.length - 1].date)}. Make it again and see the two side by side.` : esc(p.brief)}</div></div>
    <button class="primary" id="start-proj" data-proj="${p.id}">Start project</button></div>`;
}

// "Why are we doing this?" panel.
const lessonOfEx = id => CURRICULUM.tracks.flatMap(t => t.lessons).find(l => l.exercises?.includes(id));
function whyFor(step) {
  if (step.kind === 'warmup' || step.kind === 'review' || step.kind === 'sketch') return WHY_STEP[step.kind];
  return WHY[step.lesson || lessonOfEx(step.exercise)?.id] || null;
}
function whyHTML(w, label = 'Why are we doing this?') {
  if (!w) return '';
  if (typeof w === 'string') return `<details class="why"><summary>${esc(label)}</summary><p>${esc(w)}</p></details>`;
  const row = (k, v) => v ? `<dt>${k}</dt><dd>${esc(v)}</dd>` : '';
  return `<details class="why"><summary>${esc(label)}</summary><dl>
    ${row('What it trains', w.trains)}${row('Why it matters', w.why)}${row('How it is scored', w.scored)}${row('Where it shows up', w.later)}</dl></details>`;
}

let showOriginalPath = false;
function renderCurriculum() {
  const el = $('#view-curriculum');
  const block = kind => CURRICULUM.tracks.filter(t => t.kind === kind).map(t => `
    <div class="track">
      <div class="kind">${kind === 'skill' ? 'Skill' : 'Subject'}</div>
      <h2>${esc(t.name)}</h2>
      <p>${esc(t.blurb)}</p>
      <ul class="lessons">
        ${t.lessons.map(l => {
          const s = P.lessonStatus(state, t.id, l);
          const label = { mastered: 'passed', current: 'current', open: 'open', locked: 'locked', soon: 'planned', 'needs-pen': 'needs Pencil', studio: 'in studio', trial: 'trial', retired: 'retired' }[s];
          const exId = l.exercises?.[0], ex = exId && EXERCISES[exId];
          const detail = ex ? `<b>Harder means:</b> ${esc(ex.ladder)} Pass when your level holds at ${ex.masteryLevel}+ for ${P.MASTERY_SESSIONS} sessions.`
            : esc(l.plan || '');
          const prog = l.status === 'live' ? P.masteryProgress(state, l) : 0;
          return `<li><details data-ex="${exId || ''}" data-lid="${l.id}"><summary><span><i class="tier t${l.tier}" title="${TIERS[l.tier]}"></i>${esc(l.name)}</span><span class="badge b-${s}">${label}</span></summary>
            ${ex ? `<canvas class="demo sm"></canvas><div class="demo-cap sm"></div>` : ''}
            ${l.trial ? `<div class="trialnote">${s === 'retired' ? 'Retired: your teacher will not assign it.' : s === 'trial' ? `New drill, built on ${esc(l.built?.date || '')}${l.built?.request ? ` from your teacher’s request “${esc(l.built.request)}”` : ''}. It is scored, but counts toward passing only once you approve it. Try it a few times first.` : 'Approved: it counts toward passing.'}
              <div class="btns">${s === 'trial' ? `<button data-approve="${l.id}">Approve</button>` : ''}${s !== 'retired' ? `<button data-retire="${l.id}">Retire</button>` : `<button data-unretire="${l.id}">Bring back</button>`}</div></div>` : ''}
            ${whyHTML(WHY[l.id])}
            ${detail ? `<div class="plan">${detail}</div>` : ''}
            ${ex ? `<div class="bar"><i style="width:${Math.round(prog * 100)}%"></i></div>
              <div class="btns"><button data-try="${exId}" ${ex.needsPen && !state.hasPen && !state.settings.unlockAll ? 'disabled' : ''}>Try it</button></div>` : ''}
          </details></li>`;
        }).join('')}
      </ul>
    </div>`).join('');
  const ps = P.pathStatus(state);
  const trackOf = id => CURRICULUM.tracks.find(t => t.lessons.some(l => l.id === id));
  const tplan = teacherOn() ? T.teacherOf(state).plan : null;
  const inPlan = new Set(tplan ? tplan.plan.drills.map(d => d.lesson) : []);
  const chip = l => { const t = trackOf(l.id), st = P.lessonStatus(state, t.id, l); return `<span class="lchip s-${st}${inPlan.has(l.id) ? ' in-plan' : ''}"><i class="tier t${l.tier}"></i>${esc(l.name)}</span>`; };
  // The teacher may have rewritten the route; the original Path stays one tap away.
  const tpath = teacherOn() ? T.teacherOf(state).path : null, useT = tpath && !showOriginalPath;
  const byId = id => CURRICULUM.tracks.flatMap(t => t.lessons).find(l => l.id === id);
  const live = l => l.status === 'live' && !l.studio;
  const tStages = useT ? tpath.stages.map((st, i) => ({ id: i + 1, name: st.name, outcome: st.outcome, lessonsFull: st.lessons.map(byId).filter(Boolean), projects: st.projects })) : null;
  const tCur = tStages ? (tStages.find(st => st.lessonsFull.some(l => live(l) && !P.isMastered(state, l)))?.id ?? tStages.length) : null;
  const stagesShown = tStages || ps.stages, curShown = tStages ? tCur : ps.current;
  const pathHtml = stagesShown.map(st => `
    <li class="stage ${st.id === curShown ? 'cur' : st.id < curShown ? 'done' : ''}">
      <div class="st-n">${st.id}</div>
      <div class="st-body">
        <div class="st-head"><h2>${esc(st.name)}</h2>${st.id === curShown ? '<span class="badge b-current">you are here</span>' : ''}</div>
        <p class="outcome">${esc(st.outcome)}</p>
        ${whyHTML(WHY_STAGE[st.id], 'Why this stage?')}
        <div class="lchips">${st.lessonsFull.map(chip).join('')}</div>
        ${st.projects.filter(projBy).map(id => {
          const p = projBy(id), h = P.projectHistory(state, id);
          return `<div class="proj"><div><div class="k">Studio project</div><b>${esc(p.title)}</b>
            <div class="small muted">${esc(p.brief)}${h.length ? ` Made ${h.length}×, last on ${esc(h[h.length - 1].date)}.` : ''}</div></div>
            <button data-proj="${id}" class="${st.id === curShown && !h.length ? 'primary' : ''}">${h.length ? 'Make again' : 'Start'}</button></div>`;
        }).join('')}
      </div></li>`).join('');
  el.innerHTML = `
    <h1>Path</h1>
    <p class="muted">From first marks to your own work. Skills are drilled and measured every rep. Studio projects are where they become pictures, and you can start any of them now.</p>
    ${tpath ? `<div class="tpanel"><div class="k">${useT ? 'Your route, as your teacher reshaped it' : 'The original Path'}</div>
      <p class="small">${useT ? `Rewritten on ${esc(tpath.date)}: ${esc(tpath.why)}` : 'The global route every plan is checked against.'}</p>
      ${useT && tpath.set_aside.length ? `<p class="small muted">Set aside for now: ${tpath.set_aside.map(id => esc(byId(id)?.name || id)).join(', ')}.</p>` : ''}
      <button class="linkish" id="path-toggle">${useT ? 'Show the original Path' : 'Show your route'}</button></div>` : ''}
    ${tplan && !useT ? `<div class="tpanel"><div class="k">Your teacher’s route</div><p class="small">${esc(tplan.plan.path_note || tplan.plan.headline)}</p><p class="small muted">Lessons in the current plan are ringed below. The Path is the map; your teacher picks the way through it.</p></div>` : ''}
    <ol class="path">${pathHtml}</ol>
    <div class="section-h"><h2>All lessons</h2></div>
    <p class="muted">Open any lesson to watch it. Each one unlocks the next once your level holds across sessions.</p>
    <div class="legend">${[1, 2, 3].map(t => `<span><i class="tier t${t}"></i>${TIERS[t]}</span>`).join('')}</div>
    <div class="section-h"><h3>Skills</h3></div>
    <div class="tracks">${block('skill')}</div>
    <div class="section-h"><h3>Subjects and voice</h3></div>
    <div class="tracks">${block('subject')}</div>`;
  el.querySelectorAll('details[data-ex]').forEach(d => {
    let player = null;
    d.addEventListener('toggle', () => {
      const cv = d.querySelector('canvas.demo');
      if (!cv) return;
      if (d.open && !player) player = mountDemo(cv, DEMOS[d.dataset.ex], { onCaption: t => { d.querySelector('.demo-cap').textContent = t; } });
      else if (!d.open && player) { player.stop(); pagePlayers = pagePlayers.filter(p => p !== player); player = null; }
    });
  });
  el.querySelectorAll('[data-try]').forEach(b => b.onclick = () => practise(b.dataset.try, 8));
  const keepOpen = id => { show('curriculum'); const d = $(`#view-curriculum [data-lid="${id}"]`); if (d) d.open = true; };
  el.querySelectorAll('[data-approve]').forEach(b => b.onclick = () => { state.trials.approved[b.dataset.approve] = today(); save(); keepOpen(b.dataset.approve); });
  el.querySelectorAll('[data-retire]').forEach(b => b.onclick = () => { state.trials.retired[b.dataset.retire] = today(); delete state.trials.approved[b.dataset.retire]; save(); keepOpen(b.dataset.retire); });
  el.querySelectorAll('[data-unretire]').forEach(b => b.onclick = () => { delete state.trials.retired[b.dataset.unretire]; save(); keepOpen(b.dataset.unretire); });
  el.querySelectorAll('[data-proj]').forEach(b => b.onclick = () => runProject(projBy(b.dataset.proj)));
  const pt = $('#path-toggle'); if (pt) pt.onclick = () => { showOriginalPath = !showOriginalPath; show('curriculum'); };
}
function practise(id, reps) {
  runSession([{ kind: 'practice', title: `Practice: ${EXERCISES[id].name}`, exercise: id, reps: EXERCISES[id].multiStroke ? Math.min(4, reps) : reps, adaptive: true,
    why: 'Free practice. Counts toward your staircase.' }], { kind: 'practice' });
}

// ---------------------------------------------------------------- Sketchbook
// ---------------------------------------------------------------- Online / offline
// Everything except critique runs on the device. "Offline mode" is a promise that
// nothing leaves it; critiques asked for then (or with no connection) wait in a queue.
const isOnline = () => state.settings.online !== false && navigator.onLine;
// "Look at" pictures: fill any critique's reference strip as soon as it is on the page,
// wherever it was put (sketchbook, project end, studies); try again when back online.
const fillRefs = () => hydrateRefs(document, isOnline);
new MutationObserver(() => { if (document.querySelector('.refs[data-look]:not([data-done])')) fillRefs(); }).observe(document.body, { childList: true, subtree: true });
addEventListener('online', fillRefs);
const queued = () => [...state.projects, ...state.sketches].filter(x => x.critiqueQueued && !x.critique);
function toast(html, ms = 5000) {
  const t = $('#toast'); t.innerHTML = html; t.hidden = false;
  clearTimeout(toast.timer); toast.timer = setTimeout(() => { t.hidden = true; }, ms);
}
function renderNet() {
  const pill = $('#netpill'), n = queued().length;
  const off = !isOnline();
  pill.hidden = !off && !n;
  pill.className = 'netpill' + (off ? ' off' : '');
  pill.textContent = off ? (state.settings.online === false ? 'Offline mode' : 'No connection') + (n ? ` · ${n} queued` : '') : `Sending ${n} critique${n > 1 ? 's' : ''}…`;
}
$('#netpill').onclick = () => show('workshop');
async function workFor(x) {
  const subject = await getPhoto(x.subject);
  if (x.id && projBy(x.id)) {
    const h = P.projectHistory(state, x.id), i = h.indexOf(x);
    return { ...projectWork(x, projBy(x.id), i > 0 ? h[i - 1] : null), subject };
  }
  return { kind: 'study', title: 'Free study', brief: x.prompt, stageId: P.pathStatus(state).current, final: x.thumb,
    answers: x.note ? { reflect: x.note } : {}, rating: x.rating, subject };
}
let draining = false;
async function drainQueue() {
  if (draining || !isOnline() || !claudeSettings.ready) return renderNet();
  const items = queued();
  if (!items.length) { renderNet(); const tp = T.teacherOf(state).pending; if (tp && teacherOn()) runTeacher({ note: tp.note || '' }); return; }
  draining = true; renderNet();
  let done = 0;
  for (const x of items) {
    if (!isOnline()) break;
    try { x.critique = await critique(await workFor(x)); delete x.critiqueQueued; done++; save(); }
    catch (e) { if (!navigator.onLine) break; toast(`A queued critique failed: ${esc(e.message)}`); break; }
  }
  draining = false; renderNet();
  const tp = T.teacherOf(state).pending;
  if (tp && teacherOn() && isOnline()) runTeacher({ note: tp.note || '' });
  if (done) { toast(`${done} critique${done > 1 ? 's' : ''} ready. <button id="toast-go">Open Sketchbook</button>`, 9000); $('#toast-go').onclick = () => { $('#toast').hidden = true; show('sketchbook'); }; if (view === 'sketchbook') show('sketchbook'); }
}
window.addEventListener('online', drainQueue);
window.addEventListener('offline', renderNet);

// ---------------------------------------------------------------- Critique
function critiqueHTML(c) {
  const lessons = liveLessons();
  const li = a => a.map(x => `<li>${esc(x)}</li>`).join('');
  return `<div class="crit">
    <p class="c-sum">${esc(c.summary)}</p>
    ${c.priorities.length ? `<h4>Work on</h4><ol class="c-pri">${c.priorities.map(p => `<li><b>${esc(p.issue)}</b> <span class="muted">${esc(p.why)}</span><div class="c-try">→ ${esc(p.try)}</div></li>`).join('')}</ol>` : ''}
    ${c.look_at ? `<h4>Look at</h4><p><b>${esc(c.look_at.artist)}</b>: ${esc(c.look_at.what)}</p><div class="refs" data-look="${esc(JSON.stringify(c.look_at))}"></div>` : ''}
    ${c.strengths.length ? `<h4>Working</h4><ul>${li(c.strengths)}</ul>` : ''}
    ${c.then_and_now ? `<h4>Then and now</h4><p>${esc(c.then_and_now)}</p>` : ''}
    ${c.reflection ? `<h4>On your reflection</h4><p>${esc(c.reflection)}</p>` : ''}
    ${c.next_step ? `<p class="c-next"><b>Next drawing:</b> ${esc(c.next_step)}</p>` : ''}
    ${c.drills.length ? `<div class="c-drills">${c.drills.map(id => { const l = lessons.find(x => x.id === id); return l ? `<button data-drill="${l.exercise}">Practise: ${esc(l.name)}</button>` : ''; }).join('')}</div>` : ''}
    <div class="small muted">Critique by Claude. It sees only the image and what you wrote, and can be wrong.</div>
  </div>`;
}
function bindDrills(root, before = () => {}) {
  root.querySelectorAll('[data-drill]').forEach(b => b.onclick = () => { before(); practise(b.dataset.drill, 8); });
}
// Runs a critique and shows progress in `slot` (an element). Returns the critique or null.
async function askCritique(entry, slot) {
  const work = await workFor(entry);
  if (!claudeSettings.ready) {
    slot.innerHTML = `<p class="small">Critique needs your Claude API key. Add it in Workshop → Claude critique.</p>`;
    return null;
  }
  if (!isOnline()) {
    entry.critiqueQueued = true; save(); renderNet();
    slot.innerHTML = `<p class="small crit-q">Queued. The critique arrives when you are ${state.settings.online === false ? 'back in online mode' : 'back online'}.</p>`;
    return null;
  }
  slot.innerHTML = `<p class="crit-wait">Your teacher is looking at the drawing…</p>`;
  try {
    const c = await critique(work);
    slot.innerHTML = critiqueHTML(c);
    return c;
  } catch (e) {
    slot.innerHTML = `<p class="small" style="color:var(--bad)">Critique failed: ${esc(e.message)}</p>`;
    return null;
  }
}
function projectWork(entry, proj, previous) {
  return { kind: 'project', title: proj.title, brief: proj.brief, stageId: proj.stage, habits: proj.habits,
    final: entry.final, thumbs: entry.thumbs, previous, answers: entry.answers, rating: entry.rating, next: entry.next };
}

function renderSketchbook() {
  const el = $('#view-sketchbook');
  const sk = [...state.sketches].reverse();
  const made = [...new Set(state.projects.map(x => x.id))].map(projBy).filter(Boolean);
  const studio = made.map(p => {
    const h = P.projectHistory(state, p.id), now = h[h.length - 1], then = h.length > 1 ? h[0] : null;
    return `<div class="sproj"><h3>${esc(p.title)}</h3>
      <div class="pair">${then ? `<figure><img src="${then.final}" alt=""><figcaption>Then · ${esc(then.date)}</figcaption></figure>` : ''}
        <figure><img src="${now.final}" alt=""><figcaption>${then ? 'Now' : 'Made'} · ${esc(now.date)}</figcaption></figure>
        ${now.subject ? `<figure><img data-photo="${esc(now.subject)}" alt=""><figcaption>The subject</figcaption></figure>` : ''}</div>
      ${now.next ? `<div class="small"><b>Next time:</b> ${esc(now.next)}</div>` : ''}
      <div class="crit-slot" data-proj="${p.id}">${now.critique ? `<details class="small"><summary>Critique</summary>${critiqueHTML(now.critique)}</details>` : now.critiqueQueued ? '<p class="small crit-q">Critique queued.</p>' : `<button class="small-btn" data-crit-proj="${p.id}">Ask for a critique</button>`}</div>
      <details class="small"><summary>Thumbnails and reflection</summary><img src="${now.thumbs}" alt="" class="thumbs">
        ${Object.entries(now.answers || {}).filter(([, v]) => v).map(([k, v]) => `<div><b>${esc(HABITS[k] || k)}:</b> ${esc(v)}</div>`).join('')}</details></div>`;
  }).join('');
  el.innerHTML = `<h1>Sketchbook</h1>
    <div class="section-h"><h2>Studio</h2></div>
    ${made.length ? `<div class="sprojs">${studio}</div>` : `<div class="empty">Your studio projects will collect here, with each one side by side with its earlier version when you make it again.</div>`}
    <div class="section-h"><h2>Free studies</h2></div>
    ${sk.length ? `<div class="sketches">${sk.map(s => `
      <div class="sk"><img src="${s.thumb}" alt="">${s.subject ? `<img class="sk-photo" data-photo="${esc(s.subject)}" alt="The subject">` : ''}
        <div class="meta"><div>${esc(s.prompt)}</div>
        <div><span class="stars">${'★'.repeat(s.rating || 0)}${'☆'.repeat(5 - (s.rating || 0))}</span> · ${esc(s.date)}</div>
        ${s.note ? `<div><em>${esc(s.note)}</em></div>` : ''}
        <div class="crit-slot">${s.critique ? `<details><summary>Critique</summary>${critiqueHTML(s.critique)}</details>` : s.critiqueQueued ? '<p class="small crit-q">Critique queued.</p>' : `<button class="small-btn" data-crit-study="${esc(s.sid)}|${esc(s.date)}">Ask for a critique</button>`}</div></div></div>`).join('')}</div>`
      : `<div class="empty">Nothing yet. Finish a session to add your first study.</div>`}`;
  bindDrills(el);
  el.querySelectorAll('img[data-photo]').forEach(async im => { const u = await getPhoto(im.dataset.photo); if (u) im.src = u; else im.closest('figure')?.remove() ?? im.remove(); });
  el.querySelectorAll('[data-crit-proj]').forEach(btn => btn.onclick = async () => {
    const proj = projBy(btn.dataset.critProj), h = P.projectHistory(state, proj.id), entry = h[h.length - 1];
    const c = await askCritique(entry, btn.parentElement);
    if (c) { entry.critique = c; save(); bindDrills(el); }
  });
  el.querySelectorAll('[data-crit-study]').forEach(btn => btn.onclick = async () => {
    const [sid, date] = btn.dataset.critStudy.split('|');
    const sk = state.sketches.find(x => x.sid === sid && x.date === date);
    if (!sk) return;
    const c = await askCritique(sk, btn.parentElement);
    if (c) { sk.critique = c; save(); bindDrills(el); }
  });
}

// ---------------------------------------------------------------- Workshop
function renderWorkshop() {
  const el = $('#view-workshop');
  el.innerHTML = `
    <h1>Workshop</h1>
    <p class="muted">Every exercise, its staircase and its history. Practise any exercise outside the daily plan.</p>
    <div class="ex-grid">${Object.values(EXERCISES).map(ex => {
      const e = state.exercises[ex.id];
      const st = e?.stair ? P.getStair(state, ex.id) : null;
      const th = st ? st.threshold() : null;
      const log = e?.log || [];
      return `<div class="ex" data-ex="${ex.id}">
        <div class="row"><h3>${esc(ex.name)}</h3><span class="muted small">${st ? `level ${st.level.toFixed(2)} · threshold ${th.toFixed(2)} · ${st.trials.length} reps` : 'no reps yet'}</span></div>
        <div class="ladder"><b>Harder means:</b> ${esc(ex.ladder)}</div>
        <label class="lvl">Start next practice at level <input type="range" min="0" max="12" step="0.5" value="${st ? (Math.round(st.level * 2) / 2) : 0}" data-lvl><output>${st ? st.level.toFixed(1) : '0.0'}</output></label>
        <canvas class="trace"></canvas>
        <div class="muted small">${log.length ? 'By session: ' + log.slice(-8).map(l => l.threshold.toFixed(1)).join(' → ') : 'Session thresholds appear here.'}
          ${ex.needsPen && !state.hasPen ? ' · needs Apple Pencil' : ''}</div>
        <div class="btns">
          <button class="primary" data-act="practice" ${ex.needsPen && !state.hasPen && !state.settings.unlockAll ? 'disabled' : ''}>Practise 12 reps</button>
          <button data-act="reset">Reset</button>
        </div></div>`;
    }).join('')}</div>

    <div class="section-h"><h2>Settings</h2></div>
    <div class="settings">
      <label>Drawing hand <select id="set-hand"><option value="right">Right</option><option value="left">Left</option></select></label>
      <label>Staircase target (share of reps you pass) <select id="set-target">
        ${[0.7, 0.75, 0.8, 0.85].map(v => `<option value="${v}">${Math.round(v * 100)}%</option>`).join('')}</select></label>
      <label>Auto-advance after feedback <input type="checkbox" id="set-auto"></label>
      <label>Apple Pencil detected <span class="muted">${state.hasPen ? 'yes' : 'not yet'}</span></label>
    </div>

    <div class="section-h"><h2>Testing</h2></div>
    <div class="settings">
      <div class="muted small">For trying things out on yourself. Turn these off to train normally; your staircases and history are kept either way.</div>
      <label>Open every lesson (ignores locks and the Pencil requirement) <input type="checkbox" id="dbg-unlock"></label>
      <label>Freeze levels (practice stays at the level you set; reps are scored but don't move the staircase) <input type="checkbox" id="dbg-freeze"></label>
    </div>

    <div class="section-h"><h2>Claude critique</h2></div>
    <div class="settings">
      <div class="muted small">A teacher's critique of your studio projects and free studies, with drills picked from your lessons. Uses your own Anthropic API key, billed to you per critique. Simplest: in the Console, open a workspace and create the key there; then no workspace ID is needed. The key is stored only in this browser, is never part of the export, and the drawing image goes to Anthropic with each request.</div>
      <label>Mode <select id="net-mode"><option value="on">Online: critiques are sent when you ask</option><option value="off">Offline: nothing leaves this device; critiques wait in a queue</option></select></label>
      <div class="small muted" id="net-state"></div>
      <label>API key <input type="password" id="ck-key" placeholder="${claudeSettings.ready ? 'saved on this device' : 'sk-ant-…'}" autocomplete="off" spellcheck="false"></label>
      <label>Workspace ID (only if Claude asks for one) <input type="text" id="ck-ws" placeholder="wrkspc_…" autocomplete="off" spellcheck="false"></label>
      <label>Model <select id="ck-model">${MODELS.map(m => `<option value="${m.id}">${esc(m.name)}</option>`).join('')}</select></label>
      <div class="btns" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
        <button id="ck-save">Save key</button><button id="ck-test" ${claudeSettings.ready ? '' : 'disabled'}>Test</button><button id="ck-forget" ${claudeSettings.ready ? '' : 'disabled'}>Forget key</button>
        <span class="small muted" id="ck-status">${claudeSettings.ready ? 'Key saved.' : 'No key yet.'}</span>
      </div>
      ${(() => { let r; try { r = JSON.parse(localStorage.getItem('freehands.lastReply') || 'null'); } catch { r = null; }
        return r ? `<details class="small muted" style="margin-top:8px"><summary>Last reply from Claude (${esc(new Date(r.at).toLocaleString())})</summary>
          <div>Model ${esc(r.model || '?')} · stopped: ${esc(r.stop || '?')} · parts: ${esc((r.blocks || []).join(', ') || 'none')} · ${r.text.length} characters</div>
          <pre style="white-space:pre-wrap;max-height:220px;overflow:auto">${esc(r.text.slice(0, 1500))}</pre></details>` : ''; })()}
    </div>

    <div class="section-h"><h2>Dropbox sync</h2></div>
    <div class="settings">
      <div class="muted small">Keeps a copy of your progress, drawings and your teacher’s notes in your Dropbox, in its own app folder (Apps › Freehands Ling). A nightly build reads your teacher’s requests from there and adds new drills, as trials. It syncs after sessions while the app is open.</div>
      ${dropbox.connected ? `<div class="small">Connected. ${dropbox.lastSync ? 'Last sync ' + esc(new Date(dropbox.lastSync).toLocaleString()) + '.' : 'Not synced yet.'}</div>
        <div class="btns" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
          <button id="dx-sync">Sync now</button><button id="dx-restore">Restore from Dropbox</button><button id="dx-off">Disconnect</button>
          <span class="small muted" id="dx-status"></span></div>`
      : `<label>Dropbox app key <input type="text" id="dx-key" value="${esc(dropbox.appKey)}" placeholder="from dropbox.com/developers/apps" autocomplete="off" spellcheck="false"></label>
        <div class="small muted">The app’s redirect URI must be exactly <code>${esc(dropbox.redirectUri())}</code></div>
        <div class="btns" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><button class="primary" id="dx-connect">Connect Dropbox</button><span class="small muted" id="dx-status"></span></div>`}
    </div>

    <div class="section-h"><h2>Data</h2></div>
    <div class="settings">
      <div class="muted small">Everything is stored in this browser. Export to back up or move to the iPad app later.</div>
      <div class="btns" style="display:flex;gap:8px;flex-wrap:wrap">
        <button id="d-export">Export JSON</button>
        <label style="display:inline-flex"><button id="d-import-btn">Import JSON</button><input type="file" id="d-import" accept="application/json" hidden></label>
        <button id="d-reset">Reset everything</button>
      </div>
    </div>`;

  el.querySelectorAll('.ex').forEach(card => {
    const id = card.dataset.ex;
    drawTrace(card.querySelector('canvas'), id);
    card.querySelector('[data-act=practice]').onclick = () => practise(id, 12);
    const rb = card.querySelector('[data-act=reset]');
    rb.onclick = () => {
      if (rb.dataset.armed) { delete state.exercises[id]; save(); renderWorkshop(); }
      else { rb.dataset.armed = 1; rb.textContent = 'Tap again to reset'; setTimeout(() => { delete rb.dataset.armed; rb.textContent = 'Reset'; }, 3000); }
    };
  });
  $('#set-hand').value = state.settings.hand;
  $('#set-target').value = String(state.settings.target);
  $('#set-auto').checked = state.settings.autoAdvance;
  $('#set-hand').onchange = e => { state.settings.hand = e.target.value; save(); };
  $('#set-target').onchange = e => {
    state.settings.target = +e.target.value;
    Object.keys(state.exercises).forEach(id => { P.getStair(state, id).target = state.settings.target; });
    save();
  };
  $('#set-auto').onchange = e => { state.settings.autoAdvance = e.target.checked; save(); };
  $('#dbg-unlock').checked = !!state.settings.unlockAll;
  $('#dbg-freeze').checked = !!state.settings.freezeLevel;
  $('#dbg-unlock').onchange = e => { state.settings.unlockAll = e.target.checked; save(); renderWorkshop(); };
  $('#dbg-freeze').onchange = e => { state.settings.freezeLevel = e.target.checked; save(); };
  el.querySelectorAll('[data-lvl]').forEach(inp => {
    const id = inp.closest('.ex').dataset.ex;
    inp.oninput = () => { inp.nextElementSibling.textContent = (+inp.value).toFixed(1); };
    inp.onchange = () => {
      const st = P.getStair(state, id);
      st.level = +inp.value; st.lastDir = 0;
      state.exercises[id].levelSet = true; // used as is at the next practice, no warm-start
      save();
    };
  });
  $('#net-mode').value = state.settings.online === false ? 'off' : 'on';
  const nq = queued().length;
  $('#net-state').textContent = `${navigator.onLine ? 'This device is online.' : 'This device has no connection.'} The app itself works either way.${nq ? ` ${nq} critique${nq > 1 ? 's' : ''} queued.` : ''}`;
  $('#net-mode').onchange = e => { state.settings.online = e.target.value === 'on'; save(); renderNet(); drainQueue(); renderWorkshop(); fillRefs(); };
  $('#ck-ws').value = claudeSettings.workspace;
  $('#ck-ws').onchange = e => { claudeSettings.workspace = e.target.value; $('#ck-status').textContent = e.target.value.trim() ? 'Workspace saved. Tap Test.' : 'Workspace cleared.'; };
  $('#ck-model').value = claudeSettings.model;
  $('#ck-model').onchange = e => { claudeSettings.model = e.target.value; };
  $('#ck-save').onclick = () => {
    const v = $('#ck-key').value.trim();
    if (!v) { $('#ck-status').textContent = 'Paste a key first.'; return; }
    claudeSettings.key = v; $('#ck-key').value = ''; renderWorkshop(); drainQueue();
  };
  $('#ck-forget').onclick = () => { claudeSettings.key = ''; renderWorkshop(); };
  const dxs = t => { const e = $('#dx-status'); if (e) e.textContent = t; };
  const dxc = $('#dx-connect');
  if (dxc) dxc.onclick = async () => { dropbox.appKey = $('#dx-key').value; try { await dbxConnect(); } catch (e) { dxs(e.message); } };
  const dxy = $('#dx-sync');
  if (dxy) dxy.onclick = async () => { dxs('Syncing…'); const ok = await syncNow(true); dxs(ok ? 'Synced.' : syncError || 'Not synced.'); };
  const dxr = $('#dx-restore');
  if (dxr) dxr.onclick = async () => {
    if (!dxr.dataset.armed) { dxr.dataset.armed = 1; dxr.textContent = 'Tap again: replaces this device’s progress'; return; }
    dxs('Fetching…');
    try {
      const t = await download('/freehands-state.json');
      if (!t) return dxs('No backup in Dropbox yet.');
      state = P.deserialize(t); localStorage.setItem(KEY, P.serialize(state)); dxs('Restored.'); show('today');
    } catch (e) { dxs(e.message); }
  };
  const dxo = $('#dx-off');
  if (dxo) dxo.onclick = async () => { await dbxDisconnect(); renderWorkshop(); };
  $('#ck-test').onclick = async () => {
    if (!isOnline()) { $('#ck-status').textContent = 'Needs a connection and online mode.'; return; }
    $('#ck-status').textContent = 'Testing…';
    try { await testKey(); $('#ck-status').textContent = 'Works.'; } catch (e) { $('#ck-status').textContent = e.message; }
  };
  $('#d-export').onclick = () => {
    const blob = new Blob([P.serialize(state)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `freehands-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  $('#d-import-btn').onclick = () => $('#d-import').click();
  $('#d-import').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try { state = P.deserialize(await f.text()); save(); renderWorkshop(); }
    catch { $('#d-import-btn').textContent = 'That file did not load'; }
  };
  const dr = $('#d-reset');
  dr.onclick = () => {
    if (dr.dataset.armed) { state = P.freshState(); save(); renderWorkshop(); }
    else { dr.dataset.armed = 1; dr.textContent = 'Tap again: erases all progress'; setTimeout(() => { delete dr.dataset.armed; dr.textContent = 'Reset everything'; }, 3000); }
  };
}

function drawTrace(cv, id) {
  const dpr = window.devicePixelRatio || 1;
  const w = cv.clientWidth, h = cv.clientHeight;
  cv.width = w * dpr; cv.height = h * dpr;
  const g = cv.getContext('2d'); g.scale(dpr, dpr);
  const ex = EXERCISES[id];
  const tr = (state.exercises[id]?.stair?.trials || []).slice(-160);
  const maxL = 12, pad = { l: 26, r: 8, t: 8, b: 16 };
  const X = i => pad.l + (tr.length > 1 ? i / (tr.length - 1) : 0.5) * (w - pad.l - pad.r);
  const Y = L => pad.t + (1 - L / maxL) * (h - pad.t - pad.b);
  g.font = '11px system-ui'; g.fillStyle = '#8d877a'; g.strokeStyle = '#e2dacb';
  for (const L of [0, 4, 8, 12]) {
    g.beginPath(); g.moveTo(pad.l, Y(L)); g.lineTo(w - pad.r, Y(L)); g.stroke();
    g.fillText(String(L), 4, Y(L) + 4);
  }
  g.setLineDash([4, 4]); g.strokeStyle = '#b5532d';
  g.beginPath(); g.moveTo(pad.l, Y(ex.masteryLevel)); g.lineTo(w - pad.r, Y(ex.masteryLevel)); g.stroke();
  g.setLineDash([]);
  g.fillStyle = '#b5532d'; g.fillText('pass', w - pad.r - 26, Y(ex.masteryLevel) - 4);
  if (!tr.length) { g.fillStyle = '#8d877a'; g.fillText('Staircase trace appears after your first reps', pad.l + 8, h / 2); return; }
  g.strokeStyle = '#23211d'; g.lineWidth = 1.2; g.beginPath();
  tr.forEach((t, i) => i ? g.lineTo(X(i), Y(t.level)) : g.moveTo(X(i), Y(t.level))); g.stroke();
  tr.forEach((t, i) => {
    g.beginPath(); g.arc(X(i), Y(t.level), 2.6, 0, 2 * Math.PI);
    if (t.pass) { g.fillStyle = '#23211d'; g.fill(); } else { g.fillStyle = '#fff'; g.fill(); g.strokeStyle = '#b23a2e'; g.stroke(); }
  });
  g.fillStyle = '#8d877a'; g.fillText(`last ${tr.length} reps`, pad.l + 2, h - 3);
}

// ---------------------------------------------------------------- Session runner
// ---------------------------------------------------------------- Dropbox sync
// Runs a few seconds after the last save, never during a session, only when online.
let syncTimer = 0, syncing = false, syncError = '', lastPull = 0;
function queueSync() {
  if (!dropbox.connected) return;
  clearTimeout(syncTimer); syncTimer = setTimeout(() => syncNow(), 8000);
}
async function syncNow(force = false) {
  if (!dropbox.connected || !isOnline() || syncing) return false;
  if (!force && !sessEl.hidden) { syncTimer = setTimeout(() => syncNow(), 20000); return false; }
  syncing = true;
  try {
    // Never replace a backup that holds more practice than this device does: that would be
    // another device's progress (or an empty browser overwriting a real one).
    const remote = await download('/freehands-state.json').catch(() => null);
    if (remote) {
      let theirs = 0; try { theirs = P.practiceCount(P.deserialize(remote)); } catch { /* unreadable: overwrite */ }
      if (theirs > P.practiceCount(state)) {
        syncError = 'Dropbox has more practice than this device. Use “Restore from Dropbox” to bring it here; nothing was uploaded.';
        await pullBuilds(true); return false;
      }
    }
    await upload('/freehands-state.json', P.serialize(state));
    await upload('/teacher.json', JSON.stringify(T.teacherExport(state), null, 1));
    // Subject photos live in this device's database; copy new ones up as JPEGs.
    let sent = []; try { sent = JSON.parse(localStorage.getItem('freehands.dbxPhotos') || '[]'); } catch { /* none yet */ }
    const want = [...state.sketches, ...state.projects].map(x => x.subject).filter(id => id && !sent.includes(id));
    for (const id of want) {
      const u = await getPhoto(id);
      if (u) { await upload(`/photos/${id}.jpg`, dataUrlToBlob(u)); sent.push(id); localStorage.setItem('freehands.dbxPhotos', JSON.stringify(sent)); }
    }
    await pullBuilds(true);
    syncError = ''; return true;
  } catch (e) { syncError = e.message; console.warn('sync', e); return false; }
  finally { syncing = false; }
}
// The nightly build leaves notes in builds.json: show what is new, and tell the teacher.
async function pullBuilds(force = false) {
  if (!dropbox.connected || !isOnline() || (!force && Date.now() - lastPull < 10 * 60e3)) return;
  lastPull = Date.now();
  const text = await download('/builds.json').catch(() => null);
  if (!text) return;
  let runs; try { runs = JSON.parse(text).runs || []; } catch { return; }
  const t = T.teacherOf(state), seen = new Set((t.builds || []).map(b => b.date + '|' + (b.built || []).map(x => x.lesson).join()));
  const fresh = runs.filter(r => !seen.has(r.date + '|' + (r.built || []).map(x => x.lesson).join()));
  t.builds = runs.slice(-20);
  localStorage.setItem(KEY, P.serialize(state));
  const built = fresh.flatMap(r => r.built || []);
  const known = new Set(CURRICULUM.tracks.flatMap(x => x.lessons.map(l => l.id)));
  if (built.length) {
    const here = built.filter(b => known.has(b.lesson));
    toast.build = Date.now();
    toast(`New trial drill${built.length > 1 ? 's' : ''}: ${built.map(b => esc(b.name)).join(', ')}.` + (here.length < built.length ? ' Close and reopen the app to load it.' : ' <button id="toast-go">See it on the Path</button>'), 10000);
    const g = $('#toast-go'); if (g) g.onclick = () => { $('#toast').hidden = true; show('curriculum'); };
  }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) pullBuilds().catch(() => {}); });
window.addEventListener('online', () => queueSync());
finishConnect().then(ok => {
  if (!ok && localStorage.getItem('sensei.dbxJustConnected')) { localStorage.removeItem('sensei.dbxJustConnected'); ok = true; }
  if (ok) { toast('Dropbox connected. Syncing…'); syncNow(true).then(r => { if (!r) toast(`Sync failed: ${esc(syncError)}`); else if (!(Date.now() - (toast.build || 0) < 3000)) toast('Synced to Dropbox.'); }); if (view === 'workshop') show('workshop'); }
  else if (dropbox.connected) pullBuilds(true).catch(() => {});
}).catch(e => toast(`Dropbox: ${esc(e.message)}`, 9000));

const sessEl = $('#session');
const S = { cancel: false, onStroke: null, onDone: null, onSkip: null, onTap: null, onDemo: null, timer: 0, t0: 0, limit: 0, countdown: false };
let cardPlayer = null;
const pad = new Pad($('#pad'), {
  penSeen: state.hasPen,
  onPen: () => { state.hasPen = true; save(); },
  onStrokeStart: () => { if (!S.t0) S.t0 = performance.now(); },
  onStrokeEnd: s => S.onStroke?.(s),
  onTapWhileDisabled: () => S.onTap?.(),
});
$('#t-undo').onclick = () => pad.undo();
$('#t-clear').onclick = () => pad.clear();
$('#t-done').onclick = () => S.onDone?.();
$('#t-skip').onclick = () => S.onSkip?.();
$('#t-demo').onclick = () => S.onDemo?.();
$('#s-exit').onclick = () => { S.cancel = true; [S.onDone, S.onSkip, S.onTap, S.onDemo, S.onCancel].forEach(f => f?.('cancel')); };
$('#s-fb').addEventListener('click', () => S.onTap?.());

function tools({ undo = false, clear = false, done = false, skip = true, demo = false, doneLabel = 'Done' }) {
  $('#t-undo').hidden = !undo; $('#t-clear').hidden = !clear; $('#t-demo').hidden = !demo;
  $('#t-done').hidden = !done; $('#t-skip').hidden = !skip;
  $('#t-done').textContent = doneLabel;
}
function startTimer(limit, countdown = false) {
  S.t0 = countdown ? performance.now() : 0; S.limit = limit; S.countdown = countdown;
  clearInterval(S.timer);
  const el = $('#s-timer');
  S.timer = setInterval(() => {
    if (!S.t0) { el.textContent = limit ? `${limit.toFixed(limit < 10 ? 1 : 0)}s` : ''; el.classList.remove('late'); return; }
    const t = (performance.now() - S.t0) / 1000;
    if (countdown) {
      const left = Math.max(0, limit - t);
      el.textContent = `${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}`;
      el.classList.toggle('late', left === 0);
    } else {
      el.textContent = `${t.toFixed(1)} / ${limit.toFixed(limit < 10 ? 1 : 0)}s`;
      el.classList.toggle('late', t > limit);
    }
  }, 100);
}
function stopTimer() { clearInterval(S.timer); $('#s-timer').textContent = ''; }

function card(html) {
  const c = $('#s-card'); c.innerHTML = `<div class="inner">${html}</div>`; c.hidden = false; return c;
}
function hideCard() { $('#s-card').hidden = true; if (cardPlayer) { cardPlayer.stop(); cardPlayer = null; } }
// A card that shows the animated demo with its caption, and one button.
async function demoCard({ kicker = '', title, make, text = '', note = '', btn = 'Begin', why = null }) {
  if (cardPlayer) { cardPlayer.stop(); cardPlayer = null; }
  const c = card(`${kicker ? `<div class="muted small">${esc(kicker)}</div>` : ''}<h2>${esc(title)}</h2>
    ${make ? `<canvas class="demo"></canvas><div class="demo-cap" id="demo-cap">&nbsp;</div>` : `<p class="prompt">${esc(text)}</p>`}
    ${make && text ? `<p class="small muted">${esc(text)}</p>` : ''}
    ${note ? `<p class="small muted">${esc(note)}</p>` : ''}
    ${whyHTML(why)}
    <button class="primary" id="go">${esc(btn)}</button>`);
  c.firstElementChild.classList.toggle('wide', !!make);
  if (make) cardPlayer = new DemoPlayer(c.querySelector('canvas.demo'), make, { onCaption: t => { const el = $('#demo-cap'); if (el) el.textContent = t; } });
  const r = await waitFor(fin => { $('#go').onclick = () => fin('go'); });
  hideCard();
  return r;
}
function setProgress(f) { $('#s-prog').firstElementChild.style.width = Math.round(100 * Math.max(0, Math.min(1, f))) + '%'; }
function setBrief(title, hint, meta = '') { $('#s-title').textContent = title; $('#s-hint').textContent = hint; $('#s-meta').textContent = meta; }
function setSteps(steps, cur) {
  $('#s-steps').innerHTML = steps.map((s, i) =>
    `<li class="${i < cur ? 'done' : i === cur ? 'cur' : ''}"><span>${i + 1}. ${esc(s.kind === 'sketch' ? 'Free study' : s.title.split(':')[0])}</span></li>`).join('');
}

// One waiter at a time. A finish from a stale waiter (e.g. an old auto-advance timer)
// must not clear the handlers of the current one.
let waitToken = 0;
function waitFor(setup) {
  const token = ++waitToken;
  return new Promise(res => {
    let done = false;
    const finish = v => {
      if (done) return;
      done = true;
      if (token === waitToken) S.onStroke = S.onDone = S.onSkip = S.onTap = S.onDemo = S.onCancel = null;
      res(v);
    };
    S.onCancel = () => finish('cancel');
    setup(finish);
    if (S.cancel) finish('cancel');
  });
}

// Minutes practised per day, for the time line on the Sensei home page.
function addPractice(ms) {
  const k = today(); state.days = state.days || {};
  state.days[k] = (state.days[k] || 0) + Math.round(Math.min(ms, 3 * 3600e3) / 1000);
}

async function runSession(steps, { kind, planId = null }) {
  const tStart = Date.now();
  S.cancel = false;
  const sid = 's' + Date.now();
  const used = new Set(), warmed = new Set();
  const before = new Set(CURRICULUM.tracks.flatMap(t => t.lessons.filter(l => l.status === 'live' && P.isMastered(state, l)).map(l => l.id)));
  sessEl.hidden = false;
  document.body.style.overflow = 'hidden';
  pad.resize(); pad.clear(); pad.setGuides([]);
  let completed = true;

  for (let i = 0; i < steps.length; i++) {
    const step = steps[i];
    setSteps(steps, i);
    tools({ skip: false });
    setBrief(step.title, '', `Step ${i + 1} of ${steps.length}`);
    pad.clear(); pad.setGuides([]); pad.enabled = false;
    const ex = step.exercise && EXERCISES[step.exercise];
    setProgress(0);
    const go = await demoCard({
      kicker: `Step ${i + 1} of ${steps.length}`, title: step.title, make: demoForStep(step),
      text: step.kind === 'sketch' ? step.prompt.text : '',
      note: (step.kind === 'sketch' ? `${step.prompt.minutes} minutes. No hard stop.` : `${step.reps} ${ex?.multiStroke ? 'sets' : 'reps'} · ${step.why}`)
        + (step.focus ? ` Focus: ${step.focus}` : step.teacher && step.kind === 'sketch' && step.why ? ` ${step.why}` : ''),
      why: whyFor(step),
    });
    if (go === 'cancel') { completed = false; break; }
    const r = step.kind === 'sketch' ? await runSketch(step, sid) : await runDrills(step, sid, used, warmed);
    if (r === 'cancel') { completed = false; break; }
  }

  stopTimer();
  for (const id of used) P.recordSessionThreshold(state, id, sid);
  addPractice(Date.now() - tStart);
  const drewStudy = state.sketches.some(x => x.sid === sid);
  if (kind === 'session') state.sessions.push({ sid, date: new Date().toISOString().slice(0, 10), done: completed, exercises: [...used], ...(planId ? { planId } : {}) });
  const tp = T.teacherOf(state).plan;
  if (planId && tp && tp.id === planId && (completed || used.size > 1 || drewStudy)) tp.used = true;
  save();
  const replan = kind === 'session' && teacherOn() && (completed || used.size > 1 || drewStudy);
  const nowMastered = CURRICULUM.tracks.flatMap(t => t.lessons.filter(l => l.status === 'live' && P.isMastered(state, l)));
  const newly = nowMastered.filter(l => !before.has(l.id));

  setSteps(steps, steps.length);
  tools({ skip: false });
  pad.brush = null;
  pad.clear(); pad.setGuides([]);
  pad.enabled = false;
  setBrief(completed ? 'Session complete' : 'Session ended', '', '');
  const rows = [...used].map(id => {
    const ex = EXERCISES[id], st = P.getStair(state, id);
    const log = state.exercises[id].log;
    const today = st.sessionThreshold(sid), prev = log.length > 1 ? log[log.length - 2].threshold : null;
    const tr = st.trials.filter(t => t.session === sid);
    const pc = tr.length ? Math.round(100 * tr.filter(t => t.pass).length / tr.length) : 0;
    const delta = prev == null ? '' : ` (${today - prev >= 0 ? '+' : ''}${(today - prev).toFixed(1)})`;
    return `<div class="r"><div><b>${esc(ex.name)}</b><div class="small muted">${tr.length} reps, ${pc}% passed</div></div>
      <div>level ${today == null ? '–' : today.toFixed(1)}${delta}<span class="muted"> / ${ex.masteryLevel}</span></div></div>`;
  }).join('');
  card(`<h2>${completed ? 'Done for today' : 'Saved what you did'}</h2>
    ${newly.length ? `<div class="big">Passed: ${newly.map(l => esc(l.name)).join(', ')}</div><p>The next lesson is unlocked.</p>` : ''}
    <div class="sum">${rows || '<div class="muted">No scored reps this time.</div>'}</div>
    <button class="primary" id="close">Close</button>`);
  S.cancel = false;
  await waitFor(fin => { $('#close').onclick = () => fin('close'); S.onCancel = () => fin('close'); });
  hideCard();
  sessEl.hidden = true;
  document.body.style.overflow = '';
  show(view);
  if (replan) runTeacher();
}

async function runDrills(step, sid, used, warmed) {
  let missStreak = 0;
  for (let k = 0; k < step.reps; k++) {
    setProgress(k / step.reps);
    if (S.cancel) return 'cancel';
    const id = step.exercise || step.exercises[Math.floor(Math.random() * step.exercises.length)];
    const ex = EXERCISES[id];
    const st = P.getStair(state, id);
    // Debug: a level you set by hand is used as is (no warm-start), and a frozen level never moves.
    const frozen = !!state.settings.freezeLevel, rec = state.exercises[id];
    if (step.adaptive && !warmed.has(id)) { if (rec?.levelSet) delete rec.levelSet; else if (st.trials.length && !frozen) st.warmStart(1.5); warmed.add(id); }
    const level = step.adaptive || frozen ? st.level : Math.max(0, st.threshold() - 1.5);
    const spec = ex.generate(level, pad.W, pad.H, { hand: state.settings.hand });
    window.__freehandsSpec = spec; // for automated tests

    pad.brush = ex.brush ? spec.brush : null;
    pad.clear(); pad.setGuides(spec.guides); pad.enabled = true;
    $('#s-fb').hidden = true;
    setBrief(ex.name, step.focus ? `${spec.hint} · ${step.focus}` : spec.hint, `${k + 1} / ${step.reps} · level ${level.toFixed(1)}`);
    tools({ undo: ex.multiStroke, clear: ex.multiStroke, done: ex.multiStroke, skip: true, demo: !!DEMOS[id] });
    startTimer(spec.maxDur ?? spec.timeLimit);

    const res = await waitFor(fin => {
      S.onStroke = s => {
        if (ex.multiStroke) return;
        if (pathLength(s) < 8) { pad.undo(); return; } // a tap, not a stroke
        fin('stroke');
      };
      S.onDone = () => { if (pad.strokes.length) fin('done'); };
      S.onSkip = () => fin('skip');
      S.onDemo = () => fin('demo');
    });
    stopTimer();
    if (res === 'cancel') return 'cancel';
    if (res === 'skip') continue;
    if (res === 'demo') { // watch again, then get a fresh rep (not counted)
      pad.clear(); pad.setGuides([]); pad.enabled = false; tools({ skip: false });
      if (await demoCard({ title: ex.name, make: DEMOS[id], btn: 'Got it', why: WHY[lessonOfEx(id)?.id] }) === 'cancel') return 'cancel';
      k--; continue;
    }

    const result = ex.score(pad.strokes, spec);
    if (step.adaptive && !frozen) {
      st.update(result.pass, { session: sid, err: +(+result.err).toFixed(4), kind: step.kind });
      used.add(id);
    }
    save();
    pad.enabled = false;
    pad.setFeedback({ overlay: result.overlay, pointDev: ex.multiStroke ? null : result.pointDev });
    const fb = $('#s-fb');
    const next = frozen ? 'level frozen' : step.adaptive ? (result.pass ? 'harder next' : 'easier next') : 'warm-up';
    fb.innerHTML = `<div class="verdict ${result.pass ? 'pass' : 'miss'}">${result.pass ? '✓ Pass' : '✗ Miss'} <span class="muted small">· ${next}</span></div>
      <div class="chips">${result.metrics.map(m => `<span class="chip ${m.info ? 'info' : m.ok ? '' : 'no'}">${esc(m.label)}: ${esc(m.value)}</span>`).join('')}</div>
      <div class="tap">Tap to continue</div>`;
    fb.hidden = false;
    const r2 = await waitFor(fin => {
      S.onTap = () => fin('tap');
      if (state.settings.autoAdvance) setTimeout(() => fin('auto'), result.pass ? 1700 : 3000);
    });
    fb.hidden = true;
    if (r2 === 'cancel') return 'cancel';
    // Two misses in a row: show the movement again before the next rep.
    missStreak = result.pass ? 0 : missStreak + 1;
    if (missStreak >= 2 && DEMOS[id] && k < step.reps - 1) {
      missStreak = 0;
      pad.clear(); pad.setGuides([]); tools({ skip: false });
      if (await demoCard({ kicker: 'Watch once more', title: ex.name, make: DEMOS[id], btn: 'Try again' }) === 'cancel') return 'cancel';
    }
  }
  setProgress(1);
  return 'ok';
}

// "Snap the subject": an optional photo before drawing from life. It stays hidden while you
// draw; afterwards you can compare, and the critique and the teacher see both.
// Returns {id, url}, null (skipped) or 'cancel'.
async function snapCard({ asked = false, kicker = '' } = {}) {
  card(`${kicker ? `<div class="muted small">${esc(kicker)}</div>` : ''}<h2>Drawing from life?</h2>
    <p>Take a photo of what you are about to draw. It stays hidden while you draw. Afterwards you can compare, and your critique and teacher see both.</p>
    ${asked ? '<p class="tfocus">Your teacher asked for a photo of the subject for this one.</p>' : ''}
    <input type="file" accept="image/*" id="snap-in" hidden>
    <div id="snap-prev"></div>
    <div class="btns snap-btns"><button class="primary" id="snap-go">Snap the subject</button><button id="snap-skip">Skip: not from life</button></div>`);
  let shot = null;
  const r = await waitFor(fin => {
    $('#snap-go').onclick = () => shot ? fin('use') : $('#snap-in').click();
    $('#snap-skip').onclick = () => fin('skip');
    $('#snap-in').onchange = async e => {
      const f = e.target.files?.[0]; if (!f) return;
      try {
        shot = await shrink(f);
        $('#snap-prev').innerHTML = `<img class="snap" src="${shot}" alt="The subject"><div class="small"><button class="linkish" id="snap-again">Take it again</button></div>`;
        $('#snap-again').onclick = () => $('#snap-in').click();
        $('#snap-go').textContent = 'Use this photo and start';
      } catch (err) { $('#snap-prev').innerHTML = `<p class="small" style="color:var(--bad)">${esc(err.message)}</p>`; }
    };
  });
  hideCard();
  if (r === 'cancel') return 'cancel';
  if (r !== 'use' || !shot) return null;
  const id = 'ph' + Date.now().toString(36);
  try { await putPhoto(id, shot); } catch { toast('The photo could not be saved on this device.'); return null; }
  return { id, url: shot };
}
const comparePair = (drawing, photo, label = 'Your drawing') => `<div class="pair"><figure><img src="${drawing}" alt=""><figcaption>${esc(label)}</figcaption></figure><figure><img src="${photo}" alt=""><figcaption>The subject</figcaption></figure></div>`;

async function runSketch(step, sid) {
  const p = step.prompt;
  pad.brush = null;
  pad.clear(); pad.setGuides([]); pad.enabled = false;
  let photo = null;
  if (p.fromLife || !/memory|imagine|invent/i.test(p.text)) {
    photo = await snapCard({ asked: !!p.fromLife, kicker: 'Free study' });
    if (photo === 'cancel') return 'cancel';
  }
  pad.enabled = true;
  setBrief('Free study', p.text, '');
  const make = p.demo ? promptDemo(p.demo) : null;
  let r, timing = false;
  for (;;) {
    tools({ undo: true, clear: true, done: true, skip: true, demo: !!make, doneLabel: 'Finish' });
    pad.enabled = true;
    if (!timing) { startTimer(p.minutes * 60, true); timing = true; }
    r = await waitFor(fin => { S.onDone = () => fin('done'); S.onSkip = () => fin('skip'); S.onDemo = () => fin('demo'); });
    if (r !== 'demo') break;
    pad.enabled = false; // your drawing stays; the demo plays over it
    if (await demoCard({ title: 'Free study', make, btn: 'Back to my drawing' }) === 'cancel') { r = 'cancel'; break; }
  }
  stopTimer();
  if (r === 'cancel') return 'cancel';
  if (r === 'skip' || !pad.strokes.length) return 'ok';
  pad.enabled = false;
  const thumb = pad.thumbnail();
  tools({ skip: false });
  let rating = 0;
  card(`<h2>How did that go?</h2>${photo ? comparePair(thumb, photo.url) + '<p class="small muted">Compare the big shapes first: proportions, angles, where things sit.</p>' : ''}<p>Rate it against what you were aiming for, not against other people.</p>
    <div class="rate">${[1, 2, 3, 4, 5].map(n => `<button data-n="${n}">${n}</button>`).join('')}</div>
    <textarea id="note" placeholder="What would you do differently next time? (optional)"></textarea>
    <button class="primary" id="savesk">Save to sketchbook</button>`);
  if (photo) $('#s-card').firstElementChild.classList.add('wide');
  document.querySelectorAll('.rate button').forEach(b => b.onclick = () => {
    rating = +b.dataset.n;
    document.querySelectorAll('.rate button').forEach(x => x.classList.toggle('on', +x.dataset.n <= rating));
  });
  const r2 = await waitFor(fin => { $('#savesk').onclick = () => fin('save'); });
  const note = $('#note')?.value?.trim() || '';
  hideCard();
  state.sketches.push({ sid, date: new Date().toISOString().slice(0, 10), prompt: p.text, track: p.track, rating, note, thumb, ...(photo ? { subject: photo.id } : {}) });
  if (state.sketches.length > 120) state.sketches.splice(0, state.sketches.length - 120);
  save();
  return r2 === 'cancel' ? 'cancel' : 'ok';
}


// ---------------------------------------------------------------- Studio project runner
const rectPts = r => [{ x: r.x, y: r.y }, { x: r.x + r.w, y: r.y }, { x: r.x + r.w, y: r.y + r.h }, { x: r.x, y: r.y + r.h }];
function thumbFrames(W, H, n) {
  const gap = Math.min(W, H) * 0.05, aspect = 1.3;
  const w = Math.min((W - (n + 1) * gap) / n, (H - 2 * gap) * aspect), h = w / aspect;
  const x0 = (W - n * w - (n - 1) * gap) / 2, y = (H - h) / 2;
  return Array.from({ length: n }, (_, i) => ({ x: x0 + i * (w + gap), y, w, h }));
}
function closeStudio() {
  stopTimer(); hideCard();
  pad.clear(); pad.setGuides([]); pad.brush = null; pad.enabled = true;
  sessEl.hidden = true; document.body.style.overflow = '';
  show(view);
}
async function runProject(proj) {
  const tStart = Date.now();
  S.cancel = false;
  sessEl.hidden = false; document.body.style.overflow = 'hidden';
  pad.resize(); pad.clear(); pad.setGuides([]); pad.brush = null; pad.enabled = false;
  const phases = [{ kind: 'p', title: 'Envision' }, { kind: 'p', title: 'Make' }, { kind: 'p', title: 'Reflect' }];
  setSteps(phases, 0); tools({ skip: false }); setBrief(proj.title, '', 'Studio project'); setProgress(0);
  const make = proj.demo ? promptDemo(proj.demo) : null;
  const before = P.projectHistory(state, proj.id), lastNext = P.lastNextStep(state);
  let r = await demoCard({
    kicker: before.length ? 'Studio project · then and now' : 'Studio project', title: proj.title, make, text: proj.brief,
    note: `${proj.thumbs.n} thumbnails in ${proj.thumbs.minutes} minutes, then ${proj.draw.minutes} minutes on one.` + (lastNext ? ` Last time you said you would try: “${lastNext.next}”` : ''),
    btn: 'Next', why: WHY_STUDIO });
  if (r === 'cancel') return closeStudio();
  const photo = await snapCard({ kicker: 'Studio project' });
  if (photo === 'cancel') return closeStudio();

  // 1. Envision: small thumbnails, side by side
  const frames = thumbFrames(pad.W, pad.H, proj.thumbs.n);
  const frameGuides = frames.map(f => ({ type: 'polygon', pts: rectPts(f), style: 'guide' }));
  pad.clear(); pad.setGuides(frameGuides); pad.enabled = true;
  setBrief('Thumbnails', proj.thumbs.text, 'Envision');
  tools({ undo: true, clear: true, done: true, skip: false });
  startTimer(proj.thumbs.minutes * 60, true);
  r = await waitFor(fin => { S.onDone = () => { if (pad.strokes.length) fin('done'); }; });
  stopTimer();
  if (r === 'cancel') return closeStudio();
  const thumbStrokes = pad.strokes.slice();
  const thumbsImg = pad.thumbnail(720, frames.map(f => ({ type: 'polygon', pts: rectPts(f), style: 'frame' })));

  // 2. Choose one
  pad.enabled = false; tools({ skip: false });
  setBrief('Pick one', 'Tap the thumbnail you want to develop.', 'Envision');
  let idx = -1, unhook = null;
  r = await waitFor(fin => {
    const h = e => {
      const rc = pad.c.getBoundingClientRect(), x = e.clientX - rc.left, y = e.clientY - rc.top;
      const i = frames.findIndex(f => x > f.x && x < f.x + f.w && y > f.y && y < f.y + f.h);
      if (i >= 0) { idx = i; fin('pick'); }
    };
    pad.c.addEventListener('pointerdown', h); unhook = () => pad.c.removeEventListener('pointerdown', h);
  });
  unhook?.();
  if (r === 'cancel') return closeStudio();

  // 3. Make: the chosen thumbnail stays in the corner as your plan
  setSteps(phases, 1); setProgress(0.4);
  const f = frames[idx];
  const bw = Math.min(200, pad.W * 0.2), sc = bw / f.w, box = { x: 12, y: 12, w: bw, h: f.h * sc };
  const inF = thumbStrokes.filter(st => st.some(p => p.x > f.x && p.x < f.x + f.w && p.y > f.y && p.y < f.y + f.h));
  const plan = [{ type: 'polygon', pts: rectPts(box), style: 'frame' },
    ...inF.map(st => ({ type: 'polyline', pts: st.map(p => ({ x: box.x + (p.x - f.x) * sc, y: box.y + (p.y - f.y) * sc })), style: 'thumb' }))];
  pad.clear(); pad.setGuides(plan); pad.enabled = true;
  setBrief('Develop it', proj.draw.text, 'Make');
  let timing = false;
  for (;;) {
    tools({ undo: true, clear: true, done: true, skip: false, demo: !!make, doneLabel: 'Finish' });
    pad.enabled = true;
    if (!timing) { startTimer(proj.draw.minutes * 60, true); timing = true; }
    r = await waitFor(fin => { S.onDone = () => { if (pad.strokes.length) fin('done'); }; S.onDemo = () => fin('demo'); });
    if (r !== 'demo') break;
    pad.enabled = false;
    if (await demoCard({ title: proj.title, make, btn: 'Back to my drawing' }) === 'cancel') { r = 'cancel'; break; }
  }
  stopTimer();
  if (r === 'cancel') return closeStudio();
  const finalImg = pad.thumbnail(720);

  // 4. Reflect
  setSteps(phases, 2); setProgress(0.8);
  pad.enabled = false; tools({ skip: false });
  setBrief('Reflect', 'A few honest answers. They come back next time.', 'Reflect');
  const qs = proj.habits.filter(h => QUESTIONS[h]);
  let rating = 0;
  card(`<div class="muted small">Reflect</div><h2>${esc(proj.title)}</h2>
    ${photo ? comparePair(finalImg, photo.url) : `<img class="final" src="${finalImg}" alt="">`}
    <div class="refl">${qs.map(h => `<label><span>${esc(HABITS[h])}</span>${esc(QUESTIONS[h])}<textarea data-h="${h}"></textarea></label>`).join('')}
      <label><span>Overall</span>Rate it against what you were aiming for, not against anyone else.<div class="rate">${[1, 2, 3, 4, 5].map(n => `<button data-n="${n}">${n}</button>`).join('')}</div></label>
      <label><span>Reflect</span>Next time I will…<textarea id="next"></textarea></label></div>
    <button class="primary" id="savep">Save to studio</button>`);
  $('#s-card').firstElementChild.classList.add('wide');
  document.querySelectorAll('.refl .rate button').forEach(b => b.onclick = () => {
    rating = +b.dataset.n;
    document.querySelectorAll('.refl .rate button').forEach(x => x.classList.toggle('on', +x.dataset.n <= rating));
  });
  r = await waitFor(fin => { $('#savep').onclick = () => fin('save'); });
  if (r === 'cancel') return closeStudio();
  const answers = {};
  document.querySelectorAll('.refl textarea[data-h]').forEach(t => { answers[t.dataset.h] = t.value.trim(); });
  const entry = { id: proj.id, date: new Date().toISOString().slice(0, 10), thumbs: thumbsImg, final: finalImg, rating, answers, next: $('#next').value.trim(), ...(photo ? { subject: photo.id } : {}) };
  hideCard();
  state.projects.push(entry);
  addPractice(Date.now() - tStart);
  if (state.projects.length > 60) state.projects.splice(0, state.projects.length - 60);
  save();

  // 5. Then and now
  setProgress(1);
  const prev = before[0];
  card(`<h2>${prev ? 'Then and now' : 'In your studio'}</h2>
    <div class="pair">${prev ? `<figure><img src="${prev.final}" alt=""><figcaption>Then · ${esc(prev.date)}</figcaption></figure>` : ''}
      <figure><img src="${finalImg}" alt=""><figcaption>${prev ? 'Now' : 'Today'} · ${esc(entry.date)}</figcaption></figure></div>
    ${prev && prev.next ? `<p class="small">Last time you said you would: “${esc(prev.next)}”. Did you?</p>` : `<p class="small muted">It comes back in ${proj.repeatDays / 7} weeks, so you can see the two side by side.</p>`}
    <div id="crit-here">${claudeSettings.ready ? `<button id="crit-go">${isOnline() ? 'Ask for a critique' : 'Queue a critique for later'}</button>` : '<p class="small muted">Add your Claude API key in Workshop to get a teacher’s critique of each project.</p>'}</div>
    <button class="primary" id="close">Close</button>`);
  $('#s-card').firstElementChild.classList.add('wide');
  let drill = null;
  const go = $('#crit-go');
  if (go) go.onclick = async () => {
    const c = await askCritique(entry, $('#crit-here'));
    if (c) { entry.critique = c; save(); $('#crit-here').querySelectorAll('[data-drill]').forEach(b => b.onclick = () => { drill = b.dataset.drill; S.onCancel?.(); }); }
  };
  await waitFor(fin => { $('#close').onclick = () => fin('close'); S.onCancel = () => fin('close'); });
  closeStudio();
  if (drill) practise(drill, 8);
}

show('today');
renderNet();
drainQueue();
// iPad: stop pinch-zoom and page bounce from a resting palm while a session is open,
// and ask Safari to keep this site's storage (it can clear it otherwise).
['gesturestart', 'gesturechange'].forEach(t => document.addEventListener(t, e => e.preventDefault()));
document.addEventListener('touchmove', e => { if (!sessEl.hidden && !e.target.closest('.s-card')) e.preventDefault(); }, { passive: false });
navigator.storage?.persist?.().catch(() => {});
if ('serviceWorker' in navigator && window.isSecureContext) navigator.serviceWorker.register(new URL('../sw.js', import.meta.url), { scope: new URL('../', import.meta.url).pathname }).catch(() => {});
