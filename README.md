# Sensei

Drawing and piano lessons that adapt to one learner. Live at **https://linglab.org/sensei/** (this repo, samuelling/sensei, formerly Freehands; the old linglab.org/freehands and linglab.org/pianono addresses lead here).

- `/` — the Sensei home: a menu of the two apps, what each has next, and time spent this week.
- `/draw/` — **Drawing** (formerly Freehands), described below.
- `/piano/` — **Piano** (formerly Pianono, `piano/README.md`). Needs Chrome and a MIDI keyboard.

Both apps are taught by their own Claude teacher (separate notebooks), checked by their own independent examiner, and can be rebuilt as they go:

- **Lessons**: each teacher plans every session from the record (and the drawings, or the MIDI measures), and asks for drills the app does not have; a nightly build makes them as trials (drawing: `js/drills/`; piano: `piano/js/drops/`).
- **Structure**: each teacher may rewrite its app's route (stages, order, grouping, what to set aside); the original Path stays as the examiner's reference and is one tap away.
- **Piano placement**: a 12-minute adaptive assessment (pulse, scales, coordination, reading) whose results seed the piano teacher's first plan and build requests.

Both apps keep their data in this browser (same origin, so earlier Freehands and Pianono progress carries over), share the Dropbox sync and the Claude teacher machinery, and each has its own teacher.

---

## Drawing (Freehands)

A learn-to-draw trainer that measures every rep. Web first; built to port to iPad (SwiftUI + PencilKit).

## How it works

- **Daily guided session** (about 15 min): warm-up → focus skill → technique → review → free study.
- **Staircases titrate difficulty.** Each exercise has a weighted up-down staircase (Kaernbach) targeting 80% success: a pass moves you up one step, a miss moves you down four. A fresh staircase starts with big steps that shrink after the first reversals. The level varies the *stimulus* (size, angle, guide fading, speed floor); the pass *criterion* never moves, so a level means the same thing every day. Piano uses the same engine (`js/core/staircase.js`) at 75%, on a ladder mapped onto each drill's bounds: 5% tempo steps for technique and pieces, whole levels for sight-reading and new drills (see `piano/README.md`).
- **Speed is constrained**, so the staircase can't be beaten by slow tracing.
- **Warm start**: each session starts 1.5 levels below your last threshold.
- **Mastery**: a lesson passes when your session threshold clears its mastery level in 3 sessions. Then the next lesson unlocks.
- **Free study** (unscored): prompts pair a subject (nature, animals, humans) with a technique constraint. Studies are rated and saved to the Sketchbook.

## Animated demos

Every step opens with a looping demo of the movement, and every lesson in the Curriculum plays its demo when opened. Demos are scripts (`js/core/demos.js`): the pen ghosting, ink going down stroke by stroke at the tempo you should draw at, then the common mistake. "Show me" replays the demo mid-step, and it replays by itself after two misses in a row. Free-study prompts have construction demos (big shapes first, then what sits on them).

## The path: from marks to your own work

Freehands trains the hand, but the goal is an artist: someone who observes, designs pictures, and makes deliberate choices. The Path page lays this out in five stages, each with an outcome, the skill lessons that build it, and studio projects that use it:

1. **Mark and eye**: confident lines, angles by eye.
2. **Measure and build**: block-in, proportion, forms in space.
3. **Light and design**: seeing in big value shapes; designing before drawing (notan).
4. **Nature, animals, people**: gesture and construction, from life.
5. **Voice**: master copies, constraints, mark vocabularies, then and now.

**Skills** are drilled and measured with staircases. **Studio projects** are where they become pictures: thumbnails (envision) → pick one → develop it with the thumbnail beside you (make) → a few questions (reflect) → saved to the studio. The questions come from the Studio Habits of Mind (Hetland, Winner, Veenema & Sheridan, *Studio Thinking*): develop craft, engage and persist, envision, express, observe, reflect, stretch and explore, understand art worlds. Projects come back after four to six weeks and are shown side by side with the earlier attempt and what you said you would change.

**Critique.** With your own Anthropic API key (Workshop → Claude critique), any studio project or free study can get a teacher's critique from Claude: what works, the one to three things to work on and what to try, a response to your own reflection, then-and-now when there is an earlier attempt, an artist to look at with two or three named works, and up to two drills from your live lessons as buttons. The model sees the drawing, its thumbnails, the earlier attempt, the brief, the stage's goal and your reflection (`js/core/critique.js`). The key is kept in this browser's storage only, outside the progress export, and requests go straight from the browser to the Anthropic API.

**Look at, with pictures.** Under the critique, the named works appear as pictures (`js/ui/artrefs.js`): the app looks each one up in the open-access collections of the Art Institute of Chicago and The Met, keeps only public-domain images whose artist matches, and fills the strip with other drawings and prints by the same artist when a named work isn't found. Tap a picture for a full-screen viewer (arrows or swipe, tap to see it full size, a link to the museum's page). Artists still under copyright get search links instead. Lookups are cached in the browser for 30 days, and none happen in Offline mode.

**Offline first.** Freehands is a single-user app for your own practice: no accounts, everything stored on the device. A service worker (`sw.js`) caches the app, so after one visit it runs with no connection, and it can be added to the home screen as an app. The only things that ever go online are a critique you ask for and the museum lookups for its pictures. Workshop → Mode switches between Online (critiques sent when you ask) and Offline (nothing leaves the device). Critiques asked for while offline, or with no connection, wait in a queue and are sent when you are back online.

**Notan** (two-value design, after Arthur Wesley Dow) is the bridge from copying to designing: squint at a procedurally generated scene and scrub in the dark masses with a broad brush; scored by overlap with the scene's designed dark mass. Harder means more shapes, values closer to middle grey, more texture, less time.

## Curriculum

Tiers: Foundation, Intermediate, Advanced. A lesson passes when its staircase threshold holds at the pass level for 3 sessions; that unlocks the next. "Try it" in the Curriculum opens any live lesson early.

| Track | Foundation | Intermediate | Advanced (planned) |
|---|---|---|---|
| Hand control | lines, ellipses, curves | line weight (Pencil) | |
| Seeing | angles | proportion, shape copy (block-in) | negative space, contour copy |
| Technique | hatching | cross-hatching | value steps, cross-contour, texture |
| Composition | | notan | thumbnails, focal point, leading the eye |
| Form | | converging lines | boxes, cylinders, organic forms |
| Light, Nature, Animals, Humans, Style | | | planned |

A session is: warm-up → hand → seeing → technique or form (alternating) → review → free study.

## Why it is built this way

- Adults' drawing errors come mostly from perceiving and attending to the subject, not from the hand ([Cohen & Bennett 1997](https://doi.org/10.1037/0096-1523.23.3.609), not read in full; [Chamberlain & Wagemans 2016](https://doi.org/10.1016/j.neubiorev.2016.04.002)). So Seeing is in every session from day one, and the intermediate tier is mostly measuring by eye.
- Angle judgment tracks drawing accuracy, and looking back at the model often helps (reviewed in Chamberlain & Wagemans 2016). Hence the angle exercise and the look-then-draw rhythm of shape copy.
- Watching a movement being made changes how you make it, within one session, where the same amount of extra physical practice did not ([Friedman & Korman 2019](https://doi.org/10.1038/s41598-019-40924-9)); watching a drawing built stroke by stroke improved later drawing where seeing the finished drawing did not ([Fan et al. 2016](https://doi.org/10.1167/16.12.673), conference abstract). Hence animated demos interleaved with practice rather than text or finished pictures.
- Art students tend to start with the global shape ([Drake et al. 2024](https://doi.org/10.1037/aca0000424), not read in full). Hence construction demos that go big shapes first.
- The exercises themselves come from studio practice: ghosted lines, ellipses and converging edges (Drawabox), block-in and sight-size comparison (atelier training), gesture and construction (Nicolaïdes, Loomis).

## Layout

```
js/core/      framework-free logic (no DOM): port this
  geometry.js    resampling, distances, ellipse/curve maths
  staircase.js   weighted up-down staircase
  exercises.js   generate(level) → spec, score(strokes, spec) → result
  demos.js       animated demo scripts (acts: hover, stroke, verdict, caption)
  scenes.js      procedural value scenes for notan
  studio.js      studio projects and reflection questions
  critique.js    critique request and reply format
  curriculum.js  tracks, lessons, prompts (plain data)
  progress.js    learner state, mastery, session plan
js/ui/pad.js  pointer capture (pressure, tilt, timestamps) + rendering
js/ui/demo.js demo player
js/ui/claude.js Claude API call (key on this device only)
js/app.js     screens and the session runner
```

Strokes are `{x, y, p, tx, ty, t, type}` arrays, which map one-to-one onto PencilKit's stroke points. Guides and feedback are lists of drawing primitives (`line`, `dot`, `ellipse`, `polyline`, `polygon`, `band`), so a native renderer only needs to draw those six shapes. Progress exports as JSON from the Workshop.

All data lives in the browser's localStorage.

## Teacher and examiner

Two loops run at different speeds. The fast loop is the app's: a staircase per exercise sets difficulty rep by rep, offline. The slow loop is Claude's, between sessions (`js/core/teacher.js`):

- **Teacher.** Reads a digest of the record (levels and trends per skill, stalls, follow-through on the last plan, recent studies and projects with reflections and critiques, the newest drawings) and its own notebook, then writes the next plan: drills with focus cues, a free study, optionally a studio project (existing, or a new brief it writes). It updates its notebook (diagnosis, goals, hypotheses, watch list) and can ask for drills the app cannot run yet. It may interleave lessons (any lesson whose earlier track lessons are started), but cannot change levels, time limits or scoring, or pass anything.
- **Examiner.** Every few weeks, an independent review of the route against the Path's global goals. It sees the record and the history of plans but not the teacher's notebook. Its directives bind the teacher's next plans.

Plans are checked against what the app can run; anything else is dropped and shown. Offline, a plan request waits and is sent on reconnect.

## Dropbox sync and the nightly build

Workshop → Dropbox sync connects an app-folder Dropbox app (PKCE, no secret in the page; the refresh token stays in this browser and is never exported). After sessions the app writes `freehands-state.json` (full backup) and `teacher.json` (notebook, accumulated build requests, recent plans, skills, trial drills) to its Dropbox app folder (`/Apps/Freehands Ling`; in Sam's team Dropbox that is `/Sam Ling/Apps/Freehands Ling`), and reads `builds.json`.

A nightly build reads the requests, builds at most two drills as drop-in modules in `js/drills/` (contract in `js/drills/README.md`), checks them with `node tests/drills.test.mjs`, pushes, and records what it built or declined in `builds.json`. The teacher sees that log. New drills are **trials**: scored and assignable, but they count toward passing only after you approve them on the Path.

## Subject photos

Free studies and studio projects can start with **Snap the subject**: a photo of what you are about to draw. It stays hidden while you draw and is shown beside the drawing afterwards. Critiques and the teacher see drawing and photo together, and are told to separate errors in seeing from deliberate choices, and to allow for the phone lens. The teacher can ask for a from-life study, which makes the app prompt for a photo. Photos are kept in the browser's IndexedDB (`js/ui/photos.js`), not in the progress state, and are copied to `/photos/` in the Dropbox app folder on sync. Restoring from Dropbox brings back progress, not photos.
