# Backgammon Lab

Buildless, mobile-first local two-player backgammon and position editor.

Start the app by running `python2 -m SimpleHTTPServer 8888` from the project root.

- `scripts/engine.js`: pure board model, legal complete-turn generation, move prefixes, pip count, exposure-adjusted DTG.
- `scripts/app.js`: SVG board, player interaction, setup mode, local persistence, undo/redo.
- `scripts/nhp.js`: pure legal-play candidates, strategic diagnostics, and beginner/intermediate decision presets.
- `style/app.css`: responsive portrait / landscape layouts.
- `node test.js`: rule cases, all initial dice combinations, 12 deterministic rules games, four NHP games, exposure distances, and strategy diagnostics.

Physical point index 0 is Black 1 / Red 24. Relative labels are derived. Bar coordinate is 25 and off is 0.

Exposure DTG: raw pip count plus (25 − v) / 2 for each exposed singleton on its own point v. The sum of those additions is shown as ± variance. Opposing on-board or bar checkers trigger geometric exposure at distances 1–12, 15, 16, 18, 20, 24. Blocks/intermediate legality are intentionally excluded from this heuristic. This is not a probability or confidence interval.

The legal move engine examines full turns before enabling a prefix; enforces bar entry, hitting, closed points, maximum dice usage, forced higher die, four uses for doubles, exact/oversize bearing off, and victory. Beginner and intermediate NHPs are available; advanced and expert layers are deferred. Cube and match scoring are outside this initial checker-play version.

QA: 390×844 portrait and 844×390 landscape in real iframe viewports. Completed 3–1 as 8/5 6/5 through mobile UI; DTG follows the revised exposure penalty; turn advanced. Revised DTG example verified as Black 27 ±10 / Red 24 ±1. The requested Red 23 ±1 conflicts with raw 23 plus adjustment 1; implementation follows the formula.

## Interaction update

No visible point labels. Checker outlines show only the maximum legally selectable count from that source. Clicking the outermost selectable checker chooses one, the next chooses two, up to four; legal destination taps or plan buttons apply a validated prefix involving that many distinct checkers. Bar batches follow the same rules.

Dice and roll button sit at board center. Opening rolls reroll both dice on ties, show one Black and one Red die, and give the higher color the opening turn. Subsequent dice use the active color. Borne-off checkers render on edge; each height is 1/24 the tray-edge-to-center distance. New game resets position, turn, dice, winner, opening flag, and play mode without a confirmation dialog. It also clears Undo/Redo history.

Verified reset/undo through UI, four-checker move with double twos, revised DTG and off tray, and both mobile viewport layouts.

## Automatic two-human orientation

The physical board model stays fixed. First load faces Black; New game preserves the actual current angle. Two-human handoffs rotate for the next player. With one human, automatic orientation faces that human. Rotation lasts 1400 ms with shrink, constant-size rotation, and expansion phases; reduced motion skips it.

Board and bar stacks render every checker, without count badges. Point stacks overlap evenly when their full height exceeds the available triangle length. Verified a six-checker stack in browser (six discs, no text badge).

Board text counter-rotates using the same animated angle as the board transform. Any SVG labels remain upright at rest and during rotation; centered HTML dice and controls remain upright independently. Verified the Red-facing endpoint and an intermediate rotation frame in the browser.

Doubles batch placement fix: destination clicks require every selected checker's final destination to match the clicked point. Doubles plan buttons likewise exclude split destinations. Regression tests reproduce double twos with two checkers from 6 to 4 (two dice remain), and from 6 to 2 (all four dice consumed), plus group sizes 2–4.

## Direction indicator and off-section removal

Bearing off uses the matching selectable home region on the board edge, with checkers shown on their sides. No Bear off button or OFF labels are needed. Free Setup can retrieve and place borne-off checkers.

Centered U-shaped turn-color arrow is approximately half the Roll button width. In physical Black-facing coordinates, Black's arrow opens right with its head at bottom; Red's opens right with head at top. Applying the actual board rotation makes Red-facing presentation open left with head at bottom. The arrow follows board angle in play, setup and manual flips, including one-second animation, while text stays upright. Hidden before the opening winner is decided.

## Checker movement animation

Selected moves animate each distinct checker for 1000 ms in a straight line from its current screen position to its final screen position, skipping intermediate dice landings. Grouped checkers and hit checkers animate concurrently. Works in free setup, on rotated boards, for bar entries, and bearing off; reduced-motion preference skips animation. Board inputs pause until completion. Pure motion tracking tests cover groups, multi-die paths and hits; setup movement and final position were verified in browser.

Rotation sizing now has three phases within the one-second animation: shrink for 15%, rotate for 70% at a constant scale that fits all angles, expand for the final 15% after reaching the target angle. This avoids the previous halfway expansion/contraction. Tests cover 90° and 180° turns, constant middle scale, endpoints, label angles and viewport bounds.

Animation timing update: board rotation is 1400 ms total, retaining shrink/rotate/expand phases. Checker duration scales with straight-line screen distance relative to board diagonal, bounded to 180–1000 ms. Short moves finish faster; long moves remain about one second. Verified monotonic timing and consistent duration for proportionally scaled mobile/desktop moves.

Checker departure/arrival update: during animation, the board state omits moving checkers from origin stacks and does not insert them at destinations. Final state and persistence commit only on arrival; reloading during motion retains the last complete saved position. Only the in-transit ghost represents each moving checker until then. Regression verifies grouped departure without early destination insertion.

Bar presentation: removed all visible BAR text and numeric counts. Two checkers occupy side-by-side positions; larger counts use additional rows, adapting checker size to fit without overlap. Accessible checker counts and batch selection remain available. Verified nonoverlapping placement and bounds for all 1–15 checker counts.

Mode-switch update: entering or leaving Free Setup freezes the current board angle instead of rotating. Free Setup exposes Rotate board next to Undo/Redo, applying a 180° turn and preserving that angle when switching back to Play. Automatic orientation resumes on roll/turn handoff or new game. The view override persists across reloads.

For unequal dice and two selected checkers, either highlighted split destination chooses the full legal split play. Highlighting and destination resolution use the same predicate. Doubles retain the shared-destination restriction. Regression tests verify 3–1 from 8 lands one checker on 5 and one on 7 when either point is clicked. Browser QA was blocked by browser access policy for this update.

Home-region interaction: the correct home half of the right edge is a selectable destination, with no Bear off button and no OFF labels/counts. It highlights when the selected checker/group has a legal all-off move. Clicking it applies that legal plan. Borne-off checkers render on edge along the same physical edge in opposite halves, each thickness 1/24 the edge-to-middle distance. Motion ends at the actual edge-on rectangle and commits the stack only on arrival. Free setup can select home regions to add/remove checkers directly. Clicking the opponent's home cannot bear off the current player's checkers.

## Distance-only roll estimates

Each player shows max / avg / min with up to two decimal places based on the displayed,
exposure-adjusted DTG divided by 3 / 7 / 24. Seven is the requested average
assumption; counting doubles gives an actual mean available roll total of 49/6
(about 8.17). These are fractional distance equivalents, not predicted turns or
strict bounds: blocks, hits, and bearing-off waste are excluded. The native
roll-value tooltip explains these assumptions.

The DTG dialog uses the requested short definition. A star beside the active
player's DTG replaces the turn text; it is absent in setup, before the opening
player is determined, and after victory.

Dice use white SVG pips directly on the colored die, without a glyph frame.
Roll dice plays a one-second animation in place before committing one actual
roll. Conflicting controls are disabled during the animation; reduced-motion
preferences skip it. Score groups center over each half of the visible board,
and the available-moves switch joins the controls at the right of the toolbar.

The SVG favicon at icons/favicon.svg combines a black checker and a red die.
Normal roll animations and results use the current player’s dice color; the
opening roll retains one black die and one red die.

## Rounds played

The center counter shows the current round, starting at 1: one turn by each player per round.
Turn handoffs and a final winning turn count once each. The count is stored in
the position, so undo, redo, reset, and reload preserve the appropriate value.
Older saves have no turn history and begin tracking at zero after this update.

## Beginner and intermediate NHPs

Choose Human, Beginner NHP, or Intermediate NHP for each color in Settings.
NHPs roll, choose a complete legal play, animate it, and end their own turns.
Two NHPs can play automatically, including the opening roll. With one human,
the opening roll is initiated manually. Undo/redo and Free Setup cancel stale
scheduled NHP work. Opening Settings also prevents queued actions from executing
behind the dialog.

The pure scripts/nhp.js layer groups equivalent legal resulting positions,
recomputes delta/sum/individual connections, covering and safe-departure diagnostics,
and evaluates covers, hits, made points, exposure, and both players’ DTG changes.
Only the actual opening turn receives extra delta emphasis. No roll-probability
exposure, opponent replies, simulations, advanced, or expert profiles are implemented.

Initial beginner tuning chooses randomly 70% of the time; intermediate uses 25%.
Each also has independently sampled pattern awareness and explicit feature weights.
These are provisional tuning values, not calibrated strength or equal skill gaps.
Winning plays are always preferred. The exported decision result includes features,
noticed patterns, phase, and an explanation. Randomness can be supplied for repeatable tests.

## Compact responsive layout

Portrait uses the full available board area and packs scores and controls into
stable rows. Legal move choices scroll horizontally beside status instead of
reserving multiple blank rows. In landscape, scores and controls share a sidebar
so the board can use the full available height. Dice, Roll dice, End Turn, and
the blocked-bar continuation remain centered and mutually exclusive.

Net DTG improvement is (own DTG before − own DTG after) +
(opponent DTG after − opponent DTG before). The display and evaluation retain
the original geometric exposure rule; no probability-based DTG is substituted.
