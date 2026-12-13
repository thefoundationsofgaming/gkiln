# Position before-trace inventory

## December 12, 2026: run thirty-five

This is a frozen measured standing-scene inventory, not permission to migrate.
The production codec remains unchanged. No fixture is automatically regenerated.

- Capture source: 675b0e0be14d91e811df454d7beb02034ade3177.
- Measurement: Actions run 49065894554, native-diagnostics job 150928008895.
- Fixture commit: fbb191a61e048f8eec7a0b79a72fc28668cbb77f.
- Exact replay: db2e9362979deeed9b8d0ee119e3d62d1cc281ee, run 49066216662.
- Fixture: position-before-trace.json, 88,566 UTF-8 bytes including final LF.
- SHA256: c6740295f60b918a0f8fcd2fa66caca91be1b0934c806c13a38519feca09fe31.
- Negative-zero numeric literals: 378. JSON.parse retains their signs.
- Frozen workspace: 1,473 characters, schema 12, SHA256
  beb34c1f05b5af45f188eb3a44acf340c0ca6a27bdfc817e284765f090838f8c.

The capture reads the original string from z-core-baseline.test.js. It never
writes that file or browser storage. The same source length and hash are required
before replay. The existing oracle data and arithmetic are unchanged.

| Surface | Actual capture path | Frozen observations | Scope boundary |
| --- | --- | --- | --- |
| Placement | createEditorState.moveNode | 3 requests, accepted state and guides | API moves, not a frozen native gesture trace |
| Transforms | composeWorldTransform, worldTransformAffine, projectWorldTransform | 4 complete standing poses and matrices | Static standing hierarchy, not every edited nested transform |
| Camera | setCameraConfig, updateCamera, runtimeCameraView | 3 follow observations | Stationary Slider, no smoothing, bounds, shake or animated camera commands |
| Tile painting | createTilemap, paintTiles, tileCellAt, tilemapColliders | 5 brush, rectangle, erase, flood and eyedropper observations | Explicit disposable two-by-two derivative at Slider pose; no standing tilemap exists |
| Picking | hitTouchNodes | 3 standing centers and 1 empty point | Not every singular, mirrored, nested or resized input case |
| Depth ordering | createRenderer2D on native Canvas | 5 draw calls at each pitch 0, 0.4 and -0.6 | Passive delegated call and matrix observations, not pixel equivalence |
| Magnetic snapping | snapNodePlacement with worldEntries | 4 standing requests with and without Control suppression | Ownership mutations are separately proved in magnetic-target-ties.test.js |
| Physics step | stepPlay | All 121 frames, including zero-time start, with poses, colors and behaviors | Standing drift and overlap scenario, not every force, contact, joint or servo branch |
| Save | serializeScene | Complete actual authored envelope | Old authored chart, not a canonical runtime serialization claim |
| Load | deserializeScene then serializeScene | Reloaded poses and complete resaved envelope | Old authored chart, not a migrated production load |

## Observation contract and closed migration gate

Runtime observations use the same explicit disposable toZUpTransform and
 toZUpBehavior admission as the existing frozen baseline. Save and load retain
the actual old-chart codec outputs. Both are measured, but their charts differ.
A raw old-chart envelope cannot honestly be asserted identical to a new-chart
schema envelope. The exact fixture is retained as evidence, not normalized to
make such an assertion pass.

Before editor/js/project.js can change, add a lossless, explicitly chart-labeled
state observation at the persistence boundary and its replay mapping. Preserve
the raw before envelope separately. The eventual schema 17 production load must
replay the runtime observations WITHOUT the manual admission used by this before
capture. Its saved and reloaded state must compare in the same contract, with
Object.is-sensitive zeros. No tolerance or sign repair is acceptable.

The broader authored inventory still needs measured traces for mutated nested
transforms; dynamic camera moves, zoom, smoothing, bounds and shake; positional
animation and variable bridges; movement and spawn actions; joint, servo, force
and collider state not exercised by this standing scene. Existing passing unit
contracts are not substitutes for frozen before observations of those paths.
These gaps mean the complete migration acceptance inventory is not yet coherent.
No automatic migration, schema publication, new-project ground, existing-project
ground, legacy runtime flag or compatibility engine branch is added in this leg.

## Native ownership and cancellation boundaries

The new vertical suite retains all prior horizontal cases. Reciprocal camera
zoom admits exact displaced height 128 under all three pitches. Complementary
unit-zoom cases hold the delivered quantized height fixed at exact tie 128 while
geometry, target order and modifiers change, then release one screen pixel away.
Literal expected outcomes and Object.is depth-zero assertions stay in the test.
Closing results, including any new harness failures, belong in the build report.

All standing cancellation tripwires and passive post-production delivery waits
remain untouched. A passing repetition is not a universal flake verdict. No
production snap or input defect has been demonstrated by this leg.

Only test-only ci.yml exists. No branch deployment or deployed proof is claimed.
Live proof waits for the separately approved merge. Main and daily-report/ are
untouched. The standing workspace and its durable backups are not rewritten.

## December 13, 2026: run thirty-six

The before contract now separates raw authored envelopes, production persistence
observations, and explicitly admitted canonical runtime observations. It is not
production migration acceptance. No old raw envelope is normalized in place.

### Frozen chart and persistence evidence

- position-persistence-before.json: 8,544 UTF-8 bytes, SHA256
  9cf0ef2f6e9b387559a739de765e76be92561a324b4f48a0673938e977c9dc96.
- Source observations are inherited from the run thirty-five measured fixture.
  The source raw string remains exactly 1,473 bytes with its existing hash.
- The old save and resave envelopes remain separate exact strings. Chart labels
  distinguish authored-XY-old-depth from canonical-XZ-negative-Y-depth.
- Actual Chromium executes serializeScene, deserializeScene, saveWorkspace and
  loadWorkspace with isolated injected storage. Both zero signs are probed on a
  disposable envelope. The real editor storage is not used by that contract.
- Run 49070508684 native diagnostics passed 47 tests, zero failures, including
  the exact 8,544-character persistence wrapper. No fixture regeneration occurs.

### Broader actual Chromium observations

| Surface | Capture and frozen evidence | Measured scope | Remaining boundary |
| --- | --- | --- | --- |
| Nested transforms | position-nested-before.json, 13,127 bytes; measured in run 49070807796 | Root, Wall, Slider and Corner in three levels, three old authored mutations, mirrored and nonuniform scales, all local poses and affine rows, projections at pitches 0, 0.4 and -0.6 | Selected hierarchy requests, not all singular, reparent or editing paths |
| Dynamic camera | position-camera-before.json, 5,939 bytes; measured in run 49071120264 | Seven moving-target steps, per-axis smoothing, offsets, bounds, zoom-to, move-to, follow, seeded shake and actual runtime pitches 0, 0.4 and -0.6 | Runtime pitch is explicitly written through the public mutable camera session. Authored setCameraConfig alone initializes pitch, not an in-session pitch command. No claim that the latter updates an existing session |
| Animation and variables | position-systems-before.json; measured in run 49071553589 | Two positional tracks, five samples, play state and positional read bridge to numeric variables | No complete catalog, expression, rule scheduling or variable-to-position migration replay |
| Movement and spawn | Same systems fixture | One timed move, one owner-local captured birth and velocity, five samples, complete sampled queue state | Spawn and move requests are retained beside the raw source, not preinstalled in a migrated authored project. No recursive birth or unused preset measured acceptance |
| Gravity and servo | Same systems fixture | Rotated root, independent zero-depth channel, gravity with and without position servo, five samples each | Selected force/servo trajectory, not every singular, target-space, tuning or support-plane path |
| Joint and collider | Same systems fixture | Rigid two-body link, unequal masses, five solver/contact samples, endpoint and body state, existing planar circle contact | No new stacking solver. Hinge, slider, motors, recipes and compound collider measured migration acceptance remain open |

SHA256 for nested: 965d08246f862d9b5e2cfb2f5cf673e8446b37ae576211e2e86397086df7e426.
SHA256 for camera: 32ce6ba34e9dfb29d3ed9f5ca29849428f634aa31bc30eb5fe514e0c43260d89.
The systems fixture is 18,637 bytes, SHA256
 a3379bbfca53c5fe3e0346298da588bed9ca63a22fcf91414399b7974cbcb31e.

All runtime before captures still label their explicit disposable basis admission.
The systems capture restarts an actual Chromium process before independent
recapture. Queue segment IDs are process-owned and are retained literally, not
renumbered to make a repeated same-process capture pass. No numeric normalization,
tolerance, replacement DOM, engine dependency or oracle arithmetic change is used.
Mandatory golden assertions compare complete fixture bytes and numeric structure.

### Production startup and the still-closed migration gate

A new isolated-profile diagnostic seeds the untouched original raw string, then
starts the actual editor entry point twice in different Chromium processes. It
uses gkilnCreation.inspect, not a manual basis shim. Poses and retained raw storage
are selected for exact observation; an absent authored root ID is deliberately
not compared as a process-stable identity. The editor creates a session root ID.
The emitted canonicalRuntimeMatch is a gate observation, not a passing migration
assertion. Green diagnostic execution does not mean migration acceptance.

The pre-migration production startup observed Wall at {x:200,y:200,z:0}, whereas
the frozen canonical before pose is {x:200,y:0,z:-200}. Whole-inventory replay
without admission is not established. There is no zero-Z migration bit-identity
verdict. The branch still needs a complete chart-labeled canonical persistence
mapping, broader authored branches listed above, and production editor replay of
the standing and broader traces in the same acceptance harness. Existing unit
transport proofs do not replace these measured migrated-project comparisons.

Therefore editor/js/project.js stays untouched at 26,079 characters and blob
0637c1908156dd804fc3d2643aa18028870b2c60. No automatic migration, new schema
publication or new-project ground is authored. Existing projects get no floor.
No legacy runtime flag, compatibility engine branch or new volumetric stacking
solver is added. The existing planar collision path remains production-owned.

Only tests/position-before-traces.test.js gained tests and harness corrections.
No pre-existing test, tripwire, passive delivery synchronization, fixture or oracle
was removed, disabled or weakened. New harness failures and final suite counts
are recorded in the build report rather than retroactively erased here.

The workflow directory still contains only test-only ci.yml. No branch deployment
exists there, so live proof is not attempted and waits for separately approved
merge. Main, daily-report/, the standing source and its backups are untouched.

## December 13, 2026: run thirty-seven

This leg adds five measured fixtures, not a completed migration inventory.
Every new capture runs in actual Chromium through the existing mounted harness.
Every fixture is retained as exact lossless text with a final LF, plus strict
parsed numeric comparison. No prior fixture or oracle is regenerated.

| Surface | Fixture and UTF-8 bytes | Actual capture and scope | Remaining boundary |
| --- | --- | --- | --- |
| Recursive births and unused presets | position-recursive-persistence-before.json, 24255 | Frozen old admission, prepared candidate, production deserialize/save/resave, signed-zero path ledgers; a birth-only graph and the same graph with old positional leaves | Prepared payload is not admitted canonical runtime. The positional-leaf graph is rejected at the production preset gate |
| Native mechanisms | position-native-mechanisms-before.json, 156598 | Four hinge/slider and motor off/on cases; real editor makeSpawnAction captures internal recipes, compound parts and one-way part; exact raw/save/resave and thirteen shared stepPlay observations | Source is already native XZ. Hinge angular response is absent here, so the separate active fixture is required. No migrated old trace claim |
| Native variable-conditioned position | position-native-variables-before.json, 8060 | Authored condition gates, phase writes, timed move, selected-axis position write and positional variable reads across thirteen shared steps; exact production raw/save/resave | Numeric condition-driven scheduling, not arbitrary variable expressions or old-project migration. The active glide resumes after the instantaneous X write; observed bytes retain that fact |
| Active angular hinge motor | position-active-hinge-before.json, 84318 | Two additional cases with angularResponse true, recipe birth and compound parts; final original-body angles are 0.6888662325690512 without motor and 0.6894480093719275 with motor | Already-native source, not an old-project basis admission or migration verdict |
| Old authored mechanisms | position-old-mechanisms-before.json, 29445 | Four frozen-validator-valid old sources; separate candidate payload, actual production persistence and initial runtime poses without basis admission | Accepted old hinge and compound recipe cases remain canonicalRuntimeMatch false. Old vertical slider and variable-conditioned position cases are rejected |

SHA256, in the table order:

- 35767db1275e486044f10df349266111d03d9abd95d9a8ec4bbfad4b788269d1
- 5714c3127d60eb5fc55d10a73a01423f9df67bfe828e72afba03b4153bd5d1e3
- 41ac99030e1a3f48f3c5687ece369b5a9a1b733ff30745525a9356f908a0c1d0
- 3fd518c88f679f16569629c3eb03285c7a661d20b8aa30eef0cda0cb1a9af9b0
- c95ec085d676a7b3c35a1dfc594ccd8aa3956413890291dc954cb2e858a11a9a

The recursive measurement was captured in Actions run 49075222758. The native
mechanisms were measured in 49075609010, variable schedule in 49075717318,
active hinge in 49076163582, and old mechanism map in 49076312969. Exact replay
of all five fixtures passes the 56-test native job in run 49076575611 with zero
failures and zero skipped tests. Full-suite close counts belong in the build report.

### Precisely measured production gaps

- A valid frozen old recursive graph with dormant moveBy leaves fails production
  with Invalid sequence preset action data. The first new harness incorrectly
  assumed production serializeScene already accepted this old action chart. It
  was repaired to validate old input independently and record the real door.
- The old vertical slider axis {x:0,y:1} fails the current native XZ nonzero-axis
  check with Slider requires RIGID or SPRING mode and a finite nonzero axis.
- The old variable-conditioned moveTo graph fails with Invalid gKILN project
  name or world data.
- Accepted old hinge and compound recipe envelopes retain old runtime poses,
  not the prepared canonical poses. Their map records false, not acceptance.
- Actual production editor startup still reports canonicalRuntimeMatch false:
  Wall is {x:200,y:200,z:0}, expected {x:200,y:0,z:-200}. Identity remains excluded
  from the standing startup comparison because the source has no root ID.

### Closed gate and honest coverage

The five new tests share the mounted Chromium harness with the standing and
broader traces, but that is not yet one coherent migrated acceptance contract.
Complete whole-inventory canonical persistence and old-source runtime replay
are still missing. Recursive births and dormant presets have measured authored
persistence, not complete canonical birth execution. The native mechanisms and
variable schedule are positive controls, not substitutes for migrated old
sources. No zero-Z bit-identity verdict is claimed.

Therefore editor/js/project.js remains exactly 26079 characters, with schema
publication at 98, rejection at 153, normalization at 306/308, deserializeScene
at 312 and direct pose copy at 321. No production codec or engine change is made.
No automatic migration, new schema, new-project ground, migrated floor, legacy
runtime switch, compatibility engine branch, dependency or volumetric solver is
added. Existing planar support stays untouched.

All pre-existing tests, 24 cancellation tripwires, passive delivery synchronization,
frozen oracle arithmetic and standing source bytes remain unchanged. A partial
GitHub editor replacement was detected by immutable readback and repaired with
an exact full-text replacement; the failed intermediate commit remains history.
Only new harness additions were corrected. None were removed or disabled.

The inspected workflow directory still contains only test-only ci.yml. No branch
deployment was proved, so live proof is not attempted. Main, daily-report/ and
standing backups remain untouched. Merge remains a separate owner decision.

## December 13, 2026: run thirty-eight source audit

This audit starts at immutable branch checkpoint
012cdcac899773589a0cc05add8461ef734ff352. It does not close the map.
The distinction below is mandatory: an authored source, an old save/resave,
a prepared payload, and admitted canonical runtime are four different facts.
A native positive control is not evidence of old-project migration.

| Position surface | Retained observation | Canonical persistence or production replay still required |
| --- | --- | --- |
| Placement and magnetic snapping | Standing placement, requests, guides and magnetic observations | Same authored input through canonical save/reload and production replay |
| Local and inherited transforms | Standing transforms plus position-nested-before.json mutations | Persist each mutated hierarchy and compare admitted runtime after reload |
| Camera | Standing follow plus position-camera-before.json raw source and dynamic frames | Canonical saved/resaved moving-camera envelope and production replay of commands |
| Tile painting and tile colliders | Standing disposable tile derivative, paint operations and colliders | Authored tile derivative saved/reloaded canonically with exact runtime mapping |
| Picking and depth ordering | Standing hits and native Canvas calls at three pitches | Replay after production load of canonical saved/resaved input |
| Physics, gravity and servo | Standing frames plus position-systems-before.json forceServo samples | Authored force/servo inputs, canonical save/resave and production runtime mapping |
| Animation and positional variable bridge | Systems animationVariables raw source, requests and frames | Persist requests in authored graph and replay canonical saved/resaved graph |
| Movement and owner-local birth | Systems movementSpawn raw source with separate spawn and move requests | Persist requests as authored actions and replay canonical birth graph |
| Joint and compound collider support | Systems jointCollider frames | Canonical persistence and old-source runtime equivalence, not only static parts |
| Recursive captured births and unused presets | position-recursive-persistence-before.json raw source, prepared payload, old save/resave or exact rejection | Admitted canonical execution with positional leaves and all dormant preset data retained |
| Hinge and slider motors, recipe births, compound and one-way parts | Native mechanisms raw/save/resave and frames; old mechanisms raw, prepared payload and production observation | Native round trips do not establish old-source canonical admission or equivalent traces |
| Active angular hinge | Separate active-hinge native raw/save/resave and frames | Equivalent migrated old source, not just an already-native control |
| Variable-conditioned position schedule | Native variable raw/save/resave and frames; rejected old variable source | Production migration admission and exact replay of old authored schedule |
| Workspace transport and editor startup | position-persistence-before.json old raw/save/load plus explicit disposable basis; isolated startup diagnostic | Whole-inventory canonical workspace map; actual startup canonicalRuntimeMatch true |

No row above is marked complete by inference from a neighboring row. The frozen
standing source and oracle arithmetic stay unchanged. The actual source audit
finds the native movement copier requires moveBy dx and dz, and moveTo x and z.
The old frozen recursive leaf instead has dx and dy. Thus production rejection
of that leaf is consistent with the current native action contract; it is not
evidence that the frozen old graph is invalid. The whole-project migration
boundary remains absent. A prepared payload deliberately has no schemaVersion
and must not be republished as schema 17 to manufacture acceptance.

Migration remains closed. editor/js/project.js is not edited. The whole map
and coherent production replay remain required before any production cutover.
The inspected workflow directory contains only test-only ci.yml. No branch live
proof is authorized by that workflow, and main remains untouched.

### Run thirty-eight measured native recursive execution

- Fixture: position-native-recursive-before.json, 14006 UTF-8 bytes including LF.
- SHA256: 7a123f51dd498f7b24d92d1440229085864d92693f0c357ac3e05cc60dee1ae9.
- Measured from commit 6edcc9c3dfcb6bf9514d09460601cd5bb4190d92 in run
  49080190851, native-diagnostics job 150973218432.
- Exact fixture committed at af4dd31f6ad8559c825a1fdda4ea97593236203c.
- Golden replay and actual mounted proof pass all 57 native diagnostics in
  run 49080541668, native-diagnostics job 150974318405.

This is canonical-native-XZ source and runtime, not migrated old authored data.
The 2375-character raw, saved and resaved strings are independently retained
and byte-identical. The unused preset retains recursive captured templates
and both zero signs. Thirteen dt-zero/fixed-step frames record the recursive
Birth and Leaf; frame twelve Leaf is {x:6,y:5,z:-2.666666666666667}. Every
fixture byte and numeric leaf is compared, without tolerance or sign repair.
Recapture uses genuinely different Chromium processes, not a module reset.

Actual editor startup retains the native authored world and unused catalog
exactly and leaves the raw source untouched. A trusted native Play click then
produces a moving Leaf through the mounted editor; Stop leaves the authored
world unchanged. The emitted native result is nativeStartupMatch:true,
recursiveBirthExecuted:true, authoredUnchanged:true, oldProjectMigration:false.
Wall-clock mounted Play is a positive execution check, not the deterministic
frame golden; the thirteen-frame shared-pass capture is the separate golden.

The new test initially used worldStart on born descendants. Production defines
that trigger as a global first-frame edge, not a per-birth event. Only the new
test was corrected to ordinary after triggers. Its first mounted DOM-click
probe stalled; trusted Input.dispatchMouseEvent activation makes it pass. No
production semantic was changed, and all pre-existing tests stay intact.

The complete old-source startup diagnostic STILL emits canonicalRuntimeMatch
false, with old Wall {x:200,y:200,z:0} versus canonical {x:200,y:0,z:-200}.
The native positive control does not close any old-project canonical row by
inference. Whole-inventory persistence and coherent old-source production
replay remain open, so the migration gate remains closed at unchanged
editor/js/project.js. No zero-Z bit-identity migration verdict is claimed.

## December 13, 2026: run thirty-nine measured canonical persistence maps

Four surface groups now have separate old production observations and canonical
native persistence controls. These are NOT automatic old-project admission.
No whole-inventory row is closed by a native control. All fourteen production
migration acceptance rows remain open.

Measurement: commit 1b0e994f79ae50415eaf52bed0bf9849459d3975, Actions run
49087818989, native-diagnostics job 150997301669: 61 pass, zero failures.
The first three maps were also measured in run 49087698709, job 150996921000:
60 pass, zero failures. Their complete strings match across those runs.
Mandatory golden replay is added separately; closing results are in the report.

| Group advanced | Frozen map | UTF-8 bytes including LF | Measured boundary |
| --- | --- | --- | --- |
| Nested transforms | position-canonical-nested.json | 48089 | Three original mutated hierarchy envelopes, old save/resave, canonical save/resave, every local pose, affine row and three pitch projections |
| Tile painting and colliders | position-canonical-tiles.json | 107555 | Five actual paint operations on a named disposable old-chart derivative; complete tile data, collider poses/shapes and both persistence charts |
| Picking and depth ordering | position-canonical-picking-depth.json | 21578 | Four points and delegated native Canvas calls at pitches 0, 0.4 and -0.6, before and after canonical reload |
| Camera | position-canonical-camera.json | 27918 | Independently old-validator-admitted camera derivative, separate canonical configuration, persisted envelopes and seven dynamic command samples after fresh decode |

SHA256 in table order:
- aadbb74d85b6abf7c270728396cc7ad4287f2d19d10cdf8f31578d82e8685195
- b27518322fdc2e1663c64e7ca0a4ccc2f6f6472d37bcbe83f598f1350dcb7f2d
- 7bd87135edcd03cb2fffc3de003abd0e2ffd5beda7791370e5730add45671d11
- 1a57b5ed0d43a61fc824a16ae21b36a494cd7814c525672987aeb420fbefe765

The new test file is position-canonical-map.test.js. Each map compares complete
capture text across genuine Chromium process restarts, complete old saved and
resaved strings, complete canonical saved and resaved strings, and strict parsed
numeric structure. Before/reloaded canonical runtime observations match exactly.
No tolerance, JSON re-encoding of a golden, or signed-zero normalization is used.
The raw source, old production runtime, explicit basis admission and canonical
native save/reload remain distinct fields. All ten measured old production
cases record canonicalRuntimeMatch false. No prepared payload is given a schema.
Camera commands remain explicit replay requests, not newly authored rules.
These controls do not establish the actual old-source editor acceptance path.

| Fourteen-group accounting | Production migration boundary still open |
| --- | --- |
| Placement and snapping | Persisted placement requests/guides and production old-source replay |
| Nested transforms | New measured persistence control; production old-source admission and equivalent edited hierarchy replay |
| Camera | New persisted dynamic control; authored command graph and actual old-source production replay |
| Tiles | New painted persistence control; actual old-source production replay of tile operations and support |
| Picking/depth | New post-reload native observations; actual old-source production acceptance at the same pitches |
| Physics/gravity/servo | Authored force/servo inputs through canonical persistence and actual old-source runtime |
| Animation/variables | Persist requests as authored rules and replay the canonical saved graph through the real door |
| Movement/births | Persist move/spawn requests as authored actions and prove old-source owner-local births |
| Joints/compound support | Canonical persistence and equivalent old-source solver/contact traces |
| Recursive presets | Old dx/dy positional leaves and dormant catalogs through actual canonical admission |
| Motors/recipes | Old hinge/slider/compound recipes, including rejected old vertical slider axis |
| Active hinge | Equivalent old-source execution, not the native active-hinge control |
| Variable scheduling | Rejected old conditioned-position source through production admission and exact schedule |
| Workspace startup | Coherent whole-inventory map and actual startup canonicalRuntimeMatch true |

Actual startup in job 150997301669 remains canonicalRuntimeMatch false, with
Wall {x:200,y:200,z:0} versus {x:200,y:0,z:-200}. Production project.js is still
26079 characters, blob 0637c1908156dd804fc3d2643aa18028870b2c60. Its publication,
rejection, preset, normalization, deserializeScene and direct pose copy remain
at lines 98, 153, 281, 306/308, 312 and 321. The whole-inventory acceptance
contract is not coherent, and no zero-Z bit-identity migration verdict exists.
The migration gate stays closed before any production codec edit. Existing
projects acquire no floor. New-project ground is not introduced in this leg.

The test-only native job now also runs these maps. The frozen oracle, standing
workspace, existing tests and passive cancellation instrumentation are unchanged.
No deployment workflow was added. Live proof waits for the separately approved
merge; main and daily-report/ remain untouched.

## December 13, 2026: run forty persisted authored graphs and real admission rows

This leg adds four measured native persistence controls. Explicit detached basis
admission stays distinct from actual old-source production admission. None of
fourteen whole-runtime migration acceptance rows closes.

| Group advanced | Frozen fixture | UTF-8 bytes including LF | SHA256 |
| --- | --- | --- | --- |
| Placement/snapping | position-canonical-placement.json | 33701 | 8eb17878d76627e6e39b9c0d120b58cfc8b4e9e0ac3c9a0b7f26943b8323a00b |
| Physics/gravity/servo | position-canonical-forces.json | 24610 | fbb6ea61752ca1bf435767e221d14a17fef28c51952bf2d3a67cb08ef2e78aa5 |
| Animation/variables | position-canonical-animation.json | 51157 | b3bb770a56a651cdb76ba160010a1a69cd969c8042afcb9c187dd99e5817d5b3 |
| Movement/births | position-canonical-movement.json | 75764 | 14b1fe5684e65832f287e26a3729163d6b714df29f5ceb1b09db1d33bd95c447 |

Placement records three actual moveNode requests, suppression, transient guides,
old/canonical save-resave envelopes and runtime poses. Requests and guides remain
evidence, not authored project rules. Force records both frozen sources, five
dynamic samples and exact equality with the existing frozen canonical arithmetic.
Animation now persists playAnimation and position-to-variable requests as an
independently old-validator-admitted rule graph. Its saved canonical graph runs
through the real production decoder and frame passes for 76 samples. The old
production graph is accepted but its dynamic runtime does not match canonical.
Movement likewise persists move/spawn requests as rules, with 76 frame samples,
owner-local births and complete literal queue identities. Its old graph is
rejected as invalid world data; the canonical native saved graph executes.

Every new golden compares complete fixture text and strict numeric structure,
without tolerance or zero normalization. Placement, force and animation use two
genuine Chromium processes. Movement uses four: independent original and reload
trajectories, repeated independently. Queue identities are process-owned, never
renumbered. The 1473-character standing schema 12 source remains byte-exact at
beb34c1f05b5af45f188eb3a44acf340c0ca6a27bdfc817e284765f090838f8c.

Measurement evidence: Actions 49091848842 native job 151009925075, 63 pass,
zero fail; Actions 49092768421 native job 151012823436, animation 1 pass plus
standing/native 64 pass, zero fail; Actions 49092984695 native job 151013492994,
animation/movement 2 pass plus standing/native 64 pass, zero fail. Closing
mandatory-golden CI is separate from these measurement jobs.

### Fourteen real initial admission rows, not a whole-runtime acceptance contract

position-production-contract.test.js calls the actual editor deserializeScene
without a production admission shim. Expected canonical initial poses come from
independently validated old inputs and an unversioned candidate payload. No
candidate is relabeled with a published schema. Missing dynamics and narrower
source derivatives remain explicit. The original initial-admission fixture,
position-production-admission.json, is 158532 bytes including LF, SHA256
a8e10e2aa4b2e675999cab43e4a71ad87818cbe7bf93ea2844c95be7c13d7a9b.
Actions 49092241352 native job 151011159027 passes 64 of 64: fourteen rows,
24 case observations, 21 accepted, zero canonical initial-pose matches and three
rejection observations. Unknown schemas 0, 18 and 99 reject. This initial map is
historical evidence; the additional expanded observation folds in the newly
persisted animation and movement graphs without removing the original assertion.
Neither initial map is whole-inventory dynamic runtime acceptance.

| Group | Capture control at this checkpoint | Remaining production acceptance |
| --- | --- | --- |
| Placement/snapping | New three-request frozen map | Canonical old-source admission and edited placement runtime |
| Nested transforms | Prior frozen map retained | Canonical admission and equivalent edited hierarchy execution |
| Camera | Prior frozen map retained | Authored command graph and equivalent dynamic replay |
| Tiles | Prior frozen map retained | Old-source paint operations and existing planar support |
| Picking/depth | Prior frozen map retained | Old-source native picking and draw order at identical pitches |
| Physics/gravity/servo | New two-source frozen map | Canonical old-source admission and dynamic equivalence |
| Animation/variables | New persisted authored rule graph and 76 frames | Old-source canonical admission and equivalent dynamic trace |
| Movement/births | New persisted graph, births and literal queues | Rejected old move graph and canonical owner-local equivalence |
| Joints/compound support | No new capture map | Canonical persistence and equivalent solver/contact traces |
| Recursive presets | No new capture map | Old dx/dy leaves, dormant catalogs and recursive execution |
| Motors/recipes | No new capture map | Old hinge/slider/compound recipe runtime |
| Active hinge | No new capture map | Equivalent old-source active angular execution |
| Variable scheduling | No new capture map | Rejected conditioned source and exact schedule |
| Workspace startup | No new capture map | Mounted canonical match and coherent whole-inventory replay |

### Failure evidence, exact source diagnosis and closed migration gate

Actions 49091427678 native job 151008610699 has 63 tests, 59 pass and four
failures. Cancellation repetition 0, the first target-tie case and the initial
standing trace fail before Chrome exposes DevTools at their existing 20-second
startup deadline. Full logs were captured before changes. These launch failures
do not establish a cancellation-semantic regression. The fourth failure is a
new force-harness defect: JSON re-encoding erased fourteen negative-zero expected
leaves. Exact fixture-text transport fixes that assumption; no frozen data or
arithmetic changed. CI now serializes test files. All existing assertions,
timeouts, delivery instrumentation, eight passive cancellation repetitions,
forced callback-entry ownership and 24 target/anchor tie cases remain enabled.
A passing repeat does not erase the failure or prove delivery can never fail.

Actual mounted startup in job 151008610699 still emits canonicalRuntimeMatch
false: Wall {x:200,y:200,z:0}, expected {x:200,y:0,z:-200}. The inspected real door
normalizes to schema 17 at project.js 306/308, then directly copies transforms
at 321 after deserializeScene 312/313, without authored basis transport. The
publication remains at 98, unknown-schema rejection at 153, preset rejection at
281 and generic invalid-world rejection at 285. Old move grammar meets the
native copyMoveAction gate at 268. The old vertical slider axis has no native
XZ magnitude at src/joints.js 113-117 and is rejected at 117. No production fix
is made. project.js remains 26079 characters and blob
0637c1908156dd804fc3d2643aa18028870b2c60.

Eight groups now have measured native persistence controls; six still lack a
new capture map. Zero of fourteen whole-runtime production rows close. No
coherent whole-inventory runtime or zero-Z bit-identity verdict exists, so the
migration gate stays closed before any production codec edit. The candidate
codecs, new-project defaults and floor policy remain unchanged. No existing
project acquires a floor. No legacy runtime flag, engine compatibility branch,
dependency or new stacking solver is introduced. The workflow remains test-only;
live proof waits for a separately approved merge. Main and daily-report/ remain
untouched. No pre-run test is edited, removed or disabled.

### Run forty expanded authored initial-admission measurement

Actions 49093430397 native job 151014890558 passes the animation/movement step
2 of 2 and the standing/admission step 65 of 65, zero failures. The expanded
fourteen-row initial map adds the actual persisted authored animation/read and
move/spawn graphs while retaining the original frozen assertion. It records
26 case observations: 22 accepted with zero canonical initial-pose matches and
four rejection observations. These include the newly persisted old move graph,
which is rejected as invalid world data. They are not 26 unique projects and
are not whole-runtime migration acceptance. The expanded frozen fixture is
position-production-expanded.json, 166609 UTF-8 bytes including LF, SHA256
010cc5e5c2ab9c6c80edfacedddd76b8db82dbdf5e047c60d4f12d6b5cd0632e.
Mandatory replay compares complete bytes and strict numeric structure after a
genuine Chromium restart. Six missing capture maps and all fourteen dynamic
production migration gates remain open. The production codec remains unchanged.

## December 13, 2026: run forty-one capture controls, not production migration

The six formerly missing map paths now have measured, committed envelope/runtime
controls. This is not a claim that fourteen whole-runtime migration rows close.
The first eight groups retain their earlier frozen controls without fixture edits.
Old authored input, actual old production admission, independent native controls
and same-source prepared disposable admission are distinct charts and verdicts.

| Group | Frozen capture evidence at this checkpoint | Remaining old-source production acceptance |
| --- | --- | --- |
| Nested transforms | Existing position-canonical-nested.json unchanged | Canonical admission and edited hierarchy execution |
| Tiles | Existing position-canonical-tiles.json unchanged | Old-source paint operations and planar support equivalence |
| Picking/depth | Existing position-canonical-picking-depth.json unchanged | Old-source native picking and identical-pitch draw order |
| Camera | Existing position-canonical-camera.json unchanged | Authored graph and equivalent dynamic replay |
| Placement/snapping | Existing position-canonical-placement.json unchanged | Canonical admission and edited placement runtime |
| Physics/gravity/servo | Existing position-canonical-forces.json unchanged | Canonical old-source admission and dynamic equivalence |
| Animation/variables | Existing position-canonical-animation.json unchanged | Old-source canonical admission and equivalent dynamic trace |
| Movement/births | Existing position-canonical-movement.json unchanged | Rejected old move grammar and owner-local equivalence |
| Joints/compound support | New position-canonical-joints.json; shared compound-parts and recipe observations in position-canonical-motors-recipes.json and position-admitted-motors-recipes.json | Rigid circle-contact control and compound birth observations do not prove all support traces through the old production door |
| Recursive presets | New position-canonical-recursive-presets.json and position-admitted-recursive-presets.json | Actual old dx/dy preset rejection remains; prepared payload is not automatic admission |
| Motors/recipes | New position-canonical-motors-recipes.json and position-admitted-motors-recipes.json | Actual old vertical slider rejection and equivalent whole-runtime old-source replay |
| Active hinge | New position-canonical-active-hinge.json and position-admitted-active-hinge.json | Actual old-source basis admission and frozen-before dynamic equivalence |
| Variable scheduling | New position-canonical-variable-scheduling.json and position-admitted-variable-scheduling.json | Actual conditioned old command rejection and whole schedule equivalence |
| Workspace startup | New position-canonical-workspace.json | Actual old mounted startup remains canonicalRuntimeMatch false; dynamic wall-clock replay is separate |

New canonical control file lengths including LF, in joint, motor, hinge, variable,
recursive and workspace order: 18274, 286893, 151818, 11630, 27925 and 18154 bytes.
New same-source prepared file lengths in motor, hinge, variable and recursive
order: 128177, 37029, 25561 and 45027 bytes. All are ASCII fixture text. Expected
frames cross DevTools as exact fixture text, never ordinary JSON re-encoding.
Tests compare entire golden bytes plus strict numeric structure with both zero
signs. Genuine Chromium process recapture is mandatory for literal comparisons.

Measurement Actions 49097232736 native job 151026933183 passes the original
standing/admission step 65 of 65, zero failures, cancelled or skipped. Its startup
probe retains the raw 1473-character schema 12 source and three children. Old Wall
remains {x:200,y:200,z:0}; the explicitly admitted native startup matches
{x:200,y:0,z:-200}. Neither source acquires a floor. The original workspace hash
beb34c1f05b5af45f188eb3a44acf340c0ca6a27bdfc817e284765f090838f8c is unchanged.

The stronger prepared-envelope check initially fails two new tests in Actions
49097759430. Before semantic changes, Actions 49098066651 captures full traces.
Committed position-prepared-replay-order-evidence.json retains the exact first
failure. Both failures have zero strict numeric differences and thirteen hinge
record property-order differences. referenceAngle is inserted after motor fields
by one constructor, before them by another. Only the new test's broken key-order
assumption is corrected. Both raw record orders remain in the new goldens;
strict Object.is numeric comparisons and byte-exact golden replay are mandatory.
No pre-run test, fixture, oracle arithmetic or deadline is changed or disabled.
Actions 49098512822 native job 151031021107 then passes all six early map tests.
Same-source prepared maps retain three motor/slider/recipe sources, one active
hinge source, one variable source and two recursive sources, each with thirteen
frames. They use the committed preparation kernel and an explicitly disposable
schema 17 native-door envelope. This is not a production migration or a claim
that those frames match every frozen pre-cutover execution trace.

All fourteen old-source dynamic production acceptance rows remain open. The
production fix is not shipped: editor/js/project.js remains 26079 characters,
blob 0637c1908156dd804fc3d2643aa18028870b2c60. Validation at 313 and direct pose
copy at 321 still lack authored basis transport after normalization at 306/308.
Old move/preset/world gates remain at 268, 281 and 285. src/joints.js 113-117
still rejects an old vertical slider with zero native XZ magnitude. Unknown
schemas 0, 18 and 99 remain rejection cases. No whole-inventory dynamic old-door
or zero-Z bit-identity proof exists. Therefore automatic migration, schema and
default changes remain gated. Existing projects receive no floor. No legacy flag,
compatibility branch, genre logic, dependency or volumetric stacking solver is
added; existing planar support is untouched. Only test CI exists, so no live
proof is attempted and main is not merged. Main and daily-report/ are unchanged.
Closing full-suite and repeat counts are recorded in the build report.

### Run forty-one paused cancellation tripwire remains open

A completed full-suite check exposed a separate failure after the earlier native
map step had passed: Actions 49096554080 test job 151024792371 closes 3366 tests,
3365 pass, one fail, zero cancelled or skipped. Paused multi-touch retirement at
pitch 0.4, layoutLost false and ending cancel observes activeCount 2 instead of 0
at tests/mounted-browser.test.js 991. This is not a DevTools launch timeout.
The original failure and full summary are preserved before instrumentation in
position-run41-paused-cancellation-evidence.json. That original test did not log
native delivery timing, so no cause is inferred from the assertion alone.

New paused-touch-diagnostics.test.js retains all eighteen original retirement
case assertions and deadlines in separate diagnostic repetitions. Passive event
entry and CDP send/ack traces are logged without adding waits, changing engine
semantics or editing the original test. Actions 49099599844 native job 151034441642
passes 18 of 18, zero failed, cancelled or skipped. In the formerly failing case,
trusted pointercancel and lostpointercapture entries for both pointers precede
the successful sample with activeCount 0. The exact observation is committed as
position-run41-paused-delivery-observation.json. A passing repeat does not explain
the failed delivery or close passive synchronization. No cancellation fix is
claimed. All standing tripwires remain enabled. Closing branch counts belong to
the build report; production transport and migration remain gated.


### December 13, 2026: run forty-two actual old-source dynamic checkpoint

The mounted editor imports the actual production project module and feeds all
26 frozen source observations through deserializeScene without preparation.
Twenty-two admit; each executes thirteen fixed Play samples before and after
save/load, for 286 samples per pass. Four reject at the actual old-source door.
The raw traces and strict difference evidence are in
[position-run42-old-source-dynamic-evidence.json](position-run42-old-source-dynamic-evidence.json).
The diagnostic's scope is fixed Play passes, not mounted wall-clock delivery,
editing operations, camera adapter execution, native picking or draw order.
Schedule callbacks are counted rather than externally executed.

| Surface | Admitted / rejected observations | Fixed samples per pass | Actual door divergence and remaining proof |
| --- | --- | --- | --- |
| Nested transforms | 3 / 0 | 39 | First Wall Y remains 200 instead of canonical 0 at project.js 321; hierarchy edit equivalence unproven |
| Tiles | 5 / 0 | 65 | Same old Wall pose copy at 321; paint operations and planar support equivalence unproven |
| Picking/depth | 1 / 0 | 13 | Same old Wall pose copy at 321; identical-pitch picking and draw order unproven |
| Camera | 1 / 0 | 13 | Same old Wall pose copy at 321; authored camera graph and adapter replay unproven |
| Placement/snapping | 1 / 0 | 13 | Same old Wall pose copy at 321; edited placement runtime unproven |
| Physics/gravity/servo | 2 / 0 | 26 | First root rotation.y stays 0 instead of canonical 0.2 at 321; equivalent canonical force/servo traces unproven |
| Animation/variables | 2 / 0 | 26 | First actor Y stays -11 instead of canonical -0 at 321; authored canonical animation/read equivalence unproven |
| Movement/births | 1 / 1 | 13 | Base actor Y stays -11 instead of -0 at 321; authored move graph rejects through 268/285; owner-local canonical births unproven |
| Joints/compound support | 1 / 0 | 13 | Initial control includes +0 versus canonical -0 at root position.z, 321; no nonzero initial pose difference established by that control; support/contact equivalence unproven |
| Recursive presets | 1 / 1 | 13 | Dormant catalog has planned absent transforms versus runtime defaults, not a proven numeric pose defect; executable old dx/dy preset rejects through 268/281; recursive canonical execution unproven |
| Motors/recipes | 2 / 1 | 26 | First root Y stays 7 instead of -0 at 321; old vertical slider rejects at src/joints.js 113-117; motor/compound recipe equivalence unproven |
| Active hinge | 1 / 0 | 13 | First root Y stays 7 instead of -0 at 321; equivalent old-source angular runtime unproven |
| Variable scheduling | 0 / 1 | 0 | Conditioned-position source rejects through 268/285; canonical schedule unproven |
| Workspace startup | 1 / 0 | 13 | Wall Y stays 200 instead of 0 at 321; original mounted startup remains separate from these fixed samples and does not become canonical |

All fourteen whole-runtime old-source production acceptance rows remain open.
False initial snapshot-match flags do not by themselves distinguish absent
optional fields, signed-zero differences and nonzero pose differences; the table
does. No candidate payload is substituted for actual old-source admission.
Unknown schemas 0, 18 and 99 still reject, with assertions unchanged.

The new test initially assumed raw joint record key insertion order survived a
constructor/resave boundary. Actions 49131205810 native job 151134492843 captures
full evidence before repair: Motors/recipes case zero and Active hinge case zero
each have thirteen referenceAngle insertion-order differences and zero strict
value differences. Commit 205ef8c retains both orders. The test-only repair in
7590f9b freezes every measured raw frame byte independently and strictly compares
all replay values including both zero signs. No original assertion, test,
fixture data or arithmetic is removed, disabled or relaxed. Closing CI counts
are in the build report.

Production project.js remains 26079 characters, blob
0637c1908156dd804fc3d2643aa18028870b2c60. The real door still normalizes at
306/308, validates at 312/313 and directly copies at 321. src/joints.js and both
candidate codecs are untouched. The complete canonical old-source dynamic
contract and zero-Z bit identity are not proven; production transport,
automatic migration and new-only removable ground remain gated. Existing
projects receive no floor. No legacy flag, compatibility branch, genre logic
or new volumetric stacking solver is added; planar support is unchanged.

Passive touch diagnostics repeat three complete eighteen-case executions per
native job without changed deadlines or waits. The instrumented evidence run
passes 54/54 and captures no new failing cancellation observation. The preserved
mounted-browser.test.js 991 failure remains unresolved, cause unknown. The
24 standing tripwires remain enabled. Only test CI exists; live proof waits
for separately approved deployment/merge. Main and daily-report/ are untouched.


### December 13, 2026: run forty-three typed-contract verdicts

The eighteen-check run43 authored audit is added without modifying the prior
evidence. Actions 49143604942 passes its early audit step. For each group below,
the measured authored pose transport is coherent with the committed canonical
expectation, including optional absence and signed zero. The audit also visits
recursive births and invariant scalar rule envelopes. It does not prove the
complete dynamic contract, actual old-source canonical admission, or before-trace
equivalence. Each whole-runtime production row is still OPEN, not a confirmed
match and not a proven mathematical failure.

| Group | Prior admitted/rejected | Authored transport | Production row and missing proof |
| --- | --- | --- | --- |
| Placement/snapping | 1/0 | Coherent for measured authored data | OPEN: Edited placement and snap-guide equivalence |
| Nested transforms | 3/0 | Coherent for measured authored data | OPEN: Equivalent edited hierarchy execution |
| Camera | 1/0 | Coherent for measured authored data | OPEN: Authored camera graph and adapter replay |
| Tiles | 5/0 | Coherent for measured authored data | OPEN: Old-source paint operations and planar support |
| Picking/depth | 1/0 | Coherent for measured authored data | OPEN: Picking and draw order at identical pitches |
| Physics/gravity/servo | 2/0 | Coherent for measured authored data | OPEN: Canonical force and servo frame equivalence |
| Animation/variables | 2/0 | Coherent for measured authored data | OPEN: Authored animation and scalar-read equivalence |
| Movement/births | 1/1 | Coherent for measured authored data | OPEN: Move grammar and owner-local canonical births |
| Joints/compound support | 1/0 | Coherent for measured authored data | OPEN: Signed-zero initial state and support/contact equivalence |
| Recursive presets | 1/1 | Coherent for measured authored data | OPEN: Absent-transform defaults and recursive dx/dy execution |
| Motors/recipes | 2/1 | Coherent for measured authored data | OPEN: Vertical slider admission and motor/recipe equivalence |
| Active hinge | 1/0 | Coherent for measured authored data | OPEN: Equivalent old-source angular execution |
| Variable scheduling | 0/1 | Coherent for measured authored data | OPEN: Conditioned-position admission and executed schedule |
| Workspace startup | 1/0 | Coherent for measured authored data | OPEN: Canonical production startup and mounted wall-clock scope |

The counts above remain the actual run42 observations, not new admissions. The
new tests cover their fourteen groups and twenty-six sources but do not rerun a
changed production fix. Unknown schemas 0, 18 and 99 still reject. The original
workspace is schema 12, 1473 characters, SHA256
beb34c1f05b5af45f188eb3a44acf340c0ca6a27bdfc817e284765f090838f8c.

A newly committed strict witness uses position-canonical-nested.json case zero.
Both its old raw source and existing canonical saved control publish schema 17.
The native Wall {x:200,y:0,z:-200} becomes {x:200,y:-200,z:-0} if treated as old
authored data again. No candidate is newly relabeled for this witness. A
seam-only unconditional transport while serializeScene still publishes 17 is
therefore not a coherent persistence fix. This does not prove that the requested
coordinated cutover is impossible. The missing proof is the single-chart
admission/save/reload contract together with exact per-system dynamic replay.

No production fix is shipped: project.js remains 26079 characters and blob
0637c1908156dd804fc3d2643aa18028870b2c60. The serializer publication at 98,
move gate 268, preset gate 281, generic gate 285, deserialize validation 312/313
and pose copy 321 remain. joints.js 113-117 still rejects the old vertical
slider. Both candidate codecs are unchanged. canonicalRuntimeMatch:false is
not promoted to true; nativeStartupMatch:true is a separate existing control.

No automatic migration, schema change, ground default or floor for existing
projects is authored. Editing, camera, native picking/draw order, planar support,
wall-clock scope and complete before-trace identity remain unclosed. Only test
CI exists, so no live proof is attempted. Main and daily-report/ are untouched.
The passive diagnostic is repeated without added waits or changed deadlines.
The original cancellation failure remains preserved and unexplained; final
repeat and full-suite counts belong to the build report.

### December 13, 2026: run forty-four prospective paired persistence

The isolated candidate in src/z-up-persistence-contract.js pairs schema 18
canonical publication with old authored admission. It is not imported by the
editor or player. The schema 17 native-validator envelope adapter is explicit
proof scaffolding, not a production transport flag or compatibility engine.
Actions 49149235878 candidate step passes 19/19: seventeen contract checks cover
all fourteen groups and twenty-six frozen sources, plus independent Chromium
movement/birth and force/servo replay. All twenty-six candidate sources admit,
retain their exact authored canonical initial poses, and resave identically.
Each executes thirteen fixed Play samples before and after reload. This is
self-replay scope, not the complete before-trace or mounted-runtime contract.
The Wall witness saves as canonical 18 and reloads {x:200,y:0,z:-200}; both zero
signs and zero-depth canonical save identity remain exact. Raw paired dynamic
observations are printed before strict comparisons, and goldens stay unchanged.

| Group | Candidate evidence | Production whole-runtime verdict and remaining proof |
| --- | --- | --- |
| Placement/snapping | One source, exact initial pose and fixed Play resave | OPEN: project.js 321 still copies old chart; edited placement and snap guides unproven |
| Nested transforms | Three sources, exact initial poses and fixed Play resave | OPEN: project.js 321; equivalent edited hierarchy execution unproven |
| Camera | One source, exact initial pose and fixed Play resave | OPEN: project.js 321; authored camera graph and actual adapter replay unproven |
| Tiles | Five sources, exact initial poses and fixed Play resave | OPEN: project.js 321; paint operations and planar support equivalence unproven |
| Picking/depth | One source, exact initial pose and fixed Play resave | OPEN: project.js 321; identical-pitch picking and draw order unproven |
| Physics/gravity/servo | Two sources, fixed Play resave plus ten independent golden force/servo steps | OPEN: project.js 321; candidate golden replay is not production old-source admission |
| Animation/variables | Two sources, exact initial poses and fixed Play resave | OPEN: project.js 321; independent authored animation and scalar-read equivalence unproven |
| Movement/births | Two sources admit; 76 independent golden movement/birth frames retain literal queue identities in fresh Chromium processes | OPEN: production move grammar still rejects through 268/285; complete production owner-local births unproven |
| Joints/compound support | One source, exact initial pose and fixed Play resave | OPEN: project.js 321; complete contact/support and signed-zero runtime equivalence unproven |
| Recursive presets | Two sources admit with fixed Play resave | OPEN: old dx/dy still rejects through 268/281; recursive production execution and absent-transform defaults unproven |
| Motors/recipes | Three sources admit with fixed Play resave, including old vertical slider | OPEN: joints.js 113-117 still validates old axis before transport; complete motor/recipe frames unproven |
| Active hinge | One source, exact initial pose and fixed Play resave | OPEN: project.js 321; independent old-source angular runtime equivalence unproven |
| Variable scheduling | One source admits with fixed Play resave | OPEN: production conditioned-position grammar still rejects through 268/285; callbacks are counted, not executed |
| Workspace startup | One immutable old source, exact authored pose and fixed Play resave | OPEN: project.js 321; actual mounted canonical startup and wall-clock scope unproven |

Zero whole-runtime production rows close. The candidate demonstrates that the
schema-discriminated paired boundary can avoid repeated transport, not that
production cutover is complete. project.js 98, 268/281/285, 312/313 and 321,
joints.js 113-117, both old candidate codecs, frozen source bytes and arithmetic
are unchanged. No grammar-only or slider-only relaxation is shipped: admission
must transport before native validation as one coordinated production change.
The full fourteen-row contract and adapted production replay remain the gate.
Automatic migration and new-only removable ground are not wired; existing
projects receive no floor. Planar collider support is untouched. No legacy
runtime flag, genre knowledge, dependency or volumetric stacking solver is added.

Passive Chromium exit instrumentation retains the original magnetic assertion
and 5000ms deadline. Actions 49148708102 dedicated magnetic suite passes 36/36:
36 code-zero exits, no signals, forced cleanup or deadline events. Durations
from shutdown request to exit range 64.396 to 96.522ms. The prior intermittent
red remains unexplained, neither a proven harness race nor a proven product
fault. No broken-assumption test repair is justified. The older paused cancel
failure remains open; three unchanged passive observations remain in CI. All
24 standing tripwires remain enabled. Final full-suite, real-door and watch
counts are reported in the build report, not inferred from candidate passes.
The standing workspace remains schema 12, 1473 characters, SHA256
beb34c1f05b5af45f188eb3a44acf340c0ca6a27bdfc817e284765f090838f8c.
Only ci.yml is present in this branch's workflow directory, so no branch live
proof is attempted. Main and daily-report/ are untouched.




### December 13, 2026: run forty-five actual production admission

Public validation/publication/construction now share src/z-up-persistence-contract.js
through the immutable native primitive table. Supported old charts validate and
transport once; canonical 18 bypasses transport and publication writes 18.
project.js public doors are at 393, 401 and 409. The native pose copy at 321
now receives canonical data. The old move/preset/conditioned grammar and slider
axis are transported before native validation, not relaxed inside the runtime.
The frozen schema17 codecs, source fixtures, oracle arithmetic, joints and planar
collider support remain unchanged. Sharing's supported-schema guard now passes
both old authored and canonical data to this same public boundary.

Actions 49159082125 production job 151223445647 proves all fourteen admission
rows: 26 accepted, zero rejected, every constructed initial pose equals frozen
canonical expectation with only constructor defaults added, exact resave and
338 fixed Play samples per pass before/after reload. A fresh Chromium process
repeats 415985 observation bytes, SHA256
fb1978ce46cd23eb80da1255496268d70af01d1c151ba01d75b45cd5b7ebc33d.
This closes each admission/runtime-initial-state subcontract below. It does not
turn thirteen fixed self-replay samples into complete group dynamic acceptance.
The new diagnostic deliberately emits wholeRuntimeAcceptance false on every row.

| Group | Actual accepted/rejected; fixed samples per pass | Admission verdict | Whole-runtime verdict and exact remaining scope |
| --- | --- | --- | --- |
| Placement/snapping | 1/0; 13 | CLOSED: canonical constructed initial state and exact resave | OPEN: edited placement and snap guides through editor/js/editor-state.js:569, not exercised by fixed Play |
| Nested transforms | 3/0; 39 | CLOSED | OPEN: edited hierarchy/reparent execution through editor/js/editor-state.js:507 |
| Camera | 1/0; 13 | CLOSED | OPEN: authored commands and adapter replay at src/play-camera.js:242/276; fixed trace camera callback is a no-op |
| Tiles | 5/0; 65 | CLOSED | OPEN: paint requests through editor/js/editor-state.js:105 and existing planar support equivalence |
| Picking/depth | 1/0; 13 | CLOSED | OPEN: identical-pitch native picking and sorted draw traversal at src/renderer2d.js:89/117; fixed Play does neither |
| Physics/gravity/servo | 2/0; 26 | CLOSED | OPEN whole-group scope: ten independent production golden steps now match exactly; universal frozen before-trace parity remains unproven |
| Animation/variables | 2/0; 26 | CLOSED | OPEN: independent authored animation/scalar-read trajectory, not just thirteen-sample self replay |
| Movement/births | 2/0; 26 | CLOSED, including formerly rejected move graph | OPEN whole-group scope: 76 independent production movement/birth frames and literal queue identities now match; complete inventory before-trace parity remains unproven at spawn execution src/systems/rules.js:254 |
| Joints/compound support | 1/0; 13 | CLOSED, exact zero signs included | OPEN: complete contact/support and solver traces through src/joints.js:389/424 |
| Recursive presets | 2/0; 26 | CLOSED, formerly rejected dx/dy preset admitted | OPEN: recursive execution and absent-transform defaults beyond fixed Play, including spawn construction at src/systems/rules.js:254 |
| Motors/recipes | 3/0; 39 | CLOSED, old vertical slider admitted after axis transport | OPEN: complete recipe/motor trajectories through src/joints.js:195/389/424 |
| Active hinge | 1/0; 13 | CLOSED | OPEN: independent old-source angular runtime trajectory through src/joints.js:389/424 |
| Variable scheduling | 1/0; 13 | CLOSED, formerly rejected conditioned source admitted | OPEN: actual executed schedules and conditioned-position timing at src/systems/rules.js:346/368; fixed trace only counts callbacks |
| Workspace startup | 1/0; 13 | CLOSED; actual mounted startup also proven | OPEN whole-group scope: complete mounted wall-clock/before-trace equivalence beyond startup |

Mounted proof in tests/position-run45-startup.test.js now reports
canonicalRuntimeMatch true, nativeStartupMatch true and sameRuntime true.
The old Wall is {x:200,y:0,z:-200}, not the former old-chart pose. Publication
is 18; genuine process restarts preserve exact observations and original raw
storage. The original 1473-character schema-12 source hash remains
beb34c1f05b5af45f188eb3a44acf340c0ca6a27bdfc817e284765f090838f8c.
Existing workspace children remain three: no floor is added. This proof uses
disposable profiles only, never standing workspace mutation.

The migration gate remains CLOSED. All fourteen initial admission subcontracts
close, but zero complete whole-inventory dynamic rows are promoted by inference.
Selected force/movement goldens and startup do not prove every position-touching
system at zero pitch. No automatic storage rewrite or new-project ground default
is wired. The existing historical production-contract assertions still compare
pre-cutover rejection/schema/snapshot evidence; they remain enabled and expose
the necessary harness chart adaptation instead of being rewritten silently.
Only the run44 canonical Wall witness changes among pre-run tests: its frozen
canonical saved string is parsed and explicitly labeled 18 before public
admission. Expected poses, numeric signs, fixtures and arithmetic are unchanged.
An initial incorrect string spread was corrected in a subsequent small commit.

Three unchanged passive observations remain in CI and complete successfully in
Actions 49159082125. Magnetic telemetry and its original 5000ms shutdown deadline
remain enabled. Passing observations do not identify either ghost's cause.
All twenty-four tripwires remain enabled, with no added waits or sync repair.
Branch acceptance is not green at this checkpoint; exact closing counts belong
to the report. DESIGN/ROADMAP are append-only. Main and daily-report/ are
untouched. Only test CI exists, so branch live proof is not attempted.


### December 13, 2026: run forty-six acceptance triage, no dynamic promotion

Incoming full-suite evidence is frozen case by case in position-run46-incoming-01,
02 and 03.json; the 27 repeated native cases are in position-run46-incoming-native.json.
The reporter preserves complete actual/expected text and zero signs without
changing assertions, timeouts, process ownership or scheduling. Four capture
witnesses differ only in 26 schema tokens; both original raw orders and new raw
orders remain hashed. They are not evidence for other dynamic rows.

The original standing source and golden frame constants remain exact. Removing
the baseline test's second basis transport restores its selected independent
Wall/Slider/Corner samples. This does not prove arbitrary mounted wall-clock
behavior. Force/joint test adapters likewise must not rotate already admitted
state again; their frozen arithmetic assertions remain mandatory.

All fourteen admission subcontracts above retain their previous scope. ZERO
whole-runtime rows close in this leg. The precise remaining sites remain:

| Group | Dynamic verdict and remaining site |
| --- | --- |
| Placement/snapping | OPEN: edited placement and guides, editor/js/editor-state.js:569 |
| Nested transforms | OPEN: edited hierarchy and reparenting, editor/js/editor-state.js:507 |
| Camera | OPEN: actual commands and adapters, src/play-camera.js:242/276 |
| Tiles | OPEN: paint operations at editor/js/editor-state.js:105 and planar support |
| Picking/depth | OPEN: identical-pitch picking and draw order, src/renderer2d.js:89/117 |
| Physics/gravity/servo | OPEN: complete independent trajectories, not selected steps alone |
| Animation/variables | OPEN: complete authored animation and scalar-read trajectories |
| Movement/births | OPEN: complete inventory and owner-local birth replay, src/systems/rules.js:254 |
| Joints/compound support | OPEN: complete contact/support and solver replay, src/joints.js:389/424 |
| Recursive presets | OPEN: recursive/default execution inventory, src/systems/rules.js:254 |
| Motors/recipes | OPEN: full recipe/motor replay, src/joints.js:195/389/424 |
| Active hinge | OPEN: independent old-source angular trajectory, src/joints.js:389/424 |
| Variable scheduling | OPEN: actual executed scheduling, src/systems/rules.js:346/368 |
| Workspace startup | OPEN whole-group: complete mounted wall-clock and before-trace equivalence |

Migration gate stays CLOSED. Stop before codec migration wiring, automatic
rewrite and default new-project ground. Supported in-memory admission is not
that later gate. No branch live proof is attempted: .github/workflows still
contains only test-only ci.yml. Main and daily-report/ remain untouched.
Three unchanged passive observations remain enabled, as do all 24 tripwires
and the magnetic shutdown deadline. Passing watches do not prove either cause.


## December 13, 2026: Run forty-six solver capture checkpoint

Force/servo and joint/contact public-door captures no longer perform a second basis transport in the test. The original raw sources, original outer fixtures and independent canonical before/runtime frames remain unchanged. Both old and new full outer observations are preserved; new hash and frame audits require exact signed zeros and insertion order. New outer witnesses reflect canonical publication and public/native runtime equality, not an automatic stored-project migration. Final CI remains required. No whole-runtime row is promoted, and the migration and new-project ground gate remains closed.
