# v3.7 classroom feedback — impact and fade

## Shipped behavior

The patch keeps v3.6 damage, velocity, mass, launch directions, homing skills,
arena dimensions, and the five-second/5° wall-assist rule. New presentation is
selected by `abilityRevision >= 8`; revision 7 recordings retain their original
measured contact pose and number timing.

- A normal damage number lasts 780 ms (previously 560 ms); a large one lasts
  980 ms (previously 740 ms). It holds for readability and then fades with a
  smooth opacity curve. Reduced motion keeps this opacity fade.
- A number displaced by a newer hit may finish a 180 ms exit. At most one
  outgoing number per fighter supplements the existing two current numbers.
  The two-player display stays bounded at six labels.
- Measured hit/hurt deformation lasts 165–210 ms instead of 84–106 ms. A short
  compression releases through one small stretch, affecting the painted ball
  as a whole. The local white flash now remains readable for multiple frames.
  The server position, radius, hitbox, HP and impulse are unchanged.
- Light direct skill hits get a small victim reaction. Burning damage and
  pulling forces do not acquire heavy recoil, hit-stop or camera shake.
  Strong contact keeps its first 70 ms instead of being immediately replaced
  by a weak follow-up. Existing total hit-stop and sound budgets remain.
- Small expired projectile/part artwork gets a 160 ms opacity tail at its
  last recorded position. Warnings, domains, large area boundaries and
  persistent weapon colliders never linger. Queues cap at 10 normally and
  four with low effects, and reset on reconnect, seek, end, or match changes.
- Compact signature confirmation marks and cast labels fade to zero in
  reduced-effects mode as well. Contact sparks last through the short release.

## Collision investigation and rejected changes

Probe base is main `0571de699229f9c5584862043036c255a8657c65` (v3.6.0). The
offline runner is `tools/impact-v37-probe.mjs`. It compares the same 17 classes,
all 136 distinct pairs, Lv.9/15/20, and both physical orders. There are 816
matches per condition. Each pair/level has a fixed deterministic seed; `fresh`
uses a separate seed series. Builds use predeclared rotating augment choices.

| Series | Launch | Matches without a body contact | Mean body contacts | Mean first contact or end | Mean duration |
| --- | --- | ---: | ---: | ---: | ---: |
| First | v3.6 unchanged | 7 / 816 | 4.846 | 3.060 s | 16.016 s |
| First | Random inward ±45° | 2 / 816 | 5.028 | 1.813 s | 15.633 s |
| Fresh | v3.6 unchanged | 7 / 816 | 4.960 | 3.034 s | 15.960 s |
| Fresh | Random inward ±45° | 2 / 816 | 5.022 | 2.051 s | 15.707 s |

The contact time uses match end if there was no contact, so it does not silently
drop the zero-contact matches. Contact groups follow the engine's measured
physical-contact records, not the two damage receipts from one collision.
Full-precision aggregates are in `impact-comparison.json`.

The launch change improved this metric but shifted class wins. Across the two
series mace changed from 38.54% to 33.33%, prism from 61.46% to 54.17%, and
gomu pirate from 66.67% to 72.40%. These are only 192 appearances per class and
are not population estimates. They are enough to avoid shipping an unnecessary
combat-balance change in this classroom-flow patch.

A ±60° launch was also rejected (9 / 816 zero-contact matches). Retrying the
same 5° wall assistance every 1.5 seconds after five seconds without contact
was not useful: 8 / 816 zero-contact matches, 4.870 contacts per match, 3.062 s
to first contact or end. It was not shipped. Combined launch/assist likewise
did not justify the class shifts.

This simulation does **not** reproduce the user's actual classroom matches,
different player levels, choices, network delay, or the time a spectator
opened a live match. It therefore cannot dismiss the reported experience or
claim its cause is proved. Viewing a match after its start can omit early
collisions; the separate countdown/automatic-view changes make those openings
visible. No new promise of a guaranteed body collision is made.

Reproduce the tested alternatives without touching production constants:

```bash
node tools/impact-v37-probe.mjs base cone60 cone45
IMPACT_PROBE_GROUP=fresh node tools/impact-v37-probe.mjs base cone45
node tools/impact-v37-probe.mjs base wall90 cone45wall90
```

## Focused verification

65 targeted tests passed, including seven new follow-through tests. They cover
smooth fade/expiry, readable compression and release, bounded displaced-label
tails, no artificial DoT/pull impact, small-projectile fade exclusions,
reconnect/reset handling, unchanged authoritative damage events, revision 7
pose behavior, recorded wall/contact playback, and current contact physics.

```bash
node --test tests/impact-followthrough-v37.test.js \
  tests/impact-presentation-v36.test.js tests/impact-live-v36.test.js \
  tests/clarity-v34.test.js
node --test tests/impact-physics-v36.test.js tests/combat-game-feel.test.js \
  tests/feedback-v24.test.js tests/damage-v33.test.js \
  tests/battle-clarity-v34.test.js
```

This record describes targeted automated verification. Whole-session browser
checks and deployment status are documented separately by the integrating PR.

## Host broadcast: every selected record begins at tick zero

Automatic host viewing now uses the server's latest 12 completed official
records. It downloads one record, verifies its final hash when Web Crypto is
available, and uses the existing bounded frame reader. The host sees a frozen
opening with a three-second countdown, every recorded frame in order at 1×,
and the existing 1.5-second finish plus three-second winner hold. It then moves
to the next available unseen record. The interface says “기록 중계” and
“경기 처음부터”; this is a delayed official broadcast, not another simulation.
No match result, reward, server clock or student's next match waits for it.

The viewer retains no more than two decoded frames at a time. The recent
queue is capped at 12 and the run-local seen-ID set at 256. A failed record is
skipped once with a two-second retry interval. Room pause and a hidden tab
freeze countdown, recorded time, effects and the winner hold. Selecting a live
match or manual replay cancels the automatic reader/request and keeps manual
mode until the teacher turns automatic broadcast back on. Reconnect, a new
run and teardown invalidate old asynchronous replies. Tournament transition
destroys the league viewer through the existing screen lifecycle.

Eight new focused tests cover sequential playback from tick zero, the full
countdown and ending hold, frame/event identity, the two-frame decoder cap,
pause/resume (including KO clock), hidden-tab initial paint, request and decoder
cancellation, hash failure, unavailable records, bounded queue, and run reset.
The combined command below passed 29 tests:

```bash
node --test tests/replay-pause-v37.test.js tests/auto-broadcast-v37.test.js \
  tests/replay-presentation-v24.test.js tests/classroom-ui-v37.test.js \
  tests/classroom-teacher-v35.test.js tests/end-presentation-v26.test.js
```
