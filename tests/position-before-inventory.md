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
