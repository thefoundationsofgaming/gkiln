# Run forty-six individual triage ledger

December 13, 2026. Branch z-core-cutover. Partial, not green.

56 incoming full-suite cases repaired as broken test assumptions, verified in targeted CI. Zero proven production regressions fixed; 21 incoming cases remain OPEN and unclassified. Repeated native diagnostic cases are not additional unique full-suite failures: six repaired, 21 open. This is not completed per-case adjudication. No open numeric change is declared harmless.

Targeted source: https://github.com/thefoundationsofgaming/gkiln/actions/runs/49167522157/job/151250411430

Raw old evidence: position-run46-incoming-01.json, -02.json, -03.json, -native.json. Raw unresolved actual and expected strings: position-run46-unresolved-01.json, -02.json, -03.json. Exact paired synthetic historical support observations: position-run46-paired-observations.json. Synthetic pairs prove specific transport rules, not full dynamic equivalence. The four canonical-only capture witnesses have independent hashes and exact order audits in position-run46-schema-only-audit.test.js. Original fixtures are retained.

## Case 1: runtime clips do not enter authored catalog or snapshots and migration roundtrips

test at tests/animation.test.js:125:1

Verdict: repaired-broken-assumption. Snapshot assumed current publication remains schema 17. Current public serializer publishes canonical 18; runtime clip exclusion assertions stay intact.

Evidence: Paired observations, unchanged exact assertions and acceptance-triage run49167522157,1423 pass/23 fail. Incoming raw case preserved in position-run46-incoming files.

## Case 2: old project gains defaults without snapping saved data: 8

test at tests/editor-snapping.test.js:123:34

Verdict: repaired-broken-assumption. Schema 8 authored XY placement was compared directly with native coordinates. Fixture now authors XY and asserts literal (x,z,-y) plus rotation and velocity transport.

Evidence: Paired observations, unchanged exact assertions and acceptance-triage run49167522157,1423 pass/23 fail. Incoming raw case preserved in position-run46-incoming files.

## Case 3: old project gains defaults without snapping saved data: 9

test at tests/editor-snapping.test.js:123:34

Verdict: repaired-broken-assumption. Schema 9 authored XY placement was compared directly with native coordinates. Fixture now authors XY and asserts literal (x,z,-y) plus rotation and velocity transport.

Evidence: Paired observations, unchanged exact assertions and acceptance-triage run49167522157,1423 pass/23 fail. Incoming raw case preserved in position-run46-incoming files.

## Case 4: old project gains defaults without snapping saved data: 10

test at tests/editor-snapping.test.js:123:34

Verdict: repaired-broken-assumption. Schema 10 authored XY placement was compared directly with native coordinates. Fixture now authors XY and asserts literal (x,z,-y) plus rotation and velocity transport.

Evidence: Paired observations, unchanged exact assertions and acceptance-triage run49167522157,1423 pass/23 fail. Incoming raw case preserved in position-run46-incoming files.

## Case 5: variable definitions roundtrip through real browser storage codec

test at tests/game-logic.test.js:57:1

Verdict: repaired-broken-assumption. Variable catalog test assumed publication 17 after current save. Canonical 18 is asserted; catalog and isolation checks remain.

Evidence: Paired observations, unchanged exact assertions and acceptance-triage run49167522157,1423 pass/23 fail. Incoming raw case preserved in position-run46-incoming files.

## Case 6: older schema 5 migrates without editing the input

test at tests/game-logic.test.js:71:33

Verdict: repaired-broken-assumption. Schema 5 root was expected byte-identical despite authored-to-native basis transport. Exact transported signed zeros are now literal expectations; input mutation stays forbidden.

Evidence: Paired observations, unchanged exact assertions and acceptance-triage run49167522157,1423 pass/23 fail. Incoming raw case preserved in position-run46-incoming files.

## Case 7: older schema 6 migrates without editing the input

test at tests/game-logic.test.js:71:33

Verdict: repaired-broken-assumption. Schema 6 root was expected byte-identical despite authored-to-native basis transport. Exact transported signed zeros are now literal expectations; input mutation stays forbidden.

Evidence: Paired observations, unchanged exact assertions and acceptance-triage run49167522157,1423 pass/23 fail. Incoming raw case preserved in position-run46-incoming files.

## Case 8: older schema 7 migrates without editing the input

test at tests/game-logic.test.js:71:33

Verdict: repaired-broken-assumption. Schema 7 root was expected byte-identical despite authored-to-native basis transport. Exact transported signed zeros are now literal expectations; input mutation stays forbidden.

Evidence: Paired observations, unchanged exact assertions and acceptance-triage run49167522157,1423 pass/23 fail. Incoming raw case preserved in position-run46-incoming files.

## Case 9: old logic projects migrate empty tags and retain default ALL without mutation

test at tests/game-logic.test.js:465:1

Verdict: repaired-broken-assumption. Old logic root was expected unrotated. Assert canonical signed-zero transform separately from empty tags and default ALL.

Evidence: Paired observations, unchanged exact assertions and acceptance-triage run49167522157,1423 pass/23 fail. Incoming raw case preserved in position-run46-incoming files.

## Case 10: legacy migration changes only the envelope and preserves absent queue flags

test at tests/glides.test.js:442:1

Verdict: repaired-broken-assumption. Old-schema glide fixture supplied native dz, not authored dy, and expected no basis conversion. Use authored dy and assert exact native dz and unchanged queue-flag absence.

Evidence: Paired observations, unchanged exact assertions and acceptance-triage run49167522157,1423 pass/23 fail. Incoming raw case preserved in position-run46-incoming files.

## Case 11: schema migration is nonmutating and round trips all authored kinds and touch copy

test at tests/input.test.js:137:1

Verdict: repaired-broken-assumption. Old-schema input fixture supplied native XZ coordinates. Use literal authored XY source and assert exact canonical pose while preserving authored-kind and touch-copy checks.

Evidence: Paired observations, unchanged exact assertions and acceptance-triage run49167522157,1423 pass/23 fail. Incoming raw case preserved in position-run46-incoming files.

## Case 12: slider RIGID codec preserves axes signed limits offsets and spring parameters

test at tests/joints.test.js:243:38

Verdict: repaired-broken-assumption. Rigid slider snapshot expected schema 17. Assert current 18; axes, signed limits, offsets and spring expectations remain.

Evidence: Paired observations, unchanged exact assertions and acceptance-triage run49167522157,1423 pass/23 fail. Incoming raw case preserved in position-run46-incoming files.

## Case 13: slider SPRING codec preserves axes signed limits offsets and spring parameters

test at tests/joints.test.js:243:38

Verdict: repaired-broken-assumption. Spring slider snapshot expected schema 17. Assert current 18; axes, signed limits, offsets and spring expectations remain.

Evidence: Paired observations, unchanged exact assertions and acceptance-triage run49167522157,1423 pass/23 fail. Incoming raw case preserved in position-run46-incoming files.

## Case 14: hinge codec snapshots and template records roundtrip authored radians

test at tests/joints.test.js:358:1

Verdict: repaired-broken-assumption. Hinge snapshot expected schema 17. Assert current 18; authored radians and template data remain exact.

Evidence: Paired observations, unchanged exact assertions and acceptance-triage run49167522157,1423 pass/23 fail. Incoming raw case preserved in position-run46-incoming files.

## Case 15: codec snapshots captured templates and spawned instances preserve detached angular data

test at tests/physics.test.js:322:1

Verdict: repaired-broken-assumption. Angular snapshot expected schema 17. Assert current 18; detached angular data assertions unchanged.

Evidence: Paired observations, unchanged exact assertions and acceptance-triage run49167522157,1423 pass/23 fail. Incoming raw case preserved in position-run46-incoming files.

## Case 16: old project migration adds defaults without mutating sounds or input

test at tests/play-camera.test.js:93:1

Verdict: repaired-broken-assumption. Old camera fixture expected authored Y smoothing in native Y. Authored Y transports to native Z; assert Y zero and Z 1.5.

Evidence: Paired observations, unchanged exact assertions and acceptance-triage run49167522157,1423 pass/23 fail. Incoming raw case preserved in position-run46-incoming files.

## Case 17: camera config roundtrip and schema twelve migration are detached and honest

test at tests/play-camera.test.js:361:1

Verdict: repaired-broken-assumption. Camera round trip expected current schema 17. Assert 18 with exact detached camera values.

Evidence: Paired observations, unchanged exact assertions and acceptance-triage run49167522157,1423 pass/23 fail. Incoming raw case preserved in position-run46-incoming files.

## Case 18: player data recipes share visual state, export and preset validation without exporting saves

test at tests/player-data.test.js:171:1

Verdict: repaired-broken-assumption. Player-data publication assumed schema 17. Assert 18; save exclusion and preset validation remain.

Evidence: Paired observations, unchanged exact assertions and acceptance-triage run49167522157,1423 pass/23 fail. Incoming raw case preserved in position-run46-incoming files.

## Case 19: Chromium measures persisted authored animation and variable graph

test at tests/position-animation-map.test.js:176:1

Verdict: OPEN, not classified. Animation capture still differs after cutover; authored and canonical labeling plus scalar and trajectory differences require isolation.

Evidence: Raw before and current failure preserved in position-run46-incoming and position-run46-unresolved files. No blanket harmless classification.

## Case 20: Chromium captures deterministic position before traces

test at tests/position-before-traces.test.js:141:1

Verdict: OPEN, not classified. Deterministic old before-trace full record differs. Do not refreeze until chart transport, runtime and raw orders are separated.

Evidence: Raw before and current failure preserved in position-run46-incoming and position-run46-unresolved files. No blanket harmless classification.

## Case 21: Chromium keeps chart labeled persistence envelopes lossless

test at tests/position-before-traces.test.js:232:1

Verdict: OPEN, not classified. Chart-labeled envelope full record differs; losslessness versus legitimate chart change not yet separated.

Evidence: Raw before and current failure preserved in position-run46-incoming and position-run46-unresolved files. No blanket harmless classification.

## Case 22: Chromium measures mutated nested before traces

test at tests/position-before-traces.test.js:286:1

Verdict: OPEN, not classified. Mutated nested hierarchy record differs; edited hierarchy and reparent runtime unproven.

Evidence: Raw before and current failure preserved in position-run46-incoming and position-run46-unresolved files. No blanket harmless classification.

## Case 23: Chromium measures broader authored system before traces

test at tests/position-before-traces.test.js:369:1

Verdict: repaired-broken-assumption. Only schema tokens differ in raw full capture. New canonical witness retains all other bytes and order; original raw witness retained and hash audited.

Evidence: Paired observations, unchanged exact assertions and acceptance-triage run49167522157,1423 pass/23 fail. Incoming raw case preserved in position-run46-incoming files.

## Case 24: Chromium measures recursive birth and unused preset persistence

test at tests/position-before-traces.test.js:466:1

Verdict: OPEN, not classified. First failure is frozen schema17 validator receiving a current canonical18 save. Later recursive runtime not yet measured.

Evidence: Raw before and current failure preserved in position-run46-incoming and position-run46-unresolved files. No blanket harmless classification.

## Case 25: Chromium measures native joint recipe and compound production paths

test at tests/position-before-traces.test.js:518:1

Verdict: repaired-broken-assumption. Only schema tokens differ in raw full capture. New canonical witness retains all other bytes and order; original raw witness retained and hash audited.

Evidence: Paired observations, unchanged exact assertions and acceptance-triage run49167522157,1423 pass/23 fail. Incoming raw case preserved in position-run46-incoming files.

## Case 26: Chromium measures variable conditioned native position production paths

test at tests/position-before-traces.test.js:575:1

Verdict: repaired-broken-assumption. Only schema tokens differ in raw full capture. New canonical witness retains all other bytes and order; original raw witness retained and hash audited.

Evidence: Paired observations, unchanged exact assertions and acceptance-triage run49167522157,1423 pass/23 fail. Incoming raw case preserved in position-run46-incoming files.

## Case 27: Chromium measures active angular hinge motor production paths

test at tests/position-before-traces.test.js:617:1

Verdict: repaired-broken-assumption. Only schema tokens differ in raw full capture. New canonical witness retains all other bytes and order; original raw witness retained and hash audited.

Evidence: Paired observations, unchanged exact assertions and acceptance-triage run49167522157,1423 pass/23 fail. Incoming raw case preserved in position-run46-incoming files.

## Case 28: Chromium maps old authored mechanism persistence and runtime gaps

test at tests/position-before-traces.test.js:676:1

Verdict: OPEN, not classified. First failure is frozen schema17 validator receiving a current canonical18 save. Later mechanism runtime not yet measured.

Evidence: Raw before and current failure preserved in position-run46-incoming and position-run46-unresolved files. No blanket harmless classification.

## Case 29: Chromium executes native recursive positional births

test at tests/position-before-traces.test.js:735:1

Verdict: OPEN, not classified. Guard expects old production rejection; current production accepts. Recursive runtime beyond this changed guard remains unproven.

Evidence: Raw before and current failure preserved in position-run46-incoming and position-run46-unresolved files. No blanket harmless classification.

## Case 30: Chromium maps nested canonical persistence without migration

test at tests/position-canonical-map.test.js:241:1

Verdict: OPEN, not classified. Nested map capture differs; hierarchy numeric and order differences not yet independently adjudicated.

Evidence: Raw before and current failure preserved in position-run46-incoming and position-run46-unresolved files. No blanket harmless classification.

## Case 31: Chromium maps tile canonical persistence without migration

test at tests/position-canonical-map.test.js:246:1

Verdict: OPEN, not classified. Tile map capture differs; painting and support equivalence not established.

Evidence: Raw before and current failure preserved in position-run46-incoming and position-run46-unresolved files. No blanket harmless classification.

## Case 32: Chromium maps picking and depth persistence without migration

test at tests/position-canonical-map.test.js:251:1

Verdict: OPEN, not classified. Picking/depth capture differs; same-pitch native order equivalence not established.

Evidence: Raw before and current failure preserved in position-run46-incoming and position-run46-unresolved files. No blanket harmless classification.

## Case 33: Chromium maps dynamic camera canonical persistence without migration

test at tests/position-canonical-map.test.js:256:1

Verdict: OPEN, not classified. Camera map differs; actual adapter trajectories not established.

Evidence: Raw before and current failure preserved in position-run46-incoming and position-run46-unresolved files. No blanket harmless classification.

## Case 34: Chromium measures force servo persistence charts without migration

test at tests/position-force-map.test.js:165:1

Verdict: repaired-broken-assumption. The historical test manually rotated after public admission and expected old/public runtime mismatch. Public admission now transports once. Remove second test rotation, retain original raw source and both old outer observations, and use a new canonical outer witness. Every independent canonical before/runtime frame remains exact, including signed zeros and order. A new hash audit and explicit public-runtime equality guard strengthen the unchanged fresh-process checks. Verified by targeted CI run49169820917, job151257770912:1448 tests,1427 pass,21 fail,0 cancelled/skipped.

Evidence: Original raw source and canonical arithmetic unchanged in run49167522157; full raw old/new outer records preserved in position-run46-unresolved-02.json. New witnesses position-run46-forces-canonical.json and position-run46-joints-canonical.json, exact hash/frame audit position-run46-solver-capture-audit.test.js. Targeted CI confirms both solver cases and both new hash/frame audits pass. Final full-suite CI remains required.

## Case 35: Chromium measures joint contact persistence charts without migration

test at tests/position-joint-map.test.js:165:1

Verdict: repaired-broken-assumption. The historical test manually rotated after public admission and expected old/public runtime mismatch. Public admission now transports once. Remove second test rotation, retain original raw source and old outer observation, and use a new canonical outer witness. Every independent canonical contact/solver before/runtime frame remains exact, including signed zeros and order. A new hash audit and explicit public-runtime equality guard strengthen unchanged fresh-process checks. Verified by targeted CI run49169820917, job151257770912:1448 tests,1427 pass,21 fail,0 cancelled/skipped.

Evidence: Original raw source and canonical arithmetic unchanged in run49167522157; full raw old/new outer records preserved in position-run46-unresolved-02.json. New witnesses position-run46-forces-canonical.json and position-run46-joints-canonical.json, exact hash/frame audit position-run46-solver-capture-audit.test.js. Targeted CI confirms both solver cases and both new hash/frame audits pass. Final full-suite CI remains required.

## Case 36: Chromium measures persisted movement birth graph and literal queue identities

test at tests/position-movement-map.test.js:172:1

Verdict: OPEN, not classified. Movement/birth record differs; literal process-owned queue identity and actual trajectory must be separated in fresh processes.

Evidence: Raw before and current failure preserved in position-run46-incoming and position-run46-unresolved files. No blanket harmless classification.

## Case 37: Chromium maps old motor recipe doors and native runtime controls

test at tests/position-native-door-maps.test.js:219:1

Verdict: OPEN, not classified. First failure Frozen old envelope changed. Native motor/recipe control trajectory not reached.

Evidence: Raw before and current failure preserved in position-run46-incoming and position-run46-unresolved files. No blanket harmless classification.

## Case 38: Chromium maps old hinge door and active angular native controls

test at tests/position-native-door-maps.test.js:222:1

Verdict: OPEN, not classified. First failure Frozen old envelope changed. Active angular control trajectory not reached.

Evidence: Raw before and current failure preserved in position-run46-incoming and position-run46-unresolved files. No blanket harmless classification.

## Case 39: Chromium maps conditioned variable rejection and native schedule

test at tests/position-native-door-maps.test.js:225:1

Verdict: OPEN, not classified. First failure Old admission verdict changed. Actual conditioned scheduling beyond the guard remains unproven.

Evidence: Raw before and current failure preserved in position-run46-incoming and position-run46-unresolved files. No blanket harmless classification.

## Case 40: Chromium maps recursive preset rejection and native birth controls

test at tests/position-native-door-maps.test.js:228:1

Verdict: OPEN, not classified. First failure Frozen old envelope changed. Recursive native birth control trajectory not reached.

Evidence: Raw before and current failure preserved in position-run46-incoming and position-run46-unresolved files. No blanket harmless classification.

## Case 41: Chromium measures placement persistence charts without migration

test at tests/position-placement-map.test.js:170:1

Verdict: OPEN, not classified. Placement capture differs; edited snapping equivalence not proven.

Evidence: Raw before and current failure preserved in position-run46-incoming and position-run46-unresolved files. No blanket harmless classification.

## Case 42: Chromium inventories fourteen actual old-source admission boundaries

test at tests/position-production-contract.test.js:179:1

Verdict: OPEN, not classified. First failure Unknown schema accepted:18. Guard is obsolete but downstream fourteen-row observation not yet honestly adapted.

Evidence: Raw before and current failure preserved in position-run46-incoming and position-run46-unresolved files. No blanket harmless classification.

## Case 43: Chromium extends fourteen real admission rows with authored animation and births

test at tests/position-production-contract.test.js:216:1

Verdict: OPEN, not classified. First failure Unknown schema accepted:18. Guard is obsolete but downstream animation and birth row observations not yet honestly adapted.

Evidence: Raw before and current failure preserved in position-run46-incoming and position-run46-unresolved files. No blanket harmless classification.

## Case 44: Chromium executes fourteen actual old-source dynamic admission rows

test at tests/position-production-contract.test.js:289:1

Verdict: OPEN, not classified. First failure Frozen initial old-source changed:Placement. Complete dynamic row replay not proven.

Evidence: Raw before and current failure preserved in position-run46-incoming and position-run46-unresolved files. No blanket harmless classification.

## Case 45: Chromium maps old and native workspace startup persistence

test at tests/position-workspace-map.test.js:139:1

Verdict: OPEN, not classified. Workspace full capture differs after canonical public startup; wall-clock before-trace equivalence remains open.

Evidence: Raw before and current failure preserved in position-run46-incoming and position-run46-unresolved files. No blanket harmless classification.

## Case 46: validates the current project schema

test at tests/project.test.js:29:1

Verdict: repaired-broken-assumption. Current public validator now supports canonical numeric 18, not just 17. Unknown boundary is 19; invalid types remain rejected.

Evidence: Paired observations, unchanged exact assertions and acceptance-triage run49167522157,1423 pass/23 fail. Incoming raw case preserved in position-run46-incoming files.

## Case 47: schema 1 imports and upgrades without inventing behaviors

test at tests/project.test.js:61:1

Verdict: repaired-broken-assumption. Schema 1 admission now performs coordinated basis conversion and publishes 18. Literal expected poses, velocities and signed zeros changed; behavior invention remains forbidden.

Evidence: Paired observations, unchanged exact assertions and acceptance-triage run49167522157,1423 pass/23 fail. Incoming raw case preserved in position-run46-incoming files.

## Case 48: older movement projects upgrade with behaviors and no rules

test at tests/project.test.js:97:1

Verdict: repaired-broken-assumption. Old movement admission now performs coordinated basis conversion and publishes 18. Literal canonical expectations replace old-basis expectations; empty rules remain asserted.

Evidence: Paired observations, unchanged exact assertions and acceptance-triage run49167522157,1423 pass/23 fail. Incoming raw case preserved in position-run46-incoming files.

## Case 49: legacy asset projects acquire an empty sound library

test at tests/project.test.js:183:1

Verdict: repaired-broken-assumption. Old asset admission now publishes 18. Empty sound defaults and source isolation assertions remain.

Evidence: Paired observations, unchanged exact assertions and acceptance-triage run49167522157,1423 pass/23 fail. Incoming raw case preserved in position-run46-incoming files.

## Case 50: frozen project admission reaches XY leaves in rules presets and nested captured births

test at tests/schema17-project-codec.test.js:29:1

Verdict: repaired-broken-assumption. Fixture used current serializer18 as input to frozen schema17 codec. Explicitly pin this authored fixture to17 before exercising the frozen grammar; original per-leaf, optional absence, signed-zero, recursive and runtime assertions remain.

Evidence: Paired observations, unchanged exact assertions and acceptance-triage run49167522157,1423 pass/23 fail. Incoming raw case preserved in position-run46-incoming files.

## Case 51: frozen admission retains exact detached signs and rejects nonfinite coordinates

test at tests/schema17-project-codec.test.js:64:1

Verdict: repaired-broken-assumption. Fixture used current serializer18 as input to frozen schema17 codec. Explicitly pin this authored fixture to17 before exercising the frozen grammar; original per-leaf, optional absence, signed-zero, recursive and runtime assertions remain.

Evidence: Paired observations, unchanged exact assertions and acceptance-triage run49167522157,1423 pass/23 fail. Incoming raw case preserved in position-run46-incoming files.

## Case 52: frozen admission and production gate both reject unsupported schemas honestly

test at tests/schema17-project-codec.test.js:80:1

Verdict: repaired-broken-assumption. Frozen validator rejects18, current public validator accepts18. Split the two grammar boundaries explicitly while retaining rejection of unsupported0/19/99/string/null.

Evidence: Paired observations, unchanged exact assertions and acceptance-triage run49167522157,1423 pass/23 fail. Incoming raw case preserved in position-run46-incoming files.

## Case 53: whole-envelope preparation coordinates old gravity camera clips joints and unused births once

test at tests/schema17-project-codec.test.js:89:1

Verdict: repaired-broken-assumption. Fixture used current serializer18 as input to frozen schema17 codec. Explicitly pin this authored fixture to17 before exercising the frozen grammar; original per-leaf, optional absence, signed-zero, recursive and runtime assertions remain.

Evidence: Paired observations, unchanged exact assertions and acceptance-triage run49167522157,1423 pass/23 fail. Incoming raw case preserved in position-run46-incoming files.

## Case 54: whole-envelope preparation retains optional catalog absence and source isolation

test at tests/schema17-project-codec.test.js:109:1

Verdict: repaired-broken-assumption. Fixture used current serializer18 as input to frozen schema17 codec. Explicitly pin this authored fixture to17 before exercising the frozen grammar; original per-leaf, optional absence, signed-zero, recursive and runtime assertions remain.

Evidence: Paired observations, unchanged exact assertions and acceptance-triage run49167522157,1423 pass/23 fail. Incoming raw case preserved in position-run46-incoming files.

## Case 55: old height extension transports to the independent native channel: setZPosition

test at tests/schema17-project-codec.test.js:120:3

Verdict: repaired-broken-assumption. Fixture used current serializer18 as input to frozen schema17 codec. Explicitly pin this authored fixture to17 before exercising the frozen grammar; original per-leaf, optional absence, signed-zero, recursive and runtime assertions remain.

Evidence: Paired observations, unchanged exact assertions and acceptance-triage run49167522157,1423 pass/23 fail. Incoming raw case preserved in position-run46-incoming files.

## Case 56: old height extension transports to the independent native channel: setZVelocity

test at tests/schema17-project-codec.test.js:120:3

Verdict: repaired-broken-assumption. Fixture used current serializer18 as input to frozen schema17 codec. Explicitly pin this authored fixture to17 before exercising the frozen grammar; original per-leaf, optional absence, signed-zero, recursive and runtime assertions remain.

Evidence: Paired observations, unchanged exact assertions and acceptance-triage run49167522157,1423 pass/23 fail. Incoming raw case preserved in position-run46-incoming files.

## Case 57: old height extension transports to the independent native channel: setGroundHeight

test at tests/schema17-project-codec.test.js:120:3

Verdict: repaired-broken-assumption. Fixture used current serializer18 as input to frozen schema17 codec. Explicitly pin this authored fixture to17 before exercising the frozen grammar; original per-leaf, optional absence, signed-zero, recursive and runtime assertions remain.

Evidence: Paired observations, unchanged exact assertions and acceptance-triage run49167522157,1423 pass/23 fail. Incoming raw case preserved in position-run46-incoming files.

## Case 58: old height extension transports to the independent native channel: clearGroundHeight

test at tests/schema17-project-codec.test.js:120:3

Verdict: repaired-broken-assumption. Fixture used current serializer18 as input to frozen schema17 codec. Explicitly pin this authored fixture to17 before exercising the frozen grammar; original per-leaf, optional absence, signed-zero, recursive and runtime assertions remain.

Evidence: Paired observations, unchanged exact assertions and acceptance-triage run49167522157,1423 pass/23 fail. Incoming raw case preserved in position-run46-incoming files.

## Case 59: old height extension transports to the independent native channel: copyZStateToVariable

test at tests/schema17-project-codec.test.js:120:3

Verdict: repaired-broken-assumption. Fixture used current serializer18 as input to frozen schema17 codec. Explicitly pin this authored fixture to17 before exercising the frozen grammar; original per-leaf, optional absence, signed-zero, recursive and runtime assertions remain.

Evidence: Paired observations, unchanged exact assertions and acceptance-triage run49167522157,1423 pass/23 fail. Incoming raw case preserved in position-run46-incoming files.

## Case 60: old depth-floor and landing transport reaches captured births without adding a floor

test at tests/schema17-project-codec.test.js:130:1

Verdict: repaired-broken-assumption. Fixture used current serializer18 as input to frozen schema17 codec. Explicitly pin this authored fixture to17 before exercising the frozen grammar; original per-leaf, optional absence, signed-zero, recursive and runtime assertions remain.

Evidence: Paired observations, unchanged exact assertions and acceptance-triage run49167522157,1423 pass/23 fail. Incoming raw case preserved in position-run46-incoming files.

## Case 61: frozen old input edges and signed preset captures remain accepted without expansion

test at tests/schema17-project-codec.test.js:156:1

Verdict: repaired-broken-assumption. Fixture used current serializer18 as input to frozen schema17 codec. Explicitly pin this authored fixture to17 before exercising the frozen grammar; original per-leaf, optional absence, signed-zero, recursive and runtime assertions remain.

Evidence: Paired observations, unchanged exact assertions and acceptance-triage run49167522157,1423 pass/23 fail. Incoming raw case preserved in position-run46-incoming files.

## Case 62: whole candidate transports height state through unused sequences and recursive captures

test at tests/schema17-project-codec.test.js:180:1

Verdict: repaired-broken-assumption. Fixture used current serializer18 as input to frozen schema17 codec. Explicitly pin this authored fixture to17 before exercising the frozen grammar; original per-leaf, optional absence, signed-zero, recursive and runtime assertions remain.

Evidence: Paired observations, unchanged exact assertions and acceptance-triage run49167522157,1423 pass/23 fail. Incoming raw case preserved in position-run46-incoming files.

## Case 63: admitted old falling depth produces exact native support and real landed rule traces

test at tests/schema17-project-codec.test.js:202:1

Verdict: repaired-broken-assumption. Fixture used current serializer18 as input to frozen schema17 codec. Explicitly pin this authored fixture to17 before exercising the frozen grammar; original per-leaf, optional absence, signed-zero, recursive and runtime assertions remain.

Evidence: Paired observations, unchanged exact assertions and acceptance-triage run49167522157,1423 pass/23 fail. Incoming raw case preserved in position-run46-incoming files.

## Case 64: player rejects unknown schema 16

test at tests/sharing.test.js:146:59

Verdict: repaired-broken-assumption. Schema 16 is supported, not unknown. Assert accepted detached canonical admission; unsupported cases remain explicit.

Evidence: Paired observations, unchanged exact assertions and acceptance-triage run49167522157,1423 pass/23 fail. Incoming raw case preserved in position-run46-incoming files.

## Case 65: player rejects unknown schema 18

test at tests/sharing.test.js:146:59

Verdict: repaired-broken-assumption. Schema 18 is supported canonical, not unknown. Assert accepted detached admission with lossless signed-zero text; unsupported cases remain explicit.

Evidence: Paired observations, unchanged exact assertions and acceptance-triage run49167522157,1423 pass/23 fail. Incoming raw case preserved in position-run46-incoming files.

## Case 66: structured shared admission detaches native support graphs and rejects unknown schemas

test at tests/sharing.test.js:313:1

Verdict: repaired-broken-assumption. Structured sharing assumed schema 1 unsupported and current 17. Supported schemas use real public validation, 18 bypasses transport; preserve detached support graph and reject 0/19/99/string/null.

Evidence: Paired observations, unchanged exact assertions and acceptance-triage run49167522157,1423 pass/23 fail. Incoming raw case preserved in position-run46-incoming files.

## Case 67: typed definitions default, roundtrip and reject unsupported starts without coercion

test at tests/string-variables.test.js:33:1

Verdict: repaired-broken-assumption. Typed variable round trip expected schema 17. Assert 18 while retaining type/default rejection and no coercion.

Evidence: Paired observations, unchanged exact assertions and acceptance-triage run49167522157,1423 pass/23 fail. Incoming raw case preserved in position-run46-incoming files.

## Case 68: UI codec migrates thirteen without mutation and current data roundtrips back to live nodes

test at tests/text-ui.test.js:46:1

Verdict: repaired-broken-assumption. UI current round trip expected 17. Assert canonical 18; schema 13 source and nonmutation checks remain.

Evidence: Paired observations, unchanged exact assertions and acceptance-triage run49167522157,1423 pass/23 fail. Incoming raw case preserved in position-run46-incoming files.

## Case 69: tilemap node config and empty sentinel roundtrip through actual project codec

test at tests/tilemap.test.js:53:1

Verdict: repaired-broken-assumption. Tile current round trip expected 17. Assert canonical 18; empty sentinel remains exact.

Evidence: Paired observations, unchanged exact assertions and acceptance-triage run49167522157,1423 pass/23 fail. Incoming raw case preserved in position-run46-incoming files.

## Case 70: schema fifteen migration adds no map data and roundtrips back without mutating input

test at tests/tilemap.test.js:60:1

Verdict: repaired-broken-assumption. Schema 15 migration expected current 17 and rejected 18. Assert canonical 18, use unsupported 19; no map invention and input isolation remain.

Evidence: Paired observations, unchanged exact assertions and acceptance-triage run49167522157,1423 pass/23 fail. Incoming raw case preserved in position-run46-incoming files.

## Case 71: Z actions and landing trigger roundtrip while the next basis schema stays rejected

test at tests/z-authoring.test.js:167:1

Verdict: repaired-broken-assumption. Z action round trip treated 18 as unknown. Canonical 18 is supported; unsupported boundary19 and exact Z-action fields remain.

Evidence: Paired observations, unchanged exact assertions and acceptance-triage run49167522157,1423 pass/23 fail. Incoming raw case preserved in position-run46-incoming files.

## Case 72: Z migration baseline normalizes legacy data without mutating the input

test at tests/z-core-baseline.test.js:467:1

Verdict: repaired-broken-assumption. Baseline manually rotated after public admission, applying transport twice. Remove duplicate conversion; standing raw bytes and independent golden values remain unchanged.

Evidence: Paired observations, unchanged exact assertions and acceptance-triage run49167522157,1423 pass/23 fail. Incoming raw case preserved in position-run46-incoming files.

## Case 73: Z migration baseline matches measured Wall Slider Corner state samples

test at tests/z-core-baseline.test.js:475:1

Verdict: repaired-broken-assumption. Baseline Wall/Slider/Corner simulation manually rotated after public admission. Remove duplicate conversion, keep all original exact golden state samples.

Evidence: Paired observations, unchanged exact assertions and acceptance-triage run49167522157,1423 pass/23 fail. Incoming raw case preserved in position-run46-incoming files.

## Case 74: Z migration baseline packed player data preserves the same runtime trace

test at tests/z-core-baseline.test.js:491:1

Verdict: repaired-broken-assumption. Packed baseline manually rotated admitted canonical data again. Remove duplicate conversion; preserve original packed runtime trace oracle.

Evidence: Paired observations, unchanged exact assertions and acceptance-triage run49167522157,1423 pass/23 fail. Incoming raw case preserved in position-run46-incoming files.

## Case 75: Z gravity ground and impulse roundtrip without publishing a basis migration

test at tests/z-runtime.test.js:262:1

Verdict: repaired-broken-assumption. Z physics publication expected17. Assert18 without changing gravity, floor or impulse data.

Evidence: Paired observations, unchanged exact assertions and acceptance-triage run49167522157,1423 pass/23 fail. Incoming raw case preserved in position-run46-incoming files.

## Case 76: unsupported next schema remains rejected until the coherent runtime gate opens

test at tests/z-runtime.test.js:289:1

Verdict: repaired-broken-assumption. Test assumed18 remains unsupported after cutover. Unsupported numeric boundary19 remains rejected; 18 is valid canonical.

Evidence: Paired observations, unchanged exact assertions and acceptance-triage run49167522157,1423 pass/23 fail. Incoming raw case preserved in position-run46-incoming files.

## Case 77: typed Z helpers do not publish schema support or change existing default projects

test at tests/z-up-authored.test.js:237:1

Verdict: repaired-broken-assumption. Typed helper isolation test coupled no side effects to old public schema support. Keep helper isolation, assert already shipped support18 and reject19.

Evidence: Paired observations, unchanged exact assertions and acceptance-triage run49167522157,1423 pass/23 fail. Incoming raw case preserved in position-run46-incoming files.

## Repeated native batch cases

### Native 1

tests/position-joint-map.test.js:165:1; full-suite case 35. Verdict: repaired-broken-assumption. The historical test manually rotated after public admission and expected old/public runtime mismatch. Public admission now transports once. Remove second test rotation, retain original raw source and old outer observation, and use a new canonical outer witness. Every independent canonical contact/solver before/runtime frame remains exact, including signed zeros and order. A new hash audit and explicit public-runtime equality guard strengthen unchanged fresh-process checks. Verified by targeted CI run49169820917, job151257770912:1448 tests,1427 pass,21 fail,0 cancelled/skipped.

### Native 2

tests/position-native-door-maps.test.js:219:1; full-suite case 37. Verdict: OPEN, not classified. First failure Frozen old envelope changed. Native motor/recipe control trajectory not reached.

### Native 3

tests/position-native-door-maps.test.js:222:1; full-suite case 38. Verdict: OPEN, not classified. First failure Frozen old envelope changed. Active angular control trajectory not reached.

### Native 4

tests/position-native-door-maps.test.js:225:1; full-suite case 39. Verdict: OPEN, not classified. First failure Old admission verdict changed. Actual conditioned scheduling beyond the guard remains unproven.

### Native 5

tests/position-native-door-maps.test.js:228:1; full-suite case 40. Verdict: OPEN, not classified. First failure Frozen old envelope changed. Recursive native birth control trajectory not reached.

### Native 6

tests/position-workspace-map.test.js:139:1; full-suite case 45. Verdict: OPEN, not classified. Workspace full capture differs after canonical public startup; wall-clock before-trace equivalence remains open.

### Native 7

tests/position-animation-map.test.js:176:1; full-suite case 19. Verdict: OPEN, not classified. Animation capture still differs after cutover; authored and canonical labeling plus scalar and trajectory differences require isolation.

### Native 8

tests/position-movement-map.test.js:172:1; full-suite case 36. Verdict: OPEN, not classified. Movement/birth record differs; literal process-owned queue identity and actual trajectory must be separated in fresh processes.

### Native 9

tests/position-before-traces.test.js:141:1; full-suite case 20. Verdict: OPEN, not classified. Deterministic old before-trace full record differs. Do not refreeze until chart transport, runtime and raw orders are separated.

### Native 10

tests/position-before-traces.test.js:232:1; full-suite case 21. Verdict: OPEN, not classified. Chart-labeled envelope full record differs; losslessness versus legitimate chart change not yet separated.

### Native 11

tests/position-before-traces.test.js:286:1; full-suite case 22. Verdict: OPEN, not classified. Mutated nested hierarchy record differs; edited hierarchy and reparent runtime unproven.

### Native 12

tests/position-before-traces.test.js:369:1; full-suite case 23. Verdict: repaired-broken-assumption. Only schema tokens differ in raw full capture. New canonical witness retains all other bytes and order; original raw witness retained and hash audited.

### Native 13

tests/position-before-traces.test.js:466:1; full-suite case 24. Verdict: OPEN, not classified. First failure is frozen schema17 validator receiving a current canonical18 save. Later recursive runtime not yet measured.

### Native 14

tests/position-before-traces.test.js:518:1; full-suite case 25. Verdict: repaired-broken-assumption. Only schema tokens differ in raw full capture. New canonical witness retains all other bytes and order; original raw witness retained and hash audited.

### Native 15

tests/position-before-traces.test.js:575:1; full-suite case 26. Verdict: repaired-broken-assumption. Only schema tokens differ in raw full capture. New canonical witness retains all other bytes and order; original raw witness retained and hash audited.

### Native 16

tests/position-before-traces.test.js:617:1; full-suite case 27. Verdict: repaired-broken-assumption. Only schema tokens differ in raw full capture. New canonical witness retains all other bytes and order; original raw witness retained and hash audited.

### Native 17

tests/position-before-traces.test.js:676:1; full-suite case 28. Verdict: OPEN, not classified. First failure is frozen schema17 validator receiving a current canonical18 save. Later mechanism runtime not yet measured.

### Native 18

tests/position-before-traces.test.js:735:1; full-suite case 29. Verdict: OPEN, not classified. Guard expects old production rejection; current production accepts. Recursive runtime beyond this changed guard remains unproven.

### Native 19

tests/position-canonical-map.test.js:241:1; full-suite case 30. Verdict: OPEN, not classified. Nested map capture differs; hierarchy numeric and order differences not yet independently adjudicated.

### Native 20

tests/position-canonical-map.test.js:246:1; full-suite case 31. Verdict: OPEN, not classified. Tile map capture differs; painting and support equivalence not established.

### Native 21

tests/position-canonical-map.test.js:251:1; full-suite case 32. Verdict: OPEN, not classified. Picking/depth capture differs; same-pitch native order equivalence not established.

### Native 22

tests/position-canonical-map.test.js:256:1; full-suite case 33. Verdict: OPEN, not classified. Camera map differs; actual adapter trajectories not established.

### Native 23

tests/position-force-map.test.js:165:1; full-suite case 34. Verdict: repaired-broken-assumption. The historical test manually rotated after public admission and expected old/public runtime mismatch. Public admission now transports once. Remove second test rotation, retain original raw source and both old outer observations, and use a new canonical outer witness. Every independent canonical before/runtime frame remains exact, including signed zeros and order. A new hash audit and explicit public-runtime equality guard strengthen the unchanged fresh-process checks. Verified by targeted CI run49169820917, job151257770912:1448 tests,1427 pass,21 fail,0 cancelled/skipped.

### Native 24

tests/position-placement-map.test.js:170:1; full-suite case 41. Verdict: OPEN, not classified. Placement capture differs; edited snapping equivalence not proven.

### Native 25

tests/position-production-contract.test.js:179:1; full-suite case 42. Verdict: OPEN, not classified. First failure Unknown schema accepted:18. Guard is obsolete but downstream fourteen-row observation not yet honestly adapted.

### Native 26

tests/position-production-contract.test.js:216:1; full-suite case 43. Verdict: OPEN, not classified. First failure Unknown schema accepted:18. Guard is obsolete but downstream animation and birth row observations not yet honestly adapted.

### Native 27

tests/position-production-contract.test.js:289:1; full-suite case 44. Verdict: OPEN, not classified. First failure Frozen initial old-source changed:Placement. Complete dynamic row replay not proven.

## Gates and watch

Zero whole-runtime rows closed. Suite cleanliness prerequisite not met, so all fourteen dynamic scopes remain open at their existing exact ledger locations. Migration and new-project ground remain gated. No codec, engine, storage rewrite or floor authored. Only ci.yml exists in workflows; no branch deployment proof or live proof. Main and daily-report are outside this run.

Passive watch at run49166212092: three unchanged paused-touch runs18/18 each; paired persistence19/19; magnetic36/36, exit0 with no signal, cleanup or deadline event. Original deadlines and all24 tripwires unchanged. Neither intermittent cause proven.


## Verified solver checkpoint

December 13, 2026, 5:08 PM America/New_York. Targeted source https://github.com/thefoundationsofgaming/gkiln/actions/runs/49169820917/job/151257770912 reports 1448 tests,1427 pass,21 fail,0 cancelled/skipped. Both public solver capture cases and both new hash/frame audits pass. This verifies56 incoming repairs, not whole-suite green. The21 remaining historical cases are unclassified.
