---
name: ui-ux-laws
description: Use when creating or reviewing a UI to better understand UX.
---

# UI/UX Design Skill

Use when creating or reviewing a UI to better understand UX.

Laws and heuristics are thinking tools. Use them to decide what to build, to
build it well, and to justify a review finding — never to decorate a review with
names. An agent that finishes this skill should be able to design a clearly
better screen and to review one with evidence.

## How to design

Design before code. Fill the pre-code brief first; it takes five minutes and
prevents most rework.

### 1. Understand the job

- Name the user, the job, and the moment they arrive. What did they just do?
  What do they want next?
- Find the **one** thing this screen exists to do. Everything else supports it.
- List constraints: platform, data you already have, permissions, performance,
  compliance.
- Note what the user already knows. Reuse their words and their existing mental
  model instead of inventing a new one.
- Define success: what observable outcome proves the screen worked?

### 2. Choose the shape

- **Layout:** pick a known structure before styling — single column, list/detail,
  dashboard, wizard, or canvas. Match the job, not fashion.
- **Hierarchy:** rank content in one scan order. One primary action per view;
  everything else is secondary or tertiary.
- **Primary action:** decide the single most likely next step, make it visually
  dominant, and place it where the task ends.
- **Density:** choose comfortable vs compact from the user's task, not the
  designer's taste.
- **Simplify:** remove elements with no job (OCCAM). If two mechanisms do the
  same thing, keep one.

### 3. Write the content

- Use the user's language, not internal jargon. A label should answer "what
  happens if I click this?"
- Write the real copy before layout: title, helper text, button labels, empty
  state, error messages.
- Make destructive and irreversible actions say exactly what they do.
- No lorem ipsum in a review build; no unexplained acronyms.

### 4. Design every state

A screen is not done until every state exists. Design them now, not after the
bug report.

| State | Show | Action |
|-------|------|--------|
| Loading | Structure (skeleton) or honest progress; reserve space to avoid layout shift | Cancel if long |
| Empty | What this area is, why it is empty, an example | One primary action |
| Error | What failed, why, what to do; preserve input | Retry / fix |
| Success | Confirmation of what happened | Clear next step |
| Partial / disabled | What is missing and why it is unavailable | How to unlock |
| Mobile | Reflowed layout, reachable primary action | Same job, fewer columns |
| Slow / offline | Cached or queued state; no silent failure | Retry when back |
| First run | Short, dismissible guidance at point of need | Skip and start |

### 5. Pick patterns

- Reuse familiar patterns, labels, and placement (JAKOB). Novelty costs the user
  learning time; spend it only where the gain is large and obvious.
- Prefer native controls and platform conventions: they bring keyboard, screen
  reader, and mobile behavior for free.
- Use progressive disclosure for rare or advanced options; keep the common path
  on one screen.
- Choose the simplest flow that fully meets the need (OCCAM), not the simplest
  demo.

### 6. Implement

- Semantic HTML first: `button`, `a`, `label`, `input`, `dialog`, landmarks.
  Add ARIA only when native semantics fall short.
- Make the common case work with zero configuration. Defaults are safe,
  reversible, and easy to change.
- Give immediate feedback for every action; never leave a click silent.
- Prefer undo over confirmation for reversible actions.
- Keep focus visible and focus order matching visual order.

### 7. Verify

- Run the app. Do not review from memory or from code alone.
- Screenshot desktop (~1440px) and mobile (~390px); capture loading, empty,
  error, success, and disabled states.
- Measure contrast, target size, and spacing; do not eyeball them.
- Tab through every interactive element; check focus order, traps, and labels.
- Throttle the network and trigger an error; confirm recovery.
- Compare the result against the design brief and the state table.

## UX principles for great UI

Each principle: why it matters, concrete moves, failure signs, and related law
IDs (IDs are defined in the reference appendix).

### Visual hierarchy and scanning

**Why:** Users scan for their goal and filter out the rest (SELECT-ATTN). One
dominant element wins attention (VON-REST); first and last positions are recalled
best (SERIAL-POS); simple forms read faster (PRAGNANZ); polish earns trust
(AES-USA).

**Do:** one primary action per view; rank with size, weight, contrast, and
space; use a clear scan order (F or Z); keep emphasis scarce; put critical
status where the eye lands first; write headings that answer "where am I?"

**Failure:** everything shouts; several equal CTAs; walls of text; key status
below the fold; decoration competing with content.

**Laws:** SELECT-ATTN, VON-REST, PRAGNANZ, SERIAL-POS, AES-USA.

### Grouping

**Why:** Proximity, similarity, shared region, and connectedness decide what
looks related before anyone reads a word (PROX, SIM, COMMON-REGION,
UNIFORM-CONN); the eye prefers the simplest stable grouping (PRAGNANZ).

**Do:** space within a group smaller than space between groups; keep labels next
to their fields; one boundary per group, avoid nested cards; style the same role
the same way; align to a grid.

**Failure:** a label equidistant from two fields; unrelated buttons that look
identical; card soup; misalignment that implies a false relationship.

**Laws:** PROX, SIM, COMMON-REGION, UNIFORM-CONN, PRAGNANZ.

### Consistency and expectations

**Why:** Users spend most of their time in other products (JAKOB) and act on
their own mental model (MENTAL-MODEL); look-alikes are assumed to behave alike
(SIM).

**Do:** reuse platform conventions, labels, placement, and keyboard behavior;
one word for one thing; consistent component behavior; introduce novelty only
when the gain is large and self-explanatory.

**Failure:** reinvented controls; synonyms for one action; a toggle that looks
like a button; surprising navigation.

**Laws:** JAKOB, MENTAL-MODEL, SIM; H4.

### Recognition over recall

**Why:** Working memory is small — about four chunks; 7±2 is not a UI limit
(WORK-MEM, MILLER, CHUNK).

**Do:** keep context visible; show entered values and current selection;
autocomplete and suggest; let users compare side by side; never make them carry
codes across steps.

**Failure:** "re-enter your order number"; a wizard with no summary; a hidden
current selection.

**Laws:** MILLER, WORK-MEM, CHUNK; H6.

### Reduce cognitive load and choice friction

**Why:** Extraneous load slows and causes errors (COG-LOAD); more choices add
decision cost, though not always (HICK, CHOICE-OVERLOAD); complexity moves
between user and system but does not vanish (TESLER).

**Do:** cut clutter, duplicate labels, and jargon; chunk by meaning; default the
common case; recommend one option; defer secondary choices; add filters or
search for large sets; prefill anything the system can infer.

**Failure:** a 30-field form; every option equally weighted; unexplained
settings; asking for data you already have.

**Laws:** COG-LOAD, HICK, CHOICE-OVERLOAD, TESLER, MILLER, CHUNK; H8.

### Affordances, signifiers, and mapping

**Why:** Users must see what is interactive and what it does (Norman); target
distance and size drive speed (FITTS).

**Do:** obvious buttons, links, and inputs; labels or icons that name the action;
place controls near what they affect; group related controls; make primary
targets large and close, destructive ones apart.

**Failure:** flat text that is secretly a link; ambiguous icon-only actions; a
control far from its effect; tiny targets.

**Laws:** FITTS; Norman affordance/signifier/mapping; H2.

### Feedback and perceived performance

**Why:** Fast response preserves flow (DOHERTY, FLOW); users judge peaks and
endings (PEAK-END); status must be visible (H1).

**Do:** respond within ~100ms for direct actions; keep common actions under
about 1s; use skeletons or progress beyond that; optimistic UI only with
rollback; disable and show progress on submit; never freeze silently.

**Failure:** a dead button; a spinner with no context; layout shift on load; a
success with no confirmation.

**Laws:** DOHERTY, FLOW, PEAK-END; H1.

### Forms, validation, and error recovery

**Why:** Errors are inevitable; good recovery preserves trust (H9); prevent
before you correct (H5); accept harmless input variation but validate at trust
boundaries (POSTEL).

**Do:** label above input; mark required once and consistently; validate on blur
or submit, not on every keystroke; put a specific message beside the field with
cause and fix; preserve input on error; use autocomplete and the right
`inputmode`/`type`; trim and normalize harmless formats.

**Failure:** generic "invalid input"; clearing the form on error; unmarked
required fields; rejecting valid formats; an error summary with no links.

**Laws:** POSTEL, COG-BIAS; H5, H9, H3.

### Empty, loading, and success states

**Why:** A blank screen looks broken; endings are remembered (PEAK-END); visible
progress and resumability help (ZEIG, GOAL-GRAD); first-run users skip
instructions (ACTIVE-USER).

**Do:** empty state explains what goes here and offers one primary action, maybe
an example; loading shows structure or honest progress; success confirms what
happened and offers the next step; partial state shows what remains.

**Failure:** an empty table with no guidance; a spinner forever; "Success" with
no next action; progress lost on refresh.

**Laws:** PEAK-END, ZEIG, GOAL-GRAD, ACTIVE-USER; H1.

### Touch, keyboard, focus, contrast, motion

**Why:** Accessibility is a requirement; motor and visual limits are real
(FITTS); focus is the keyboard user's cursor.

**Do:** at least 24×24 CSS px targets (2.5.8 AA), aim for 44×44 for comfortable
touch; 4.5:1 text and 3:1 large-text/UI contrast; visible focus ring; logical tab
order; no hover-only actions; respect `prefers-reduced-motion`; label icon
buttons; never use color alone; reflow at 320px.

**Failure:** 16px icon buttons; invisible focus; hover menus on touch; red/green
as the only signal; motion that cannot be stopped.

**Laws:** FITTS; WCAG 1.4.1, 1.4.3, 1.4.11, 2.4.7, 2.4.11, 2.5.8, 2.3.3.

### Trust and ethical defaults

**Why:** Biases can help or exploit (COG-BIAS); users should get the choice they
would endorse with full information; time and space expand to fill what is
available (PARKINSON).

**Do:** honest defaults; transparent pricing; easy cancel and delete; no fake
urgency or scarcity; no confirmshaming; reversible actions; show consequences
before commitment.

**Failure:** preselected add-ons; hidden fees; roach-motel cancellation; fake
countdowns; guilt copy.

**Laws:** COG-BIAS, PARKINSON, CHOICE-OVERLOAD; see the dark-pattern list in the
reference appendix.

### Momentum and completion

**Why:** Progress motivates near the goal (GOAL-GRAD); unfinished tasks nag
(ZEIG, with caveats); flow needs clear goals and feedback (FLOW); endings matter
(PEAK-END); users start before reading (ACTIVE-USER); work fills the time
available (PARKINSON).

**Do:** show honest progress; make the first step small; let users resume; mark
completion briefly and point to the next step; cut steps and fields.

**Failure:** fake progress; forced streaks; long forms with no sense of what
remains; dead ends.

**Laws:** GOAL-GRAD, ZEIG, FLOW, PEAK-END, ACTIVE-USER, PARKINSON.

## Surface recipes

### App shell and navigation

- One primary navigation in a familiar location; mark the current location.
- Breadcrumbs for depth; back always works and preserves state.
- Skip link, landmark regions, keyboard reachable.
- Search where users expect it; persist filters and scroll on return.
- Test at 320px: navigation collapses without hiding core tasks.

### Forms

- Single column; labels above inputs; group by meaning; one primary submit.
- Mark required vs optional once, consistently.
- Validate on blur/submit; field-level message with cause and fix; keep values.
- Use autocomplete tokens and correct input types/keyboards.
- Disable submit only to prevent a real error, never as validation feedback.
- Test: keyboard-only completion, error recovery, mobile keyboard.

### Lists and empty states

- Empty: what this is, why it is empty, one action, maybe an example.
- Loading: skeleton rows, not a blank flash.
- Long lists: search, filter, sort; paginate or virtualize; preserve position.
- Make row actions obvious; show selection count for bulk actions.
- Test: zero items, one item, thousands, error.

### Dialogs and confirmations

- Use for a focused decision, not for navigation.
- One primary and one cancel; Escape closes; trap focus and return it.
- Title states the question; body states the consequence.
- Prefer undo over confirmation for reversible actions.
- Test: keyboard, screen-reader name, mobile height.

### Destructive actions

- Separate from the primary action; require a deliberate act.
- Type-to-confirm only for severe, irreversible loss.
- State exactly what is deleted and whether it is recoverable.
- Offer undo or trash where possible; never preselect the destructive option.
- Laws: VON-REST, H5, H3.

### Errors, loading, and perceived speed

- Error: what happened, why, what to do; preserve work; retry.
- Under ~100ms: no indicator. Around 1s: skeleton or spinner. Longer: progress
  and cancel.
- Optimistic UI only with a visible rollback path.
- Reserve space to avoid layout shift; test on a throttled network.

### Mobile and touch

- Primary action within thumb reach; bottom sheets for contextual actions.
- 44×44 comfortable targets with spacing between them.
- No hover-only behavior; clear tap states; respect safe areas.
- Test 320–390px, landscape, and large text.

### Keyboard and accessibility

- Tab order matches visual order; visible focus; no traps.
- Every action reachable; icon buttons labeled.
- Announce status and errors (`role="status"`, `aria-live`).
- Contrast, 200% zoom, 320px reflow, reduced motion.
- Test keyboard-only and with a screen reader.

## Design review protocol

### Inspect the real UI

1. Run the app; review the rendered interface, not the code or your memory.
2. Screenshot desktop (~1440px) and mobile (~390px); capture each state.
3. Measure contrast, target size, font size, and spacing with dev tools.
4. Tab through every interactive element; check order, focus, and labels.
5. Throttle the network and force an error; verify recovery.
6. Compare against the design brief and the state table in "Design every state".

### Prioritize

Focus first on the paths most users take and the failures with the widest blast
radius (PARETO); then cover rare but severe cases.

| Level | Meaning | Examples |
|-------|---------|----------|
| Blocker | Unusable, inaccessible, data loss, or a dark pattern | Keyboard trap; contrast failure; silent data loss |
| Major | Task friction, confusion, or a broken state | Missing error state; ambiguous primary action |
| Minor | Polish or inconsistency without task impact | Off-grid spacing; inconsistent capitalization |

### Required finding format

`[ID] location — evidence — user impact — fix`

- **ID:** one primary law ID, H1–H10, or WCAG criterion.
- **Evidence:** screenshot, DOM/measurement, or a repro step. No evidence, no
  finding.
- **Impact:** what the user cannot do, gets wrong, or has to redo.
- **Fix:** concrete and minimal.

Example: `[PROX] Settings > Notifications — the "Save" button sits closer to
"Delete all" than to the form it saves (screenshot) — users can hit the
destructive action by mistake — move Save next to the form and isolate Delete.`

### False positives and exceptions

- Dismiss in writing: `[ID] dismissed — reason`.
- Breaking a convention or law is allowed when the gain is measurable, the new
  pattern is self-explanatory, user control is preserved, and the tradeoff is
  documented.
- Laws describe tendencies, not guarantees. State the tendency, not a certainty.

### Refuse dark patterns

Reject fake or misleading urgency or scarcity, confirmshaming, hidden costs,
forced action, roach-motel cancellation, trick questions, preselected costly
options, nagging, obstructed privacy or deletion, fake social proof, disguised
ads, and emotional manipulation. If a proposal depends on exploiting a bias, it
is a finding, not a growth tactic.

## Pre-code design brief

Copy this into the task and fill it before writing UI code.

```
Goal / user job:
Primary action (one):
Layout & scan order:
Hierarchy (primary / secondary / tertiary):
Content & copy (title, labels, helper, buttons):
Defaults (common case, safe, reversible):
States: loading / empty / error / success / mobile / disabled / first-run
Accessibility (targets, contrast, focus, labels, motion):
Verification plan (screens, states, keyboard, network):
Known risks & laws to watch:
```

## Reference appendix

### 30 law IDs

| # | ID | Law | One-line rule | Origin |
|---|----|-----|---------------|--------|
| 1 | JAKOB | Jakob's Law | Users prefer interfaces that work like ones they already know | Jakob Nielsen, 2000/2017 |
| 2 | FITTS | Fitts's Law | Acquisition time depends on target distance and size | Paul Fitts, 1954 |
| 3 | HICK | Hick's Law | Decision time grows with the number and complexity of choices | W. E. Hick, 1952 |
| 4 | MILLER | Miller's Law | Immediate memory is small; chunk information | George Miller, 1956 |
| 5 | TESLER | Tesler's Law | Complexity is conserved between user and system | Larry Tesler, c. 1984 |
| 6 | AES-USA | Aesthetic-Usability Effect | Attractive interfaces are perceived as more usable | Kurosu & Kashimura, 1995; Norman, 2002 |
| 7 | VON-REST | Von Restorff Effect | The item that differs is noticed and remembered | Hedwig von Restorff, 1933 |
| 8 | PRAGNANZ | Law of Prägnanz | Perception favors the simplest stable interpretation | Max Wertheimer, 1923 |
| 9 | PROX | Law of Proximity | Near things are perceived as grouped | Max Wertheimer, 1923 |
| 10 | SIM | Law of Similarity | Look-alike elements are perceived as related | Max Wertheimer, 1923 |
| 11 | COMMON-REGION | Law of Common Region | A shared bounded region groups elements | Susan Palmer, 1992 |
| 12 | UNIFORM-CONN | Law of Uniform Connectedness | Visually connected elements are perceived as related | Palmer & Rock, 1994 |
| 13 | SELECT-ATTN | Selective Attention | People filter for goal-relevant stimuli | Donald Broadbent, 1958 |
| 14 | WORK-MEM | Working Memory | Temporary storage and processing capacity is limited | Baddeley & Hitch, 1974 |
| 15 | CHUNK | Chunking | Meaningful grouping expands effective memory capacity | Miller, 1956; Chase & Simon, 1973 |
| 16 | COG-LOAD | Cognitive Load | Mental resources are required to operate a system | John Sweller, 1988 |
| 17 | COG-BIAS | Cognitive Bias | Systematic shortcuts can produce predictable errors | Tversky & Kahneman, 1974 |
| 18 | SERIAL-POS | Serial Position Effect | First and last items are recalled better | Ebbinghaus, 1885; Murdock, 1962 |
| 19 | PEAK-END | Peak-End Rule | Experiences are judged mostly by peak and ending | Kahneman et al., 1993 |
| 20 | ZEIG | Zeigarnik Effect | Unfinished tasks tend to be resumed | Bluma Zeigarnik, 1927 |
| 21 | CHOICE-OVERLOAD | Choice Overload | More or complex choices can hurt decisions | Toffler, 1970; Iyengar & Lepper, 2000 |
| 22 | DOHERTY | Doherty Threshold | Fast response preserves flow; ~0.1–0.4s is a benchmark | Doherty & IBM colleague, 1982 |
| 23 | FLOW | Flow | Challenge-skill match with clear goals supports immersion | Csikszentmihalyi, 1975/1990 |
| 24 | GOAL-GRAD | Goal-Gradient Effect | Effort increases as a goal gets closer | Clark Hull, 1932 |
| 25 | PARKINSON | Parkinson's Law | Work expands to fill available time | Cyril Parkinson, 1955/1957 |
| 26 | MENTAL-MODEL | Mental Model | Users act on their belief about how the system works | Craik, 1943; Norman, 1988 |
| 27 | ACTIVE-USER | Paradox of the Active User | Users start doing instead of reading instructions | Carroll & Rosson, 1987 |
| 28 | OCCAM | Occam's Razor | Prefer the simplest sufficient explanation or design | William of Ockham, c. 1287–1347 |
| 29 | PARETO | Pareto Principle | A few causes often produce most effects; 80/20 is not fixed | Pareto, 1896–97; Juran, 1951 |
| 30 | POSTEL | Postel's Law | Be conservative in what you send, liberal in what you accept | Jon Postel, RFC 761, 1980 |

**Accuracy caveats.** Miller's 7±2 is not a UI limit; Cowan (2001) estimated
about four chunks. The 400ms Doherty figure is later UX guidance, not a measured
threshold from the 1982 report. Choice-overload evidence is mixed
(Scheibehenne et al., 2010; Chernev et al., 2015). Zeigarnik's memory advantage
is contested (Ghibellini & Meier, 2025), though the tendency to resume remains.
Postel's broad acceptance is unsafe on the wire; RFC 9413 (2023) warns against
it, so validate at trust boundaries. Occam's Latin formulation is later and not a
verified verbatim quote.

### Nielsen's 10 heuristics

| ID | Heuristic | Check |
|----|-----------|-------|
| H1 | Visibility of system status | Show state, progress, and results promptly |
| H2 | Match system and real world | Use user language and familiar concepts |
| H3 | User control and freedom | Provide undo, cancel, exit, and back |
| H4 | Consistency and standards | Follow platform and product conventions |
| H5 | Error prevention | Prevent mistakes; confirm only costly, rare actions |
| H6 | Recognition rather than recall | Keep options and context visible |
| H7 | Flexibility and efficiency | Support shortcuts and adapt to skill |
| H8 | Aesthetic and minimalist design | Remove irrelevant content from the task |
| H9 | Help users recover from errors | Give a plain cause and next step |
| H10 | Help and documentation | Make help task-focused and available |

Jakob Nielsen, "10 Usability Heuristics for User Interface Design" (NN/g, 1994;
revised 2020). Use H-IDs for broad usability findings.

### Norman's key terms

| Term | Meaning |
|------|---------|
| Affordance | Possible action suggested by an element's properties |
| Signifier | Perceivable cue that shows where or how to act |
| Mapping | Clear relationship between controls and effects |
| Feedback | Perceivable result of an action or state change |
| Constraint | Limit that guides or prevents invalid actions |
| Conceptual model | Explanation of how the system works |
| Discoverability | Ease of finding possible actions and current state |

Don Norman, The Design of Everyday Things (1988; revised 2013).

### WCAG 2.2 POUR quick checks (target AA)

| Principle | Practical checks |
|-----------|------------------|
| Perceivable | Text alternatives (1.1.1 A); 4.5:1 normal and 3:1 large-text contrast (1.4.3 AA); 3:1 UI/graphic contrast (1.4.11 AA); no color-only meaning (1.4.1 A); captions |
| Operable | Keyboard access and no trap (2.1.1–2.1.2 A); visible focus (2.4.7 AA); focus not obscured (2.4.11 AA); logical focus order (2.4.3 A); bypass blocks (2.4.1 A); 24×24 CSS px targets (2.5.8 AA; 44×44 is 2.5.5 AAA) |
| Understandable | Plain labels and instructions (3.1, 3.3.2 A); errors identified and suggested (3.3.1 A, 3.3.3 AA); consistent navigation and help (3.2.3 AA, 3.2.6 A); avoid redundant entry (3.3.7 A); accessible authentication (3.3.8 AA); predictable changes (3.2.1–3.2.2 A) |
| Robust | Semantic HTML; name, role, value exposed (4.1.2 A); status messages announced (4.1.3 AA); ARIA only when native semantics fall short |

Also verify 200% zoom (1.4.4 AA), 320px reflow (1.4.10 AA), visible focus
appearance (2.4.13 AAA), reduced motion (2.3.3 AAA), and that focus is not
hidden by sticky headers or footers. W3C Recommendation, 2023.

### Sources

- Laws of UX: https://lawsofux.com/ and https://lawsofux.com/llms.txt
- Nielsen heuristics: https://www.nngroup.com/articles/ten-usability-heuristics/
- Nielsen, "Jakob's Law of Internet User Experience" (2017)
- Norman, The Design of Everyday Things (1988; 2013)
- W3C, WCAG 2.2: https://www.w3.org/TR/WCAG22/
- Postel, RFC 761 (1980), RFC 1122 (1989); Thomson & Schinazi, RFC 9413 (2023)
- Fitts (1954); MacKenzie (1992); Hick (1952); Hyman (1953); Miller (1956);
  Cowan (2001); Chase & Simon (1973)
- Doherty & IBM (1982), "The Economic Value of Rapid Response Time"
- Juran, "The Non-Pareto Principle; Mea Culpa" (1974)
- Iyengar & Lepper (2000); Scheibehenne et al. (2010); Chernev et al. (2015)
- Zeigarnik (1927); Ghibellini & Meier (2025)
- Wertheimer (1923); von Restorff (1933); Palmer (1992); Palmer & Rock (1994);
  Broadbent (1958); Benway (1998)
