// Studio critique by Claude: builds the request and reads the reply. No DOM.
// The teacher sees the drawing, the thumbnails it came from, the earlier attempt
// (for then-and-now), the brief, the stage's goal and the student's own reflection,
// and answers in a fixed shape so the app can link its advice to Freehands lessons.

import { CURRICULUM, PATH } from './curriculum.js';
import { HABITS } from './studio.js';

export const MODELS = [
  { id: 'claude-sonnet-5-5', name: 'Claude Sonnet 5.5 (fast, cheaper)' },
  { id: 'claude-opus-5-5', name: 'Claude Opus 5.5 (most thorough)' },
];

const SYSTEM = `You are a drawing teacher in a small atelier-style studio. Your student is an adult learning to draw from the ground up, using an app called Freehands that drills skills and sets studio projects. The goal is not only technique but becoming an artist: observing, designing pictures, and making deliberate choices.

How you critique:
- Look carefully at the drawing before you say anything. Every comment must point at something visible in it: a place, a shape, a line.
- Be honest and direct. No flattery and no padding. If the drawing is minimal, unfinished, or the thumbnails were skipped, say so plainly and kindly.
- Lead with the single change that would most improve the next drawing. Fewer, sharper points beat a long list.
- Judge the drawing against the stage's goal and the brief, not against professional work.
- Use the student's own reflection: agree where they are right, and point out what they missed.
- When there is an earlier attempt, say concretely what changed between then and now, and whether they did what they said they would.
- Recommend practice only from the lesson list you are given, by id.
- When a photo of the subject is included, compare the drawing with it. Separate errors in seeing (proportions, angles, placement, the shapes of masses) from deliberate choices (simplifying, stylizing, cropping, leaving out). Judge big relationships, not detail. A phone photo distorts perspective a little and flattens depth, so do not count differences that come from the lens.
- Name one artist whose work would be useful to look at for this exact problem, what to look for in it, and two or three specific works by them that show it. The app finds those works in museum open-access collections and shows them under the critique, so name works it can find: prefer drawings and prints, by artists working before the 1920s (public domain), with each work's title as the museum would list it. If the most useful example is a recent artist, name them anyway; the app links to a search instead.

Answer with one JSON object and nothing else, in this shape:
{
  "summary": "one or two sentences: what the drawing is doing and how well it meets the brief",
  "strengths": ["specific thing that works", "..."],
  "priorities": [{"issue": "what is wrong, where", "why": "why it matters for the picture", "try": "what to do differently next time"}],
  "then_and_now": "only if an earlier attempt is shown: what changed; else empty string",
  "reflection": "one or two sentences responding to the student's own reflection; empty if none",
  "drills": ["lesson-id", "..."],
  "look_at": {"artist": "full name", "what": "what to look for in their work", "works": [{"title": "title of a specific work", "year": "date"}]},
  "next_step": "one concrete instruction for the next drawing"
}
Give 1 to 3 strengths, 1 to 3 priorities, and at most 2 drills.`;

const b64 = dataUrl => ({ media_type: dataUrl.slice(5, dataUrl.indexOf(';')), data: dataUrl.slice(dataUrl.indexOf(',') + 1) });
const img = dataUrl => ({ type: 'image', source: { type: 'base64', ...b64(dataUrl) } });

export function liveLessons() {
  return CURRICULUM.tracks.flatMap(t => t.lessons.filter(l => l.status === 'live' && l.exercises).map(l => ({ id: l.id, name: l.name, track: t.name, exercise: l.exercises[0] })));
}

// work: {title, brief, stageId, habits, final, thumbs?, previous?: {final, date, next}, answers?, rating?, kind: 'project'|'study'}
export function buildRequest(work, model) {
  const stage = PATH.find(s => s.id === work.stageId);
  const content = [];
  content.push({ type: 'text', text: 'The finished drawing:' }, img(work.final));
  if (work.thumbs) content.push({ type: 'text', text: 'The thumbnails it was developed from (the student picked one):' }, img(work.thumbs));
  if (work.subject) content.push({ type: 'text', text: 'A photo of the subject, taken by the student just before drawing it (they did not see the photo while drawing):' }, img(work.subject));
  if (work.previous) content.push({ type: 'text', text: `The same project, attempted earlier on ${work.previous.date}:` }, img(work.previous.final));
  const refl = Object.entries(work.answers || {}).filter(([, v]) => v).map(([k, v]) => `- ${HABITS[k] || k}: ${v}`);
  const lines = [
    `Kind of work: ${work.kind === 'study' ? 'a short free study' : 'a studio project'}.`,
    `Brief: ${work.title}. ${work.brief}`,
    stage ? `Path stage ${stage.id}, "${stage.name}". Goal of this stage: ${stage.outcome}` : '',
    work.habits?.length ? `Habits this project is meant to build: ${work.habits.map(h => HABITS[h]).join(', ')}.` : '',
    refl.length ? `The student's own reflection:\n${refl.join('\n')}` : 'The student wrote no reflection.',
    work.rating ? `They rated it ${work.rating}/5 against what they were aiming for.` : '',
    work.next ? `They wrote that next time they will: ${work.next}` : '',
    work.previous?.next ? `After the earlier attempt they said they would: ${work.previous.next}` : '',
    'Drawn on a tablet or computer screen with a stylus, mouse or trackpad, as black line only.',
    `Lessons you may recommend (id: name, track):\n${liveLessons().map(l => `${l.id}: ${l.name} (${l.track})`).join('\n')}`,
  ].filter(Boolean);
  content.push({ type: 'text', text: lines.join('\n\n') });
  return { model, max_tokens: 4000, system: SYSTEM, messages: [{ role: 'user', content }] };
}

export function parseCritique(text) {
  const a = text.indexOf('{'), b = text.lastIndexOf('}');
  if (a < 0 || b < a) throw new Error('The critique came back in an unexpected form.');
  let c; try { c = JSON.parse(text.slice(a, b + 1)); } catch { throw new Error('The critique came back in an unexpected form (its JSON did not parse).'); }
  const ids = new Set(liveLessons().map(l => l.id));
  return {
    summary: String(c.summary || ''),
    strengths: (c.strengths || []).map(String).slice(0, 3),
    priorities: (c.priorities || []).slice(0, 3).map(p => ({ issue: String(p.issue || ''), why: String(p.why || ''), try: String(p.try || '') })),
    then_and_now: String(c.then_and_now || ''),
    reflection: String(c.reflection || ''),
    drills: (c.drills || []).filter(id => ids.has(id)).slice(0, 2),
    look_at: c.look_at && c.look_at.artist ? { artist: String(c.look_at.artist), what: String(c.look_at.what || ''),
      works: (Array.isArray(c.look_at.works) ? c.look_at.works : []).filter(w => w && w.title).slice(0, 3).map(w => ({ title: String(w.title), year: String(w.year || '') })) } : null,
    next_step: String(c.next_step || ''),
  };
}
