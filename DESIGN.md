# gKILN founding canon

December 7, 2026 — **append-only from here**.

## What it is

The Gaming Kiln is a general-purpose, browser-based game engine from day one. It is its own project, not an outgrowth of The RPG Foundation.

## The path

2D first, perfected. 3D comes later as a selectable mode. The scene model is dimension-agnostic from day one: transforms carry a z even when 2D ignores it, and cameras and renderers sit behind one seam. 3D will be a new renderer, not a rewrite.

## Who it serves

Everyone. Non-coders can make something real without seeing code, and coders can work just as easily in script. The law: everything the editor can do visually, code can do too, through the same API underneath. No feature exists only behind the panels.

## The bones

Everything is built in-house, with zero dependencies: a custom render engine, sound engine, input system, scene graph, asset pipeline, and editor.

## Naming

The full name is The Gaming Kiln, the brandmark is gKILN, and the technical name is gkiln. The tagline is “You can wake worlds”. The full name is never shortened to its last word alone.

## Open questions

- License: unruled.
- Scripting surface.
- Editor form.
- Export story.
- Long-term relationship to The RPG Foundation.
- Business: deferred, by the owner's word.

## Any game

December 7, 2026 — **Any game.** gKILN builds RTS, RPG, FPS, side-scrollers, or anything a maker dreams up.

The law: the engine never knows what a genre is. No RPG rules in the core, no RTS machinery as a special case. The core gives makers only genre-neutral primitives: a scene, rendering, input mapping, collision, audio, UI, scripting, and save and load. Makers build genres out of those primitives.

Genre templates and example projects may ship one day, built **on top** of the engine, never **in** it. An RTS maker and a visual-novel maker are equally first-class.

## Creator-side rulings

December 7, 2026 — Relic ruled the creator side of gKILN in one evening session.

1. **Editor first.** Functional creator tools come before any first-run or welcome experience. The welcome design is deferred until release: “we wanna get the functional part before the menu part.”

2. **What a project is.** A project is the creator's entire workspace, living in the browser and autosaved. The creator can export it at any time as one file, `projectname.gkiln`: “if I ever need to I can import that same file to the workspace and it remembers everything I did up to that export”. The file carries a schema version number so future gKILN can read old exports. Export is all-or-nothing: a partial snapshot never passes for a complete project.

3. **Editor shell.** The familiar four-panel shape is the skeleton: scene tree, viewport, inspector, and assets, with play controls. “let's take what they have and improve on it for us, keeping ease of user in mind.” Nothing earns its place by tradition. Ease of use is the test for every layout choice.

4. **World editing.** Drag-and-drop first. Drag a placeable thing from the palette into the viewport and move it by hand, with pointer-native, touch-friendly controls. The scene tree and right-click creation remain power shortcuts for fluent users. Both paths edit the same world through the same API that code uses.

5. **Logic: three doors into one house.** Pick predefined functions, actions, and behaviors from a library, modify them, and attach them to assets and sprites: walk, bounce, patrol, health. When-then rules are the native tongue for wiring behaviors together, and read like sentences. Node graphs are the deep workshop for fluent makers. JavaScript sits underneath. All three doors share execution semantics; nothing is editor-only or code-only.

6. **Play loop.** Play runs a disposable copy of the project, never the real workspace: “play is always safe”. Play happens in place by default, with the editor chrome stepping aside. Playing in a new tab is a selectable option.

7. **Assets.** Import and creation are both first-class. Drag in common image and sound formats, or make assets inside gKILN with built-in tools. Import lands first because it is the smaller door; creation follows as its own pillar, not a lesser one. Imported assets are embedded in the workspace and travel inside the `.gkiln` export, so no project exports with broken asset links.

8. **Sharing.** All creators publish finished games through our site. Certain paid tiers unlock downloading and self-hosting the game as one self-contained HTML file, with engine, world, and assets baked together. Zero dependencies make this possible. Pricing and tier contents are deferred business questions.

These rulings were made before the founding scene model ruling. The scene model remains an open question, and nothing here preempts it.

## The founding scene model

December 7, 2026 — Relic, in conversation with Ember, ruled what a node is, how behavior attaches, and how the world updates.

1. **What a node is.** A node is a thing in the world. To the creator, the goblin, the chest, the torch, the door, and the invisible trigger region are each a node. Underneath, a node is a named place in the world's family tree. By birth it carries exactly three things: a name, a transform (position, rotation, and scale; dimension-agnostic, carrying z even when 2D ignores it), and a place in the tree (parent and children, so the torch moves with the wall). Everything else is attached, never baked in. A goblin is a plain node wearing a sprite, a collision body, a health behavior, and a patrol behavior. Strip them off and it's a plain thing again. One kind of node, a million kinds of goblin.

2. **The attached things are plain data.** A sprite, a body, a patrol, and health are small, readable, serializable bundles of properties, not live machinery. The behavior library, when-then rules, node graphs, and JavaScript all read and write the same data, per the three-door logic ruling.

3. **The frame is systems in passes.** Each frame, systems walk the scene tree in a fixed, chosen, printable order. Each does one job across the whole world: the renderer draws everything wearing a sprite, the mover moves everything wearing a patrol, and the collision system resolves everything wearing a body. The world is data; systems are the hands. The exact order is an engineering detail to document in source when the first systems exist. The architecture is ruled: no per-behavior self-ticking, no hidden update order.

4. **The world is data all the way down.** The scene tree and its attached data are the project's world: the same thing the `.gkiln` export saves, the editor edits, the rules read, and code touches. One book, everyone reading it.

## Hosting constraint

December 7, 2026 — Everything built and tested in this phase must work as a static site on GitHub Pages at [thefoundationsofgaming.github.io/gkiln/](https://thefoundationsofgaming.github.io/gkiln/), with no backend and no server-side code. The editor, projects workspace, browser storage, `.gkiln` export and import, play loop, and logic layer are browser-only by design. Only the future hosted service, publishing through our site, and accounts (roadmap phase 9) may ever require more than static hosting. Even then, the editor itself must still run as a static page.

GitHub Pages is the home for this phase. The studio expects to change where gKILN is hosted before any public release. Until then, everything must be buildable and testable on the public static hosting as it stands.

## Editor Look and Feel (December 7)

Keep the warm dark identity and polish it with clear panel headers, boundaries, hover and selection states, and a status bar. Use named CSS custom properties so future themes can swap the palette.

Use a Unity-style arrangement: Hierarchy at top left, Palette and future Project at bottom left, Inspector at right, and the world viewport in the center. The top toolbar offers Select, Move, Rotate, and Scale. Floating tool panels wait until tools have settings. The editor remains v0.

## Mixed condition groups

December 9, 2026. The owner extends the flat ALL/ANY rule list with contiguous
condition groups. Each group has its own ALL/ANY mode, and its result combines
with sibling entries through the rule's mode. There is one level only: groups
cannot contain groups. This covers (A and B) or C while keeping the visual editor
legible. A single member is legal; empty groups are rejected at authoring and
import. Removing or moving the last member in the visual editor removes the
empty unit. Deeper nesting and group drag reordering remain open ground.

Groups remain plain serializable data shared by the visual editor and code.
Evaluation preserves list order, event consumption and same-pass variable
visibility. Is not touching negates the current collision snapshot, including
inclusive edge contact. String append resolves the existing brace templates at
action time and accepts string destinations only, without numeric coercion.


## Active loop cancellation ruling

December 9, 2026. Cancel queued by label removes matching waiting entries across
all three transform channels of every resolved target. If a currently running
matching segment has loop enabled, cancellation also disables its future
re-entry. That active turn still finishes with its original duration, easing,
endpoint and play-clock progress. Cancellation does not replace or abort it.
Other labels and unlabeled work are untouched. Stop and channel replacement
retain their existing cancellation powers. This keeps a whole named looping
run cancellable without introducing a separate sequence or loop registry.

## Solid response ruling

December 9, 2026. Physics is an opt-in plain-data behavior: positive mass
(default 1), bounce and friction in [0, 1] (both default 0). A solid resolves
against every collision shape. A shape without physics is an immovable wall;
two solids separate by inverse mass. No physics means no response.

The collision pass separates overlaps fully before collecting the settled
contact snapshot for rules. Bounce reflects only incoming normal Drift velocity
using that node's bounce. Friction continuously damps tangential Drift velocity
using play-clock time. Each solid uses its own settings, not momentum exchange.
Glides remain scripted targets and never have their velocity changed. Pause
holds response; Stop discards play data and destroyed nodes no longer resolve.
Spawned solid children use the same machinery and shared visual/code API.
Gravity, joints and rotation dynamics are not part of this response build.
Compound shapes and continuous collision remain later work.

## Recursive rules authoring ruling

December 10, 2026. This continues the build begun on December 9. The earlier
one-level group boundary is superseded, not the evaluation law. Groups contain
conditions or groups recursively. ALL requires every entry; ANY requires one.
Each group result combines through its parent's mode. A singleton is transparent.
Empty groups are invalid at every depth. The outermost group is level one and
eight levels are allowed; deeper imports and placements are rejected clearly.
Eight is an authoring and recursion boundary, not a change to boolean meaning.
The code gives no reason to choose a different limit today.

A failed nested group consumes a firing exactly like a failed leaf. Conditions
are rechecked for each firing. Parent-before-child and rule-array order, current
same-pass writes and movement, collision, rules, render ordering are unchanged.

The existing string condition is case-sensitive isExactly. Its explicit plain
data counterpart is isNotExactly, the exact inverse of that positive result.
Missing and empty variables receive no special exception. This follows the
isNotTouching discipline rather than adding a hidden boolean negation flag.
Numeric comparison negations remain open ground.

Append on a number is addition of a finite resolved value with a finite result.
A numeric literal or nonblank finite numeric text is accepted; brace templates
resolve once at firing, including self references read before the write. A
nonnumeric resolution rejects only that append, never writes partially, and does
not crash the rules pass. Strings retain exact concatenation and reject numeric
inputs. This is addition on append, not a general arithmetic suite.

Reordering is a positional authoring edit. The same move functions serve visual
dragging and code, preserve record identity and references, and participate in
whole-workspace undo. Moving entries across group boundaries may remove newly
empty groups; it never rewrites surviving entry contents. Cycles and overdeep
placements reject before mutation. Cross-node moves and modifier drag-copy are
not implied.

The prior then field held one action. To support requested action ordering,
then may also hold a nonempty flat sequence of leaf actions. One event gate
precedes the ordered leaves; later leaves see earlier writes. Destroying the
owner stops its remaining actions. Existing single-action data is unchanged.
Sequences, groups and comparison kinds fit the existing project envelope, so
there is no schema bump and no dependency. The visual and code doors stay equal.


## Layered drawing and two painting histories

December 10, 2026. A drawing is an ordered bottom-to-top layer stack. Each
layer has an editable name, a visible flag and retained stroke records. Hidden
layers retain their data but do not composite. A drawing always keeps at least
one layer. Layer moves use original-list destination gaps, matching positional
rule authoring. Opacity, blending and locking are not implied by this ruling.

The earlier painter stored flattened PNGs only, not historical brush records.
Absent retained drawing data therefore means one visible bitmap-backed layer.
Reading an old asset never rewrites it or invents its lost strokes. Explicitly
saving an edit adds optional drawing data beside the existing PNG composite,
without changing the project envelope or the asset identity. Nodes and spawn
templates keep their references. Images remain portable embedded data.

Brush history belongs to one painting session. Each completed stroke and each
layer add, remove, move, visibility or rename is one undoable edit. Redo follows
the same chronology, new edits discard its branch, and only the latest 100
entries are retained. Selection of a layer is navigation, not an edit. Closing
an unsaved panel draft discards it. Saving a panel draft commits one workspace
edit and starts a fresh brush session. The old bitmap helper remains only for
compatibility with earlier callers, not the visual painter.

Paint mode holds the existing workspace gesture boundary open. Scene strokes
and brush undo/redo publish to the original shared drawing live, while workspace
undo remains unavailable. End Paint, Close drawing or Save drawing flushes that
one boundary exactly once. Save exits scene Paint mode. Project export, import,
replacement and Play end painting before crossing their own boundary. Unrelated
node panels are inert during scene painting. Workspace undo outside painting
keeps its prior whole-workspace meaning. This seam reuses the existing gesture
transaction rather than creating a second project-history implementation.

Scene pointer points pass through the editor camera inverse and the inverse
composed world matrix, including root and every parent. The centered contain fit
then converts node-local positions to original drawing pixels. Singular matrices
and points outside the fitted image do not paint. Brush widths are asset pixels.
The panel and scene retain identical stroke records, with layer-local erasure,
and the renderer reads a live composite surface for every referencing node.
Play camera smoothing and play zoom remain disposable play behavior, not a
second editing-coordinate system. Painting without a selected drawing node,
painting across nodes, pressure and tilt remain open ground.

## Magnetic creation and portable asset history

December 10, 2026. Edge alignment is attraction between world-space AABB
minimum, center and maximum anchors, not an additional editing mode. Bounds
use the same composed ancestor transforms as rendering and alignment. Each
axis chooses its nearest candidate within an inclusive world-unit threshold,
default six. Equal distances choose ascending code-unit node identity, then
target anchor and moving anchor order: minimum, center, maximum. The moving
node and all its descendants are excluded. A multi-selection excludes every
moving root and its descendants from stationary targets. The scene root is
not a target. Zero threshold disables node attraction.

Alt already means reparent, so held Control suppresses node attraction during
Move and palette drop without disabling the grid. Cyan world-anchored guides
exist only during an attracted Move gesture. Creation and Move call the same
resolver. No sample or guide creates history: the existing workspace gesture
transaction owns the whole drag, with one entry on completion.

Square remains the default and retains its parent-local quantizer and existing
uncluttered view. Isometric uses a world-space diamond lattice with basis
(s, s/2) and (-s, s/2), where s is the configured cell size. Convert a world
point to u = x/(2s) + y/s and v = y/s - x/(2s), round each with Math.round,
then recover x = s(u-v) and y = s(u+v)/2. Ties round toward positive infinity.
This is coordinate-wise lattice rounding, not an added Euclidean search.
Diamond lines are an authoring overlay; dense views may sample lines without
changing the exact snap lattice. Grid settings remain project data.

Nearest node anchors are measured from the unsnapped proposed AABB. An
attracted axis overrides the grid result on that axis; an unattracted axis
keeps its grid result. Node attraction can therefore leave a diamond
intersection. Rotation snapping stays independent and its composed AABB is
used by subsequent position samples. Typed inspector edits and runtime motion
stay exact. This explicit priority avoids pretending that incompatible node
anchors and lattice intersections can both be satisfied.

An asset's optional history is an oldest-to-newest list of full previous
content snapshots: name, embedded pixels and optional retained drawing layers.
Every successful in-place overwrite appends the previous content before the
replacement lands. The ten-snapshot cap drops the oldest because full pixels
and layers increase portable project and browser-storage size. Reading an old
asset invents no lost history. Rename alone is not a content overwrite.

Restore clones its chosen snapshot before appending the current content, then
makes the chosen content current. It does not consume the chosen snapshot,
except when the ordinary cap drops the oldest entry. The pre-restore content
remains recoverable through asset history and the restore is one ordinary
workspace undoable edit. Catalog record identity and all node and captured
spawn references remain unchanged. Histories contain no recursive histories.
Existing optional project fields accommodate these choices, with no schema
bump or new dependency. Absent grid type means square; absent threshold means
six; absent asset history means an empty history.

Snap falloff, alignment-operation snapping, scene or camera bounds, hexagonal
and custom grids, per-layer or per-node exclusions, history labels and diffs,
exporting or archiving older snapshots and larger caps remain open ground.

### Completed content versus transient drawing previews

December 10, 2026. A new layered drawing enters the catalog as one initial
state through importDrawing, without inventing an earlier PNG-only state.
Completed scene-paint publications share the same bounded snapshot writer as
catalog replacement. Pointer previews update only the browser composite, not
portable content or asset history; cancellation therefore creates no snapshot.
Publishing identical committed data again is a no-op for content history.
Explicit catalog overwrites still append their previous state. Restore and
plain-image replacement invalidate any live browser surface so cached pixels
can never hide the restored portable content. This clarifies the live painting
seam without changing the separate brush and workspace undo boundaries.

## Observable shared choreography

December 10, 2026. The live queue inspector is read-only except for cancel by
exact label. It reads a detached shared API snapshot, not the private runtime
map. Each channel shows the active action, elapsed and remaining play seconds,
progress and waiting FIFO entries with labels, timing, easing and loop flags.
Its display clock stays awake while simulation is paused. It works against the
disposable tree in both players, never the preserved authoring tree. Cancel
uses the existing ruling: remove matching waiting entries across channels and
suppress re-entry of matching active loops, but finish that active turn.
Editing and reordering live work remain open ground.

An optional node queueDepthLimit is a nonnegative safe integer. Absent means
unlimited. The same setting independently caps each channel's waiting entries;
the running segment never consumes a slot. A new enqueue at the cap is rejected
before mutation. Boolean helpers return false; enqueueMove returns an explicit
accepted/reason receipt. The inspector retains the latest rejection per channel,
including rule dispatch and automatic loop re-entry. Re-entry is an ordinary
tail enqueue: when full, that turn finishes and its next turn is rejected, not
silently admitted beyond the cap. Replacement still discards its channel plan.
Lowering a cap preserves already accepted work and prevents further waiting
admission until there is room. A zero cap permits running work but no waiting.
Distinct settings for different channels remain open ground.

Sequence presets are project-level plain identity/name/actions records. Rules
store an identity reference, not a copied action list. Editing that definition
changes future firings of every reference; already accepted segments keep their
captured definitions. A preset is a nonempty ordered list of existing leaf
actions, excluding run preset and sequence wrappers. Nesting and cycles reject
plainly before authoring mutation. Deletion is blocked while any authored rule
refers to the identity, including captured spawn templates in the scene or
catalog. This avoids silently changing a game through dangling references.
The preset panel reuses a selected source rule's visual action controls for
creation and editing rather than inventing another action language. Loading a
preset into that source is an explicit inline editing copy; other references
stay shared. Preset parameters, folders and separate import/export are open.

Every action leaf can carry the existing exact-name or tag selector. No selector
means the actor, preserving old data; unresolved selectors silently skip that
step. Matches use the shared tree-order resolver, including duplicate names and
tags. Each resolved target uses its own local channels and cap. A sequence
expands after one firing gate and dispatches leaves in list order without
waiting for earlier motion to finish. This is enqueue order, not completion
order. Relative transforms remain recipient-local; targeting never reparents,
rewrites an ancestor transform or converts local endpoints into world space.
A target on run preset supplies a default only to leaves without a target.
Project-wide variable and sound effects run once per resolved recipient when
explicitly targeted. Untargeted spawn retains its existing touch-anchor behavior.
Completion-ordered waits and rule-time target expressions remain open ground.

Optional fields fit the existing project envelope. Absent presets mean none;
absent caps mean unlimited; absent targets preserve previous behavior. Runtime
queue identities, clocks and rejection observations never serialize. Visual
controls and code use the same authoring, admission, snapshot and cancellation
APIs. No additional dependency or separate choreography registry is introduced.


## Spawn birth placement and Drift ruling

December 10, 2026. Spawn retains its captured subtree recipe, optional exact
name or tag parent selector, cooldown, numbered identities and birth cap. The
code already expresses child spawning with a parent selector, not a boolean.
An omitted parent still attaches to the scene root. Existing names are copied;
new identities use the existing collision-free spawn numbering discipline.

The old root landing sums ancestor translations and adds X/Y offsets. It is
not a composed world-space point under rotation or scale. This legacy path is
preserved exactly when the new placement options are absent. Existing selected
parent landing already converts the anchor world origin plus world offsets
through the destination inverse. No old project is silently reinterpreted.

Optional atOwner chooses the acting node origin instead of the legacy touch
anchor. Its world position includes the complete composed parent chain,
including a rotated grandparent. Optional space is local or world and applies
to both X/Y offsets and initialVelocity together. Explicit space opts into
composed placement. With atOwner but no space, offsets and velocity are world
vectors. Without either placement option, the old additive landing remains;
an initialVelocity alone does not silently opt the position into new math.

Local values use the actor full composed linear transform at firing time,
including per-axis X/Y scale, reflection and shear through ancestors. Points
receive origin translation; vectors do not. World results convert through the
selected birth parent inverse, including the scene root. A collapsed destination
that cannot represent the requested result skips before allocating identities.
Copied Z, orientation and scale remain untouched. This is the existing 2D Drift
surface, not new Z motion or inherited facing.

Optional initialVelocity is a finite X/Y vector assigned to the spawned root
Drift once at birth. Drift is stored in parent coordinates, so local and world
vectors convert before assignment. Supplied velocity replaces the template root
Drift; absent velocity preserves the captured behavior, including an existing
Drift, and adds none. Descendant behaviors are unchanged. Existing movement and
physics own the vector thereafter: mass affects separation, bounce reflects its
incoming normal, and friction damps its tangent. A non-physics collision shape
remains an immovable wall. Discrete collision can tunnel; no gravity, joints,
continuous collision or rotational dynamics are added.

Births still render after rules and join movement, collision and rules on the
next frame. Subtree birth counts, copied queue depth limits, running-excluded
queue admission and destroy retirement remain in force. All options are plain
optional action fields through the same code and visual APIs and existing
project envelope. No dependency or schema change is needed.

Open ground: per-axis velocity spaces; inheriting the owner's own Drift;
spawn-time rotation inheritance; placement relative to non-owner nodes; and
spawn facing direction. Existing action recipient and parent selectors are not
a new arbitrary relative-origin expression.


## Compound bodies and translation impact ruling

December 10, 2026. Collision was already affine, not an axis-aligned box test:
rectangles can be sheared parallelograms and circles can become ellipses through
composed ancestors. The existing shortest translation, inverse-mass sharing,
non-physics immovable wall, incoming Drift normal bounce and exponential tangent
friction remain the response model. Scripted transform queues are not impulses.

A node may now carry optional collisionParts, an ordered list of local offset
rectangles with finite x and y and positive w and h. Parts replace collision
geometry only, not artwork. Every part inherits the full composed transform.
Missing or empty lists preserve the old primitive exactly. One origin rectangle
with the visible rectangle dimensions has identical isolated-body behavior.
All part pairs are tested. The shallowest penetrating pair wins, with authored
order breaking equal-depth ties. A compound node pair separates once per frame,
not once per part or solver revisit. This intentionally does not promise to
clear every deeper overlap in an interlocked compound. Mass, bounce and friction
belong to the node, never individual parts. The inspector and code share one
validated setter and the existing optional-data project envelope.

Movement records composed collider geometry before any ancestor or child moves.
Collision measures relative translation over that frame, including all motion
that the movement ownership rules actually apply. Active position glides still
own that channel and suppress their own Drift; ancestor Drift and child queues
can contribute together. Rectangles use swept separating axes, true circles a
quadratic, and other affine primitives conservative support-distance advancement.
Both moving bodies participate through relative displacement; there is no
fast-versus-slow-only restriction. The earliest part impact wins; candidate node
pairs run in impact-time order with tree order for ties. Incoming edge contact
is impact at time zero. Penetrating starts keep legacy discrete recovery.

At impact the residual relative translation is removed using the same normalized
inverse-mass shares. An immovable wall is never corrected. A stationary wall
therefore stops a projectile exactly at first contact. Each node reflects only
its own incoming Drift normal and damps its tangent once for that chosen contact.
The unused fraction of a frame is discarded, not reintegrated as a ricochet.
No-hit motion is unchanged. Legacy single-primitive overlap constraints retain
their bounded revisits; compound pairs never accumulate stacked pushes.

Translation crossing is now swept rather than sampled. This is a deterministic,
finite-precision, bounded contact solver, not a general rigid-body simulator.
Smooth affine support refinement has an iteration cap. Crowded simultaneous
constraints and interlocked compounds can remain constrained. The path is the
straight segment between measured frame endpoints, not a reconstruction of every
queued intermediate turn. Orientation and scale are frozen at frame start for
the sweep; rotating or scaling into contact still uses end-frame discrete
geometry. Rotation during a sweep is not modeled. No gravity, joints, angular
velocity or rotational dynamics are added. Circles and convex polygons as parts,
per-part mass, sensor-only parts, rotational sweep and residual-time multi-impact
integration remain open ground. Birth caps, queue admission and destroy
retirement remain unchanged.


## Collision event and gravity ruling

December 10, 2026. Collides with and separates from are body-pair edge events.
The movement pass captures composed frame-start geometry before anything moves.
The collision pass compares those inclusive start contacts with this frame's
resolved contacts, including swept first impact. A body already touching at
frame start does not synthesize a begin. A compound is one body, so one contact
begin or end belongs to the whole pair, not to each rectangle combination.
Exact node name, exact tag and any eligible body are selectors; physics is not
required on the other shape. Each member's rules fire independently.

Events execute only in the normal parent-before-child and rule-array order.
Conditions are rechecked for each firing and a failed gate consumes that event.
Actions still use existing queue admission, birth caps and immediate subtree
retirement. Retired partners cannot spend a later collision event. Rules-pass
births render immediately but join the simulation on the next frame. Removal
does not manufacture a separation event. Legacy overlap begins and overlap
ends keep consecutive-snapshot semantics. isTouching and isNotTouching keep
their existing resolved-geometry snapshot, separate from collision event queues.

Project gravity is an optional world-space XY acceleration vector. Absent or
zero means off, preserving old projects. Physics gravityScale is a per-node
multiplier, default one; zero floats that body without changing its mass.
Non-physics nodes ignore gravity. Before movement, a fixed tree-order pass adds
gravity times scale times elapsed play seconds to Drift through the composed
parent inverse. A missing Drift is created only for a nonzero applicable impulse.
A singular parent cannot represent the world vector and receives no impulse.
An unrepresentable nonfinite resulting velocity is rejected, not clamped.
Gravity then uses the existing sweep, normal bounce and tangent friction. There
is no terminal velocity, sleep, joint, angular integration or new response code.

The visual trigger and target controls, Project physics gravity X/Y, and Physics
gravityScale use the same plain records and validated authoring APIs as code.
All additions are optional data with no schema migration or new dependency.
Open ground remains sensor-only shapes that touch without resolving, per-part
mass, collision filtering by layer, impact-strength conditions, rotational sweep
and joints. This section extends the prior no-gravity build without rewriting
its historical rulings.


## Sensor-only collision ruling

December 10, 2026. Optional boolean sensor belongs to a physics behavior and to
individual collisionParts rectangles. A body sensor overrides every part. A
pair involving either sensor geometry detects normally but never separates,
reflects Drift, damps friction, changes velocity or acts as an immovable wall.
Gravity, Drift and authored movement continue without sensor response. Two
sensors detect independently in both members' rules. Non-physics sensor parts
are detection-only too. Mixed compounds choose response contacts and swept
first impacts from solid-solid part pairs only, with existing stable ties and
one correction per compound body pair. A penetrating sensor cannot suppress a
solid sweep from another part. Missing or false flags retain old numerical
behavior; absent fields remain absent in saved data. No schema bump is needed.

Sensor sweeps observe the straight translation from captured frame-start
geometry to the final position after solid resolution. They never enter the
first-impact response queue or truncate remaining travel. A sensor before a
blocking wall fires; one beyond the wall does not. This is the realized endpoint
segment, not a reconstructed multi-impact path. Rotation and scale during the
sweep retain the existing frozen-start limitation. isTouching observes inclusive
final overlap. Collision edges compare frame-start contacts against final
contacts plus swept crossings. A complete transient crossing fires a begin but
does not latch touching or invent an end next frame, exactly like the existing
swept-contact event contract. An overlap present at frame start and absent at
frame end fires separatesFrom. Failed conditions still consume events.

Physics sensor and Sensor part checkboxes write the same validated records as
copyBehavior, attachBehavior and setCollisionParts. Queue caps, birth caps,
spawn recipes, destruction retirement, tree and rule order, and the movement,
collision, rules, render frame order are unchanged. Detection-only is useful
for triggers, pickups and regions that react without becoming obstacles.
Per-part mass, layer filtering, impact-strength conditions, rotational sweep,
joints and one-way platforms remain open ground. No dependency is introduced.


## Collision layers and impact strength ruling

December 10, 2026. Collision layers are project-owned names with a permanent
Default layer. Unspecified bodies belong to Default. An absent or empty body
permission list allows every known layer. Admission requires mutual permission:
both lists must allow the other's layer. Parts inherit their body's membership.
Filtering happens before pair geometry in start contacts, response, final
contacts and realized-path sensor sweeps. Filtered partners are invisible to
contacts, response, sweeps, begin and end edges, legacy overlap edges and
isTouching. Changing a filter does not manufacture a separation event.

Unknown member or permission names are retained on save and load, warn in the
inspector, and make that body interact with nothing. Renaming a project layer
updates members and permission references, including captured spawn templates.
Removing one reassigns members to Default and retargets its permission entries
to Default with duplicates removed. Default cannot be removed or renamed.

Collision begin pairs may carry non-enumerable impactSpeed in world units per
play second. Solid response captures relative incoming world translation speed
along the chosen contact normal before bounce or separation. This includes
ancestor motion, scripted translation and gravity-fed Drift. The frame's
measured translation divided by play seconds is the velocity model; no new
sub-frame acceleration integration is implied. Partners read the same scalar.
A stationary or already overlapping sensor has no new impact strength. A sensor
crossing uses realized relative displacement divided by play seconds, projected
on its first crossing normal. It therefore measures the actual truncated path,
not travel beyond an obstacle. Mixed compounds prefer their solid impact value;
sensor-only pairs use the first authored crossing part pair. Exits have no speed.

A collidesWith trigger may set finite nonnegative minImpactSpeed. Omission
accepts every collision begin, including begins without measured strength. An
explicit threshold requires measured strength at least that value. A weaker or
unmeasured begin is consumed, never postponed to an already touching frame.
This build exposes the scalar on begin events and the trigger gate, not as a
new general condition operand. Parent-before-child, rule-array order, per-firing
condition rechecks and movement, collision, rules, render order remain intact.

Project collisionLayers and node collisionLayer/collidesWithLayers are optional
plain data. The inspector uses the same shared layer mutators and rule validator
as code. Absent data preserves legacy numerical behavior and snapshots. No
schema bump or dependency is needed. Per-part mass, per-part layers, impact
strength as a readable value everywhere, rotational sweep, joints and one-way
platforms remain open ground.

## One-way platform ruling

December 10, 2026.

One-way is an optional boolean on physics body settings and on individual
collision rectangles. The body value is the default for its parts. An explicit
part value overrides that default, including false for a solid sibling. Sensors
always remain pure detection, regardless of either one-way setting.

One-way means one supporting face, not a wall with a hole underneath. Local up
is negative local Y through the complete composed transform, including ancestors,
reflection and scale. Its support plane defines the allowed top. A partner must
start wholly on or above that plane, approach or rest against it, and contact
its outward side to receive ordinary solid response. Sides and underside are
open. A frame starting overlapped from those directions never corrects out.
Tiny floating-point tolerance stabilizes resting contact, not a saved latch.

Downward translation resolves at first admitted impact; upward translation and
horizontal side approaches continue unchanged. Bounce, friction, inverse mass
sharing and the existing discarded residual travel apply only to admitted solid
contacts. A body can leave the footprint without any special platform latch.
The ordinary solver still discards the whole residual translation at a first
impact, including tangent travel. This build does not change that legacy rule.
A nonphysics one-way part is an immovable platform; attaching physics retains
ordinary dynamic mass sharing rather than creating a new static-body mode.

Detection is independent of this response gate. Passed-through geometry keeps
inclusive final isTouching and body-pair collision edges. Swept crossings observe
the realized endpoint path after solid truncation, just like sensor crossings.
A transient complete crossing begins but does not latch touching or manufacture
a later end. A frame-start overlap that ends fires separatesFrom. Layer admission
still happens first, so filtered pairs remain invisible everywhere. Mixed
compounds choose admitted solid contacts only; an open one-way overlap cannot
suppress a solid sibling's swept hit. Authored order still breaks ties.

The inspector's One-way physics body and One-way part checkboxes use the same
validated attachBehavior and setCollisionParts APIs as code. Optional absence
means today's behavior. False does not alter old numerical collision results.
Saved absent fields remain absent, so no schema change is required. There are no
new dependencies. Movement, collision, rules, render order, parent-before-child,
rule-array order, per-firing rechecks, consumed failed gates, queue caps, birth
caps and destroy retirement remain unchanged.

One-way is useful for jump-through platforms without changing ordinary solids
or making platforms sensors. Per-part mass, per-part layers, rotational sweep,
joints, readable impact strength everywhere and an explicit drop-through command
remain open ground. Down plus jump needs a rules-language request hook; it is
not implemented by this build.


## Distance joint ruling

December 10, 2026. Distance joints are project-level plain data, capped at 64
unique named records. Endpoints are a stable node identity with a local XY
attachment offset, or a fixed world XY point. At least one endpoint names a
node. Attachments use the complete composed transform, not additive origins.
An omitted authoring target captures current separation once. Saved targets
are explicit. RIGID and SPRING use the same endpoint and mass machinery.

The existing model is translation response, not a full rigid-body simulator.
Gravity kicks parent-local Drift through the composed parent inverse. Drift
then advances position unless a position glide owns that channel. Collision
uses captured frame-start geometry, relative translation sweeps and normalized
inverse-mass correction, followed by incoming-normal bounce and tangent
friction. Whole-node mass belongs to physics, not individual collision parts.

Joint spring forces sample incoming Drift before the gravity kick. Both feed
ordinary movement. A separate rigid constraint pass follows movement and
precedes collision, then rules and rendering retain their prior order. This
keeps collision final: jointed bodies still collide with one another and with
walls unless their layers filter the pair. A conflicting wall can leave joint
error. Collision sees the frame-start to post-joint translation segment, not a
reconstructed curved path. No joint correction bypasses collision admission,
sensors, one-way gates, existing compound limits or sweep limitations.

Rigid projection visits authored joint order for eight iterations. Each visit
corrects 80 percent of current distance error, split by normalized inverse
mass. Relative radial Drift is removed with the same shares; tangent motion
survives. This is not an exact zero-error guarantee. Crowded constraints,
ancestor coupling and contacts can leave drift. Numerical projection loses
energy, so an anchor pendulum eventually settles without claiming physical
air drag, angular momentum, torque or rotational integration. Local attachment
offsets follow transforms but never apply a rotational impulse.

Springs apply force k times distance error plus c times relative radial
velocity, with equal opposite forces integrated through Drift and mass. Default
stiffness is 30 and damping is 6. Damping is axial, not global drag. Stiffness,
damping and target must be finite and nonnegative. Tiny masses, stiff springs
and large steps can be unstable. At a chosen fixed test step h, keep
h*sqrt(k*(1/ma+1/mb)) well below 2 and h*c*(1/ma+1/mb) below 2; these are
guidelines, not a universal stability guarantee. The production loop is still
variable delta. This build does not secretly change old projects to a fixed
clock or promise stiff stability after a long browser stall. Solver iterations
are fixed and identical timestep sequences are deterministic, with no
wall-clock reads, randomness or adaptive iteration count in the solver.

A node without physics is an immovable endpoint, consistent with collision
walls. A singular parent transform is immovable too. Two endpoints on one node
are legal, warned and inert. Destroying a subtree immediately retires its
joints with movement and collision history. A detached endpoint retires at the
next positive simulation step; existing endpoint bindings cannot rebind to a
replacement object with the same identity. Editing deletion also prunes joints
so exports remain valid. Invalid additions and the sixty-fifth joint reject
before mutation. Queue caps, spawn caps and destroy-retire semantics remain.

The Distance joints panel calls the shared addJoint and setJoints core through
the editor state. It exposes endpoint picks and offsets, kind, target and
set-to-current, spring settings, same-body feedback, code and a selected world
attachment line. History and autosave use the existing whole-workspace boundary.
Absent joints perform no work and remain absent on export. The schema is
unchanged and no dependency is introduced.

Spawn recipes do not yet express cross-instance joints. Code can addJoint after
a birth once the live identities exist. Hinges, sliders, motors, angular
dynamics, per-part mass, per-part layers, rotational sweep, residual-time
multi-impact integration, readable impact strength everywhere and an explicit
rules-language drop-through command remain open ground.


## Drop-through command ruling

December 10, 2026. The rules action dropThroughOneWay makes its recipient
non-landing against every admitted one-way face. Self is the default target;
exact names and tags use the existing selector contract. The key pressed
trigger already supplies the down-to-drop door, with no new trigger kind.
Rules still run after collision, so a request affects the next collision pass.
The action changes neither position nor velocity. Gravity or authored movement
must actually carry the recipient through the platform.

One-way passage is runtime-only, weakly keyed by the live recipient. It never
adds a field to saved nodes or project data. A request starts or refreshes one
countdown of thirty collision passes. Requests do not stack. After each
collision pass, full clearance from all admitted partner one-way geometry,
including inclusive edge contact, ends the state early. Otherwise the countdown
expires after thirty passes regardless of elapsed seconds. Every composed part
of the recipient participates in clearance; filtered pairs cannot keep it alive.
Sensor geometry still counts for clearance but never becomes solid response.

While active, the one-way response gate rejects that partner before checking
the support plane. No correction, bounce, friction or one-way velocity change
occurs. Ordinary solid siblings, floors and walls retain full response. Sensors,
isTouching, collision edges and realized-path crossings remain detection, not
response. Mutual layer admission still runs first. Once passage ends, normal
frame-start support-plane admission resumes. A top-resting body can land again;
a body still below the plane at timeout is not snapped up or corrected out.
After falling below and later rising through, it can descend onto the same top.

The code helper dropThroughOneWay(world, ownerId, options) dispatches through
the same startMove and executeNodeAction core as the visual action. Immediate
requests do not cancel a position glide. Optional queued requests wait in the
position FIFO, use its per-node waiting-depth cap and cancellation label, and
leave following entries intact. They are instantaneous at dispatch and cannot
loop. Destroy retires waiting owners immediately and clears recipients' pass
state; new play reset clears it too. Existing sequence length caps remain in
force. Parent-before-child order, rule-array order, per-firing rechecks and
consumed failed conditions are unchanged.

The action picker offers Drop through one-way platforms, the shared target
selector, and optional wait and label controls. No dependency or schema change
is needed because absent action and runtime state mean today's behavior. This
extends, without rewriting, the historical one-way platform ruling. Hinges,
sliders, motors, angular dynamics, per-part mass, per-part layers, rotational
sweep and spawn-recipe cross-instance joints remain open ground.


## Slider joint ruling

December 10, 2026. The second joints shelf extends the existing project list
with kind SLIDER and mode RIGID or SPRING. Existing RIGID and SPRING records
remain distance joints without migration. This separates constraint geometry
from response flavor without rewriting the earlier saved records. All kinds
share one 64-entry cap, unique names, validation, endpoint identity binding,
retirement, editor history, panel and codec. Absent joints retain the old path
and serialization exactly. No schema change or dependency is introduced.

Endpoints retain composed local offsets or fixed world points. Endpoint A is
the rail origin; B minus A defines signed travel. The authored axis belongs to
A's local space and defaults to local +X, or world +X when A is a world point.
The full composed linear transform rotates, reflects, scales and shears the
axis at each solve, then normalization makes travel and optional minTravel and
maxTravel signed world distances. Limits are independently optional; absent
means unbounded. Neither changing axis magnitude nor anchor scale rescales the
world-distance stops. The gizmo draws the composed rail and ticks at stops.

Authored axes must have finite numeric components and a finite nonzero length.
They reject atomically, like invalid velocities and nonfinite spring constants.
A later composed zero or nonfinite axis warns and suspends that joint's force,
projection and stops until representable again. Guessing an alternate rail
would move a body along an unauthored direction. Same-body endpoints remain
legal warned no-ops. Nonphysics endpoints and singular parents are immovable.
Destroy or despawn retirement and the existing identity-reuse guard apply.

RIGID corrects perpendicular error by 80 percent per visit for eight fixed
iterations in authored list order. Relative perpendicular Drift is removed;
axial Drift survives. There is residual drift, never a zero-error promise.
SPRING applies signed perpendicular force k*offset+c*relative normal velocity
through the existing pre-gravity Drift kick. Defaults remain stiffness 30 and
damping 6. It is not axial drag. Tiny masses, large steps and stiff settings
can be unstable; the earlier timestep guidelines still apply. Axis motion is
recomposed geometrically, not an angular velocity or torque simulation.

Both flavors clamp axial position at optional stops in that same deterministic
projection pass. Normalized inverse-mass shares move lighter nodes farther.
Outward axial Drift is removed at a stop; inward travel stays free. Stops are
clamps, not motors or bouncing bumpers. Perpendicular spring motion is not
position-projected by a stop. Whole-node mass and translation only remain the
model: an offset point on a rail is not a rigid tray and generates no torque.

Frame-start capture, spring kick, gravity, movement, joint projection, collision,
rules and rendering retain their order. Jointed bodies still collide. Walls
have final authority, including a rail or stop pressing a body into a wall;
contact can leave either perpendicular or travel-limit error. Existing swept
translation and discarded residual-travel limitations remain unchanged.

The Joints panel shares addJoint and setJoints with code. It adds a slider
button, kind and mode picks, A-local axis components, independently blankable
limit fields, spring settings, composed-axis warning, code API beside controls
and a selected rail with stop ticks. Historical distance controls remain.
Hinges, motors, angular dynamics, per-part mass, per-part layers, rotational
sweep, limit bounce and spawn-recipe cross-instance joints remain open ground.


## Per-part collision layer ruling

December 10, 2026. An optional collisionParts entry layer fully replaces the
body membership for that part. Omission inherits the body membership exactly;
an explicit Default selects Default rather than inheritance. Empty compounds
still use the body's base rectangle or circle and its body membership. A part
override changes no mass, torque, joint or one-way semantics.

Mutual permission remains pairwise. Each side's body collidesWithLayers list
must admit the other part's effective membership. Empty or absent lists allow
all known layers. Broad-phase body admission is only a candidate test: every
part pair must pass the same gate before start contacts, discrete response,
sweeps, realized-path sensors, one-way clearance, final touches or edge queues.
A filtered sibling cannot donate penetration, normal, impact strength or an
event to an admitted sibling. Events remain deduplicated by whole body pair.

Unknown explicit part names remain saved data, fail closed and produce a
part-numbered warning visibly in the inspector's Collision layers panel.
Known overridden parts can still interact when the body's own membership is
unknown; inherited parts cannot. Invalid body permission names still reject
all its parts. addCollisionLayer validates unique trimmed nonempty names and
can restore a previously unknown reference. renameCollisionLayer updates body
members, permission lists and explicit part references, including captured
spawn templates, without converting inherited parts into explicit overrides.

The existing removeCollisionLayer behavior for bodies is preserved: it resets
body members to Default and retargets permission entries to Default with
duplicates removed. Contrary to an assumption in the build brief, those body
references did not historically fail closed. Explicit part references now stay
authored on removal and therefore fail closed and warn, including templates.
This deliberate distinction avoids silently changing a shield or deck's team.
Default remains permanent; invalid edits remain atomic.

The part inspector offers Inherit body layer plus project names and retains
an unknown selection for repair. It calls state.setCollisionParts, the same
validated setter code uses. Optional layer data roundtrips through the existing
part copier, node snapshots, spawn templates and project codec. No schema bump
or dependency is needed because absent overrides preserve today's data and
numerical path. Parent-before-child and rule-array order, consumed failed
conditions, queue caps, destroy retirement and movement, collision, rules,
render order are unchanged. Hinges, motors, angular dynamics, per-part mass,
rotational sweep, limit bounce and spawn-recipe joints remain open ground.


## Per-part mass ruling

December 10, 2026. A collision rectangle may carry optional positive finite
mass. Omission inherits the body's whole-node mass exactly, including the
legacy numerical path. A body without collision parts keeps its body mass.
The selected shallowest overlap or earliest swept part pair supplies effective
masses for normalized inverse-mass correction sharing. A heavy shield contact
moves its body less than a light antenna contact against the same movable
partner. Against an immovable wall the movable body still takes all correction.
This weights a contact, not a center of mass: no balance point shifts, rotation,
tipping or torque is generated by off-center hits.

Gravity accelerates all masses equally. Heavy parts do not fall faster. Springs
and joints continue using whole-node mass; part mass flowing into joints remains
open ground. Incoming Drift bounce and exponential tangent friction never used
inverse-mass sharing in this engine and retain their existing node-owned values.
There is no new momentum transfer. Sensors, layers, one-way permission and
incoming impact strength keep their existing admission and measurement rules.

The shared collision-part copier rejects nonpositive, nonfinite and nonnumeric
mass without coercion. Snapshots, spawn templates and codec use that copier.
The inspector's optional Part mass field is blank for inheritance and uses
state.setCollisionParts, exactly like code. No schema bump or dependency is
needed. Parent-before-child and array ordering, consumed failed conditions,
queue and birth caps, immediate retirement and movement, collision, rules,
render order remain unchanged. Hinges, motors, angular dynamics, rotational
sweep, limit bounce, spawn-recipe joints and per-part mass flowing into joints
remain open ground.


## Angular dynamics first-slice ruling

December 10, 2026. Optional physics.angularResponse must be true before any
physics rotation is performed. Missing or false preserves the legacy numerical
path and absent fields stay absent. Optional finite physics.spin is radians per
second, default zero. The shared copyBehavior validator and state.attachBehavior
serve code and inspector. Spin and the flag travel in behavior records through
projects, snapshots, captured templates and spawned instances. No schema bump
or dependency is needed. Existing schema data keeps its meaning.

Movement order remains frame-start capture, joint forces, gravity, then
parent-before-child traversal. Within each node: linear behaviors, spin, then
transform glides. Rotation glides retain final authority over their channel in
that movement pass. Spin changes rotation about the node origin, not a center
of mass. There is no balance point or center-of-mass shift.

The visible base contributes inertia even when parts replace its collider.
At identity scale a base box contributes m*(w*w+h*h)/12; a base circle contributes
m*r*r/2. Each part contributes mp*((w*w+h*h)/12+x*x+y*y), where explicit part mass
is mp and omitted mass uses body mass. Contributions add, including authored
sensor parts. In composed world geometry, box half-axis vectors u,v contribute
m*(dot(u,u)+dot(v,v))/3; a transformed circle contributes the same sum divided
by 4. Part offsets use their composed vector and add mp*dot(offset,offset).
Zero or nonfinite inertia suspends torque and warns once per live body.

A chosen contact patch midpoint comes from the overlap of tangent support
intervals and the midpoint of normal support planes. Sweeps sample that patch
at first translation impact. The arm is patch minus the body's world origin at
that contact. Correction contributes effective contact mass times actual world
correction divided by dt. Node-owned velocity response contributes body mass
times its actual world velocity change, including normal stopping and bounce
and tangent friction. Angular impulse is cross(arm,J); divide by the body's
own inertia. Sum all contributions for the body pair, then clamp the total
spin change to [-20,20] radians per second per contact. A reflected parent
reverses the local spin sign. Nonfinite spin updates are rejected.

Both opted-in bodies take their own linear impulse and inertia, not a shared
angular mass. Angular-off or nonphysics partners receive no torque; existing
linear inverse-mass semantics are untouched, so an angular-off physics body
is still linearly movable. This is not a momentum-conserving rigid-body solver.
Collision changes spin, not orientation in the collision pass, preserving
collision's final positional authority. Gravity acts at the origin and is
torque-free. Joints remain whole-node translation-only forces and projection;
offset attachments generate no torque and per-part mass does not enter joints.

Sensors, mutual layer admission, one-way gates, impact speed and event order
keep their existing contracts. Spin advances their composed geometry; there is
no rotational sweep or new event. Positive local rotation is clockwise on the
Canvas screen. Hinges and motors remain open ground, alongside limit bounce,
rotational sweep, spawn-recipe joints, per-part mass flowing into joints,
center of mass and joint torque.


## Hinge joint ruling

December 10, 2026. HINGE joins the same project-level list and shared 64-entry
cap. It is RIGID only: a point-to-point coincidence constraint, with both local
anchor offsets composed through the complete body transforms at solve time.
It reuses eight authored-order projection visits, each correcting 80 percent
of anchor separation, shared by whole-node inverse mass. Nonphysics endpoints
and singular parents are immovable. Same-body and both-immovable hinges are
warned no-ops. Destroy retirement and identity-reuse protection remain shared.

This is a deliberate exception to the earlier joints-are-torque-free ruling.
HINGE correction carries torque. Distance and slider joints remain torque-free.
For each moving hinge endpoint, r is the composed anchor minus world node
origin, J is body mass times actual world projection displacement divided by
the step, and angular impulse is cross(r,J). Sum across the eight visits for
that hinge endpoint, then use collision's existing origin inertia, reflected
parent sign and twenty-radians-per-second spin-change clamp once. Angular-off
endpoints get translation only. Gravity remains torque-free. Joint translation
still uses whole-node mass, never the selected collision part's mass.

A free hinge does not constrain relative rotation. Optional minAngle and
maxAngle are degrees in addJoint and the panel, radians in validated setJoints
records and storage. The stored referenceAngle captures the authored initial
B-minus-A turn before the first movement, so a closed authored door begins at
zero. Turns are unwrapped signed rotation coordinates, with ancestor reflection
reversing descendant turns, not a polar decomposition of affine shear.
Each bound is independently optional. Inverted bounds reject; equal bounds
intentionally lock. Stops clamp relative angle and cancel only outward relative
spin, sharing correction by inverse origin inertia. A nonphysics or angular-off
endpoint absorbs its reaction without rotating. Inward spin remains allowed.
No limit bounce, motor or spring hinge is implied.

Rotation remains about the node origin, not a center of mass. A hinged door is
most faithful when its moving origin is at or near the pin. Origins far from
the anchor let projection and rotation interact and may wobble. Projection is
partial, so residual anchor error can remain. Collision still runs afterward
and retains final positional authority over the joint, even at an impossible
wall or stop. No collision or sensor is disabled by a hinge.

The actual Joints panel and code share addJoint/setJoints validation. Both
anchors, blankable degree limits, the free/locked interpretation and the
selected allowed-swing arc wedge are authorable without code. The code example
beside the controls uses degree limits at the addJoint boundary. Existing
projects without hinges retain their data and numerical path. No schema bump
or dependency is needed: absence still means today's behavior.

Open ground: motors, SPRING hinge, limit bounce, rotational sweep, spawn-recipe
cross-instance joints, per-part mass flowing into joint translation, center of
mass, joint torque beyond hinges and residual-time multi-impact integration.


## Hinge motor ruling

December 10, 2026. An optional motor lives on HINGE, not a new joint kind.
Its required finite speed is target relative spin in radians per second,
positive B forward relative to A in the same world turn convention as limits.
Missing speed rejects rather than silently inventing motion. Optional strength
is positive finite torque: each endpoint change is bounded by strength times
dt divided by origin inertia. Without strength the relative target is fully
enforced each frame. Both angular endpoints share by inverse inertia; one
movable angular endpoint takes the whole reaction. Neither movable means a
warned no-op. Same-body hinges remain no-ops.

Motors change spin, never position, alongside spring forces before gravity.
They remove the remaining speed error without overshoot; capped torque reaches
the target at a bounded rate. Limits and then collision retain final authority.
An outward motor at a bound or locked hinge does no work and accumulates no
drift; inward motion remains free. Full enforcement can fight contacts and
stops and is a kinematic drive, not unlimited physical realism. Origin-near-pin
doors remain the faithful pattern. Missing motors preserve the existing path
exactly, so no schema change or dependency is needed. Editor controls and code
use the same validated state API. Standalone spin drives, motor easing curves,
SPRING hinge, limit bounce, rotational sweep, spawn-recipe joints, per-part mass
in joints and center of mass remain open ground.


## Hinge motor acceleration clarification

December 10, 2026. This ruling supersedes the torque-strength and required-speed
wording in the preceding motor entry. The motor is an optional speed servo ON
a HINGE record, never a position servo or a separate kind. motorEnabled is an
optional boolean; only true drives. motorSpeed is finite signed target B-minus-A
relative spin, degrees per second in addJoint and the panel, radians per second
in setJoints and storage. Missing speed means zero. motorStrength is an optional
positive finite cap on relative angular acceleration, not torque: degrees per
second squared at the authoring boundary, radians per second squared in records.
The default is 360 degrees per second squared. Each step changes relative spin
by at most strength times dt, approaching the target without overshoot.

Both angular endpoints share the change by normalized inverse origin inertia,
using the limit convention including reflected parents. A nonphysics or
angular-off endpoint absorbs reaction without rotating, so the angular endpoint
takes the full change. Motors run once before gravity and movement, not once
per projection visit. Stops outrank the drive: outward relative spin is removed
at a bound before integration and after hinge projection; inward motion remains
allowed. Equal bounds lock. Collision still has final authority. Motor off or
absent follows the original free or limited hinge path without added defaults.

Motor impulses alter spin only, never translation. Rotation is about the node
origin, not a center of mass. Gravity stays torque-free. A motorized wheel does
not roll along the ground from spin alone: surface friction does not couple
spin into Drift. Keep moving origins near the hinge pin; offset origins inherit
hinge projection wobble. The panel has motor on/off, signed speed, blankable
strength, a signed drive arrow and a degree-based code example through the same
validated state API. Node templates preserve their angular state; joints and
motors remain project-owned, with no spawn-recipe cross-instance joint support.

Open ground: position servos, slider motors, a separate MOTOR kind, a rule action
for motor speed, SPRING hinge, limit bounce, rotational sweep, spawn-recipe
joints, per-part mass in joints, center of mass, rolling from spin and
residual-time multi-impact integration. Scripts may change motor speed today
through setJoints using radians. No dependency or schema change is needed.


## Shipped motor ledger note

December 10, 2026. The earlier Hinge motor ruling entry described a torque-cap
variant that was not shipped. The Hinge motor acceleration clarification above
is the shipped canon: strength caps relative acceleration, default 360 degrees
per second squared; authoring speed and strength use degrees, stored values
use radians. The earlier entry remains in this append-only ledger as history,
not an alternate supported motor mode.


## Rules drive hinge motor speed

December 10, 2026. The leaf action setJointMotorSpeed connects existing when-then logic to live hinge motors. jointMotorSpeedAction(speed, {on}) is the code authoring boundary: required finite signed speed is degrees per second there and in the Rules panel, radians per second in the stored action. copyJointMotorAction validates canonical records. The optional boolean on is absent by default, preserving an existing enabled state. Speed remains required when on is false; it is stored for later without applying drive. The same editor-state addRule and project validator accept panel and script data. No new trigger, joint kind, dependency or schema change is introduced.

The acting node is the node owning the firing rule, not a touched partner or a selector recipient. Every live HINGE attached to either endpoint of that exact node receives the write, in joint order. Multiple attached hinges all receive it. Other joint kinds are untouched. Joint names and node selectors do not address this action. A preset selector cannot redirect its motor leaf away from the firing actor. Endpoint identity retirement still wins, including a replacement node reusing an old identity.

First use on a hinge with no motor fields creates motorEnabled true, the given motorSpeed and the default motorStrength of 360 degrees per second squared in stored radians. Explicit on false overrides that initial enabled state. Partially authored or existing motors retain their enabled state and strength unless on explicitly changes enabled state. Zero speed with the motor on is a brake: relative B-minus-A spin approaches zero at the motor acceleration cap and holds zero. It is not an absolute angle or position servo, and common spin of two movable endpoints can remain.

Rules still follow movement and collision. A write changes motor data now but spin only on the next movement pass, with no mid-solve integration. Parent-before-child and array order, per-firing condition rechecks, one tap per physical press and consumed failed gates remain unchanged. Motors still affect spin only, origin inertia shares reaction, stops outrank outward drive and collision retains final authority.

No attached live hinge produces one console.warn per firing and no motor or node mutation. Existing impossible movement targets return false silently; the motor rule deliberately adds an explicit warning rather than claiming those actions already warn. Author-time jointWarning feedback for inert endpoints is unchanged. A same-body hinge can receive data but remains inert under the existing solver convention.

The Rules panel offers Motor speed (degrees/s) and a three-state Motor on toggle: Leave unchanged, On, Off. Absence roundtrips without becoming false or true. Its adjacent code uses jointMotorSpeedAction through the same validated state API. Sequences, shared presets, snapshots, project imports and captured node templates preserve the action. Templates still do not carry cross-instance joints.

Open ground: joint name selectors, position servos, slider motors, a separate MOTOR kind, SPRING hinge, limit bounce, rotational sweep, spawn-recipe joints, per-part mass in joints, center of mass, rolling from spin and residual-time multi-impact integration.


## Contact traction ruling

December 10, 2026. Optional boolean physics.traction opts an angular physics
body into spin-to-translation coupling at admitted, resolved solid contacts.
Missing or false leaves the previous numerical path unchanged unless the other
endpoint opts the pair in. Angular response is also required. The same
copyBehavior validation and state.attachBehavior API serve code and the
inspector. Absent fields stay absent through projects, snapshots and templates.

A contact point moves at v + omega cross r, with r from the node origin to the
chosen patch, not from a center of mass. Along unit tangent t the relative slip
is dot(vA-vB,t) + omegaA*cross(rA,t) - omegaB*cross(rB,t). World spin includes
parent reflection. The no-slip relation is that expression equal to zero. On a
stationary horizontal floor a centered circular wheel with lower arm (0,R) has
vx = omega*R in screen coordinates. General offset, scaled and compound shapes
use the actual chosen origin arms, not an assumed radius.

Rolling is a node-owned Drift response in collision's friction stage, after
separation and normal bounce/impact response, before rules. The pair uses the
larger endpoint friction coefficient as an inverse-second rate mu, retaining
exp(-mu*dt) of slip. With K equal to the sum of inverse whole-body masses plus
cross(r,t)^2 times inverse origin inertias, J = -slip*(1-exp(-mu*dt))/K.
The budget fraction is clipped to [0,1], so the impulse cannot reverse slip.
Zero friction supplies no rolling impulse. Existing tangent damping is replaced
only for active traction pairs, never added on top of their slip impulse.

Both angular physics endpoints share equal opposite linear impulses and origin
angular impulses, even if only one enables traction. An angular-off or
nonphysics endpoint absorbs reaction without a rolling change. Its measured
frame translation still supplies surface velocity. This extends the old
node-owned friction, which damped absolute Drift rather than partner-relative
contact speed. Measured motion includes ancestor and scripted translation;
rolling writes Drift, not a glide, and does not rewrite that authored motion.
No angular movement is inferred for an angular-off kinematic surface.

Origin inertia still includes the base and all parts with explicit part mass
or body-mass fallback. Chosen-part mass continues to weight separation only;
rolling linear momentum uses whole-node mass. The correction and impact torque
path retains its existing twenty-radians-per-second contact clamp unchanged.
Rolling does not enter that clamp: its common linear/angular impulse uses the
friction and no-overshoot caps above. Gravity stays torque-free. Sensors and
bypassed one-way passes receive no rolling response. Layer admission, spawn
protection, queue caps and deterministic pair order remain unchanged.

Joint forces and motors still precede movement; spin integrates before glides;
joint projection precedes collision. Collision retains final authority, even
against a hinge or its limits. A rule sees post-collision state and motor writes
apply on the next movement pass. Distance and slider joints remain torque-free.

There is no center of mass, rest state, sleep or rolling resistance. Far-origin
bodies retain offset-origin wobble. Slopes work only through the contact normals
and patch arms the current geometry produces. Friction exchanges slip; once
no-slip is reached it does not drain pure rolling motion. Without friction a
wheel does not stop or acquire traction by itself. Rotational sweep remains open.


## Spawn joint recipe ruling

December 10, 2026. Captured node templates can carry optional jointRecipes in
canonical joint storage units. Capture includes a joint only when both node
endpoints are inside the selected source subtree. A container selects a group
through the existing source picker. One-endpoint links and fixed world anchors
are not captured, preventing dangling wires. Capture freezes authored kind,
anchors, distance or slider settings, hinge reference pose, stops and motors.
It does not retain live project joint identities.

Each birth resolves captured endpoint keys exclusively through its own complete
node allocation map. New uniquely named joint records go through setJoints, the
same validated creation boundary used by addJoint, without repeating the degree
conversion of that convenience authoring API. Existing joint record identities
and retirement bindings survive. New records bind immediately to newborn object
identities. Same-body and both-immovable warnings and no-op semantics, endpoint
retirement, collision authority and every existing validation remain in force.

The shared joint pool and pending reservations enforce the existing joint cap.
Admission is whole-subtree and whole-recipe, in rule order. Overflow skips that
birth, consumes no numbered IDs or birth budget, and does not advance its spawn
cooldown. It is not retained as a retry job; a later eligible firing may retry,
just like the existing subtree birth cap. A later same-pass parent destruction
cancels its queued birth and joints together. Lifetime birth and movement queue
caps are unchanged. A missing endpoint mapping logs console.error with
"Spawn rejected: Joint recipe endpoint mapping missing." and spawns nothing.
Other validation failures likewise log Spawn rejected with their error text.
Final validated installation rolls back the attached subtree on failure.

Absent recipes add no field and preserve the old template bytes and spawn path.
Recipes travel inside existing action snapshots and project save/load data.
No schema change, dependency, center of mass or solver-order change is needed.
Panel capture calls makeSpawnAction; code can use that API or captureJointRecipes
with snapshotNode followed by spawnAction. Both use the same rules dispatcher.
The existing spawn section displays the captured joint count. Source edits do
not silently update a captured recipe; selecting its source again recaptures.

Open ground: position servo, slider motors, a separate MOTOR kind, joint name
selectors, limit bounce, rotational sweep, per-part mass in joints, center of
mass, rest and sleep, and one-endpoint capture if ever wanted. SPRING hinges and
residual-time multi-impact integration remain separate unfinished work.


## Position servo ruling

December 10, 2026. Optional physics.positionServo is plain node behavior data.
Absence or enabled false preserves the existing movement path. Enabled defaults
to false; finite target X and Y are required. Speed is positive finite maximum
approach speed, default 120 world units per second. Strength is positive finite
world acceleration cap, default 360 world units per second squared. There is
no spring constant or damping control. Position uses transform world units,
with no degree conversion. Existing authored angles still convert to radians.

Targets are world coordinates, never parent-local coordinates. A moving parent
carries its child before that child's drive. The servo steers the child back
toward the fixed world target within its caps. Rotated and scaled parents use
the composed matrix to convert parent-local Drift to world velocity and back.
Singular parents cannot represent that motion. Following impossible joint and
motor feedback, an enabled servo there warns once per live node and does
nothing. No local-space target mode is included.

Frame order remains movement, collision, rules, render. Movement applies joint
forces and motors, then gravity, then visits parents before children. The servo
steers Drift immediately before each node's existing linear behavior loop, so
gravity participates in the incoming velocity and Drift integrates only once.
Other linear behaviors keep their existing insertion-order additive motion;
the servo does not erase their displacement. Spin follows linear motion and
transform glides follow spin. A running position glide owns that channel and
suspends servo steering and linear position behaviors until the next pass after
landing. Joint projection follows movement. Collision always has final authority
over joints, servo drive, behaviors and glides.

The drive uses a braking envelope and bounded vector acceleration to approach
without overshoot from rest, then removes residual Drift and holds. It pushes
the node origin only: no spin write, torque or center of mass, even with angular
response. Gravity within the strength budget can be canceled at the target
without an equilibrium offset. An impulse or continuing acceleration beyond
that budget necessarily wins temporarily: the body yields, brakes and returns
when released. External impulses may exceed the approach speed cap; the servo
never clips them with an unbounded correction or teleports through constraints.
An excessive incoming velocity can carry the body past the target before it
can brake. Turning enabled off releases immediately and retains existing Drift.

The Physics controls and code share copyBehavior and state.attachBehavior,
including finite-value rejection in the existing validation voice. The selected
world target has a cyan display-only crosshair, like the existing hinge gizmos.
Generic nested-data copies keep snapshots, projects and separate spawned births
independent. Captured internal joint recipes need no servo-specific mapping:
world target coordinates remain world coordinates for every birth.

This leg ships the field, not a setServoTarget rules action. That action, slider
motors, a separate MOTOR kind, joint name selectors, limit bounce, rotational
sweep, per-part mass in joints, center of mass, rest and sleep, rolling resistance
and local-space servo targets remain open ground. Zero dependencies are added.


## Position servo landing precision clarification

December 10, 2026. Live preview uses varying frame durations. The shipped
braking envelope reserves both this frame's travel and continuous stopping
distance; it never assumes the next frame has the same duration. The earlier
reachable-final-step wording is superseded: landing converges to floating-point
tolerance without a position snap or instant velocity reset. Hold has no
intentional equilibrium offset. Deterministic varying-step regressions cover
abrupt duration changes as well as the ordinary fixed-step profile.


## Slider speed motor ruling

December 10, 2026. Optional motorEnabled, motorSpeed and motorStrength live on
the SLIDER joint record, not on a separate MOTOR kind. Missing enabled means
o drive; missing speed means zero; missing strength uses 360 world units per
second squared. Enabled is boolean, speed finite signed world units per second,
and explicit strength positive finite. Authoring and storage use the same
world units without conversion, unlike hinge degrees authored and radians stored.

Travel remains the signed dot of composed B anchor minus A anchor with the
normalized composed A-local axis. It is not measured from a captured reference
pose. Positive speed increases that B-minus-A coordinate. One motor kick per
movement pass approaches relative axial Drift with strength times play seconds
as its acceleration cap. The existing normalized inverse whole-node masses
share the change: A receives minus change times its inverse-mass fraction and B
plus change times its fraction. A world point, nonphysics node or unrepresentable
endpoint has zero inverse mass, leaving the movable endpoint the full change.
No per-part mass or center of mass is introduced.

Stops outrank outward motor drive before integration and in the existing
post-movement projection. A pressed motor holds without repeated motor-induced
overshoot, jitter or creep; inward reversal remains free. Motor writes are
translation-only axial Drift, never transverse velocity, spin or torque. RIGID
rails retain their eight transverse corrections; SPRING rails retain soft
transverse response. Missing or disabled motor fields leave the prior numerical
path bit-identical, without materializing a hidden motor.

Joint forces still precede gravity, then parent-before-child linear behaviors,
spin and glides. A position servo steers Drift immediately before each node's
linear behavior loop. An endpoint servo and a slider motor therefore fight
through their ordinary acceleration caps with no special case. The rail
constrains their fight after movement; glides still own their channel and
collision has final authority even over an incompatible rail or stop. Traction
remains a contact effect and may turn slider-driven translation into spin; the
slider motor itself remains torque-free.

setJointMotorSpeed now has optional jointKind HINGE or SLIDER, default HINGE.
jointMotorSpeedAction(speed,{jointKind:'SLIDER',on}) accepts world units per
second; legacy hinge leaves and their radians storage remain unchanged. Every
live joint of the chosen kind attached to either endpoint of the exact firing
actor is written in joint order. Absent on preserves an existing enabled state,
true enables and false disables while storing the required speed. First use on
a joint with no motor fields creates enabled true and default strength, unless
on explicitly disables it. Zero speed brakes relative axial velocity to zero,
not to a remembered position. In-place writes preserve strength, stops, bindings
and order; retired endpoint identities cannot be revived. Rules run after
motion, so the effect begins next movement pass. No match warns once per firing.

The slider panel and code share joint validation and world units. Toggle, speed
and optional strength follow hinge controls. The signed rail drive arrow is
display-only, like the hinge arrow; it has no drag handler. The Rules panel
chooses the kind and labels its units through the same action helper. Capture
and spawn recipes preserve slider motor fields as detached plain data and
remap internal endpoint identities for each newborn assembly.

Open ground: a separate MOTOR kind, joint name selectors, limit bounce,
rotational sweep, per-part mass in joints, center of mass, rest and sleep,
rolling resistance, setServoTarget rules action and local-space servo targets.
Zero dependencies are added.


## Rule-addressable position servo target

December 10, 2026. setServoTargetAction(target, options) builds the plain leaf
{kind:'setServoTarget',target:{x,y},on?}. Both coordinates are required finite
world transform units, matching the positionServo field. The optional on flag
has three states: true enables, false disables, absent preserves existing state.
First use on an existing Physics body creates enabled true, speed 120 world
units per second and strength 360 world units per second squared when on is
absent or true. Missing servo plus explicit false is a harmless silent no-op,
following stop on a node with no mover. A target remains required even for off.
No Physics body follows the motor action deliberate-exception warning, once
per firing, and does not invent a body. Singular-parent immovability is reported
only by the servo own once-per-live-body warning; firing never double-warns.

Writes mutate the existing servo in place, preserving speed, strength, other
authored fields, object identity and property order. Only target and explicit
enabled change. Disabling releases steering immediately and retains Drift,
exactly like the Physics toggle. No velocity clearing or glide cancellation.
Rules still follow movement and collision, so new steering starts next movement
pass. The frame order remains movement, collision, rules, render, with glides
outranking the servo and collision retaining final authority.

Like setJointMotorSpeed, this action uses the exact firing actor, not name or
tag recipients. Target means a world coordinate, never a recipient selector.
It changes no other node servo. Ordered sequences and reusable presets retain
this scope. The Rules panel uses the same builder as code, with world X and Y
and the same Leave unchanged, On and Off selector as the motor action.
Capture and spawn carry the action as detached plain rule data. No dependency,
project migration or alternate steering solver is added.

Open ground: servo speed and strength actions if wanted, a separate MOTOR kind,
joint name selectors, limit bounce, rotational sweep, per-part mass in joints,
center of mass, rest and sleep, rolling resistance and local-space servo targets.


## Joint name selectors

December 10, 2026. Joint records already used unique mandatory names as their
identity within the authored list. The extension reuses that field, not a new
id. Names are now optional strings. Absent, empty and whitespace-only names
are legal and not name-addressable. Nonblank names remain exact, case-sensitive
and unique per scene, following the existing joint validator rather than
weakening its established identity rule. Duplicate nonblank names reject the
whole authoring transaction. Names are not trimmed or case-folded on storage.

setJointMotorSpeed gains optional jointName through
jointMotorSpeedAction(speed,{jointName,jointKind,on}). A supplied selector must
be a nonblank string and matches the exact name of one live joint attached to
either endpoint of the exact firing actor. The selected kind must still match:
HINGE defaults to angular units and SLIDER uses linear units, so a name never
reinterprets units. A detached, missing, retired or wrong-kind name writes
nothing and follows the existing deliberate warning once per firing. Absent
jointName retains the prior all-matching-kind path, order, defaults and writes
bit-identically. Motor fields remain on the joint and are written in place.
The shared cap, live object-identity binding, retirement and destroy guards
are unchanged. Rules still affect the next movement pass. setServoTargetAction
addresses the firing node's own servo, not a joint, and is untouched.

The existing Joint name field is retained. Session-only list-index selection
keeps several unnamed records separately editable. The Rules motor selector
lists nonblank project joint names, retains stale references visibly and offers
all attached of the selected kind when absent. Panels and code use the same
builder and validator. Renaming a joint does not silently rewrite rules;
a stale selector remains visible and warns when fired.

Recipes carry names as detached plain data. Named births mirror the existing
spawn precedent exactly: newborn root id, colon, recipe index, colon, original
name; append colons until unique against live and pending records. This namespace
is applied even without an original-name collision. Unnamed recipes remain
unnamed. Internal motor leaves in captured rules and action sequences remap
their selected joint names through the same birth map. Nested spawn templates
keep their own later namespace. Shared preset records remain shared project
data, not per-birth copies. No new solver, dependency or migration is added.


## Computed center of mass ruling

December 10, 2026. physics.centerOfMass is an optional boolean. It selects the
computed mass pivot only with physics.angularResponse true. The house opt-in
pattern wins over automatic enablement: existing per-part masses already affect
contact correction and origin inertia, so silently changing their pivot would
change shipped projects. Missing or false retains the legacy numerical path;
absent fields remain absent. This adds no dependency or project migration.

The distribution is exactly the existing inertia distribution, not a new area
model. The visible base contributes whole-node mass at local (0,0), including
when parts replace only its collider. Each rectangular collision part contributes
its positive finite explicit mass, or body mass when absent, at its local center
(x,y). Sensors contribute too. C = sum(mi*pi)/sum(mi), in node local space.
No shape-area weighting is introduced. Equal/default masses therefore average
these contribution reference points, not the area of their union. A body with
no supported base primitive and no parts has zero total and falls back to the
origin. Authored zero masses still reject under the existing positive-mass law.
Nonfinite distribution arithmetic also fails safe to the origin.

COM inertia shifts each contribution directly: Ii = Ii,central + mi*|L(pi-C)|^2,
where L is the full composed world linear transform. Sum those contributions,
including the base. Box central moment is mi*(|L(w,0)|^2+|L(0,h)|^2)/12; circle
central moment is mi*r^2*(|L(1,0)|^2+|L(0,1)|^2)/4. This is parallel axis per
contribution, avoiding subtraction of large totals. No part area or density
weighting is hidden in it. Whole-node mass still owns linear translation and
joint inverse mass; summed distribution mass is not a replacement linear mass.

Spin remains local radians per second. Integration keeps the composed COM
fixed during a free angular step by moving the node origin around it. The
origin is a transform reference, not a stationary physical point. With no
forces or Drift, COM and spin stay constant; the origin orbit is not phantom
linear drift. Parent-before-child composition carries C exactly like any local
point, including reflected or scaled parents. Linear behaviors and authored
transform glides keep their existing channels and order. Rotation glides remain
origin-authored, not silently reinterpreted as physical spin.

Impact, traction and hinge anchor arms use world point minus active world pivot.
Opted-in traction measures COM translation before adding omega cross r, avoiding
a second count of the origin orbit. Impact correction and velocity torque keep
the existing twenty-radians-per-second summed contact kick clamp. Traction keeps
its separate coupled slip/friction budget and no-overshoot rule, not that clamp.
Gravity translates COM and is torque-free as a consequence of applying uniform
acceleration at the angular pivot, not an off-center force canceled by a special
spin rule. The position servo keeps its world node-origin target contract and
steers Drift only: it translates COM without writing spin or generating torque.
A spinning offset origin need not sit still on that mark. No local target mode.

A hinge pin remains a composed point in world space. If either endpoint opts
into COM, the eight fixed 80-percent visits couple anchor linear and angular
mobility in a two-by-two effective-mass solve. Positional corrections rotate
about C; velocity reactions use cross(pin-C,J), with the accumulated endpoint
spin kick bounded to twenty radians per second per step. Without this coupled
reaction, translation-only pin-speed cancellation would retain offset-origin
feedback. Legacy hinges retain their original projection exactly when neither
endpoint opts in. Limits and motors keep their authored zero, units, relative
speed and acceleration-cap semantics, now sharing active-pivot inertia. Stops
still outrank outward drive; collision remains final after joint projection.
Distance and slider joint forces remain translation-only and torque-free.

The old origin-near-pin recommendation is no longer a prerequisite for opted-in
mass balance. Regression doors put the origin away from an edge pin and use
unequal part masses; gravity initially swings toward the real COM instead of
the remote origin, and motor kick plus zero-speed braking settles. The legacy
comparison can also have a very small pin residual and settle under braking;
this is not a claim that all old doors visibly jittered. Free pendulums are not
promised exact rest, physical drag or sleep. Finite projection, conflicting
contacts, large steps, ancestor coupling and affine shear remain boundaries;
this is not a general momentum-conserving rigid-body solver or rotational sweep.

The Physics inspector exposes Center of mass beside angular controls. Physics
and part-mass panels display computed local X,Y and distribution mass. A cyan
selected-body crosshair composes C through the editor camera and parent matrix.
It is display-only, like the servo target and hinge wedge, never an authored
coordinate or drag handle. Code uses the same attachBehavior boolean and
setCollisionParts masses, with centerOfMass(node) as the shared computed read.

COM coordinates and inertia are recomputed, never saved on a node. The shared
physics and part copiers carry the optional boolean and masses through capture,
project round trips and spawn; no COM recipe field or phantom runtime field is
introduced. Existing internal joint recipes keep their identity remapping.
Headless CI exercises analytic distribution/inertia, zero fallback, legacy
absence, spin conservation, impact clamp, traction arms, hinges, limits, motors,
gravity, servo, parent carry, glides, collision authority, capture, spawn,
fixed/varying steps, replay and actual mounted controls and marker drawing.

Open ground: a separate MOTOR kind, limit bounce, rotational sweep, per-part
mass in joint translation, rest and sleep, rolling resistance, servo speed and
strength actions, and local-space servo targets. Earlier entries above remain
historical; this ruling extends their origin-pivot statements only when opted in.


## Parent-frame position servo targets

December 10, 2026. physics.positionServo accepts optional targetSpace, exactly
'world' or 'local'. Absence means world with the original arithmetic and saved
field absence unchanged. A world target is fixed; a local target is expressed
in the node parent's frame, not the node frame or computed COM. Parentless local
equals world and does not warn. Invalid spaces reject through existing behavior,
project and action validation boundaries.

Movement recomputes the local mark before steering on every pass from its
current composed parent matrix, using composeWorldTransform from transform.js,
the full affine path also used by COM. All ancestor translation, rotation, scale,
reflection and resulting shear participate. No steering math changes: speed and
strength still cap corrective world Drift, not parent carry. A caught local mark
rides its parent even faster than speed because it needs no correction. When
carry or other motion defeats required correction, the servo holds best-effort
within its caps; it never clamps the parent or teleports. There is no fast-parent
special case. Gravity, linear motion, spin, glides, joints and final collision
keep their existing order and authority. Torque-free node-origin targeting,
yield-brake-return, instant disable release and the singular-parent once-per-live
body warning remain unchanged. COM-relative targeting is not included.

setServoTargetAction(target,{on,targetSpace}) addresses only the acting node.
Omitted space preserves the existing field, including absence; explicit space
writes in place without replacing speed, strength or existing key order. First
use retains the existing defaults. Rules take effect next movement pass. Physics
and Rules selectors use the same validation as code. Changing space reinterprets
coordinates without converting them; labels and hints identify their frame.
The selected target cyan crosshair is display-only and recomposes the parent
frame each editor-overlay draw using the downward scene tree, not parent IDs.
As before, this authoring overlay is hidden during Play.

Capture, snapshots, project serialization and spawn carry targetSpace as detached
plain data. It is a coordinate frame choice, not a node reference, so ID remapping
does not touch it. Newborn roots use their actual birth parent and nested children
use their own newborn parent. No migration or dependency is introduced.

Open ground: a separate MOTOR kind, limit bounce, rotational sweep, per-part mass
in joint translation, rest and sleep, rolling resistance, servo speed and strength
actions, and COM-relative servo targeting. Earlier entries remain historical.


## Rolling resistance ruling

December 10, 2026. physics.rollingResistance is optional: absent or false keeps
exactly the old numerical path, including with traction enabled. A positive
finite number is rolling deceleration in world units per second squared.
Zero, negatives, nonfinite and nonnumeric coefficients reject through the shared
physics copier, editor attachBehavior and project validator. Enabling in Physics
starts at 12: a 60 units/second roll gently coasts for five seconds. Code authors
supply the number explicitly. Larger coefficients stop faster. This is opt-in
because draining previously perpetual rolling would change existing projects.

Only an active traction contact can resist rolling: angular response plus a
traction endpoint, admitted solid response and positive endpoint friction are
required. Sensors and bypassed one-way faces remain exempt. Admitted one-way
top faces keep ordinary traction, as the existing code actually does. Free
flight and zero-friction contacts do not brake. The larger enabled endpoint
resistance coefficient is rho, following the pair friction precedent.

For unit tangent t, active-pivot arms r and c = cross(r,t), define relative
linear mode u = dot(vA-vB,t) and angular mode z = omegaA*cA-omegaB*cB. Slip is
u+z. Match(u,z) is sign(u)*min(abs(u),abs(z)) when u*z < 0, otherwise zero.
Record that match before the existing traction response. Traction still removes
its full clipped 1-exp(-mu*dt) fraction of slip first, with the larger friction
mu and its unchanged inverse-mass/inertia effective mass. A pure slider starts
with no match and receives no extra rolling brake that contact, even if traction
creates spin. Matching developed on later contacts can then coast down.

Recompute the match after traction. Only same-sign before/after matches brake.
The signed decrement d is sign(after)*min(abs(before),abs(after),rho*dt).
Let L = sum(1/m) and H = sum(c*c/I) over the same movable angular endpoints
as traction. If either is zero or unrepresentable, skip rolling resistance.
P = -d/L, Q = d/H. Endpoint A receives dv = t*P/mA and domega = cA*Q/IA;
B receives the opposite signed impulses through its own inverse mass/inertia.
Reflection converts world spin back to local. All writes prepare atomically.

This deliberately uses a rolling couple with the opposite angular sign to the
linear contact impulse. One ordinary traction impulse would create slip while
braking a no-slip wheel. Here du = -d and dz = d, so contact-point tangential
velocity difference never increases: its slip stays unchanged by this brake.
Normal velocity is untouched. Each relative kinetic mode loses energy because
d never exceeds its current magnitude. Equal/opposite linear impulses conserve
linear momentum for two dynamic endpoints. Angular motion is dissipated, not
conserved; a static or kinematic partner absorbs reaction. Ancestor motion,
glides, scripted motion and motors remain external drives, not free energy
created by resistance. This is the existing contact model, not a general
momentum-conserving rigid-body solver.

The min clamp prevents overshoot, reversal and oscillation at rest. No motion
is introduced from rest. Gravity still applies uniformly and torque-free at
the active pivot; uphill rolling loses speed to gravity and resistance. The
resistance never reverses it, but continuing gravity can subsequently accelerate
it downhill. There is no uphill latch, rest state or sleep. Contact geometry,
finite precision and the existing translation sweep limitations still apply.

Movement, collision, rules, render ordering is unchanged. Motors and joint
forces precede gravity. Linear behaviors, spin and glides retain their order;
the position servo still steers Drift just before linear behavior integration.
Collision remains final after joint projection. Active COM arms/inertia, parent
carry, servo semantics, hinge/slider limits and stops, and the existing impact
spin clamp are untouched. Driven wheels overcome resistance within their drive
capacity; the free-wheel contract coasts down instead of rolling forever.

Physics exposes the toggle and coefficient beside traction with the dependency
hint and the same attachBehavior API as code. No new rules action is added.
Capture, snapshots, projects and independent newborns carry only the optional
plain coefficient through the existing detached copy discipline. No recipe
identity, computed rolling field, dependency or migration is introduced.

Headless CI executes analytic braking, finite rest clamp, fixed/varying-step
coasts, off/absent compatibility, full traction-first budgets, pure sliding,
contact-slip and energy bounds, inverse mass/inertia sharing, COM arms, driven
wheels, gravity, bypasses, validation, capture/spawn and replay contracts.

Open ground: a separate MOTOR kind, limit bounce, rotational sweep, per-part
mass in joint translation, rest and sleep, servo speed and strength actions,
and COM-relative servo targeting. Earlier entries remain historical.


### Numerical rolling settling clarification

December 10, 2026. Live acceptance with a tapped linear push exposed a tiny
exponential slip tail after the rolling component was exhausted. The rolling
clamp above is extended only in a numerical speed band, not by a sleep state.
After full traction, the same pre-existing matched-rolling gate must still pass.
When abs(u) and abs(z) are both at most 1e-8 world units per second and rho*dt
covers both, finish du=-u and dz=-z: P=-u/L and Q=-z/H. Residual contact slip
then decreases to zero rather than remaining unchanged in this narrow band.
Both relative kinetic modes still lose energy, and a pure slider with no prior
matching spin still receives exactly its old traction response.

Against a stationary reaction sink with zero spin, an isolated owned roll can
finish at actual zero Drift and spin when its candidate world Drift magnitude
and abs(spin*c) are both within that band. Actual velocity deltas update the
contact bookkeeping, not a displacement-roundoff approximation. This may clear
a numerical normal residual too, never appreciable normal motion, parent carry
or surface drive. No position is snapped and no persistent rest flag is stored.
The next gravity kick, push or motor can move the body normally. Exact-rest
headless contracts include fixed and varying steps plus continued hold; the
earlier unchanged-slip statement applies outside this documented settling band.


## December 10, 2026: incline impact boundary

Rolling resistance is dissipative relative to the identical traction-only
contact. This does not promise monotone speed for the entire collision solver
on an incline. Existing time-zero sweeps can discard residual tangential travel
and feed that correction into impact torque. A tilted wheel under normal
gravity can therefore receive an existing impact spin kick even while the
added rolling brake removes energy. Gravity remains unchanged and torque-free;
impact response and its spin clamp remain unchanged. Fixed and varying-step
uphill contact contracts compare resistance with the identical traction-only
response, including unchanged gravity and residual slip. They do not establish
a monotone multi-step normal-gravity incline trajectory. That retained impact
limitation is separate open ground, not a rolling-resistance energy source.


## Rest and sleep ruling

December 10, 2026. Sleep is optional per-body physics.sleep, following the
Physics behavior boundary rather than a project switch. Absent or false is the
prior numerical path. True selects defaults; an object accepts enabled,
linearThreshold, angularThreshold and seconds. Thresholds and the window must
be finite positive numbers. Defaults are 0.01 world units per second, 0.001
radians per second and 0.5 simulation seconds. Small positive thresholds admit
collision roundoff; the sustained window avoids sleeping at a transient stop.
Both fixed and varying steps accumulate supplied positive dt, never wall time
or a frame counter. The same inputs and steps determine the same rest schedule.

Earned rest, asleep status, contact history and work counters are weakly held
runtime state, never authored node fields. Capture and recipes gain no fields.
They carry the ordinary optional Physics policy through the existing copier.
Newborn and loaded nodes start awake and must earn rest independently. A fresh
play session also resets reused nodes. Pause and continuation keep runtime rest;
saved projects deliberately do not resume earned sleep time.

Rest is measured after final collision response, before rules: remaining Drift,
spin and relative local pose travel must be below the thresholds continuously.
Parent linear transforms convert relative speed to world units. Gravity alone
does not disqualify rest: collision can remove its temporary kick and return a
supported body to exactly the same position. Airborne acceleration or motion
that exceeds the thresholds resets the window. Sleeping does not zero velocity
or snap the pose. It holds the local pose exactly until a wake, then retains
whatever Drift, spin or action the waking event supplied.

Active servo steering, transform glides and pushing nonvelocity behaviors
prevent sleep. An enabled servo conservatively remains active even at its mark
until released; it never alternates steering with sleep. Drift and Bounce are
velocities, not persistent force records: a nonzero speed above the threshold
prevents rest, while collision-stopped velocity can settle. Push wakes even if
its impulse is small or zero. Motor-enabled joints wake before force shares are
computed. An awake dynamic joint endpoint prevents its partner sleeping; static
world anchors are not awake bodies. This is pair propagation, not island sleep
or island merging. Two mutually awake dynamic joint endpoints therefore cannot
earn independent sleep while they remain attached.

Sleep skips its own gravity kick, servo, linear behaviors, spin and glides.
Joint forces and projections give the sleeping side no inverse-mass or inertia
share unless a connected wake has already occurred. Tree traversal still visits
children: a sleeping child is carried by its moving parent without sleeping the
parent; a sleeping parent holds its local pose while awake children integrate
normally. Reparenting wakes the child, with the existing tree coordinate rules.

A sleeper remains collision geometry, including overlap and impact detection.
A fresh moving contact wakes before correction, normal response, traction and
rolling resistance. A new overlapping dynamic newborn also wakes it. Existing
contacts propagate deliberate resumed velocity and active drives, not the
cancelled gravity kick of quiet support. Moved, edited or removed persistent
supports invalidate rest. Wakes preserve the legacy collision contract: normal
response does not invent momentum transfer, and exact first touch has no
penetration to share. The retained time-zero ground sweep can still discard
residual tangential travel. Sleep does not silently rewrite that limitation.

Rules keep their complete traversal and event semantics, including a sleeper's
own overlap color changes, timers and impact events. Immediate wake-on-write
commands are Push, Stop, Reverse, accepted move/rotate/scale actions, deliberate
drop-through, servo retarget and parenting attachment. Joint motor actions take
effect in the next movement pass and wake before motor torque or force. Direct
code edits to local transform, behavior data (including velocity, spin, Physics
and servo settings), or collision parts are detected at the next movement pass.
For an immediate diagnostic/code wake use wakeBody(node, reason). No wake path
clears motion, adds residual impulse or teleports. A later quiet window earns
sleep again. Play panel editing is disabled, as with the existing controls.

Both authoring doors share copySleep through copyBehavior. Physics exposes
Sleep enabled, linear and angular thresholds and the rest window, using the
same attachBehavior data as code. The play canvas has a fixed-pixel cyan Rest
readout listing sleeping names, in the diagnostic color used by COM and joints.
It is display-only, has no hit target and never authors a flag. It is a readout,
not a draggable body gizmo. readSleepState(node) returns detached enabled,
asleep, restSeconds and reason fields. readSleepWork(world) returns integrated
and skipped movement visits for the last pass. The editor's gkilnRest.inspect()
reads the actual preview into detached names, IDs, positions, Drift, spin,
rest state and counters, without exposing mutable live nodes.

The cost claim is precise: sleeping removes body integration, not all frame
work. Ordered traversal, small change stamps, pursuit indexing, collision
geometry and pair testing, joints and rules still have costs. Work counters
count movement visits, not an invented total CPU saving. Island-wide sleep,
sleep-aware broad phase and a separate work budget remain future improvements.

Open ground: separate MOTOR kind, limit bounce, rotational sweep, per-part mass
in joint translation, servo speed and strength actions, COM-relative servo
targeting, island-wide sleep grouping and the retained incline impact boundary.
Zero dependencies are added. Earlier entries remain historical.


## Rule-addressable servo speed and strength

December 10, 2026. Two small leaves extend the setServo family:
setServoSpeedAction(value) builds {kind:'setServoSpeed',value?};
setServoStrengthAction(value) builds {kind:'setServoStrength',value?}.
An omitted value, including the Rules panel Leave unchanged choice, writes
nothing. An explicit value must be a positive finite number, the same class as
the Physics panel. Zero, negatives, nonnumbers and nonfinite values reject before
mutation at builder, editor and project boundaries. Each leaf addresses only the
exact firing actor, including through sequences and presets. An explicit write
without an existing position servo warns once per firing and invents no target.
A disabled servo can be tuned and uses the accepted caps when later enabled.

The real field names remain speed and strength. Speed caps corrective world
Drift in units per second, not parent carry. Strength caps velocity change in
units per second squared, not mass-scaled stiffness. For distance d, strength a
and step dt, k=a*dt, E=2*a*d and desired approach speed is
min(speed,E/(sqrt(E+k*k)+k)), or zero at the mark. Drift moves toward the desired
velocity vector by at most a*dt. A stronger opposing load can therefore defeat
a weak servo. No steering arithmetic or frame ordering changes in this leg.

Writes preserve servo identity, target, targetSpace, enabled state, Drift and
property order. They never re-steer in the rules pass: movement, collision,
rules, render remains the order and tuning applies next movement pass. Later
rules in the same pass observe earlier writes. Parent-local target resolution,
parent carry, glide ownership, torque-free steering and collision final authority
are unchanged. Tuning alone never wakes, immediately or on the next pass. Only
the two tuning caps are excluded from the sleep motion signature; active servos
still prevent sleep and retarget still wakes as before.

Persistence exactly matches setServoTargetAction: writes mutate the live servo
record. Play runs a detached scene, so Stop discards preview tuning and keeps
authored values. Explicit serialization of a live changed scene retains its
tuning and resumption uses it. Saved rules retain their detached plain leaves.
There are no new authored physics fields, recipe fields, schema changes or
dependencies. Unused actions and absent servos preserve old project behavior.
The Rules picker adds Set servo speed and Set servo strength, each with its own
Leave unchanged or Set value selector, numeric field, units help and code sample.
Panel and code share the builders, admission and runtime handlers.

Open ground: a separate MOTOR kind, limit bounce, rotational sweep, per-part
mass in joint translation, COM-relative servo targeting and island-wide sleep
grouping. Earlier entries remain historical.


## COM-relative servo target anchor

December 10, 2026. Optional physics.positionServo.targetAnchor is 'origin' or
'com'. Absence means origin and preserves the original numerical path and
serialized absence. Anchor chooses the aimed body point; targetSpace chooses
the target coordinate frame. Origin/world, origin/local, com/world and com/local
are all legal and independent. No schema migration or dependency is added.

Each movement pass resolves the target as before, then measures target minus
the current world aim point. COM uses angularPivot with composeWorldTransform
through the full affine ancestry, including rotation, scale, reflection and
shear. The active COM requires centerOfMass and angularResponse. Without active
COM the com anchor resolves to the origin exactly, without warning or error.

Only the error signal changes. Its distance d feeds the existing equation:
k=a*dt, E=2*a*d, desired approach=min(speed,E/(sqrt(E+k*k)+k)), zero at the mark.
Drift moves toward that desired world vector by at most a*dt. Translation moves
every body point equally, so both anchors share the unchanged linear channel.
There is no torque, angular impulse or spin write. Corrective speed never caps
parent carry. Linear behaviors, spin, glides and collision retain their order;
collision keeps final authority. A spinning off-origin COM can hold its mark
while its origin orbits. On-its-mark means the selected aim point, not the origin.

Active servo still prevents sleep; retarget still wakes. Changing only anchor
is tuning and never wakes, including the next movement pass. Anchor joins speed
and strength outside the sleep motion signature. setServoTargetAction accepts
optional targetAnchor with Leave unchanged, like targetSpace. Omitted anchor
preserves the existing field including absence; first use defaults to origin.
An anchor-only action with the same coordinates, enabled state and space does
not wake; an actual retarget does. Speed and strength actions are unchanged.

Writes preserve the live servo record and existing property order. Play mutates
only its detached preview; Stop keeps authored values. Explicit serialization
of a live changed scene retains the anchor. Capture, snapshots, recipes and
births carry the optional anchor and action option as detached plain data.
There are no recipe fields or ID remaps. Old projects keep their old behavior.

Physics places Origin / Center of mass beside World / Local. Rules provides the
same anchor plus Leave unchanged through the shared builder. The target cyan
crosshair remains the destination in the selected space, independent of which
body point is aimed. No marker geometry changes: the existing COM crosshair
already shows the current mass center; panel help now explains both marks.
The authoring overlay remains hidden during Play.

Headless CI exercises spinning hold and origin contrast, both step schedules,
all four combinations, affine ancestry, COM-off exact parity, moving-parent
carry, torque-free spin, analytic caps, sleep, mid-chase switching, rules Leave,
persistence, validation, detached recipes, replay, resumption and legacy parity.
Mounted Physics and Rules tests execute real selector handlers.

Open ground: a separate MOTOR kind, limit bounce, rotational sweep, per-part
mass in joint translation and island-wide sleep grouping. Earlier entries remain
historical.


## Joint limit rebound

December 11, 2026. HINGE and SLIDER accept optional limitBounce, a finite
fraction from 0 through 1. Absence and zero retain the original dead-stop
arithmetic and serialized absence is preserved. Negative, nonnumeric,
nonfinite and above-one values reject atomically through copyJoints/setJoints.
Distance joints and one-way contact policy are unchanged. No schema migration
or dependency is introduced.

Before this addition, hinge limits clamped relative angle and removed only
outward relative spin using inverse-inertia shares. Slider stops clamped signed
axial travel and removed only outward axial Drift using inverse-mass shares.
Rigid rail projection also corrects transverse error. Joint forces and motor
gates run before gravity and ordinary movement; eight projection visits follow
servo steering, behaviors, spin and glides. Collision retains final authority.

Positive limitBounce extends only projection response: clamp position to the
same bound now and reflect the approaching constrained velocity in this same
movement pass. For restitution e and incoming relative velocity v, the free
constrained mode leaves with -e*v. Thus |vAfter|<=|vBefore| and
EAfter=e*e*EBefore<=EBefore. This stop response never adds energy to that mode;
other forces, anchor coupling and collision retain their own work and response.
Approach magnitude at or below 1e-8 radians/s for hinges or world units/s for
sliders stops dead. Equal bounds lock the coordinate, with no direction free
for rebound. Inward velocity at a single stop is never reflected.

Without added work, successive impacts satisfy |v_n|=e^n*|v_0|. For 0<e<1
this decay reaches the numerical rest band; e=1 conserves approach speed and
has no geometric settling promise. A motor still pushes, rebounds on arrival,
and drives back toward its stop. Existing pre-integration motor gates still
cancel outward drive already at a bound and can hold there after the cycle.
Per the owner's clarification, restitution alone is not claimed to guarantee
settling under continuous motor work. No extra anti-chatter dissipation is added.

This is joint-side limit response, not a collision restitution feature. COM,
active-pivot impact arms and existing anchor torque response are unchanged.
The collision impact clamp is untouched; existing hinge anchor-impulse clamps
also remain unchanged. Limit restitution is not a new twenty-radians/s kick.
Sleep rules are unchanged: appreciable rebound is motion; quiet world-anchored
bodies can earn rest after settling. Existing awake-joint propagation wakes a
sleeping partner. Motors and awake dynamic partners conservatively prevent
sleep as before; island-wide sleep grouping remains open ground.

The Joints panel exposes Limit bounce fraction (blank dead stop) on hinges and
sliders with units, range, threshold, lock and motor help. Blank deletes the
field. Code addJoint(world,{kind:'HINGE',a,b,limitBounce:0.35}) or the SLIDER
counterpart and setJoints use the same validation. Hinge angle authoring stays
in degrees through addJoint and the panel; stored angles remain radians.
No new rule action is needed. Recipes capture and spawn limitBounce as detached
plain data, remapping endpoint identities only. Save/load, replay and resumption
use that same optional field. Old projects retain their prior numerical path.

Open ground: a separate MOTOR kind, rotational sweep, per-part mass in joint
translation and island-wide sleep grouping. Earlier rulings remain historical.


## Rotational sweep ruling

December 11, 2026. Optional per-body physics.rotationalSweep is a boolean.
Absent and false retain the previous numerical collision path and absent data.
Nonbooleans reject at the shared copyBehavior boundary, including editor and
project validation. No project schema migration, rule action or dependency.
The Physics panel Rotational sweep checkbox writes the same code field.
Captured recipes carry the plain boolean without identity remapping.

Frame order remains movement, collision, rules, render. Movement snapshots
composed collider geometry before joint forces, servo steering, spin and glides.
Before this addition collision already swept translation using start-pose
orientation, then recovered discrete endpoint overlaps. It did not cover the
rotational arc. The earlier description of an entirely endpoint-only solver
is not accurate for this code. This addition does NOT sweep translation:
existing linear coverage is unchanged. Combined translation/rotation coverage
and cap-limited missed features remain open, not an analytic continuous solver.

Weak single-pass local angle snapshots include the ancestor path and unwrapped
turns. Intermediate transforms use composeWorldTransform through that same
path, preserving nonuniform scale, reflection and shear. Each sampled body
keeps its endpoint active world pivot: origin normally, computed COM only with
angularResponse and centerOfMass. No translational interpolation is added.
Collision may truncate contributing ancestor rotation as well as local spin.

The interval is at most two degrees before refinement by atan2(smallest positive
composed collider half-axis, farthest pivot extent). Absolute local angle travel
summed over ancestors determines a reproducible count, capped at 64 intervals.
The pair takes the larger enabled endpoint count. Zero travel has zero samples.
At the first hitting interval sixteen deterministic bisections refine contact.
The cap bounds coarse samples, not a promise against arbitrarily thin walls or
extreme multi-turn aliasing. Both stationary and enabled sleeping bodies have
no own arc; ordinary parent changes still use existing sleep wake policy.

Admitted obstacle/body pairs share the same pose tests. The earliest sampled
solid contact truncates the arc, discards residual angular travel and supplies
contact-pose geometry, arms and inertia to collision response. Normal angular
approach supplies a restitution impulse through the existing 20 rad/s maximum
spin-change clamp. Existing Drift bounce/stop, friction and traction retain
their paths. Collision has final authority after joint projection; no joint
limits, motor law or one-way face admission is rewritten.

A swept catch is a contact and uses touchSleep before response. Ordinary
overlap and collision edge events use the existing whole-pair deduplication.
Sensor and one-way observation sample the realized arc after solid truncation,
without clamping sensor crossings. A sensor beyond a blocking wall is not
reported. The existing endpoint touching history remains endpoint geometry.

Authored spin, rotation glides and hinge motor rotation share this mechanism.
The positionServo is torque-free and does not itself rotate a body; its
translation can coexist with swept spin. No new angular servo is implied.
Pause keeps the scene; snapshot/codec reload earns runtime state anew. The
next movement capture reconstructs the same deterministic collision input.

Open ground: separate MOTOR kind, per-part mass in joint translation,
island-wide sleep grouping and linear sweep generalization for combined
translation and rotation. Earlier entries remain historical.


## Professional editor shell teardown ruling

December 11, 2026. The owner approved a full teardown of the editor shell toward
free docks, not a reskin of the old four-panel layout. Ease of use and real
drag-first authoring remain the test. The visual ruling is very professional:
Unity's quiet dark restraint is the base, Godot informs the separate scene tree
and project filesystem story, and Unreal informs tabbed density only where it
earns its space. The gKILN wordmark stays in the house chrome. No borrowed engine
code, external UI framework or dependency is introduced.

The shell is menu bar, real-action toolbar, scene tree at left, viewport at
center, collapsible inspector at right, Assets/Rules/Console tabs in the bottom
dock, and a selection/coordinates/play-state status bar at the bottom edge.
Rules is the logic home. Existing when-then lists, recursive conditions,
ordered actions, project variables, sequence presets and live queues move
there. Node graphs have no working editor in the preceding implementation;
space for that future door is not a nonfunctional graph tab.

This pass ships edge-resizable docks with pointer and keyboard separators,
not free-floating drag-and-redock panels. Tree folds, inline rename, drag
reparenting and editor visibility are shell affordances. Reparenting calls the
same world-preserving state.reparentSelection path as viewport Alt-drag, inside
the existing workspace transaction. Tree and viewport selection use the same
node references. Visibility and dock geometry are ephemeral editor preferences:
no hidden flags or layout fields enter the scene, exported project or Play.
A read-only scene projection hides editor rows' geometry without engine edits.

The theme is deep graphite surfaces and restrained kiln-fire amber for active
work. Theme tokens are centralized in editor/editor.css: base, panel, header,
raised, line, ink, muted, accent, hover, selected; space-1 through space-4;
font-ui, font-mono, radius; and the three dock dimensions. Existing gap and pad
names are aliases. Chrome/content contrast, focus, hover, active and selected
states use these shared tokens. There are no decorative gradients.

The mapping law is nothing lost. Every preceding control, field, drag path,
shortcut, contextual explanation and authored diagnostic keeps a named home.
The complete old-to-new capability map is appended to README under the same
date. Existing panel builders and state methods remain the source of behavior;
the shell wraps or relocates their actual controls instead of recreating a
second authoring implementation. Menus dispatch only to working operations.
Console collects existing editor reports and clip errors in a bounded session
list; it adds no engine logging machinery.

Engine files and the workspace/project codec are untouched. The browser
workspace format, all-or-nothing import/export, autosave transaction boundary,
disposable in-place and detached Play, Pause and Stop safety remain intact.
Preview surface listeners are rebound when Open, New or history replaces the
mounted canvas. Painting locks follow controls into their separated docks.
No new engine export or event hook is needed.

Free-floating docking is deferred. Undo/redo, group editing and sequence
presets already existed at the approved starting commit and are preserved,
not expanded by this work. The requested next powers, including expanded
undo/redo, multi-select batch workflows and templates, are not implemented
here. Historical entries remain historical; this ruling supersedes their
fixed four-panel arrangement without rewriting them.


## Island-wide sleep grouping ruling

December 11, 2026. This ruling supersedes the historical pair-only sleep
boundary above. Enabled live joints between dynamic Physics bodies and resting
solid dynamic contacts connect sleep islands transitively. Static bodies and
world anchors are never members and never bridge unrelated bodies. A body on
static ground retains the solo sleep path. Grouping is automatic runtime
behavior; the Physics sleep controls and editor shell do not gain fields.

One island, one sleep. Every dynamic member must opt into physics.sleep, meet
its own unchanged linear and angular thresholds, and concurrently have held
those criteria for its own sustained window before the island sleeps. One
restless or non-enabled member keeps all members awake. The default thresholds
remain 0.01 world units per second and 0.001 radians per second, held for 0.5
simulation seconds. Positive supplied dt, not wall time, earns rest. A motor
vetoes the entire connected group even at zero commanded speed. Dynamic joint
partners are included transitively rather than independently vetoing one
another forever. An awake partner without sleep enabled still blocks the group.

Any existing wake on a member ripples instantly and losslessly through its
current island. Explicit writes, retargets, attachment, support invalidation and
admitted contact wakes share this path. No wake clears Drift, spin, glides or
pose. Existing direct-code write detection remains at the next movement pass;
immediate commands and wakeBody remain immediate. Mere overlap observation,
color changes and timers that did not wake a body before do not wake an island.
Sleeping geometry, overlap and impact reporting, rules, child traversal and the
sleeping-child parent-ride rule are unchanged. Sleep still removes a body's
integration, not its obstacle or event duties. Joint shares exclude a sleeper
unless the relevant wake has already occurred before response.

Membership is recomputed deterministically whenever grouping or waking needs
it, using current live joint identities and the latest collision support
snapshot. No island identifier is authored. Edges, indexes, earned windows and
asleep flags remain weakly rooted runtime state and are never serialized,
captured into recipes or exported. Loaded bodies start awake. Retired joint
identities cannot silently bind a later object that reused an identifier.

### Contact churn and sustained windows

A resting contact edge requires an admitted solid contact at the final pose in
two consecutive collision passes. The solid response gate, including part
sensors, collision admission and one-way policy, decides eligibility. An
impact event alone, a swept hit that has bounced away, or a sensor-only overlap
is not a resting edge. Intermittent bouncing that loses final contact does not
retain an edge across the gap. It can qualify later if final solid contact
persists across consecutive passes; even then every member must independently
satisfy its sustained rest criteria. No new collision detector is invented.
The contact graph cannot know about a contact the existing detector missed.

The window belongs to each body, not to an island generation. Adding or removing
an edge does not reset everyone's earned quiet time. A sleeper merged with an
unqualified member becomes awake without losing its earned personal window;
it cannot put the new member to sleep early. Explicit wake events still reset
all reached members, as required by the wake law. A split leaves independent
components. A wake itself does not sever joints; contact movement may later
split their contact graph. Components can re-form and re-sleep once every
current member qualifies. No permanent awake latch or topology cooldown exists.

Before movement, support history is the most recently completed collision
snapshot. Collision then refreshes final supports for the next grouping pass.
Thus a disappearing edge can conservatively propagate a wake during that
pass before its absence is known. This is lossless and cannot admit premature
sleep. New contacts wake through existing event gates before response shares.

### Cost and proof boundary

The existing movement traversal supplies the identity index and awake dynamic
seed set; grouping adds no second scene walk. Graph traversal starts only at
awake dynamic members or explicit wakes and visits their reachable dynamic
neighbors. Fully dormant unrelated components are not traversed. Joint edge
indexing reads the existing bounded joint list. Contact bookkeeping is linear
in contacts already reported by collision, including sleeping supports; it is
not zero work on sleeping scenes. Pair indexes avoid quadratic history joins,
and boundary write wakes share one graph traversal per component. An explicit
wake must visit its reached members to honor instant propagation. Decorative
scene size does not enlarge island traversal. Existing scene traversal, change
stamps, collision pair testing, joints and rules retain their separate costs;
there is no claim that total frame cost is awake-only or that broad phase sleeps.

Ordinary CI executes joint and contact rest/wake tests, restless and non-enabled
vetoes, motors, transitive chains, sensor-only overlap, bouncing separation,
window-preserving joins, topology splits/rejoins, nonwaking rules and timers,
static ground, deterministic replay and unchanged serialization. Earlier sleep
threshold, window, wake, exception and child-ride assertions remain intact.
Zero dependencies are added. Existing entries remain historical.

## First-class project camera ruling

December 11, 2026. The camera leg of the 2D completion arc belongs to the play
loop. One camera is project-level data, never a genre-specific node or behavior.
Future multiple cameras and camera nodes are separate work. Templates remain
above the engine. The professional shell layout and theme are unchanged.

The authored camera stores enabled, optional followTarget node identity,
smoothingX and smoothingY, offsetX and offsetY, zoom, optional bounds with
minX/maxX/minY/maxY, and shake defaults strength/duration/seed. Bounds may omit
individual edges. All coordinates are world units. Bounds constrain the camera
center, not the visible rectangle; viewport size is not part of project data.
Zoom is finite from 0.25 through 4. Catch-up times and shake strength/duration
are nonnegative. The seed is an unsigned integer. Reversed bounds reject.
The shared setCameraConfig API validates complete candidates atomically; every
visual field uses it. readCameraConfig returns detached normalized data.

Only authored configuration is serialized. Project storage advances to schema
13, with nonmutating migration from 12 and all earlier supported formats.
Legacy target identity, catch-up and starting zoom become the new config.
Export writes the new envelope honestly; no downgrade to an older reader is
claimed. Import and export preserve authored camera values in both directions.
Current center, player zoom, follow overrides, tween progress, shake time,
shake offsets and generator state are weakly rooted disposable runtime data.
A reopened project or fresh Play starts with authored settings, never mid-play.
The old helper API remains available for legacy code without a project config.

The actual in-place and detached play clocks now use a 1/60 second accumulator.
Their fixed pass order is movement, collision, rules and destroy sweep, camera,
then an observational render. Render frames may consume multiple fixed steps
or none. A zero-time initialization pass delivers world-start events; it is
not elapsed simulation time. Fractional time is retained. Pause discards paused
wall time and rebases the clock. Embedders may still omit the loop fixedStep
option for compatibility, but deterministic camera integration requires the
same fixed-step schedule as movement and rules. No new replay recorder ships.

Follow samples the target's fully composed world origin plus world-space offset.
Each axis uses amount = 1 - exp(-dt / catchUpSeconds); zero means hard lock.
Higher seconds are lazier. The exponential is applied once per fixed step,
not once per paint. This removes render-rate dependence, not input-sampling or
moving-target differences between different simulation schedules. World origin
composition respects independent X and Y scales, rotation and all parents.
A sleeping island changes no transform duty: sleeping children still ride
parents and the camera reads those composed transforms without waking them.
Missing or deleted targets hold the last center without throwing or retrying
an earlier failed action. Bounds clamp after follow smoothing and move-to.
Zoom scales around the actual camera center, never the unsmoothed target and
never physics. Initial center is the fixed viewport center in world coordinates.

The code executeCameraAction and visual rules palette share six leaf kinds:
cameraFollow, cameraStopFollowing, cameraZoomTo, cameraMoveTo, cameraShake and
cameraSetOffset. Follow takes a stable nodeId, not a name fanout. Successful
follow, move, zoom and shake commands activate the disposable camera; stop and
offset alone do not activate it. Stop-follow holds the current center. Move-to
releases follow. Move and zoom durations are optional nonnegative seconds;
zero applies immediately, and a newer tween replaces that channel. Easing is
linear, easeIn, easeOut or easeInOut. Rule commands take effect before the
camera pass of the same fixed step. Failed targets and failed conditions spend
their event under the existing rule law; no camera retry queue is introduced.

Shake defaults may be overridden per action. A deterministic unsigned LCG
advances twice per active positive fixed step, never through Math.random.
Amplitude decays linearly to zero over simulation seconds. Shake is a render
offset after center bounds, so it may show beyond an edge without moving the
bounded center, nodes or physics. A new shake replaces the old envelope and
continues the session seed sequence. Pause freezes it. Stop discards it.

View > Camera opens the existing inspector camera section. The node follow
checkbox remains a shortcut to the same project config. Camera actions expose
all their arguments in the existing rule editor. Code can set every field and
execute every action. Authoring pan/zoom remains separate, and Stop returns to
that exact authored view. In-place, new-tab and fullscreen use the same camera
implementation. No shell rearrangement, dependency or genre knowledge is added.

Ordinary CI executes per-axis follow, zero and lazy smoothing, offsets, each
bound, center zoom, timed easing and moves, deterministic decaying shake,
rule dispatch and spent failures, missing targets, inspector/code parity,
project roundtrip and migration, runtime-only state, fixed-step render schedule
independence and authored-view restoration. Historical entries stay intact.


## Text and screen UI primitives ruling

December 11, 2026. This is the text and UI leg of the ordered 2D completion arc, after camera and before animation. Historical entries remain intact.

### Any game, not a genre system

The engine provides world text plus three viewport primitives: labels, panels and buttons. It does not provide a dialog system, inventory UI or tutorial overlay. Creators compose those from primitives. Templates may later ship on top of the engine, never inside it. UI images, sliders, text input fields and scrolling are future ground, not hidden capabilities of this leg.

### World text is data and a node

A world text node has stable identity, a normal transform, ordinary scene-tree parenting and kind text. Its text shape contains content in template, browser font family, font size, normal or bold weight, color, alignment, optional wrap width and an optional screen-size lock, off by default. Legacy text templates remain readable. Parenting and the camera move its world origin normally. Screen-size lock cancels camera zoom for glyph size only, not parent or node scale. It is not a second camera and does not freeze the origin on screen.

Text is render-only. Creation has no body, collision geometry or image asset. The shared setter removes incompatible body data; editor body and collision-part attachment reject text. Collision geometry and body steering explicitly skip text. Font size, measured width, line breaks and empty content never enter physics. A creator may still move its transform through the ordinary scene/code doors.

### Screen UI is a separate authored layer

Project ui is an ordered array, not a scene-tree branch. Each element has a stable id, kind, name, one of nine viewport anchors, XY offset, positive width and height, and authored visibility. Anchor positions are the corners, edge midpoints and center. The element's corresponding corner, edge midpoint or center aligns with the viewport anchor, then receives its offset. All are canvas pixels, independent of camera pan and zoom. Labels and buttons share text fields. Panels and buttons have fill and optional border color/thickness. A button's entire authored rectangle is its hit region.

UI renders last, above every world node. It never participates in physics. The UI bottom dock lists, creates, selects and deletes these elements; selection uses the existing inspector. World text uses the normal text palette/Add path and scene tree. UI dragging is active in the UI dock and edits anchored offsets through the same setter and gesture transaction as code. No new shell layout, CSS theme or detached-window docking system is introduced.

### Rules, input and disposable runtime

setText accepts a literal string or an existing string variable and addresses a world text node or UI text element by identity. setTextColor shares that identity discipline. showUI and hideUI override UI visibility in weakly held runtime state, never its authored visible field. The uiClick trigger reads real button clicks from the same input snapshot consumed after the rules pass as key taps. Matching sibling rules see the same event. Missing targets, missing variables and failed conditions spend their firing, with no retry queue. Button clicks enqueue nothing while stopped or paused. Rules change content deterministically inside their fixed pass; text measurement remains outside it.

String types stay honest: Change variable remains numeric only. A string tally increments by Append variable, such as I to II. A conventional numeric score uses a number variable and a string template such as Score: {score}; neither text nor this leg silently coerces the variable's type. Text actions copy raw string content; existing interpolation resolves tokens only at draw time.

Every visible setting has a shared code API: copyText/setWorldText, copyUIElement/putUI/removeUI, the editor state wrappers, copyTextAction/executeTextAction and showUI. Project storage advances from schema 13 to 14. Nonmutating migration adds an empty ui layer while preserving authored camera and existing node data. Text node kinds and authored UI roundtrip through import/export. No downgrade to an older reader is promised. Runtime visibility never serializes. In-place, detached and fullscreen play use the same renderer and input functions. Play owns a detached world; Stop discards it and returns to the original authored state and authoring view.

### Browser font boundary

Text uses native Canvas fillText and a font string built from weight, size and a curated browser-safe stack: sans, serif, monospace, Verdana, Tahoma or Trebuchet. No font files or font libraries are bundled or fetched. An installed family missing on a machine falls through its stack and finally to the browser generic family. Unknown stack identifiers are rejected atomically; absent fields normalize to documented defaults.

Wrapping manually breaks words using measureText, with explicit newlines preserved and oversized words split by Unicode code point. Zero wrap width means no automatic wrapping. Empty content draws no glyphs, but a button keeps its rectangle and an empty text node retains a small editor picking handle. Canvas measureText depends on the browser's loaded fonts, so pixel-exact wrapping can differ across machines. Those measurements are observational render/editor picking data only: they never feed simulation, collision, rule conditions or serialized state. This is the font boundary, not a claim of cross-machine pixel-identical typography.


## Authored animation primitives ruling

December 11, 2026. Animation is genre-neutral authored motion, never a built-in
walk-cycle wizard or cutscene system. Templates belong above the engine. This
ruling advances project storage from schema 14 to 15 with nonmutating migration:
old projects receive an empty clips catalog. Export/import roundtrips current
authored data; no downgrade to an older reader is promised.

Clips are project data, not nodes. Each has a unique name, loop boolean and
tracks. A track has a local property and strictly time-ordered keys, each with
nonnegative seconds, a value and named easing for the following segment.
Supported properties are x, y, rotation in radians, scaleX, scaleY, frame and
color. Source inspection found existing shape color rendering but no authored
opacity rendering. Color animation therefore supports six-digit RGB hex with
rounded channel interpolation; opacity is not shipped. Frame indices are
nonnegative integers and hold the floor of an interpolated value. No hidden
path adds a property the renderer cannot display.

Duration is derived as the maximum last key time. There is no authored gap
after that maximum. Shorter tracks hold their last value until the clip end;
before a track's first key it holds its first value. Empty tracks do nothing.
One key holds its value. All-empty and zero-duration clips are static. A loop
wraps to zero, including on an exact end boundary; matching first and last
values is the creator's choice. Unequal endpoints can jump. Duplicate key times
or duplicate property tracks reject atomically rather than choosing silently.

Playback binds a snapshot of a clip to a node instance at play time. Many nodes
can bind the same clip. One named clip per node: playing again replaces that
slot, resets its time and immediately writes its initial pose. Stop animation
is instant, stops the named slot and transient tween, and keeps the last pose.
Playback state is runtime-only in weak maps; it is never part of project data.
Play owns disposable nodes, and editor Stop returns the original authored world.

The player advances on fixed 1/60 simulation steps. Pass order is movement,
collision, rules and destroy sweep, animation, camera, observational render.
Zero-time world initialization earns no animation time. Keys authored between
steps are not snapped or rounded: interpolation is evaluated at each step
boundary. A step hold retains the earlier value until the later key is reached.
Fixed-step integer counters avoid cumulative drift at loop boundaries. Identical
input and step schedules are deterministic; wall time and render rate are not
animation inputs. Paused wall time earns nothing.

A tween is a transient one-track clip from the current value to a target over
seconds, with the same sampling and easing semantics. There is one transient
tween slot per node, independent of the named clip slot. A new tween replaces
that slot. Within the animation pass the simple frame player writes first,
the named clip second, and the tween last. If both animate one property, the
tween wins while active. It retires after its final write; a still-bound named
clip can overwrite that property on the next step. Zero-duration tweens write
immediately. Failed rules actions consume their triggering event and never
queue a retry. Rules targets retain the ordinary node selection discipline.

Image nodes may author an optional equal-cell grid with columns, rows, initial
frame, fps, loop and playing start settings. Cells are row-major from the upper
left. Source dimensions need not divide evenly: Canvas receives fractional
cell bounds. Frame count is columns times rows. At step n, the simple player
uses initialFrame + floor((n/60)*fps), wrapping or clamping to the last frame.
Zero fps holds. Clip tracks and the simple player share the same frame property.
Grid data and start settings serialize, not the elapsed player counter.

The easing library is in-house and dependency-free: linear, ease-in-quad,
ease-out-quad, ease-in-out-quad, ease-in-cubic, ease-out-cubic,
ease-in-out-cubic and step. The editor lists these exact code names. Catalog,
track, key, grid, rule and tween authoring all use shared code validators.

Animating a dynamic body's transform fights physics: both write the same
properties, and animation writes later. Prefer render-only nodes, children or
a kinematic feel. The engine does not forbid it. Animation never explicitly
wakes sleeping islands; animation-driven contacts are observed by the normal
contact path on the following collision pass and may wake an island there.
This is not continuous animated-transform collision detection and does not
promise collision resolution at an animation-written position in that same step.

The Animations dock lives beside Assets, Rules, Console and UI in the existing
shell. It authors clips, tracks and time/value/easing keyframe tables, grids
and selected-node key-triggered animation rules. Sync selection reads the
current inspector selection. Renaming or deleting a clip does not rewrite
rules containing its old name: such missing bindings fail losslessly at play.
There is no visual scrubbing timeline or draggable playhead. That is future
ground. No separate editor preview player ships; Play is the proof surface.
In-place, detached and fullscreen players share the pass and primitives.


## Tilemap primitives law

December 11, 2026. The fourth leg of the ruled 2D completion arc adds tilemaps
as ordinary scene nodes. A map has a transform and ordered children, can be
parented and animated, and participates in ordinary node render order. The
engine knows no platformer, RPG, terrain or other genre semantics. Templates
may compose these primitives later, never put their genre systems in the engine.
No autotiling wizard ships.

A map references exactly one image asset. There is no tileset asset kind. Its
source grid reuses the equal-cell, upper-left, row-major animation frame-grid
contract. Source bounds may be fractional if image dimensions do not divide
evenly. Map tileWidth and tileHeight are the uniform destination cell dimensions
in local pixels. Grid columns and rows divide the source image; map columns and
rows bound the destination. Multiple tilesets per map remain future ground.

Each map has one or more uniquely named layers. Each layer stores a flat
row-major cells array, with index y * columns + x. Empty is the integer -1.
Nonnegative safe integer indices outside the source grid are retained losslessly
but draw nothing and never generate collision. Other negative, fractional or
nonfinite indices reject. There is no run-length encoding, merging or chunking.
The explicit array format is deliberate and can be compacted by a future codec.
Layer array order is draw order, first on the bottom. Empty cells are not nodes.

The renderer draws cropped image regions in the map's composed transform space.
It inverse-projects the camera rectangle to a local quad, bounds candidate cells
and rejects cells outside that quad by separating axes. Touching the view edge
without visible area is culled. Culling belongs only to rendering; simulation
and collision do not depend on camera visibility. In-place, detached and
fullscreen players use this same renderer and camera seam, not a tile pass.

Collision is opt-in per layer. A solid layer names the tile indices that count
as solid. Each matching in-grid cell creates one static rectangle aligned with
the cell in the map's space. Non-solid layers never contribute bodies. Generation
is deterministic, layer-major then row-major, on first load/use and on accepted
tile/config writes. Derived bodies are weakly cached outside authored children,
never serialized. An edit rebuilds that map's derived bodies; contact identity
can therefore restart at an edit boundary. There are no tile-changed events.

The boundary is honest: one static body per solid cell, no collider merging,
no chunks. Existing static rectangles have no physics behavior and infinite
response mass. Moving a map or ancestor moves its collider geometry at the next
collision recomposition, including rotation, scale, reflection and shear. This
is the existing static-body contract, not a swept moving-platform system; a
static map does not acquire velocity, carry passengers or promise fast-motion
collision. Animation writes after collision and is observed next collision
pass. Sleeping reduces dynamic response at rest, not the real body count or all
pair checks. Large solid-heavy maps can be expensive with the current pairwise
solver. Sparse 256 by 256 maps with two layers and a 64-cell solid floor are
separate tested boundaries, not a dense maximum or frame-rate guarantee.
Allocation is capped at 256 cells per axis and 16 layers per map.

The Tiles dock lives in the settled shell. It authors the image, source grid,
destination tile size, map dimensions, layer names/order and solidity. Its tile
palette and brush, erase, rectangle, flood and eyedropper tools paint in the
viewport while a tilemap and Tiles are active. A visible transformed grid shows
the actual cells. Pointer coordinates pass through the inverse editor camera
and full composed map transform. Rotated or scaled maps pick their actual local
cells. A collapsed or nonfinite transform cannot identify a unique cell, so
painting does nothing with an explanation. Rectangle endpoints are inclusive.
Flood is iterative, four-neighbor and bounded by map edges. One pointer drag is
one existing workspace undo transaction; rectangle and flood are also one step.
Cancellation commits completed cells as one undoable edit.

Every visual field and tool effect has shared code API parity through
copyTilemap, setTilemap, getTile, setTile, fillTiles, floodTiles and paintTiles,
plus editor-state wrappers. Rules setTile, fillTiles and readTile use explicit
map identity, a named layer and integer cell coordinates. Read writes an existing
numeric variable. Missing maps, layers or out-of-bounds cells fail without a
queued retry; the triggering event is consumed by the existing failed-condition
rule. A rectangle with an invalid endpoint fails atomically, not partially.
Changing solid tiles updates derived collision immediately for the next solver
read. No tile events ship; they are named future ground.

Project schema 16 adds the tilemap node kind. Migration from 15 adds no map fields
to old nodes and does not mutate imports. Current authored round trips preserve
all map data, source references and empty sentinels. No unsafe down-export to an
older reader is claimed. Tilemaps have no playback clocks. Runtime tile writes
are confined to the disposable Play tree; Stop leaves the authored workspace
exactly unchanged. Zero dependencies, data ownership, fixed system order and
the existing shell theme/layout remain law.


## Player save data law

December 11, 2026. The fifth leg of the ruled 2D completion arc is player
save data. Camera, text/UI, animation and tilemaps precede it; gamepad/touch
and sharing follow. Historical rulings remain intact.

### Variables, full stop

A slot captures every current project variable by value: finite numbers,
strings and booleans. An empty variable catalog writes an empty valid slot.
Save is variables, full stop. It does not capture node transforms, spawned
nodes, runtime UI, animation clocks, physics or a world snapshot. World capture
is named future ground. The engine supplies no save points, checkpoints,
inventory persistence or progress trackers. Creators compose those from these
primitives and variables. Genre templates may ship above the engine, never in it.

saveToSlot writes the current values, loadFromSlot applies a captured variable
set, and clearSlot deletes one slot. A name is literal text, including empty
text, or the current value of a string variable. The variable source is resolved
at the moment of each action, never late-bound. Slot names are case-sensitive.
Two saves to one slot in one frame are ordered synchronous writes: last wins.
A subsequent load in that frame sees the accepted earlier save. Clear of a
missing slot succeeds quietly. Missing or corrupt loads fail without mutation;
quota, security and disabled-storage failures fail the action without crashing
the frame. Diagnostics explain the failure in the Console dock. Failed actions
consume their triggering event under the existing failed-condition rule, with
no hidden retry. No new trigger ships. A save-loaded event is future ground.

Load validates the whole slot before any variable write. Every saved name is
applied to the runtime value map. Newer variables absent from that slot retain
their current values. Removed authored definitions are not re-created, but their
captured values remain readable through getVariable for that play session.
A subsequent save captures the currently declared project variables, not removed
definitions. If a saved name still has a definition of another type, the load
fails atomically rather than coercing. Loading does not edit starting values.
Stop still discards Play and restores the authored world exactly; it neither
clears nor rolls back saves. Later rules observe earlier loaded values through
the normal ordered reads, and other systems react on their following passes.

### Identity, origin and storage boundary

Storage keys are gkiln.player. followed by encodeURIComponent of the scene
root's existing id, a colon, then encodeURIComponent of the resolved slot name.
That root identity is the project namespace, not its display name, URL or schema.
The editor assigns a UUID to a new root or a legacy root lacking id. It retains
the existing optional root id field through workspace/project serialization and
persists the workspace before Play can write a slot. Mere page loading does not
overwrite an old compact workspace. Renaming a project or editing its variables
keeps its identity. File New gives a new identity. Copies retaining the same root
id intentionally represent the same project and share slots on one origin.
Code-only worlds must supply a stable project root id, not a new UUID per launch.
Distinct root identities cannot read or clear each other's namespace.

Values are plain JSON, with a variables list of name, type and value records.
There is no cloud, account, network, encryption or portable save bundle. Saves
live in that browser profile on that machine for that origin. Clearing browser
data clears them. An exported .gkiln file carries its project identity and
recipes, but no player slots; opening it elsewhere carries no saves. Play in
place, New tab and Fullscreen on the Pages site share one origin and one save
space. Different browsers, profiles, devices and origins do not share it.

preparePlayerData snapshots storage outside each simulation update, including
zero-time initialization. loadFromSlot applies only that prepared input inside
the deterministic rules pass. Scripts use the same prepare/save/load/clear APIs;
createLoop's beforeUpdate hook provides the external-input seam. Same-frame
accepted saves and clears update the prepared cache in authored order. Identical
input snapshots and action schedules give identical results. Cross-tab changes
are external input at the next preparation, not an invented simulation event.

### Authoring and explicit position copying

The Rules dock authors all three actions with literal or string-variable slot
sources. The Play menu reports the project's slot count and offers Clear player
data. It follows the shell's native confirm pattern, is deliberately undo-free,
and never changes workspace history. No new dock or save browser ships.

The general-purpose copyPositionToVariables action copies an explicitly named
node's local x and y into two distinct existing numeric variables, atomically.
Its code API has the same name. A creator can sequence that action before Save
to slot to retain a place as ordinary numbers. It does not persist a transform,
parent, body or node. Loading those numbers does not automatically move anything;
creators apply them explicitly in their own game logic. This bridge exists because
the earlier literal-only variable actions could not honestly claim to sample a
moving node. There is no built-in player, checkpoint or position restoration rule.

### No schema bump

Project schema stays at 16. Player slots are runtime browser state, never authored
project data and never serialized into a workspace snapshot or .gkiln export.
Rule recipes and the already-supported root identity remain ordinary project data.
There is no save-data migration field to hunt for. System pass order, zero
dependencies, full visual/code parity and the settled shell/theme remain law.


## Gamepad and touch input ruling

December 11, 2026. The sixth ruled 2D leg adds input primitives, not game
meaning. The ANY GAME law remains absolute. No virtual joystick, d-pad overlay,
tap recognizer, player role or genre touch behavior enters the engine. Creators
compose meaning in rules or code; templates may compose controls above it later.
Zero dependencies and full visual/code parity remain law.

### One standard pad and the fixed input boundary

The connected standard-mapping pad with the lowest browser index is sampled.
Only one pad participates. Browser exposure often requires a user interaction;
indices can change when devices reconnect. There is no persistent hardware
identity or guarantee beyond this lowest-index selection. Multi-pad is future
ground. Standard buttons are authored as indices 0 through 16, with A, B, X, Y
and other standard friendly names in the picker. Axes 0 through 3 are left stick
X/Y and right stick X/Y. Raw sampled button pressed/touched/value records, axes,
connected state, index and browser label are available through readInput.

A button event fires on a sampled up-to-down crossing; release fires on the
reverse crossing. Axis events use a positive threshold, default 0.5, with one
authored direction per event. Crossing from below to at least that signed
threshold fires once. Holding beyond it does not repeat. The threshold is the
dead zone. There is no hysteresis: drift below and back across re-fires.
Disconnect emits neither a fake release nor an axis event. Reconnection starts
against neutral sampled state, so an already held button can fire on connection.
A newly selected lower-index pad likewise starts a fresh sampled identity.

The existing keyboard reducer buffers physical taps, including a press and
release between updates, and consumes them after the full Rules pass. The
existing loop calls beforeUpdate once immediately before every simulation
update, including zero-time initialization and catchup updates. Gamepads are
polled exactly once at this boundary, not per node, rule or render. Pointer edges
are buffered to the same boundary. Identical samples and schedules reproduce
identical crossings. The browser Gamepad API provides snapshots, not a history
of button events: a physical press and release entirely between polls cannot
honestly be recovered. The guarantee is sampled crossings, never invented
hardware events. Buffered touch begin/end pairs between steps are both retained.

### Touch identity, spaces and node bounds

Pointer Events are the single browser door because authoring already uses
them. Touch triggers accept touch pointers only; UI buttons accept mouse, pen
and touch. Every touch has its pointer id. Begin and end fire per touch, not
per frame. Cancel is an end with cancelled true in the code record. No tap
gesture is synthesized. A screen target has no node hit gate. A node target
is resolved at begin through every ancestor translation, rotation and scale,
including reflection and shear. End stays with its begin targets regardless
of drift. Every intersected node with bounds may receive it, not only the
frontmost. Rectangles and circles use shape bounds, tilemaps use their local
grid rectangle, and text uses the editor's measured pick bounds. Geometryless
nodes have no hit area. Singular node transforms cannot be hit.

Screen positions are canvas pixels after CSS-to-canvas conversion, never client
coordinates. World positions invert the actual active renderer camera at the
time of the pointer event. They are world units, not parent-local positions.
No finite invertible camera means world is null, while screen remains readable.
Per-pointer screen/world records, sampled active count, recent touch and event
list are code reads. The simple copyTouchToVariables action and same-named code
function copy the most recent sampled touch in the chosen space into two
distinct existing numeric variables, atomically. They do not secretly select
a different touch for each firing. Missing world coordinates or incompatible
destinations consume the firing without a partial write or hidden retry, just
like a failed condition. No new variable type ships.

### Browser lifecycle and authored data

The previous UI adapter used click. It now matches pointer down/up on the same
visible UI button and queues one uiClick; compatibility click is not listened
to, avoiding duplicate delivery on phones. Existing button projects need no
recipe changes. During Play only, the canvas sets touch-action none and
user-select none, prevents touch defaults and uses pointer capture for drift.
Cleanup restores prior styles and listeners. Editor chrome keeps normal touch
behavior. Authoring never starts an input session or evaluates these triggers.
In-place, detached and fullscreen players use the same reducer and fixed-step
sampling. Stop deletes the session, ceases polling and retains the authored
world. A passive connected-pad readout lives in the existing Console dock.
There is no touch indicator overlay or new dock, and no theme overhaul.

Project schema advances from 16 to 17 because the new trigger kinds are authored
data. Imports of old projects add no input bindings or behaviors and remove
none. Current export/import preserves all five trigger kinds, indices, options
and coordinate-copy recipes. Relabeling a current input project as an older
envelope is rejected rather than silently discarding its events. Runtime pad
and touch state never enter export, workspace history or the authored tree.

startInput, sampleInput, readInput, queueTouch, hitTouchNodes,
touchWorldPosition, inputTriggerEvents, copyInputTrigger, copyTouchAction,
copyTouchToVariables and bindTouchInput are the shared code doors. Headless
text hit tests inject textBounds metrics; browser play supplies the actual
Canvas metrics through textPickBounds. Button, release, axis, begin and end
Rules all query the same unconsumed sampled edge list as inputTriggerEvents.
The ordinary CI suite mocks Gamepad API and Pointer Events deterministically.
Hardware responsiveness and real mobile browser gesture behavior require
physical-device testing beyond synthetic dispatch. Sharing is the next leg.


## Sharing law and serverless completion

December 11, 2026. Sharing is the seventh and last leg of the ruled 2D
completion arc, after camera, text and UI, animation, tilemaps, player save
data, and gamepad and touch. These dated rulings govern this leg where earlier
sharing or publishing plans differ. The engine remains genre-neutral. Templates
belong above these primitives, never inside them.

### A file and a link, not a service

Phase 9 was allowed to exceed static hosting. This build explicitly chooses
not to do so. Sharing stays serverless: no backend ever enters this leg.
The Pages repository serves player/index.html beside editor/index.html, at
/gkiln/player/ beside /gkiln/editor/. A finished project reaches a player through
its complete .gkiln file or through a link carrying that same project in its
hash. Neither route uploads a project. There is no storefront, hosted gallery,
account, comment system, analytics, hosting service or social sharing layer.
The file is project JSON to load in the static player, not a self-contained
HTML executable. No paid-tier or self-hosted-HTML product ships in this leg.

File > Share opens a small dialog inside the settled shell patterns.
Download game file invokes the existing all-or-nothing export control, not a
second exporter. Copy play link packs the identical exportFile JSON. The public
code APIs readSharedProject, packProject, unpackProject and makePlayLink expose
the same codec underneath the visual door. Sharing adds no authored fields or
triggers, no dependency and no migration. Project schema remains 17. The player
requires that exact known schema and validates before staging a world. Unknown
older or newer schemas fail plainly; open older work in the editor and export
a current file rather than asking the player to guess.

### One runtime, with an honest start gate

Before this leg, in-place editor Play and editor/play.html used the same engine
systems but duplicated their orchestration. Now all three surfaces, including
the standalone player, call src/play-step.js. It invokes the existing movement,
collision, rules and destroy sweep, animation and renderer camera adapter in
that fixed order. Rendering remains observational and last. Existing fixed
1/60 clock semantics, including zero-time world-start initialization, are
unchanged. Keyboard, gamepad snapshots, touch and UI events, audio, tilemaps,
camera and player saves come from the exact existing runtime modules, not a
fork or a genre-aware player implementation. Identical project, input and
step schedules have identical behavior; different wall-time input sampling
is not a replay guarantee.

Loading either route shows the project name and Start game. No simulation
clock or input session starts before that interaction. That gesture begins
audio unlock and input arming; the clock waits for unlock to settle, including
a harmless audio failure. This is the primitive needed for browser audio and
gamepad interaction policy, not decoration or a promise that every device
will be exposed without pressing a controller button. After start there is a
play surface, Fullscreen and Return to start. Return retires the clock, input
listeners and audio, discards the runtime copy and offers a fresh start of the
same authored project. No pause menu, settings or credits screen is supplied;
creators compose such game meaning in their own projects. Window-level
capture handlers prevent default for dragover and every drop, including a
missed target, so a dropped file cannot navigate the player away.

### Open format is a feature

A .gkiln file is the whole project in readable JSON. Anyone who has it can open
it in the editor and inspect and edit everything, including embedded assets
and rules. A play link is equally extractable. This is the nature and feature
of the format, not a leak. This leg supplies no obfuscation, lock or DRM and
makes no future DRM promise without a new owner ruling. Never put secrets in
a shared project. Player save slots are not included in either export route.

### Packed-link boundary

The supported link input boundary is 16384 UTF-8 bytes of the complete exported
JSON, before compression. It is a byte limit, not a character limit. At 16385
bytes the dialog says: This project is too large for a link. Download the game
file instead. It does not truncate or replace the clipboard with a partial
link. Larger projects remain whole files.

Packing uses the platform CompressionStream with gzip and in-house base64url.
The binary transport header has a version byte, an explicit raw-or-gzip flag,
the uncompressed byte length and CRC32. These are transport details, not project
schema or user-facing release labels. Absent CompressionStream selects raw
base64url; the player obeys the recorded flag rather than guessing. A gzip link
on a browser without DecompressionStream explains the file/current-browser
alternative. Both streamed unpack output and claimed sizes are bounded.
Malformed base64url, unknown flags or transport, damage, truncation and invalid
projects fail before play with a plain message and a disabled Start button.
CRC32 detects accidental corruption; it is not an authentication signature.

Real-browser acceptance on December 11 used a complete 16384-byte export with
a deterministic ASCII name filler. The gzip hash measured 11484 characters
including #. The raw fallback hash measured 21860 including #. Both loaded and
ran through the actual player document. The raw figure is also the maximum
encoded length at the input boundary. Compression ratios vary with data, so
the gzip measurement is a fixture result, not a universal compressed length.
This limit is tested in the task browser, not guaranteed across all browser,
clipboard, messaging or link-preview implementations. Fragments stay out of
the page's HTTP request, but copied links, history, messages and client scripts
can expose them. Intermediaries may shorten or reject long URLs. Send the file
when a channel cannot carry the link intact.

CompressionStream is absent in Chrome before 80, Firefox before 113 and Safari
before 16.4, including the corresponding older Android and iOS families;
The implementation detects the API rather than browser names. Raw fallback
only addresses missing compression; it does not claim support for every other
engine requirement in every historical browser. The compatibility reference
is MDN's browser-compat-data api/CompressionStream.json.

### Saves, phones and acceptance seams

The player uses the existing root-id namespace gkiln.player. plus the encoded
root id and slot name, on the same Pages localStorage origin as the editor.
A save made in the player is visible to the editor's Clear player data and a
clear is visible in the player. The existing save adapter catches denied or
unavailable storage, so storage failure does not prevent the game itself from
loading. Other origins, browser profiles and devices do not share these saves.

The player is phone-usable in principle because it binds the existing touch
and UI-pointer input and scales the play canvas. No physical phone or physical
gamepad was tested in this leg. Browser acceptance proves DOM, state, storage
and synthetic input; task-browser canvas pixels render black and were not
visually verified. The file route was exercised with the exact existing export
Blob bytes supplied as a real browser File to the actual file input's change
path. The task attachment saver rejected .gkiln download retention; this is not
a claim of a verified OS file-picker transfer. Fresh player documents had no
opener; a separately isolated browser profile was not exercised.


## Z core ruling and migration gate

December 11, 2026. The 2D completion arc is closed. The next arc is 2.5D,
then 3D. This entry records the approved contract, not a claim that the runtime
below it has shipped. Earlier delivered behavior remains in force until the
migration and shared runtime pass the acceptance gate together.

### Coordinates and one-time migration

X and Y form the ground plane. Z is height and points up. Gravity pulls along
negative Z. Worlds remain data, frames remain ordered system passes, and the
engine knows no genres. A jump is a positive Z velocity, never a platformer
helper or a double-jump primitive. Templates remain above the engine.

The project codec must automatically migrate schema 17 to 18 exactly once.
Older accepted projects must reach that boundary through the existing codec.
Authored vertical coordinates, vectors, rules, animation and tile grids move
to Z together. There is no legacy flag or compatibility runtime branch.
The default camera looks along the ground plane, so old games open with the
same appearance and behavior. The standalone player's exact-schema rejection
must remain honest. Do not publish the new schema before its runtime exists.

The migration gate includes transforms and hierarchy; velocity and gravity;
movement and queued glides; rules, nested actions, presets and spawn recipes;
servo targets; joints, anchors and axes; collision geometry and one-way faces;
COM and torque; sleep observations and islands; camera follow, offsets, bounds
and shake; world and screen input; animation tracks and tweens; tilemap grids,
collision and picking; editor manipulation, snapping, painting and reparenting;
position-to-variable bridges; snapshots, undo, saves, exports and packed links.
Axis names alone are not enough: signs, orientation, lengths and screen-space
fields must be audited independently. Scalar variable kinds do not change.

### Floor, ground and shadows

Each node has a ground height, defaulting to Z=0. Falling across the floor lands
there. Resting floor contact is stable and sleep-eligible without breaking
island grouping. Bodies do not stand on other bodies in Z in this leg. That
boundary belongs to 3D proper, not a hidden approximation in the floor pass.
A landing event fires once when falling reaches the floor, not while resting,
not on upward departure and not merely because a node was created grounded.
The code and visual doors expose z, Z velocity, grounded and ground height,
and actions to set the corresponding state. If the existing trigger architecture
cannot safely admit landing, the delivered boundary must say so plainly.

The project gains an authored ground plane at Z=0, with editable color, on by
default and removable. It appears in editor data, never as secret drawing.
Simple soft shadows project nodes to their ground positions. The project toggle
and per-node override are authored, removable data with full code parity.
Migration must demonstrate that new defaults do not change old game traces.

### Camera, projection and editor

The camera has world X, Y and Z and pitch. Pitch is the only new viewing degree
of freedom. Projection is oblique orthographic, without view rotation,
perspective or distance scaling. Zero pitch is exactly the existing view.
Follow, zoom and shake carry over. Camera commands gain Z and pitch, absolute
and relative, through the same API used by the panels.

Tilted painter order follows view depth with deterministic ties. Screen UI
remains in screen space. The viewport follows the project camera. Transform Z,
camera pitch, ground and shadow controls follow the settled inspector patterns,
without a new dock or CSS overhaul. Pointer authoring retains its behavior.
Mouse and touch world coordinates inverse-project through the same tilted
camera. A degenerate projection consumes its event under the failed-condition
rule rather than inventing a world point or retrying indefinitely.

### Animation, tiles and persistence

The dedicated animation pass gains Z tracks and tweens using the same eight
easings. Existing vertical tracks migrate. Existing tilemaps become X/Z grids;
rendering, picking and collision migrate together. Flat X/Y ground tilemaps and
ground painting are the next leg, not part of this one.

Position copying gains a Z read. Authored variable definitions and their kinds
remain project data; live values remain runtime variable state; saved copies
remain player-slot data. A save of bridged coordinates is still a save of plain
variables, not automatic transform restoration. Screen-space touch variables
must not be silently reinterpreted as world coordinates.

Editor Play, detached preview and the standalone player continue through the
same play-step module and fixed pass order. A tilted packed project must run
identically. Golden pre-migration traces, deterministic repeated Z traces,
projection and inverse mapping, floor and sleep, landing, code parity, tile
collision and picking, save and player-link round trips are release gates.
Rotation, perspective, 3D colliders, body-on-body Z resting and ground painting
are deliberately outside this leg.


## Owner clarification: migrated floors and existing support

December 11, 2026. The owner confirmed both preservation rulings after the
migration audit. These clarify the earlier Z core floor and stacking boundary.

Migration explicitly authors no ground and no floor for existing projects.
Newly created projects default to the Z=0 ground with its authored color and
the default floor. Ground and floor are ordinary removable project data, never
a legacy runtime flag. Old projects have no floor today, and remapped content
can sit below Z=0. Adding a floor would catch falls that previously continued
forever. Identical old-game behavior takes precedence over adding new defaults
to old authored data.

The body-on-body Z resting ban prohibits only a NEW volumetric stacking solver
in this leg. Existing planar collider support carries through migration
unchanged, including a body resting vertically on another collider. No new Z
stacking behavior is added, and no existing support behavior is removed.
The earlier statement that bodies do not stand on other bodies is narrowed by
this clarification, not a command to remove shipped planar collision response.


## Z core typed transport preparation, not runtime acceptance

December 11, 2026. The next isolated dependency is src/z-up-authored.js.
It validates old authored payloads through their existing admission functions,
then transports detached transforms, gravity, Drift and Bounce velocities,
physics servo targets, servo actions, transform queue leaves, joint endpoints
and axes, animation catalogs and tween endpoints, camera tuning and camera
moves. It imports the basis algebra but is not imported by the project codec
or any runtime entry point. It does not advertise a new project schema.

Scalar planar angles retain their values while their positive axis moves from
old +Z to new +Y. Animation Y keys and tween endpoints become negated Z values;
scaleY becomes scaleZ without reflection. All eight easing names and key times
remain unchanged. Camera world bounds reverse their vertical endpoints, but
camera smoothing remains a nonnegative time constant. Slider travel bounds,
speeds and limits remain signed distances along the transported axis, so they
do not reverse when that axis and its endpoints rotate together.

An old absolute planar move or scale command never addressed the dormant depth
axis. Its transported command must therefore omit the new Y endpoint rather
than reset it to zero or one. Relative planar commands likewise carry only
the axes they address. Authored scales can be reflected or singular; relative
scale factors still obey their existing strictly positive admission rule.
Names, selectors, labels, easing identifiers and other scalar data are not
coordinates and must never be rewritten by string matching.

This is intentionally a partial migration dependency. There is no whole-project
entry point and no automatic conversion. The helpers are for a future one-time
codec boundary after old-schema validation, not an idempotent project API.
They must not be applied twice or validated with the old contract afterward.
The recursive rule, preset and spawn walkers; geometry and one-way surfaces;
tile grids; variable and touch bridges; and every matching runtime/editor path
remain part of the release gate. Disposable glides, COM caches, contact and
sleep observations must be rebuilt by the matching runtime, not serialized
by these authored-payload helpers. No floor or ground is authored here.

The new typed transport tests cover detachment, validation, signs, omitted
axes, selector identity, joint limits, camera intervals and the eight easing
curves. Existing tests and the frozen preconversion fixtures are unchanged.
Candidate curve equivalence is not migrated gameplay equivalence. The complete
Z core milestone remains open. The earlier preservation rulings and all live
acceptance requirements still apply without relaxation.


## Z core runtime checkpoint, fourth run

December 11, 2026. This checkpoint ships executable additive Z motion, not the
complete coordinate conversion. The release gate above remains open.

The shared transform composer carries an independent Z translation and Z scale
chain on its detached Canvas affine result. Non-enumerable z and scaleZ metadata
leave all six planar entries unchanged. This is not yet the conjugated X/Z
rotation, collision or rendering basis. Drift and Bounce accept optional finite
vz; the fixed movement pass integrates it. Project gravity accepts optional
finite Z and applies it through the parent Z scale, independently of a singular
planar basis. An unrepresentable collapsed Z chain receives no Z impulse.

Optional physics.groundHeight is ordinary removable per-body world Z data.
Absence creates no floor. A representable falling crossing clamps to the authored
height and clears Z velocity. Sensors do not receive floor response. The existing
planar collider support and contact-island graph are unchanged; no volumetric
body stacking solver is introduced. Sleep qualification now observes composed Z
speed and travel. Grounded and landed are disposable contact observations, never
project flags. Landing is exposed as a one-step falling-contact read only, not a
new visual rule trigger. A resting contact does not repeatedly report landing.

The direct APIs readZState, setZPosition, setZVelocity and setGroundHeight expose
the new state without engine knowledge of genres. Positive Z velocity permits a
jump. applyVelocityAction is shared by direct code and ordered Push, Stop and
Reverse rules, including optional Z impulses. The codec preserves finite Z
impulses, gravity and explicit per-body floor data while retaining its current
schema. Missing optional fields remain absent in old planar records.

CI adds twenty-five executable tests in tests/z-runtime.test.js. They cover Z
composition, unchanged Canvas entries and operations, optional-field validation,
fixed-step determinism, parent-scale conversion and degeneracy, sensor behavior,
floor crossing, a one-step landing read, upward departure, distinct ground
heights, removal, stable sleep and wake, velocity-rule/code parity, authored-data
round trips, no invented floor during old-schema normalization, and continued
rejection of the unpublished next schema. No existing test is edited or removed.
The six frozen preconversion baseline tests remain unchanged. These tests do not
claim complete before/after migration gameplay traces.

The one-time codec migration is not connected. Project serialization remains
schema 17 and schema 18 remains unsupported. The remaining release gate includes
conjugated runtime and authored geometry, rotation, rules and variable bridges,
queued transforms and spawn, joints and servos, COM, animation and tiles, camera
and input, editor manipulation, and the cross-system migration golden traces.
The new-project authored default ground/floor and color are not installed by
this checkpoint. No existing project receives a floor by default. Full visual
and code parity for the new Z reads and setters is not yet delivered.

No pitch or inverse projection is shipped here. No standing-workspace migration
proof is claimed while migration is unavailable. Browser workspace storage was
not edited for this checkpoint. The owner preservation rulings remain binding,
and no legacy flag or compatibility runtime branch is introduced.


## Z core authoring checkpoint, fifth run

December 11, 2026. This checkpoint ships Z authoring parity and a falling-floor
rule event. It does not finish the conjugated coordinate runtime or open the
one-time migration gate. The earlier owner rulings remain binding.

The shared src/z-state-actions.js core validates and executes plain leaves for
setZPosition, setZVelocity, setGroundHeight and clearGroundHeight. The setters
use the existing movement APIs, including wake and contact invalidation. Name
and tag selectors use the ordinary target resolver. No body receives Physics
implicitly. Clearing ground height deletes the property; it is not a hidden
floor-disable flag. copyZStateToVariable reads a named node's local Z position,
summed local Z velocity, derived grounded boolean or authored world ground
height into one existing variable of the matching type. Missing nodes, absent
floors and invalid destinations consume the event without writing. Grounded is
a contact observation, not an authored boolean override. Variable renaming
follows the ordinary variable reference field. Spawn remaps internal Z-read
node identities while preserving external sources and nested recipe boundaries.

The rule dispatcher, project transport and headless editor use the same core.
The inspector exposes these actions, typed read destinations, optional Push Z,
Drift and Bounce Z speeds, project Z gravity and a removable per-body authored
Z floor. Editing planar gravity preserves an existing authored Z component.
The headless rule editor now preserves and validates optional Push Z instead
of silently dropping it through its smaller planar action copier.

The landed rule trigger observes the movement pass's falling-floor contact.
All node landing edges are snapshotted before rule execution, so a jump or
floor change in an earlier rule cannot suppress a sibling or later node's
firing. Conditions consume this edge when they fail, matching existing event
semantics. A new production shared-step acceptance test exposed an initial
support bug: gravity on a body created exactly at floor height was counted as
a landing before its first jump. Landing now requires downward travel from
strictly above the floor. Created support, stable rest, sensors, absent floors
and upward departure do not produce the event. No collision support or island
adjacency code is replaced, and no volumetric stacking solver is introduced.

Twenty-two new executable contracts in tests/z-authoring.test.js cover typed
reads, shared setters, target selection, finite atomic validation, real floor
removal, absent reads, landing consumption and snapshots, creation under
gravity, sensor exclusion, codec round trips, internal spawn identity remaps,
headless authoring and optional Push Z retention. Two identical production
stepPlay runs dispatch the key trigger, rise, arc and land exactly once with
identical 180-step state traces. These are CI state proofs, not dispatched DOM
input or a live mounted-editor proof. The existing 2421 tests, including all
2396 originals and six frozen baseline tests, are unchanged. The new suite
first failed its one-landing assertion, then passed after the production fix;
the assertion was not weakened.

The conversion remains incomplete at the planar transform composer and spawn
admission, before the full canon inventory. No conjugated collision geometry,
joints, servos, COM/torque, glides, animation, tile grids, camera/input or editor
manipulation conversion is claimed here. New-project default project ground,
its authored color and default floor are not installed. Optional per-body
floor authoring is not that project-default feature. The authored transport
and basis kernel remain disconnected from automatic project normalization.
Serialization remains schema 17 and unsupported schema 18 remains rejected.
There is no legacy runtime flag or compatibility branch.

No before/after migrated cross-system golden traces, schema-17 migration
project or zero-pitch migrated-workspace acceptance is claimed. The standing
workspace was not opened or modified. No temporary instrumentation, live
preview capture, storage backup/restoration or reload/restart hash proof was
performed in this checkpoint. No pitch or inverse projection, ground rendering,
soft shadows, depth sorting or tilted player-link proof was shipped. No canvas
pixels, physical phone or physical gamepad were verified. The next dependency
is still the coherent runtime and whole-project migration, not a schema-only
increase. This is a partial delivery of the approved fifth-run mission.


## Conjugated affine checkpoint, sixth run

December 11, 2026. This is a partial geometry checkpoint, not the whole-world
conversion or migration release. The owner preservation rulings remain binding.
No new parity feature, camera pitch, floor default or deferred visual work ships.

The production composeWorldTransform now computes a row-major 3 by 4 canonical
Z-up affine chain through composeZUpWorldTransform. Z participates in the X/Z
rotation, translation and scale geometry. Its six Canvas entries are the exact
old-coordinate projection of that chain. The non-enumerable affine property is
the full geometry; z and scaleZ retain the existing authored-boundary aliases.
The planar angular axis transports to positive Y. Dormant angular components
remain dormant; this does not introduce an Euler solver or volumetric stacking.

The current authored boundary still converts old records by B(x,y,z)=(x,z,-y).
That boundary must be replaced, not applied twice, at a coherent whole-runtime
cutover. The new core is therefore not evidence that stored Z-up projects can
already run. No schema flag or compatibility-mode branch was introduced.
Composed spawn anchor and inverse coefficients now read the canonical chain;
local offsets and birth velocity use its shared vector transform. Existing
recipe fields and additive no-option spawning retain their prior semantics.
This is not migrated XYZ spawn admission or a new authoring feature.

Seven executable contracts in tests/z-conjugated-transform.test.js cover Z
rotating into X, exact nested projected composition, depth and singular scale,
nonmutation, production projection against independent frozen arithmetic,
real spawn placement and velocity against a frozen parent inverse, and atomic
rejection under a collapsed parent. The exact comparison includes a 120-level
transported chain and a 180-level production chain. No pre-run test is edited.
The frozen workspace baselines are unchanged. These tests do not prove every
possible migrated project, a migrated schema project, or the full canon sweep.

### Position inventory at this checkpoint

Every row below remains a release dependency unless explicitly limited to a
screen-only operation. Inheriting the shared composer is not whole-system
conjugation. No positional subsystem is waived as merely visual.

- Hierarchy and transforms: canonical arithmetic is in production; the authored
  record adapter still needs the coordinated cutover.
- Spawn and nested recipes: canonical composed geometry is used; public recipe
  admission, nested payload remapping and the old additive placement contract
  still require coordinated migration.
- Collision and one-way faces: src/systems/collision.js and collision-parts.js
  still consume projected XY shapes, angular frames and response data.
- Joints, anchors and axes: src/joints.js inherits the composer but retains XY
  endpoint, velocity and solver contracts.
- Servos: src/servo-actions.js requires finite target X/Y; movement's servo
  target, parent inverse and velocity remain in the current authored chart.
- COM and torque: src/mass-properties.js still adjusts position.y and rotation.z;
  the contact solver and angular response have not received the authored cutover.
- Gravity, motion and glides: src/systems/movement.js still integrates vy into
  position.y and additive vz into position.z. Queued transform endpoints and
  action admission are not a converted Z-up world.
- Sleep and islands: src/sleep.js observes all additive velocities and travel but
  retains rotation.z and existing solver grouping; no migrated-island proof.
- Animation keys and tweens: src/animation.js retains old property channels and
  rotation.z. The detached authored transport is not runtime integration.
- Tile grids: src/tilemap.js creates row geometry through position.y; rendering,
  collision and inverse picking still need the same X/Z grid contract.
- Rendering and picking: renderer2d.js and drawing.js share the new composer,
  but projected shape traversal and inverse hit/tile mapping are not a complete
  authored-basis conversion. Canvas translate/rotate/scale calls are screen
  projection operations only; this narrow decision does not exempt those files.
- Camera: playCameraView and src/play-camera.js still read old world position,
  follow, offsets, bounds and shake. Screen viewport dimensions stay pixels;
  their world-position inputs are not exempt. No pitch is added in this run.
- Touch: src/input.js retains screen/world XY reads. Screen pixels stay pixels;
  world input, inverse mapping and position-variable bridges remain positional.
- Editor manipulation: editor-state.js, editor-main.js, workspace-tools.js,
  node.js and tiles-panel.js retain drag, snap, reparent and paint coordinates.
  Creation-painter raster pixels alone are asset-local pixels, not world points;
  asset placement and world painting are not exempted by that distinction.
- Rules, presets and position variables: rule-authoring.js, rules.js and
  variables.js retain old typed position fields. Names, identities and scalar
  variable definitions must not be rewritten as coordinates.
- Persistence and links: project.js, workspace history and sharing.js retain the
  current schema and old-coordinate records. Variable-only player-data slots
  are not world snapshots; project history, saves, exports and packed links
  still require the complete codec and golden round trips.

Exact remaining boundary: src/systems/movement.js still integrates planar vy
at line 375 and independent vz at line 377, while the transform authored adapter
still maps old depth to canonical Y. A migrated old vertical stored in authored
Z would be reinterpreted incorrectly by that adapter. The remaining coordinated
replacement was not implemented in this run. There was no authentication or
commit-route blocker. It would be false to call the whole inventory conjugated.

Project publication remains schema 17 at project.js line 97; rejection remains
at lines 145-146; normalization returns 17 at lines 299 and 301. Sharing retains
its exact known-schema rejection. No migration to 18 is connected. Existing
projects receive no ground or floor. New-project ground and authored color,
per-surface migration goldens and the schema-17 golden project remain unshipped.
Existing planar collider support is retained; no new volumetric solver appears.

The conditional live migrated-workspace proof was not run. The standing stored
workspace was not opened or modified. No pretest storage snapshot, mounted
capture, instrumentation, restoration, reload hash or restart hash is claimed.
No canvas appearance, physical phone or gamepad was verified. The third-run
page-realm recipe remains the required live proof path after a coherent gate.


## Canonical force transport checkpoint, seventh run

December 11, 2026. Partial delivery only. The coherent movement integration and
authored adapter cutovers are not delivered. Schema 18 remains closed. The
smaller safe dependency shipped here is actual production force geometry, not
whole-world conversion. No positional surface is waived as merely visual.

src/transform.js now exposes worldTransformAffine and solveZUpVector. The
latter solves the canonical X/Z plane and independent Y subspace from the same
row-major affine chain used by production composition. A collapsed subspace
returns null, not a fabricated inverse. Signed arithmetic preserves the frozen
projected multiply/add order. There is no schema flag or compatibility branch.
The existing authored adapter still maps old records by B(x,y,z)=(x,z,-y).

src/systems/movement.js now reads canonical affine geometry for gravity and
origin-servo force inversion, and for the existing independent floor samples.
Gravity and servo share one subspace solve. Partial singular gravity admission,
atomic nonfinite rejection, absent optional vz, force ordering and the existing
floor landing semantics are retained. These are canonical geometry consumers
behind the still-old authored boundary, not migrated authored acceptance.

Seven new contracts in tests/z-conjugated-forces.test.js execute in ordinary
GitHub Actions CI. Independent frozen arithmetic covers a 180-level inverse
chain, collapse and nonmutation, 240-step zero-depth gravity, 180-step XYZ
reflection/collapse traces, 1200-step local/world servo traces with gravity and
depth, atomic overflow rejection, and reflected-parent floor landing exactly
once. No pre-run test file or frozen workspace baseline was edited or removed.
All 2450 pre-run tests and the seven additions pass at this checkpoint.

An initial movement full-file replacement used a capped source read and omitted
the original suffix, breaking CI. A following one-file repair restored the exact
immutable pre-run suffix. The complete resulting movement source, not a prefix,
was read back exactly. This repair is not a remaining website blocker.

### Position inventory after the seventh-run force dependency

- Hierarchy and transforms: canonical composition remains production. The old
  authored adapter is still present at transform.js lines 120-123 and must be
  replaced only with the coherent runtime. Status remains partial.
- Movement integration: movement.js lines 387 and 389 still integrate vy into
  position.y and additive vz into position.z. The requested native canonical
  integration is not delivered. Pursuit, wander, bounce and spin remain old-chart.
- Gravity and servos: their inverse geometry is canonical and seven new frozen
  contracts cover the force dependency. Authored gravity/servo records, target
  admission, COM aims and complete native canonical integration remain open.
- Floor samples: they read the same affine geometry. Existing authored depth
  floor behavior remains unchanged. This is not a new-project default ground,
  not an authored vertical cutover, and not a new stacking solver.
- Collision and one-way geometry: projected shape, face, response and angular
  contracts in collision.js and collision-parts.js remain unconverted.
- Joints, anchors and axes: joints.js retains old-chart endpoint, velocity,
  local solve, limits and motor contracts. It was read but not edited this run.
- COM and torque: mass-properties.js retains old-chart mass offsets, inertia,
  origin orbit and rotation.z. It was read but not edited this run.
- Glides: movement.js queued endpoints and action admission remain old-chart.
- Sleep and islands: additive XYZ observations remain, but rotation.z and
  solver grouping have no migrated-island golden proof.
- Animation and tweens: animation.js channels and angular reads remain old-chart.
- Tile render, picking and collision: tilemap.js row placement and inverse tile
  mapping still need a coherent X/Z grid contract.
- General rendering and picking: traversal inherits canonical composition;
  renderer2d.js and drawing.js still require authored-basis conversion and proof.
- Camera world surfaces: playCameraView and play-camera.js still use old world
  positions, offsets, bounds, shake and follow. No pitch is delivered.
- Touch and position bridges: input.js and variables.js still expose old world
  XY contracts. Screen touch pixels alone remain pixels.
- Editor drag, snap and reparent: editor-state.js, editor-main.js,
  workspace-tools.js and node.js remain old-chart positional consumers.
- Painting and asset placement: tiles-panel.js and world placement remain open.
  Asset-local raster pixels alone are not world positions.
- Nested rules, spawn, presets and variables: existing canonical spawn geometry
  remains partial. rule-authoring.js, rules.js and variables.js still need typed
  authored remapping throughout nested recipes. Names and scalar definitions
  are not coordinates and must not be remapped by property-name guessing.
- Persistence and links: project.js still publishes 17 at line 97, rejects an
  unsupported schema at lines 145-146 and normalizes to 17 at lines 299 and 301.
  sharing.js line 27 still requires exactly the known schema. History, snapshots,
  saves, exports and packed links have no migrated golden acceptance.

The remaining surface statuses are inherited open boundaries, not new claims
of a fresh full audit or completed conversions. Screen projection and Canvas
pixels, viewport sizes, and asset-local raster pixels are distinct from world
positions. Those narrow distinctions exempt no positional subsystem above.

The owner rulings are unchanged: migration authors no ground or floor for an
existing project. New projects still need an ordinary removable Z=0 ground with
authored color. Existing planar body-on-body support survives; only a new
volumetric stacking solver is excluded. No genre knowledge or dependency added.

The automatic schema migration, schema-17 golden project and all per-surface
before/after migration traces are not delivered. The required coherent runtime
was not implemented, so the conditional gate was not opened. There was no
unresolved authentication or commit-route blocker. This checkpoint must not be
presented as finishing either the seventh-run mission or the remaining canon.

The third-run mounted page-realm capture recipe was read and retained, not
re-derived. Since migration is not live, the standing workspace was not opened
or modified. No pretest backup, mounted-state capture, key jump proof,
instrumentation, restoration, reload equality or restart hash is claimed.
No canvas appearance, physical phone or gamepad was verified.


## 2026-12-11: Ninth-run staged integration checkpoint, migration still closed

Movement stage 1 is implemented as integrateZUpVelocity in
src/systems/movement.js. It accepts canonical parent-local position and velocity,
returns detached canonical position, and preserves conjugated arithmetic order.
It does not integrate a world displacement into a local position. The canonical
result composes through the existing affine chain without a second geometry.

Stage 2 arithmetic routing is production: linear Drift and Bounce call that
shared core. The currently published authored chart is still explicitly mapped
at admission and mapped back on write. This is not native canonical authored
movement acceptance. That final boundary removal must coincide with the authored
cutover. Pursuit, wander, Bounce wall dimensions, spin, glides, servo targets and
floor authoring are not converted by sharing the integrator. No schema switch,
legacy flag or compatibility branch was added.

Stage 3 integration contracts are in tests/z-core-integration.test.js. Five new
contracts cover every standing-fixture step through frame 120, all six frozen
samples, nested affine equivalence, signed zeros, deterministic 240-step
nonzero-Z ballistic arcs under reflected nested parents, detached output and
frozen input preservation. These contracts execute in ordinary Actions CI. The
ballistic oracle is independent old arithmetic, not a replacement physics pass.
They do not claim a whole migrated scene, collision support or landing proof.

Adapter stage 4 has a transform-only slice in src/transform.js:
composeCanonicalWorldTransform accepts canonical position, rotation and scale
directly, with authored Z read as height and rotation Y as the planar axis.
Transform construction, cloning and JSON roundtrip retain these vectors without
transporting them again. Three new tests in
 tests/z-core-canonical-transform.test.js cover that door, 180-level reflected
geometry and matching Canvas commands, nonmutation, and collapsed scales.
The old composeWorldTransform door and its production callers are unchanged.
Full stage 4 whole-record acceptance is NOT delivered: physics state, gravity,
vertical animation, nested rule actions and variables, tile grids, joints,
servos and COM still require coordinated authored admission. Stages 5 and 6 are
not delivered. Both requested whole-runtime cutovers remain partial.

No pre-run test file or frozen baseline was edited or removed. Eight new tests
are added; the final expected count is 2465, subject to the actual Actions log.
No local Node, shell or alternate test runner was used. Every committed source
and test file is read back completely at its immutable commit, with exact
content comparison. Full-file web-editor replacement is the write route.

### Position inventory after ninth-run staged work

- Hierarchy and transforms: canonical affine geometry remains production. A
  direct canonical transform consumer door is now staged and tested, but the
  old authored composeWorldTransform mapping at lines 120-123 is still live.
- Movement integration: one canonical local arithmetic core now serves
  production Drift and Bounce. Current-chart admission remains at the call
  site. Native canonical authored velocity and position are not yet published.
- Collision and one-way geometry: old-chart faces, projected shape response and
  angular contracts remain open, including preserved planar body support.
- Joints and axes: authored endpoints, velocity, limits, motors and axes remain
  open. Canonical geometry alone does not close their authored contracts.
- Servos and COM/torque: force inverse geometry is canonical from the prior
  checkpoint; authored targets, mass offsets, aims and torque remain open.
- Pursuit, wander, Bounce walls, spin and glides: old-chart logic remains open.
- Sleep and islands: no new migrated-island golden proof; status remains open.
- Animation and tweens: authored vertical channels and angular reads remain open.
- Tile rendering, picking and collision: coherent canonical grid admission and
  X/Z placement remain open. Asset-local raster pixels are not world positions.
- General rendering and picking: the direct canonical transform door is tested;
  production consumer selection, drawing and complete picking remain open.
- Camera world surfaces: follow, offsets, bounds, shake and pitch remain open.
- Touch and position bridges: world-coordinate admission remains open. Screen
  touch pixels stay screen pixels, not transported world vectors.
- Editor drag, snap, reparent, painting and asset placement: world-position
  conversion remains open; this run did not exercise the live editor.
- Nested rules, spawn and presets: canonical spawn geometry remains partial;
  typed recursive authored recipes and all variable doors remain open.
- Typed position variables: explicit type-aware remapping remains open; arbitrary
  names and scalar variables must never be transported by property-name guessing.
- Persistence, history, saves and links: current schema remains unchanged. No
  automatic project migration, schema-18 acceptance or link conversion shipped.

The migration gate stays closed. No default ground was authored and no existing
workspace was opened or changed. Migration must author no floor for existing
projects; only new projects receive removable Z=0 ground with authored color.
Existing planar body-on-body vertical support survives; only a new volumetric
stacking solver is excluded. No subsystem above is waived as positionless.
No mounted-editor proof, instrumentation, workspace backup/restore, canvas
appearance, physical phone or gamepad acceptance is claimed. The third-run
page-realm capture recipe remains the required proof route after migration.


## 2026-12-11: Tenth-run depth-velocity preservation checkpoint

This is a bounded transport correction, not either native cutover. Inspection
confirmed the current production movement map-in/map-out at movement.js
lines 389-392 and production transform mapping at transform.js lines 120-123.
Removing only those expressions would feed the wrong chart to the existing
published records and surrounding positional consumers. That coordinated
implementation was not completed in this run. No website permission blocker
is claimed and no schema or compatibility flag was added.

The old typed Drift and Bounce transport silently discarded an accepted vz.
src/z-up-authored.js now passes that independent-depth component to the basis
kernel. Canonical vy receives old vz, while canonical vz remains negative old
vy. The absent-depth output stays unchanged. Validation still happens through
copyBehavior before transport; invalid components cannot return partial data.
This correction does not turn candidate payloads into production admission.

Eight new tests in tests/z-core-authored-depth.test.js cover both linear kinds:
explicit positive/negative/subnormal/signed-zero depth, detached frozen input,
240 exact integration steps in each depth direction, unchanged invalid-input
rejection, absent-depth output and signed-zero preservation on all three axes.
The integration contract has no force, collision or landing pass and does not
claim a migrated ballistic scene. The ordinary Actions run executes the tests.
No existing test, including the frozen baseline and original suite, was edited
or removed. Source and test commits receive full immutable-content readback.

### Position inventory after the bounded tenth-run correction

- Movement integration: native authored admission remains open. The production
  current-chart boundary at movement.js lines 389-392 is unchanged.
- Whole-record adapter: stage 4 remains transform-only, with candidate typed
  transport helpers. The independent-depth loss is fixed, not full acceptance.
  Physics state, gravity, vertical animation, nested rules/actions/variables,
  tile grids, joints, servos and COM are not directly canonical production data.
- Production authored flip and complete adapter contracts: stages 5 and 6 are
  not implemented. The eight new tests are not a claim that either stage landed.
- Collision and one-way geometry: open, including existing planar body support.
- Joints and axes: open, including endpoints, limits, motors and velocity.
- Authored servos and COM/torque: open beyond prior canonical inverse geometry.
- Pursuit, wander, Bounce walls, spin and glides: open.
- Sleep and islands: open for migrated-state golden proof.
- Animation and tweens: open for direct canonical vertical channels.
- Tile rendering, picking and collision: open for coherent X/Z world admission.
- General rendering and picking: open beyond the staged canonical transform.
- Camera world surfaces: follow, offsets, bounds, shake and pitch remain open.
- Touch and position bridges: open for canonical world-coordinate admission.
- Editor drag, snap, reparent, painting and asset placement: open.
- Nested rules, spawn and presets: open for full typed recursive admission.
- Typed position variables: open. Never remap arbitrary names or scalar values.
- Persistence, history, saves and links: open. The codec still publishes 17.

These open rows inherit the ninth-run audit; this correction closes no entire
position surface. Screen projection, screen pixels and asset-local raster
pixels remain distinct. No positional subsystem is waived as positionless.

Runtime coherence was not established. Migration, schema-18 acceptance,
new-project default ground and migration goldens remain gated and unshipped.
Existing projects must receive no floor. Only new projects get ordinary removable
Z=0 ground with authored color. Existing planar vertical body-on-body support
must survive; only a new volumetric stacking solver is excluded.

The third-run mounted page-realm capture recipe was read and retained. Since
migration did not go live, the standing workspace was not opened or changed.
No storage backup, instrumentation, mounted trace, key jump, arc, landing,
restoration, reload equality or restart hash verification is claimed. No canvas
appearance was visually verified. No physical phone or gamepad was exercised.


## 2026-12-11: Eleventh-run direct integration, native admission still open

The two complete cutovers were not delivered. The opening implementation commit
9be1d032ad0e4e959249c3529ed2238d981ca7a2 removes the local integrator's
current-chart map-in/map-out. Production Drift and Bounce now pass position and
velocity in the same parent-local XYZ frame to integrateZUpVelocity and write
the returned XYZ directly. No new tests preceded this source commit. The entire
48088-character committed file matched the intended full-file replacement.
Actions Tests run 48922516535 passed all 2473 existing tests. No existing test,
including all 2396 originals and frozen baselines, was edited or removed. No
new test was added. Passing the unchanged suite is not migrated acceptance.

This removes one explicit boundary, not native canonical movement end to end.
The published records and surrounding consumers have not crossed together.
steerPosition still reads planar Y at movement.js lines 142-167; gravity still
transports current-chart vectors at lines 206-222. Bounce walls, pursuit, spin,
glides and floor geometry have not been coherently conjugated. No adapter
production flip was committed. transform.js lines 120-123 still map old records,
and composeCanonicalWorldTransform remains a transform-only candidate door.
Whole typed canonical authored admission for physics state, gravity, vertical
keyframes, recursive rules/actions/variables, tiles, joints, servos and COM is
not complete. Adapter stages 5 and 6 remain unimplemented. This is an incomplete
implementation, not an authentication, source-access or commit-permission failure.

### Position inventory after eleventh-run direct integration

- Movement: map-in/map-out removed only at the linear integrator call; full
  native canonical authored admission and surrounding movement remain open.
- Collision and one-way geometry: open, preserving existing planar body support.
- Joints and axes: open for endpoints, limits, motors and velocity.
- Authored servos and COM/torque: open beyond canonical inverse geometry.
- Pursuit, wander, Bounce walls, spin and glides: old-chart assumptions open.
- Sleep and islands: migrated-state golden acceptance open.
- Animation and tweens: canonical vertical admission open.
- Tile rendering, picking and collision: coherent X/Z admission open.
- General rendering and picking: production canonical door selection open.
- Camera world surfaces: follow, offsets, bounds, shake and pitch open.
- Touch and position bridges: world-coordinate admission open.
- Editor drag, snap, reparent, painting and asset placement: conversion open.
- Nested rules, spawn and presets: full typed recursive admission open.
- Typed position variables: open; arbitrary scalar names are not coordinates.
- Persistence, history, saves and links: migration and golden acceptance open.

The inherited open inventory is not a new complete subsystem audit. No whole
positional surface is closed or waived as positionless. Screen projection,
screen pixels and asset-local raster pixels remain distinct from world positions.

The schema gate remains closed. project.js still publishes 17 at line 97,
rejects unsupported data near lines 145-146 and normalizes at lines 299/301.
No automatic migration, new-project floor or migration golden traces shipped.
Migration must author no floor for existing projects. Only new projects receive
ordinary removable Z=0 ground with authored color. Existing planar body-on-body
vertical support must survive; only a new volumetric stacking solver is excluded.
No dependency, engine compatibility flag, genre rule or schema branch was added.

Both supplied reports were read, including the third-run mounted-page capture
recipe. The standing workspace was not opened or changed. No new storage backup,
instrumentation, live migrated trace, jump, landing, restore, reload equality or
restart hash verification is claimed. Canvas appearance was not verified and no
physical phone or gamepad was exercised. No shell or local Node was used.


## 2026-12-11: Twelfth-run isolated canonical production cutover, not merged

Owner precedence ruling: keep main and Pages green. Ordered one-file source
commits now live on z-core-cutover. Do not merge this branch until the complete
single-contract runtime, codec migration, adapted acceptance harness and golden
traces are green together. A red working branch is not a released engine.
The production flip and schema change are one coherent release, not independent
live deployments. No legacy runtime flag or engine compatibility branch is allowed.

### Durable branch checkpoints

1. aa00ec3f25dcc965e6e6260439cfd4c7498673ee, src/transform.js:
   production composeWorldTransform delegates directly to the canonical door.
   The previous position/rotation/scale map is removed from that production path.
2. bbc7f2a22d9758b0b72c2db1a67cca81f4b71ffd, movement.js:
   servo target and velocity reads use canonical XZ; independent Y is retained.
3. cbcedd483838ddd36f52680b8556fb36401774c7, movement.js:
   gravity passes canonical XYZ directly through the parent inverse and writes
   canonical velocity components, without old-chart input/output maps.
4. f48bcbc1568246538816c2436147985621ab0f8d, movement.js:
   pursuit, wander, pulse, viewport bounce, glide records and code helpers use
   canonical axes. Spin reads rotation Y. Floor samples the canonical affine Z
   row, corrects through the plane inverse and retains tangential velocity.
   Servo admission now retains XYZ. Downstream mass-center spin is still open.
5. 1a633aa859709852a85f2179b34669e751edb134, ci.yml:
   enable the same complete npm test suite on the isolated branch, not only main.
6. 84a146d3dbd6cffc6243720ef7eb5455864433f9, z-core-cutover.test.js:
   ten production-path contracts for canonical transform admission/roundtrip,
   typed servo coordinates, steering, gravity, glides, pursuit/wander and floors.
7. 4b14f922c32c3ed96ba8a713a4b39507cfca04da, servo-actions.js:
   complete finite XYZ target copying and include Z in retarget comparisons.

Every listed file received exact full-editor readback before commit and exact
complete immutable-content readback afterward. No existing test was edited,
removed, skipped or disabled. No shell, local Node or alternate runner was used.
No dependency, genre knowledge, schema flag or runtime compatibility path was added.

### Measured acceptance, not a green cutover

Actions run 48924552941 at 4b14f922c32c3ed96ba8a713a4b39507cfca04da failed:
2483 tests, 1875 pass, 608 fail, 0 cancelled, 0 skipped, 0 todo.
All ten newly added cutover contracts visibly passed in that same raw job log.
Run: https://github.com/thefoundationsofgaming/gkiln/actions/runs/48924552941
Job: https://github.com/thefoundationsofgaming/gkiln/actions/runs/48924552941/job/150471721852
These narrow passing contracts do not establish frozen-force preservation,
whole-record admission, editor parity or migrated-world bit identity. The old
suite is still enabled and exposes the unconverted consumers and assumptions.
Main remains 1fae8a6270eb61aef9c0caa482466457e603a7ea. Its existing Tests
48922993179 and Pages 48922992168 were rechecked successful during this run.
Those successful main runs are not successful branch acceptance.

### Precise remaining admission and runtime boundaries

The production flip is committed on the branch, but Leg 1 whole typed admission
is incomplete. Transform composition begins at transform.js line 109; its direct
canonical implementation begins at line 213. movement.js copyPositionServo is
at line 94, steering at 123, gravity at 201, floor at 286, behavior pass at 454,
action-axis admission at 497 and startMove at 587 at the source checkpoint above.
Source edits for Legs 2 through 4 are not full end-to-end acceptance.

mass-properties.js still writes rotation.z and position.y in
rotateAboutMassCenter. movement.js now reads rotation.y for spin at line 414,
so this downstream mismatch must be repaired before claiming native spin.
z-up-authored.js still calls runtime copiers that have changed on the branch.
Old-schema validation must be separated at the codec migration boundary;
old servo targets and old move/glide fields must not be rejected by canonical
runtime admission or admitted by a hidden compatibility branch.

The frozen oracle in z-conjugated-transform.test.js is unchanged, including its
fixture records and arithmetic. The owner ruled that canonical production
assertions must use the same fixtures expressed canonically, while the old-chart
record and exact old XY expectation must be asserted at schema 17 acceptance.
That re-homing and the complete old-door equivalence contracts are NOT completed.
The seven frozen force contracts and standing golden fixtures are also unchanged.
No passing whole-suite or zero-pitch migrated trace is claimed.

### Per-surface inventory after branch checkpoints

- Transform production selection: canonical on branch only; whole typed admission
  for physics, gravity, animation keys, recursive actions/variables, tile grids,
  joints, servos and COM remains incomplete.
- Movement servo targets and gravity: canonical source checkpoints; frozen
  acceptance and visual/code authoring parity remain open.
- Pursuit, wander, Bounce walls, pulse and glides: canonical movement reads/writes
  committed; downstream actions, authoring and migrated trace acceptance open.
- Spin and floor: canonical movement-side reads/correction committed; mass-center
  rotation, all parent configurations and inherited floor acceptance remain open.
- Collision and one-way geometry: open, retaining existing planar body support.
- Joints and axes: endpoints, limits, motors and velocity conversion open.
- Authored servos and COM/torque: XYZ servo action admission committed; mass-center
  geometry, inertia, torque and editor admission remain open.
- Sleep and islands: migrated-state golden acceptance open.
- Animation and tweens: vertical channels and canonical admission open.
- Tile rendering, picking and collision: coherent canonical admission open.
- General rendering and picking: transform door flipped on branch; all consumers
  and interaction parity remain open.
- Camera world surfaces: follow, offsets, bounds, shake and pitch open.
- Touch and position bridges: world-coordinate admission open.
- Editor drag, snap, reparent, painting and asset placement: conversion open.
- Nested rules, spawn and presets: typed recursive admission open.
- Typed position variables: open; arbitrary scalar/name guessing is forbidden.
- Persistence, history, saves and links: migration and golden acceptance open.

No whole positional surface is closed or waived as positionless by this entry.
Screen projection, screen pixels and asset-local raster pixels remain distinct.
The inventory inherits prior audits; it is not a new full source audit.

### Closed merge and migration gate

project.js is unchanged: publishes 17 at line 97, rejects unsupported data near
145-146 and normalizes to 17 near 299/301. No automatic conversion, schema 18
acceptance, new-project ground or migration golden traces are wired. Main and
live Pages have not received any branch source. No PR or merge was submitted.
Migrated projects must receive no new floor. Only new projects receive ordinary
removable Z=0 ground with authored color. Existing planar body-on-body vertical
support survives; only a new volumetric stacking solver is excluded.

Both supplied reports were read. The third-run page-realm mounted capture recipe
was retained, not re-derived. The standing workspace was not opened or modified.
No storage backup, instrumentation, migrated live trace, key jump, landing proof,
restoration, reload/restart equality or fresh fingerprint is claimed. Canvas
appearance was not verified. No physical phone or gamepad was exercised.

The run has durable implementation checkpoints, not a coherent release. The
remaining conversion is incomplete; no authentication, source-access or commit
permission blocker was observed. Continue on this branch and keep main green.


## 2026-12-11: Thirteenth Z-core branch checkpoint, release gate still closed

The branch is not green. Main was not merged or edited. This run advances
`z-core-cutover`, starting at `6d81559a9bc31b5c65c13f31d8e29ac77871bbbb`.
At source checkpoint `3327c6aa9c7da26c43da57d72c3e30916c38c360`, Actions run
https://github.com/thefoundationsofgaming/gkiln/actions/runs/48928156153
reports 2488 tests, 2110 pass, 378 fail, zero cancelled, skipped and todo.
The start was 2483 tests, 1875 pass, 608 fail. Failures fell by 230.
All ten cutover contracts pass. Four additional canonical animation contracts
and the explicit old-record transport equivalence pass. This is not migration
or whole-record acceptance. No shell or local Node execution occurred.

### Ordered implementation and acceptance checkpoints

- `2f0518ec9d6f73e431169af258cafb782616f0fb`: Canonical mass-center spin.
- `475a14c60165eff556a707ee05f0e725eb1ea69d`: Freeze old movement/servo admission.
- `352f9e5f3c9c926f547df691e4edb2ef960c36db`: Use codec admission for authored transport.
- `c5d676058bb1331f3d8ded471d45d1ca343d9831`: Oracle attempt retained a prefix; superseded by exact repair.
- `253b2459618ea44f1bf62a8401f5679cc0dd70c2`: Exact oracle repair and old-record transport proof.
- `8cff9604b28c312071d494770891eccf1df992f8`: Collision/one-way canonical motion bridges.
- `637ebf8b9e971cc0ecf58cdf9a0092c6f21b9e70`: Canonical collision geometry fixtures.
- `c74e0ad6c51f737c21e6be19a06bde16101cb43c`: Freeze old joint admission.
- `3a3cc0aa4c6e4f68e5edb3ee2567942aa2b14b39`: Route joint transport to codec admission.
- `1351d2810a98c603ebdfc68bc4aaaff0a5f38869`: Canonical joint endpoints/axes/motor bridges.
- `e5172e72187e945f7e9428857efdd732ecd96a24`: Canonical COM acceptance fixtures.
- `5da30071f2c89645929646681f632a4a7e76928c`: Old transport tests use codec admission.
- `ecd3cf1c691642150aebc906977a88c1a7e4893f`: Canonical sleep speed/travel/orientation.
- `b8d40d0ee30425a1330880b67b2463b3011b8da8`: Canonical sleep/island fixtures.
- `abcc86ab8193821ed2d9edbd1c686d81da9e5025`: Canonical local glide fixtures.
- `16e322337afe277aee34b6a8c77d0e187e95d29d`: Freeze old animation admission.
- `1630ab09498077f370cffa73b3bc23b1371fc6c1`: Route animation transport to codec admission.
- `118fa87159d143c3b1c1a22a56aab44cc5ff7b35`: Native animation Z/scaleZ and Y orientation.
- `8afff439c50c19e8d6b1e695ee8471a82320cedc`: Four new canonical animation contracts.
- `562007dd4e68dd97e6b1e8931d1ad0f8686c9d2b`: Canonical tile collider centers.
- `fd11677deb8a44e5f898f5d5235c333abf908c88`: Canonical tile world fixtures.
- `9cfe848fc08c61a10df8d579cb1c7c1a366de917`: Canonical targeted action fixtures.
- `3327c6aa9c7da26c43da57d72c3e30916c38c360`: Independent frozen old-door equivalence.

### Coordinate invariants and deliberately unchanged surfaces

Mass-center spin now writes rotation.y and orbits position.x/z with scale.z,
retaining independent Y. Collider part centers are asset-local raster points.
COM and inertia work in the projected plane with unchanged arithmetic.
Collision correction, velocity response, traction and angular sweeps use the
canonical authored bridges. Existing planar body support remains; no new
volumetric stacking solver was added. Narrow-phase and local-top one-way
geometry remain projected XY. That is not a runtime old-chart branch.

Joint endpoints and axes retain finite XYZ; the existing planar constraint
solver receives projected X/-Z. Kicks write vx/vz, corrections write x/z,
hinge angles use rotation.y and reflection uses scale.z. Public gizmo points
and axes remain explicitly projected XY. Broad joint/editor acceptance remains
open. Sleep measures canonical speed, relative travel and Y-axis rotation;
island identities, adjacency, wake reasons and deterministic ordering are
positionless and unchanged. Its adapted rest/island contracts pass.

Animation reads/writes native z/scaleZ and rotation.y, keeping independent
y/scaleY. Playback never basis-transports authored values. Easing/time/color
sampling is positionless; sprite source rectangles stay asset-local raster XY.
Tile virtual collider row centers use negative Z. Tile indices, brush recipes,
atlas source pixels, projected culling and inverse raster-cell picking do not
rotate. Adapted tile tests pass, not tilted camera or full editor acceptance.

### Old-schema boundary and broken-assumption changes

`schema17-authored-codec.js` freezes the old movement, servo, joint and
animation copiers for one-time authored transport. Runtime never imports it.
Animation shares only the positionless easing table. Old canonical-only
animation properties still reject. Camera admission remains to separate when
its runtime contract changes. The project codec itself is untouched.

No test was removed or disabled. Existing test changes and reasons:

- `z-conjugated-transform.test.js`: direct production assertions now feed the
  same old fixture records after canonical transport; frozen data/arithmetic
  stay intact. Old {x:0,y:11,z:-1} equivalence is re-homed to schema 17 transport
  acceptance. Whole-project schema acceptance is still pending migration.
- `z-core-canonical-transform.test.js`: both production doors receive canonical
  records; independent frozen pre-run arithmetic replaces the obsolete old
  production-door call. All old fixtures, 180-level context/geometry comparisons
  and collapsed-scale proofs remain.
- `collision-shapes.test.js`: hand-derived projected fixture coordinates map to
  XZ, orientation Y and height scale Z; raster dimensions and decisions unchanged.
- `center-of-mass.test.js`: gravity, servo, joint, glide and world-pose fixtures
  enter canonical coordinates; hand-derived raster mass and projected answers stay.
- `z-up-authored.test.js`: old fixture admission uses frozen codec copiers instead
  of newly canonical runtime copiers; payload expectations and rejection unchanged.
- `sleep.test.js`: canonical support/gravity/servo/glide fixtures; exact-rest
  snapshots now include every XYZ pose/velocity component and rotation.y.
- `glides.test.js`: local interpolation labels swap Y/Z and dy/dz; scalar samples,
  queue behavior and independent-axis values stay. These are not projection traces.
- `tilemap.test.js`: canonical map/body transforms, projected expected heights;
  all cell, atlas, pointer and culling fixtures remain raster/screen coordinates.
- `action-targets.test.js`: local action Z/Y labels and reads follow the canonical
  contract; screen placement stays XY. Envelope test now names canonical selector
  absence/current schema, not old-chart byte identity.
- `animation.test.js`: inherited tests unchanged; four new contracts prove height,
  scale, independent depth, Y rotation, deterministic replay and old rejection.

### Per-surface inventory at this checkpoint

| Surface | Current boundary |
| --- | --- |
| Transform door/oracle | Canonical production and frozen equivalence pass; inverse/spawn/baseline suites still open |
| Collision and one-way | Source bridges converted; geometry suite passes; compound/physics/rolling acceptance still red |
| Joints, axes, motors | Source bridges converted; 42 inherited joint failures need conversion/diagnosis |
| Servos, COM, inertia, torque | COM suite passes; servo actions/anchor/local-space and editor parity still red |
| Movement authoring | Native glides and targeted-action tests pass; inspector/rules controls still use old fields |
| Sleep and islands | Source norms converted and adapted suite passes; migrated-state goldens still missing |
| Animation and tweens | Native XYZ/scaleZ/Y rotation and four new contracts pass; editor/full inventory still open |
| Tiles | Canonical collider centers and adapted suite pass; tilted/deployed editor proof still missing |
| General rendering and picking | Shared transform door only; editor/world picking inventory not closed |
| Camera world surfaces | Follow, offset, bounds, shake, pitch and inverse acceptance still open |
| Touch and position bridges | Not converted in this run |
| Editor drag/snap/reparent/paint/assets | Not converted in this run |
| Nested rules/spawn/presets | Target dispatch accepted; nested/spawn coordinate inventory still red |
| Typed position variables | Not converted; no name-guessing heuristic permitted |
| Persistence/history/saves/links | Whole typed admission, migration and golden traces still open |

The 378 failures at the source checkpoint are not waived as old assumptions.
Each remaining surface still needs source and acceptance diagnosis together.
Failed-file counts are retained in the build report, not a claim of release.

### Preservation and next gate

No migration is wired, no schema increase, no new-project ground and no migrated
golden were added. Existing projects must receive no authored ground/floor.
Only newly created projects may receive ordinary removable Z=0 ground with
authored color. Unknown-schema rejection must stay honest. Main remains
`1fae8a6270eb61aef9c0caa482466457e603a7ea`.

The standing workspace was not opened or modified. No pretest backup, migrated
mounted trace, jump/landing proof, instrumentation or restoration occurred.
The third-run capture recipe was read and retained, not re-derived. Live proof
still waits for coherent green migration and an actual branch deployment; never
substitute main. No canvas appearance, physical phone or gamepad proof is claimed.

All accepted changed source/test files matched complete intended content at
immutable commits. One retained-prefix oracle edit was detected and repaired
by exact full-text replacement; the malformed checkpoint was not accepted.
GitHub API truncation was recovered through authenticated whole raw-file reads.
No unresolved sign-in, source-access or commit-permission blocker occurred.
The coordinated conversion remains unfinished within this run, not blocked
by GitHub. Continue on the isolated branch; merge is a separate owner decision.


## 2026-12-12: Z core run fourteen branch checkpoint

Branch not green. Work remains isolated on `z-core-cutover`; main is unchanged
at `1fae8a6270eb61aef9c0caa482466457e603a7ea`. This is not a release or merge
acceptance. The measured checkpoint at `aec996e776718a0aa0beeda8723237a1a8f625a7`
is 2491 tests, 2482 pass, 9 fail, zero cancelled, skipped or todo. It started
at 378 failures. Run: https://github.com/thefoundationsofgaming/gkiln/actions/runs/48938083686
A later focused runtime-independence fixture admission is committed separately;
its result must be measured rather than inferred. Three native spawn tests were
added; no test was removed or disabled. All ten cutover contracts and both
re-homed frozen oracle proofs pass at the measured checkpoint.

### Source and acceptance inventory

Camera authored transport is isolated from runtime validators first, preserving
schema 17 codec admission without adding an engine compatibility flag or branch.
Fixed and runtime follow targets use the canonical hierarchy composer. Their
root identity repair is explicit. This is not full camera conversion: authored
XYZ camera channels, offsets, bounds, shake, pitch and inverse remain open.

Compound collision, one-way support, drop-through, physics, angular impulse,
rolling, mass, joint, servo and movement harnesses now admit original positional
fixtures through the canonical door. Contact thresholds, timing, exact values,
identity and projected expectations remain. Existing planar body support is
retained; no new volumetric stacking solver is claimed. Screen pixels, collider
solver rows, raster masks, easing, flags and scalar tuning are positionless or
projected data and are not blindly remapped. This does not waive their containing
world-position bridges.

Spawn offsets, captured template placement, endpoints, world/local birth velocity
and public builder use native XYZ. Omitted Y offset preserves captured depth;
explicit depth placement respects collapsed-axis solvability and atomic rejection.
Three independent native depth/height contracts supplement inherited fixtures.
Recursive position/scale queues, rule births and mounted checkbox fixtures now
use canonical positional leaves; string/numeric variable semantics are positionless.
Typed position variables and whole authored transport inventory remain open.

Selection alignment writes projected inverse height back to native Z while
preserving Y depth. Painting fixtures retain asset-local raster strokes. Servo
target fields and overlays use native XYZ with projection only at display. Joint
endpoint/axis controls expose XYZ and preserve depth during attachment changes.
Mounted scale defaults, separate factors and uniform relinking use XZ and do not
overwrite independent Y. These are focused converted surfaces, not complete
editor acceptance. Drag, snap, reparent, placement, paste, rotation, scale and
remaining move-rule controls still require coordinated conversion. Renderer,
picking, touch/world-position bridges, persistence, history, saves, exports,
links and inherited whole-tree conjugation remain open.

### Exact remaining acceptance boundaries

At the measured checkpoint, editor-snapping has six failures: runtime-independence
fixture admission at line 223 and five isometric create/parented Move cases near
line 585. The former receives the following focused fixture commit. The latter
still reaches old XY writes in editor-state addNode and moveNode near lines
532-556; screen grid math must remain distinct from native model writeback.
The frozen standing baseline near tests/z-core-baseline.test.js:462 still runs
old codec data through the changed production runtime and changes Wall color
too early. Frozen workspace bytes and expected trace were not rewritten.
Two integration cases near tests/z-core-integration.test.js:52 and :100 retain
exact affine equality failures: native structural coefficient index 6 is -0
while the six-value old reference expansion supplies +0. Other shown values
match. No tolerance, signed-zero normalization or assertion removal was used.

### Migration, deployment and proof remain gated

editor/js/project.js remains unchanged. No schema 18 automatic migration,
new-project ground or per-system migrated golden package is wired. Unknown
schema rejection must remain honest. Existing projects must receive no floor.
Only new projects later receive removable authored-color Z=0 ground as data.
Green tests alone do not substitute for coherent runtime and whole inventory.

The standing Wall, Slider, Corner workspace was not opened or modified. No
pretest storage backup, mounted migration trace, jump/arc/landing proof,
instrumentation, restoration or reload/restart hash verification occurred.
The supplied third-run capture recipe remains required and was not re-derived.
The branch workflow directory inspected contains only ci.yml, which runs tests;
no workflow-provided branch deployment was found there. Live proof waits for
a valid branch deployment or a separate owner-approved merge, never main as
a substitute. Canvas appearance and physical phone/gamepad operation are not
verified.

### Ordered immutable implementation and fixture ledger

1. `8ccf99393a55fd816048faa088e7ca1c5f3e3cc7` Freeze camera admission at the schema 17 codec boundary  Preserve old XY camera validation independently before authored basis transport. Zoom, shake strength and time constants are positionless. Runtime camera validators remain unchanged.
2. `6e02bbf490d6f7ae7e576dfbd0c354ee0deb0206` Isolate authored camera transport from runtime validation  Route old camera settings and actions through frozen schema 17 admission. No runtime compatibility flag or engine branch.
3. `7a823859474c1911d13e2287ee0b6281536a5316` Conjugate initial compound collision and sweep acceptance  Broken assumption: initial compound fixtures entered canonical transforms and movement with old XY positions, Z angles and vy. Map fixtures to X,0,-Y and native vz; project reads back to the same hand-derived planar answers. Asset-local parts, projected geometry rows and screen controls remain unchanged. Inherited fixtures after the initial sweep block remain pending. No tests removed or disabled.
4. `3c06c17fc792d80f666cbee02f6cc3d8b7e46ff0` Conjugate linear physics acceptance at canonical doors  Broken assumption: linear response fixtures passed old XY positions, scaleY, Z angles and vy into flipped runtime doors. Map fixtures to canonical X,0,-Y, scaleZ, Y rotation and vz. Read projected values back for unchanged hand-derived distances, mass splits, bounce and friction. Asset geometry remains local raster data. Angular, traction and servo blocks remain explicitly pending. No tests removed or disabled.
5. `33bdac44ea9b9373c0ecd2fda59127ae2c82e487` Conjugate rotational compound sweep acceptance  Broken assumption: rotational sweep fixtures continued using old Y height and Z rotation after canonical composition flipped. Use canonical fixtures and Y angles, convert parent scale and servo and joint endpoints. Keep raster-local collision parts, projected sample rows, bounded angular intervals, unchanged contact expectations and determinism checks. No tests removed or disabled.
6. `b5b895781c56d85c4ea9e8cc27e9c132200296cf` Conjugate angular impulse and inertia acceptance  Broken assumption: angular acceptance still authored old XY positions and velocities and Z rotations at canonical production doors. Use canonical fixture positions, Y rotations, scaleZ, negative-Z gravity and native joint endpoints. Hand-derived torque signs, inertias, projected one-way normals and scalar spin remain unchanged. Local collision parts stay raster-local. No tests removed or disabled.
7. `930234e99108908c30f74fe7ae7a7b6099b9a2f4` Conjugate planar one-way support acceptance  Broken assumption: one-way fixtures authored old XY world height and vy at canonical doors. Use X,0,-Y fixtures, negative-Z gravity, Y angles and projected readbacks. Preserve existing planar body support, one-way face arithmetic, mass sharing, collision events and local raster parts unchanged. Drop-through dependent fixtures are next. No tests removed or disabled.
8. `786bc0559b58cc0205df1d09eb17155091c39fa9` Conjugate drop-through support and queue acceptance  Broken assumption: drop-through inherited fixtures wrote old Y positions and vy and requested XY glide leaves at canonical runtime doors. Convert only world positions and motion to canonical Z and dz. Preserve countdown frame counts, clearance, ordinary solid support, queue limits, rule dispatch and projected expected distances. No tests removed or disabled.
9. `b881a1b4ca6956df04de263a404167f127b71ce7` Conjugate traction and planar rolling acceptance  Broken assumption: traction fixtures placed floors and wheels using old Y height after canonical geometry cutover. Convert fixture positions and motion, Y spin reads and hinge world anchors. Keep no-slip equations, scalar spin, mass and impulse budgets, collision gates and asset-local part data unchanged. Existing planar support is required, not waived. No tests removed or disabled.
10. `ed596b1fe16414833cc8472da52406946194762d` Conjugate compound gravity sensor and event fixtures  Broken assumption: inherited response and collision-event fixtures still supplied old XY world positions, gravity and movement leaves through canonical doors. Conjugate fixtures and read back projected X and negative Z without altering analytic answers, impact thresholds or event counts. Mounted old authoring controls and codec-only detachment tests retain their actual current field contract pending editor conversion. Local raster parts stay unchanged. No tests removed or disabled.
11. `747219b7b17a72fac6351b16fe201565372b7e78` Conjugate part membership collision acceptance  Broken assumption: vertical one-way membership tests and shared collision fixtures still used old Y and vy at canonical doors. Use canonical fixture positions and velocities with projected readbacks. Layer names, filters, local part offsets, impact thresholds and team admission are positionless or raster-local and remain unchanged. No tests removed or disabled.
12. `7124ca4dc0119702f5980515ca32f32525a37ef1` Conjugate mixed-mass and spun compound acceptance  Broken assumption: mixed-mass contacts and spun geometry fixtures still used old XY world state and Z rotation after composition flipped. Use canonical fixtures, Y angles and projected negative-Z reads while preserving scalar mass shares, torque expectations and local part inertia recipes. Existing planar support and event admission remain required. No tests removed or disabled.
13. `1ad9ab88c2ba748e895aadb7823918cc1d64ccb7` Conjugate rolling resistance and tilted contact acceptance  Broken assumption: rolling resistance fixtures authored floor height, tilted angles, gravity and tangent velocity in old XY after canonical composition changed. Map positional fields to X,0,-Y and Y angles; retain the same hand-computed braking, energy, no-slip and timestep arithmetic in projected reads. Asset-local mass offsets and scalar coefficients remain unchanged. No tests removed or disabled.
14. `c158c3f7176c5fabea2c54b40698c015777263d0` Conjugate physics servo profile and integration acceptance  Broken assumption: servo fixtures supplied old two-axis targets to canonical XYZ admission, yielding null physics before profile tests ran. The fixture factory now transports projected old target samples once into native XYZ. Conjugate gravity, parent rotation, velocity readbacks and glide coordinates. Preserve target-distance, speed, acceleration, no-overshoot, collision authority, detached capture and replay assertions. No tests removed or disabled.
15. `eade57b4562aac0437406376eb2e0c6c8b94233e` Conjugate COM servo anchor acceptance  Broken assumption: COM anchor acceptance supplied old XY marks, parent world transforms and drift records to canonical XYZ validators and composition. Conjugate authored fixture records once. Preserve the analytic affine observations, COM radius, origin orbit, caps, sleep, detachment and replay assertions. Collision-part mass samples remain asset-local raster data. No tests removed or disabled.
16. `8670b411377b45d181ac2ad5142c5008c6d20e65` Conjugate local servo frame acceptance  Broken assumption: local servo fixtures used old XY targets and parent transforms at canonical XYZ runtime doors. Conjugate authored world and local marks, scale axes, rotations and velocities. Keep independent affine projected answers, carry versus correction caps, collision authority, rule retargeting, captured recipes and deterministic continuation unchanged. No tests removed or disabled.
17. `64f18665e44a2c3ed405778a44c5855bf999c170` Conjugate servo retarget and tuning acceptance  Broken assumption: servo action fixtures and presets supplied old two-coordinate targets to canonical XYZ admission. Use explicit canonical targets and projected state observations, preserve tuning, reference identity, three-state flags, actor scope, queues, sleep and replay. Invalid coordinate coverage now checks each XYZ axis and current diagnostic. Mounted controls remain real handlers, not stubbed. No tests removed or disabled.
18. `140e06aed9c06be146278e9c485008671ad5b6d1` Conjugate distance and slider joint acceptance  Broken assumption: distance and slider fixtures authored old XY positions, endpoints, axes, gravity and velocity at canonical doors. Transport fixture records and retain projected jointPoints and jointAxis observations and hand-derived equilibrium distances. Screen-space editor addNode points stay screen XY. Scalar travel, masses, springs and motor-free constraints remain unchanged. Hinge and motor fixtures are the next knot. No tests removed or disabled.
19. `8c6a144b7126f5150b0700037244d1458f73d607` Conjugate hinge motor and stop acceptance  Broken assumption: hinge, rail-motor and limit-rebound fixtures used old XY endpoints, gravity, velocity and Z rotation at flipped production doors. Conjugate authored fixtures, use Y orientation and negative-Z projected observations. Retain analytic torque, travel, stop restitution, motor units, collision authority, scalar energy and projected gizmo assertions. Screen creation points and matrix rows remain projected XY. No tests removed or disabled.
20. `f3a0bf74fa5fc02644010567aab6dfd1cf981bfc` Preserve zero in canonical joint fixture admission  Broken assumption: reflecting a zero fixture coordinate manufactured negative zero before JSON codec round trips. Preserve zero at fixture admission; retain all exact round-trip assertions and canonical runtime arithmetic.
21. `cab64a3a4a17d8122a7f34d860247cf4a68056da` Keep zero velocity exact in unused servo fixture  Broken assumption: negating a zero old-chart velocity manufactured signed zero in the native fixture. Use literal zero for absent vertical motion and keep the bit-identical unused-support assertion.
22. `db7f45720d41a91dcebebb949c5e054e493ac810` Conjugate movement acceptance fixtures to native plane  Broken assumptions: drift, bounce and wander samples entered flipped runtime doors in the old XY chart. Admit them in XZ with reflected vertical motion and retain all travel, boundary, heading and scalar pulse expectations.
23. `e885ca6d209c10e1b2ab648714930664ee69f539` Keep native joint zero leaves representation stable  Broken assumption: mechanically reflecting literal zero authored endpoints and velocities introduced negative zero, unlike original fixture admission and JSON round trips. Keep literal zero native leaves while preserving all exact codec and absent-joint assertions.
24. `478b45965de1fdf5a0a084788e7057190c1b0e1e` Use canonical composition for fixed camera target  Conjugate fixed follow target traversal through composeWorldTransform. The returned view remains screen pixels; authored positions, rotation and scale no longer pass through an independent old XY traversal. No runtime compatibility path is added.
25. `c15e9dd831f07612a0614deed5b12bafc143b652` Use canonical hierarchy at runtime camera follow boundary  Conjugate the follow-target world traversal through the shared composition door after camera transport isolation. Smoothing, bounds, shake and move channels remain projected pending their separate authored XYZ conversion; no claim of full camera inventory completion.
26. `f2d43ef859af68c49d6e111f9e1b63d9e3dd79cf` Admit camera follow fixtures through canonical transforms  Broken assumption: followed nodes and parent transforms still authored old XY positions, Z rotation and Y scale after canonical composition. Conjugate only node world fixtures; retain projected smoothing, offsets, bounds, shake and pixel expectations without pretending those authored channels are yet converted.
27. `7ce08e31a8712191ebe9ae8a512aa6f64b3295df` Conjugate input hit fixtures without changing pointer pixels  Broken assumption: touch hit-test scene fixtures entered the canonical composition door in old XY coordinates. Move node positions, ancestor scales and rotations to native XZ. Pointer samples, projected world observation pairs and gamepad axes remain unchanged; native touch XYZ inverse is a separate open source boundary.
28. `fa2c7b16a035b8842d0d2560768a0c1e882317eb` Seed fixed camera traversal with explicit identity  Repair the canonical traversal root: composeWorldTransform requires an explicit projected parent identity rather than null. Keep the shared canonical door and all downstream hierarchy semantics.
29. `f4179a7237278c12c258a5ad9263253716e93ebb` Seed runtime follow traversal with explicit identity  Repair canonical target traversal root admission to the shared composition API with its explicit identity matrix. No old-chart fallback or validator coupling is restored.
30. `a0414c87e1f8c4c3a9aec4146ec76f2af9d92910` Conjugate projected selection alignment writeback  World AABB alignment is a projected geometry operation. Reflect only its inverse-parent vertical coordinate into native Z, preserving independent depth Y and parent-before-child transaction ordering. No screen, raster or scalar alignment thresholds change.
31. `afe5b8919c6b23080f7048ead9d42fa01131ddf1` Complete native wander heading observation  Repair an incomplete fixture rename: the final wander heading inequality still referenced the removed old Y local. Observe native Z and retain the same independent nonconstant-heading inequality.
32. `e79e63cb9a90c84ed5fb931848cdcf7a8b7dde3b` Conjugate painting scene fixtures while retaining raster strokes  Broken assumption: scene-space brush fixtures used old XY transforms through the canonical drawing matrix. Conjugate only node world position, angle and scale. Asset-local stroke samples, panel pixels, pointer pixels, inverse assertions and history boundaries stay unchanged.
33. `b95acec0f6eb47ce5c0da10cc8ab169dd0092ee4` Conjugate fixed camera project fixtures to native plane  Broken assumption: the project camera acceptance fixture authored vertical Y and Z rotation through the converted camera world door. Use height Z and Y rotation while preserving exact negative-position, viewport and parented pixel expectations.
34. `c9ae748a719c0029937ed29331813fd39fbd1f6c` Conjugate recursive queue position fixtures at native admission  Broken assumption: shared queue segments omitted native dz while supplying old dy. Use native XZ move records and Y rotation fixture observations. Preserve FIFO, cap, loop, label, preset identity, recipient order and exact timing assertions; scalar queue administration remains positionless.
35. `788f2e732d1966c6759ddb04b9d0d7b0858e9990` Conjugate recursive scale channel acceptance fixtures  Broken assumption: scale channel samples still supplied old planar Y scale to canonical admission. Use Z scale without reflecting positive size. Preserve channel-sharing, cap rejection and inspection assertions; queue administration and scalar durations remain positionless.
36. `a9c67041e14df9279c0ecb8cf97fa7978de33c2a` Conjugate spawn offsets landing and birth velocity to native XYZ  Spawn builder and runtime use native XYZ offsets and velocity. Compose points and vectors through canonical affine geometry, solve parent plane and depth before birth, reject collapsed parents atomically, and retain deterministic whole-subtree and joint-cap admission. No schema switch or old-chart runtime branch.
37. `bd14dc2a597ce3cedcc715da5e8aab608d7ba93e` Preserve captured depth when spawn depth offset is absent  Keep the transported independent-depth contract: omitted native Y offset leaves captured template depth intact. Explicit native Y requests depth placement. A collapsed depth axis can represent zero displacement but rejects nonzero depth; planar landing remains independently solvable.
38. `f6f406ba58ba4204a358a805cdf1532dbf336d5b` Conjugate spawn placement and velocity acceptance fixtures  Broken assumptions: birth offsets, initial velocity, ancestor world transforms and projected drift observations still used the old XY chart. Conjugate native fixtures while keeping independent leaf-to-root point arithmetic and all hand-derived projected answers. Captured old depth becomes independent native Y and stays preserved; raster and identity assertions remain.
39. `603fa700b9fa6619ca33658b8f46dfa34ad085e3` Conjugate rule birth and parent acceptance fixtures  Broken assumptions: spawn offsets, parent fixtures, move queues and copied rotation still entered canonical doors in old XY. Admit native XZ fixtures and reflected velocity while retaining independent projected landing, timing, ordering, singular-parent and identity expectations. Editor click API samples remain unchanged and are separated from exact runtime fixture admission.
40. `86e5b6c0ba40fd92e481c8e46cb1f4f08a9229a2` Conjugate captured birth recipe endpoints and queue fixtures  Broken assumptions: inherited recipe endpoints, slider axes and birth queue samples used old Y leaves. Use native XZ endpoints and dz admission, preserve literal zero and retain namespace, remapping, cap, subtree, warnings and exact codec assertions. Identity and cap logic is positionless.
41. `677803bdf2809077bd903ec94279d1b105ecfacc` Add independent native spawn depth and height contracts  Add native XYZ offset and velocity proof, plus collapsed-depth admission and atomic rejection proof. Expected values are hand-derived native coordinates. These extend coverage rather than replacing inherited projected birth or identity tests.
42. `374b715e4b4276d9a405220f0bb8557384cfa8ad` Admit compound birth velocity as explicit native XYZ  Broken assumption: the inherited compound spawn case passed a two-axis velocity to the new native XYZ birth contract. Add absent depth and height as literal zero; retain collision stop, detached parts, queue-cap and destroy assertions.
43. `e7ffad201d609908b72c548ac635f20cd31e29a2` Conjugate mounted queue checkbox samples to native position leaves  Broken assumption: checkbox parity fixtures authored moveBy dy and moveTo y through native validators, so no rule existed to render. Use native dz and z while retaining actual mounted checkbox events, codec equality, unchecking and error assertions. String and numeric variable semantics remain positionless.
44. `a0fa3ef4c691edfd633b6d62f3d188945737395d` Keep integration old-chart oracle independent of canonical production  Broken assumption: inherited integration proofs called the now-canonical production composer as their old-chart reference. Freeze the existing old expression order locally, retaining every fixture, 120-step and 240-step sequence, signed-zero comparison and affine equality. Production canonical composer remains the actual side.
45. `660a21d6d7b32430cc5ad07e39bde2f015e81eae` Admit frozen spawn fixtures once at canonical runtime boundary  Broken assumption: frozen old-chart spawn inputs were passed directly through flipped production doors. Keep fixture declarations, frozen arithmetic and schema17 proof unchanged; transport actual runtime tree once after expected values are calculated, and compare projected canonical outputs with exact Object.is checks.
46. `e36c8c02f94fa6cfe01f638b4fb7f3b724573234` Conjugate inverse harness admission without changing frozen arithmetic  Broken assumption: inverse proofs passed old-chart transforms and scale fixtures through canonical production composition. Transport only actual inputs at that door; keep 180-level fixture data, frozen composition, collapsed-subspace predicates, exact arithmetic and input immutability assertions unchanged.
47. `146dcc78918534cbc8b9ce371b98dc3ff423813b` Rehome additive geometry and collapse fixtures in canonical chart  Broken assumptions: old independent-Z geometry was passed through native composition, and an inherited collapse test still called Z independent depth after Z became planar height. Transport original geometry samples once; conjugate the independent-depth scenario to native Y while preserving exact canvas outputs, zero-scale and partial-subspace invariants.
48. `22067a612a6099a39ec297e9c93d5883859f8436` Admit frozen gravity and servo traces through authored transport  Broken assumption: frozen old-chart force fixtures stepped directly in canonical production. Preserve all fixture declarations, frozen compose/kick/steer arithmetic and every timestep. Admit only actual live records once, then compare native state against independently mapped frozen expected values with exact deep equality. Existing native floor and overflow cases remain unchanged.
49. `1fc8c746e966dbe41693eba226d7fed7942b7186` Expose native XYZ servo targets through mounted authoring  Servo attachment and rule authoring share finite XYZ targets. Add missing native Z fields, keep independent depth Y editable, and make default examples valid native records. Sibling edits continue reading latest nested data atomically. No new dock or alternate runtime chart.
50. `918d09357f15bfdf3c572a8bc5d2092e8bb233ff` Project native servo target height at display boundary  Servo target overlays consume native XYZ. Project world Z to screen Y; local targets use the canonical parent projected matrix with negative local Z. Independent depth does not become raster height, and the overlay never mutates authored targets.
51. `c401a0120a315b05bc153d8de7c4fa6a020d5698` Conjugate mounted servo and target overlay acceptance fixtures  Broken assumptions: mounted servo fixtures supplied old two-axis targets and old world crosshair transforms. Exercise native XYZ fields and code builders, preserving sibling-edit/invalid-input semantics, exact firing parity and independent projected marker coordinates. Raster COM and screen camera samples remain unchanged.
52. `cc51abe5f9c36ecab65360c879ff46d31dcb252c` Author native XYZ joint endpoints and slider axes  Joint controls expose XYZ, preserve all coordinates when changing endpoint attachment, and create world anchors from full canonical origins including inherited depth. Default distance offset is native positive height. Gizmo points and axes remain projected drawing geometry, not authored coordinates.
53. `f08c873d84d5951d49047ff0a27ed17ee48e841e` Conjugate mounted joint origins and exercise independent depth  Broken assumptions: panel fixtures used old XY model positions and omitted native height. Admit X,0,-Y at the model door. Hinge endpoint edits now prove independent Y depth and Z height while exact code parity, angular limits, motor units and projected arrows remain. No assertions removed.
54. `6f712bba28ce70983e404db4ddf8e9ee39962cf7` Admit transformed crowd alignment fixtures in the canonical chart  Broken assumption: crowd fixture passed old Y positions, Z rotations and Y scales through canonical composition. Preserve original screen geometry with X,0,-Y, Y rotation and Z scale at fixture admission. Alignment/distribution outcomes, fixed extreme centers, independent world measurements and selection semantics remain unchanged.
55. `d2aec8c2af254ab0d05bc389adfaf02fb6db32cc` Conjugate oriented negative-touch acceptance geometry  Broken assumption: the negative-touch oriented fixture rotated about old Z and moved old Y after the collision world door became canonical. Preserve the original oriented separation, overlap and inclusive circle-contact samples with Y rotation and negative-Z screen vertical. Conditions and contact thresholds are unchanged.
56. `6491f2d32f83dd1b7bce24ea4d68ec3f4829c25e` Author canonical XZ scale actions through mounted controls  Scale action defaults, separate factors, uniform relinking and fields now use native XZ, preserving independent depth. This fixes a production validation mismatch, not a screen or raster conversion. Move fields remain an explicit open knot.
57. `aec996e776718a0aa0beeda8723237a1a8f625a7` Conjugate mounted scale factor acceptance to native height  Broken assumption: mounted scale fixtures authored old Y factors through native XZ validators. Preserve uniform factors, separate axis controls, invalid factor rejection, easing, relinking and codec equality. Expect native Z scaling while depth Y stays one.
58. `1e48d1b0591e6093b05ce6b48764d930e4bdbf4e` Admit runtime quantization independence fixture in native coordinates  Broken assumption: the runtime independence fixture authored old moveBy dy through native validators, leaving no action. Admit its original screen positions at X,0,-Y and use dz. Compare the same projected 123,93 endpoint, exact render commands, whole runtime worlds and pause/resume behavior. No quantizer or tolerance is added to runtime.

Every accepted changed file matched its full intended text at an immutable commit.
Browser editor guard failures were recovered by direct full-text filling and
immutable readback. No unresolved source, sign-in or commit permission blocker
is claimed. Work remains unfinished within run capacity, not prevented by GitHub.
Continue the smaller remaining editor and exact-trace knots, then the full
inventory and migration gates. Merge remains a separate owner decision.

## December 12, 2026: run fifteen native editor and exact persistence checkpoint

The original eight failing cases are repaired on z-core-cutover. Placement writes
projected vertical back to native Z, preserving Y depth. The standing baseline
admits disposable old authored data at the test boundary without rewriting its
frozen bytes or expected traces. Independent affine depth and plane coefficients
use their structural zero arithmetic rather than zero normalization or tolerance.

Native editor source now uses rotation Y and scale XZ for planar gestures,
projected drag/paste deltas, explicit native Y depth, XYZ mounted channels and
canonical reparenting with collapsed-depth rejection. Mounted picking translates
negative Z. Existing planar support is not replaced by a volumetric solver.

Exact project JSON retains signed-zero tokens through export, workspace history
and detached behavior cloning. Player slots use the same exact writer. Position
variable reads expose optional native Z in the code API, shared rules and mounted
authoring, with atomic destination validation and independent native Y. Required
X/Y destinations remain; partial XZ mapping and old authored-leaf remapping remain
open. No legacy engine flag or compatibility runtime branch is introduced.

Per-surface inventory, not inferred complete from focused passing tests:
- Editor placement, planar gestures, native depth and canonical reparent source:
  converted in this checkpoint; the whole manipulation/caller inventory still
  needs review rather than a blanket completion claim.
- Exact project/history/behavior and player-slot persistence: converted at the
  named boundaries; whole saves, exports, links and inherited snapshots remain
  subject to full-tree review.
- Typed position variables: optional Z channel converted; full authored mapping
  and touch bridges remain open.
- Renderer/picking: shared canonical zero-pitch geometry and mounted translation
  are covered; full pitch, depth sorting and inverse picking remain open.
- Camera: full world XYZ, offsets, bounds, shake, pitch and inverse remain open.
- Remaining authored inventory and whole-tree inherited conjugation remain open.

Schema remains 17. No automatic migration to 18 or inventory migration goldens
are claimed. Existing projects receive no ground. New-project removable authored
Z=0 ground is still pending. Frozen oracle bytes/arithmetic and exact comparisons
remain binding. All tests remain enabled. Main is not edited or merged.

The standing workspace was not opened or modified. The branch workflow directory
contains only ci.yml and provides tests, not a branch deployment. Live migrated
proof waits for the separately approved merge if no valid branch deployment is
provided. No canvas visual, physical phone or gamepad verification is claimed.

Full immutable readback follows every accepted commit. A helper truncation was
resolved by reading immutable raw bytes, not by treating a 500-character excerpt
as the whole file. Earlier repeated joint fixture substring replacements touched
other snapshots before the intended motor snapshot was anchored and repaired.
Residual mounted scale reads were repaired and covered. An incorrect player-slot
writer import was exposed by CI and repaired to the actual shared export. None
of these intermediate failures is hidden as acceptance. No shell/local Node ran.

## December 12, 2026: sixteenth Z core source leg, migration still gated

This leg remains on z-core-cutover. Main is not edited or merged. A green source
checkpoint is not certification of the complete authored inventory or migration.
The native read checkpoint f523d0d483fea5d3dfed34cb6ee7345b0bc31495 has
2,521 tests, 2,521 pass, zero fail, cancelled, skipped or todo in Actions.
Subsequent shortcut and link acceptance belongs to the final run report.

### Real source work delivered

- src/transform.js projects the complete canonical affine chain into an oblique
  orthographic view. Zero pitch returns the exact existing projected record,
  including its signed zeros. Projection never changes distance scale or world
  geometry. The plane inverse rejects singular/nonfinite values. Quarter-turn
  view collapse fails explicitly. unprojectWorldPoint requires an explicit Y
  reference plane, default zero, because a screen point has no unique XYZ inverse.
- src/renderer2d.js renders tilted canonical matrices and stable global world
  view-depth order, while retaining the existing exact zero-pitch Canvas path.
  UI stays in the final screen pass. src/input.js picks the complete projected
  node plane after the full ancestor chain, including mirrored scale.
- src/play-camera.js has native XYZ target, follow, offsets, moves and bounds,
  pitch, and deterministic X/Z shake. Existing two-sample seeded shake order is
  retained. The native Z row evaluates in conjugated frozen arithmetic order;
  no rounding tolerance or zero normalization is introduced. Authored camera
  equality uses the exact writer. The existing editor camera group and action
  fields expose XYZ/pitch. Shortcut setters update native XYZ and authored zoom
  through the same public source functions as mounted controls.
- src/input.js exposes touch world XYZ on the explicit reference plane. Projected
  picking remains separate from that reference point and does not claim a hit
  node's depth. Screen pixels remain XY. Position and touch reads support any
  nonempty distinct subset of their native channels and validate all writes
  before mutating a variable. Missing channels remain absent in authored data.
- src/variables.js provides shared atomic coordinate read-unit multipliers.
  These are ordinary authored numeric mapping, never a runtime schema flag.
  Nonfinite inputs/products and overflow reject the entire write set. Z variable
  references rename with X/Y references. Shared rules and mounted controls carry
  the same mappings and remove a mapping when its source axis is removed.
- src/z-up-authored.js now transports old position-read and world-touch-read
  destinations to XZ with a native Z multiplier of negative one. Arbitrary scalar
  variable uses therefore retain the old numeric value and signed zero rather
  than receiving a negated height. Screen-touch destinations stay XY. These
  typed leaves are not yet whole-tree authored admission or codec migration.
- New actual-source acceptance covers multi-angle renderer/picking and touch
  queues, exact 121-step camera follow/shake samples, independent camera depth,
  native mounted fields, partial writes, scalar mapping signs and overflow.
  Raw and gzip play-link acceptance exercises exact native signs and read maps.
  Existing fixture data, goldenProject, goldenTrace and frozen arithmetic remain
  unchanged. Only the current neutral camera-envelope comparison was adapted.

### Updated remaining inventory, not certified complete

1. Renderer/picking: pitched production drawing and touch inverse now exist.
   Complete tilted tile, mounted editor manipulation/picking, diagnostics and
   visual acceptance remain to audit; focused geometry tests are not completion.
2. Camera: the first-class camera is native XYZ. renderer2d.js updatePlay/drawPlay
   still has the no-authored-camera projected helper route, and playCameraSession
   still has that separate projected session. Complete caller unification remains
   open before the coherent single-contract runtime can be certified.
3. Touch/position reads: native partial channels, atomic mapped writes and old
   scalar-preserving typed leaves exist. Complete inherited recursive authored
   traversal, presets, captured spawn templates and every consumer remain open.
4. Editor/authored callers: named XYZ, camera and destination controls are done.
   Full caller/manipulation, authored leaf and inherited whole-tree conjugation
   review remains open. A successful leaf test does not certify a whole surface.
5. Persistence: prior exact writer boundaries remain. Actual link raw/gzip paths
   retain signed numeric tokens. Complete history/snapshot/save/export/inherited
   data audit and tilted mounted player/link acceptance remain open.

project.js still publishes 17 at line 98, rejects unknown schemas at 146-147,
and returns normalized 17 at 300/302 in this source checkpoint. No automatic
17-and-older chain to 18, full inventory migration goldens, or migrated project
identical-state proof is claimed. No project received a floor. New-project-only
removable authored-color ground at Z=0 remains pending. Existing planar body
support is untouched; no new volumetric stacking solver or dependency is added.

Workflow directory was freshly read: only ci.yml, test-only on main and the
working branch, no branch deployment. Live migration proof waits for the
separately approved merge if that remains the deployment route. The standing
workspace and third-run page-realm capture recipe were not opened or changed.
No canvas visual or physical phone/gamepad proof is claimed.

Full immutable text comparison follows each commit. The initial renderer edit
retained an old prefix; immutable readback detected it and an exact replacement
repaired it. The first mapped mounted test used a sequence API while asserting a
single leaf; its setup was repaired with the existing single-action API. No test
was removed, disabled, normalized to zero, or relaxed with a new tolerance.

## December 12, 2026: run seventeen native source continuation

The renderer updatePlay and drawPlay paths now delegate every play session to
the same native XYZ camera source, including scenes without authored cameras.
The shared session retains fixed-center zoom and invalidates authored target
state honestly. Two pre-existing camera loop X expectations now describe the
native viewport center rather than the former projected-origin fallback.

Real tile editor grid and pointer callers use the projected plane inverse.
Mounted selection and translation use canonical planes and preserve independent
child depth. Servo target diagnostics carry native depth. These source changes
have focused actual-caller tests; they do not certify every pitched creation,
snap, rotation, scale, reparent or joint diagnostic path.

Preset snapshots and recursive recipe copies, captured spawn behavior/rules,
and inherited inspector batch comparisons retain signed numeric data. Shared
presets admit native height and ground action kinds. Sign-only inherited edits
are recognized without changing siblings. Actual birth and preset-tree tests
cover these paths, not complete old-authored whole-tree conjugation.

The ordinary JSON clone/comparison audit covered 52 production JS/HTML files
excluding tests and the frozen old authored codec. The identified numeric seams
now use the exact project-data writer: editor rule/condition/code observations,
movement queue snapshots/rejections, sleep authored/support signatures, drawing
draft history/publish, retained asset snapshots/detach, joint code/signatures,
and editor settings comparisons. The text UI clone helper was made exact but
is currently unused; no live text-copy effect is claimed for that helper.
String-only tile CSS escaping and the exact writer's own platform JSON calls
remain intentional. This scan is not certification of all persistence semantics.

New tests exercise signed drawing undo/redo, publish/catalog versions, save,
export, history, and queue snapshot/rejection detachment. The joint code writer
initially retained the platform writer's three-argument indentation call; five
existing mounted tests exposed missing formatting. The source call now uses
the exact writer's two-argument API. Assertions were not weakened. An earlier
added servo fixture needed a real Transform clone to retain its prototype.
No tests were removed or disabled, no new tolerance or zero normalization was
introduced, and the frozen oracle arithmetic and fixture data were not edited.

Remaining inventory: complete pitched creation/grid/snapping/rotation/scale/
reparent callers and joint endpoint/hinge/slider diagnostics; recursive old
authored trees, presets and spawn-template conjugation; full persistence audit.
The main editor view remains a zero-pitch view; focused injected-view tests do
not establish exposed live pitch controls. editor/js/project.js remains schema
17. Automatic migration, whole-inventory before/after goldens, migrated standing
workspace equivalence, and new-project-only removable authored-color Z=0 ground
remain closed. Migrated projects have received no floor. Existing planar body
support is unchanged; no volumetric stacking solver or runtime legacy flag was
added. No dependency or genre-specific engine path was added.

Only the working branch was edited. Main remains protected from this run.
The workflow directory contains only ci.yml and no branch deployment. No live
proof was attempted; it waits for the separately approved merge if that stays
the deployment route. The third-run page-realm recipe is retained without
re-derivation. Standing workspace storage was not opened or instrumented.
Final ordered immutable commits and raw Actions counts belong to the report.


## December 12, 2026: Run eighteen pitched authoring source inventory

This is a source-inventory leg on z-core-cutover, not migration or merge acceptance.
The protected-by-owner main baseline remains outside this leg. The starting branch
was 89dcf966dd994dd18524b27cf2a62bbf6a77c005. No legacy engine flag, dependency,
new volumetric stacking solver or genre-aware runtime was introduced.

### Real callers converted

- editor/js/editor-ui.js creationPoint near 282 now inverts the actual projected
  authored root plane for palette drop and keyboard activation. Collapsed inverse
  placement authors nothing. Native local depth is not guessed from screen XY.
- Rotation and scale gestures near 2092 use canonical composed world poses and
  explicit native-depth rays from gesturePoint near 294. Picking remains projected.
  Frozen zero-pitch arithmetic is retained at the projection boundary.
- Move inversion keeps its established projected parent arithmetic, but the
  placement resolver near 2118 now receives canonical worldEntries snap targets.
  This removes the mixed projected-target/canonical-local snapping seam.
- drawIsometricGrid near 2362 projects the native Y=0 X/Z authoring lattice through
  camera pitch. Its inverse visible range uses that same plane. Grid data and
  quantization remain world data, not camera-scaled authored coordinates.
- Session-only magnetic guides carry their moving source identity from snapBounds
  in workspace-tools.js. The overlay near 2293 reads that source's composed depth,
  rather than flattening horizontal guide height onto native Y=0. No guide field
  enters project snapshots.
- joints-panel.js near 201 and jointOverlayPoint near 311 project endpoint depth
  through all ancestors. Hinge wedges, motor rays, slider rails, motor arrows and
  limit ticks are display-only projections. Solver arithmetic and planar support
  are untouched. Zero pitch retains its direct point/arc path.

### Existing native paths audited without redundant rewrites

The real Alt-drag caller uses editor-state reparentSelection, then reparentNode in
src/node.js. That solver already composes native XYZ and solves both planar and
independent depth coordinates before mutating the tree. Added mounted tests cover
world-origin preservation and atomic collapsed-depth rejection at three pitches.
The mounted COM caller passes its already-projected row.matrix to drawMassCenter
near 2498. It was not converted a second time. Marquee remains a projected
screen rectangle; that is presentation, not an authored world-plane transform.

### Proof boundary and remaining inventory

Added contracts exercise actual palette, gesture, parenting and diagnostic
handlers. No existing assertion was removed or disabled, no frozen fixture or
arithmetic was edited, and no tolerance or zero normalization was introduced.
Full immutable intended-text equality was checked after every committed file.
These checks do not certify complete recursive inventory coherence.

Still open: whole-tree inherited old-authored conjugation across nested rules,
spawn templates and sequence presets; the full history/snapshot/save/export/link
persistence semantics audit; broader group and degenerate-plane acceptance across
all real authoring doors. src/z-up-authored.js still supplies typed leaf helpers,
not a complete recursive project migration. Continue there and at project.js's
copyRuleContents, snapshotNode and validateProject boundaries, not by enabling
the codec from focused editor tests alone.

project.js remains unchanged: schema 17 publication near 98, unsupported-schema
rejection near 146-147, and normalization near 300/302. Schema 18, automatic older
project migration, full migration traces and new-project-only removable authored
Z=0 ground remain closed. Existing projects receive no authored ground or floor.

The immutable workflow inventory contains only ci.yml, a test workflow on main
and z-core-cutover. It does not deploy the working branch. No live migration
proof was attempted, and main was not used as a substitute. Live proof waits for
the separately approved merge unless a branch deployment is provided later.
The supplied third-run page-realm recipe is retained, not re-derived. No standing
workspace storage was opened or changed. Final CI counts and ordered immutable
SHAs are recorded in the run-eighteen build report.


### December 12, 2026: run nineteen recursive transport and persistence isolation

This working-branch leg supersedes the previous continuation's statement that
src/z-up-authored.js has no recursive walker. The codec migration gate is still
closed. No main merge or mounted live-workspace change is part of this leg.

Source inventory delivered:
- src/z-up-authored.js:207 now transports admitted action envelopes recursively.
  Ordered sequence leaves, spawn offsets and initial velocity, nested captured
  rules, typed movement, servo, camera, animation, push and scalar-read leaves
  use the committed basis helpers. Scalar identities and target selectors stay
  data. Preset references are not expanded at every call site.
- toZUpAuthoredTree at 244 conjugates every local transform, behavior and captured
  joint recipe through child trees. No world-pose baking or scale inversion is
  used, including reflected and collapsed planes. Drawing coordinates remain
  drawing coordinates. This boundary walker is not old-schema validation or a
  full project-envelope migrator.
- toZUpAuthoredPresets at 260 transports every admitted definition, including
  unreferenced spawn templates. Catalog and node identities retain their meaning.
- editor/js/project.js:109 clones the complete imported graph before validation
  and normalization. The prior shallow accepted result could retain input
  position, behavior, rule and dormant catalog aliases. structuredClone preserves
  signed zero and leaves nonfinite values available for honest rejection.
  copyRuleContents at 39 and snapshotNode at 73 received real nested birth-copy
  acceptance. Export, save, load and decode now have whole-graph isolation proof.
- editor/js/editor-state.js:300 and 313 distinguish signed numeric zeros in
  grouped property reads and writes. Rotation and X/Z scale sign-only edits
  remain real edits, including selected ancestors and descendants.
- alignSelection at 219 no longer normalizes an inverse zero height to positive
  zero. Independent Y depth stays unchanged. Added contracts reject either sign
  of collapsed X/Z scale atomically while allowing collapsed independent depth.

Acceptance additions: six authored transport tests, five project persistence
contracts, nine group numeric-sign contracts and six group alignment/history/
subspace contracts. Existing assertions, frozen data and arithmetic were not
changed, removed, disabled or loosened. No zero normalization was introduced.
The existing layout geometric no-op tolerance and singular-parent threshold are
unchanged; the new exact sign assertions do not use them as equality proof.
Every committed file received full immutable intended-text equality.

Audit boundary and remaining work:
- The recursive helpers require previously admitted old data. Integrate complete
  frozen old-schema rule, preset and template admission at the codec boundary
  before enabling conversion. Do not validate old XY payloads through canonical
  runtime copiers merely because the current file still publishes schema 17.
- Coordinate every project envelope field, including gravity, camera, clips and
  joint catalogs, with the recursive tree and preset transport. Review all Z-state
  and ground-height authored extensions before claiming full inventory coherence.
- History uses exact project strings and the common deserialize door; link raw/
  gzip admission and player variable slots retain their existing signed-data
  paths. This source audit plus focused contracts is not full mounted history,
  storage-restart, shared-link or all-authoring-door acceptance.
- Broader grouped and degenerate-plane acceptance remains open beyond the
  numeric-property and alignment doors covered here.

project.js still publishes 17 at 98, rejects unsupported schemas at 153 and
normalizes to 17 at 306/308. Automatic migration to 18, all-system before/after
traces, the standing old-project golden and removable authored-color ground for
new projects only are not shipped. Existing projects gained no floor or ground.

The immutable workflow directory at 7827e9bb6d94288930f291e0ef8b958fd781241f
contains only ci.yml, which runs tests and does not deploy the branch. Live proof
was not attempted and waits for the separately approved merge unless a branch
deployment appears. The third-run page-realm capture recipe is retained, not
re-derived. Final immutable SHAs, CI counts and evidence belong to the build PDF.


### December 12, 2026: run twenty frozen admission and coordinated candidate envelope

This working-branch source leg does not enable automatic project migration.
Main, the standing workspace and live storage are not part of these edits.

Delivered source inventory:
- src/schema17-authored-codec.js now freezes old XY position/touch read leaves,
  height-action admission, input trigger envelopes, ordered action sequences and
  preset identities/kinds. These are codec-only copiers, not runtime switches.
- src/schema17-project-codec.js:65 admits and detaches the full old project graph,
  normalizing schemas 1 through 17 through the existing checks. Position-bearing
  movement, physics/servo, gravity, camera, clips and joint records use frozen old
  copiers. Noncoordinate catalogs retain their shared data validators. Unused
  presets and recursively captured spawn templates receive leaf validation too.
- admitSpawnEnvelope at :34 accepts old XY initial velocity without requiring a
  native third component. Optional finite depth retains its sign. Template-local
  joint endpoints are checked in the captured subtree ID namespace, not the live
  project namespace. No native spawn constructor is substituted for old admission.
- src/z-up-authored.js:275 prepareZUpAuthoredProject coordinates admitted world,
  sequence presets, gravity, camera, clips and joint catalogs. Its wrapper records
  sourceSchemaVersion. Its payload intentionally omits schemaVersion, so changed
  basis data cannot masquerade as a loadable old project. No runtime calls it.
  Existing action/tree/preset walkers continue at :209/:246/:262.

The candidate deliberately refuses old Z-state actions, authored physics
groundHeight and landed triggers, including dormant presets and captured births.
The actual movement solver at src/systems/movement.js:287 resolves a native world
Z floor; old depth becomes native Y under the committed basis. Keeping old depth
floor or Z-state data as native Z would silently change its physical meaning.
This is an explicit unresolved source-inventory gate, not completed semantics.
A future implementation must preserve those old traces through a general data
contract, without an engine legacy flag or compatibility branch. No such generic
axis/plane contract is shipped in this leg. Old admission accepts these records;
candidate refusal is not a declaration that valid old projects are invalid.

Acceptance lives in the new tests/schema17-project-codec.test.js: 39 tests cover
recursive old XY data, schemas 1 through 17, honest unknown-schema rejection,
exact detached signs, coordinated catalogs, absent optional catalogs, explicit
height-boundary refusal, and frozen input/sequence/preset envelopes. No pre-run
assertion or fixture was edited, removed or disabled. No tolerance or zero
normalization was introduced. One new integration fixture incorrectly invented
DISTANCE/length joint fields; it was corrected to the actual RIGID/distance data
shape without weakening assertions. A prior new test exposed a missing spawn
binding in the new admission module; the source dependency was repaired, not the
test. Both transient CI failures had one failure and were repaired.

Remaining inventory and release gates:
- Resolve old authored Z-state, depth-floor and landing semantics in real source,
  then remove candidate refusal only with exact before/after behavior proof.
- Complete mounted history/undo/redo, storage restart and every shared-link door,
  plus broader grouped and degenerate-plane acceptance. Focused source tests do
  not certify these surfaces or whole-inventory coherence.
- editor/js/project.js is unchanged: publication remains 17 at :98, unknown
  schema rejection at :153 and normalization at :306/:308. Automatic older-to-18
  migration, full per-system goldens and migrated standing-workspace trace proof
  remain unimplemented. New-project-only removable authored-color Z=0 ground is
  also pending. Existing projects receive no new ground or floor.

The immutable workflow directory contains only ci.yml, a test-only push workflow
for main and z-core-cutover. No branch deployment or live migration proof exists
in this leg. Live proof waits for the separately approved merge if deployment
continues to follow main. The third-run page-realm capture recipe is retained,
not re-derived. No new volumetric stacking solver, dependency, genre-aware path,
main merge or standing-workspace instrumentation was introduced.

Every committed file receives full immutable intended-text equality. Canon
entries preserve the entire prior DESIGN and ROADMAP prefixes. Final immutable
SHAs, exact Actions counts and links belong to the run-twenty build report.


### December 12, 2026: run twenty-one native support semantics and real persistence doors

Shipped on z-core-cutover only. This is a bounded implementation leg, not the
whole migration release. Main remains 1fae8a6270eb61aef9c0caa482466457e603a7ea.
The current production project codec still publishes 17. No merge is part of
this leg and no migration is enabled by a green focused acceptance file.

Height-state contract:
- The basis remains (old x, old y, old depth) to (native x, native depth,
  negative old y). Old depth is native Y, never silently native Z height.
- Physics supports an optional ordinary groundAxis of x, y or z. Absence means
  native Z. groundHeight is a scalar coordinate of that world support plane.
  An absent groundHeight still means no floor. This is general geometry data,
  not an old-runtime flag, genre rule or second engine path.
- State actions and direct state functions accept an optional native axis.
  Absence retains native Z. Position and speed use that local coordinate;
  support height is world data, and grounded/landed remain derived contact.
  The public read field named z retains its slot while axis chooses its value.
- Frozen old admission stays in schema17-authored-codec and
  schema17-project-codec. It does not call native coordinate validators as a
  substitute. Authored transport assigns native Y to old depth-state commands
  and old authored depth floors, including unused presets and captured trees.
  Scalar values, variable identities, optional absence and signed zero survive.
- Independent support uses the exact old scalar affine arithmetic: sum local
  normal speeds before inherited scale, assign the inverse floor coordinate
  directly, and stop normal movers with positive zero. No numeric tolerance or
  blanket zero normalization is introduced. Existing planar collider support
  is unchanged; no new volumetric body-stacking solver was added.
- prepareZUpAuthoredProject now accepts this contract but still returns only
  sourceSchemaVersion plus a schema-less candidate. It is not a loadable migrated
  project. Production publication, historical-chain wiring and defaults stay shut.

Real source inventory advanced:
- workspace-tools createHistory prepares a full graph before consuming undo or
  redo. editor-main restore validates and deserializes before replacing model,
  title or baseline. Rejected preparation retains both history stacks.
- sharing admitSharedProject is one strict known-native-schema admission for
  parsed text and structured-clone objects. File and raw/gzip hash routes keep
  using it through readSharedProject. Detached editor/play.html now admits the
  received object there before decode, without JSON rewriting or sign loss.
- Existing physics and state-rule inspectors expose the actual support/state
  axis and truthful coordinate labels. Grouped support-axis edits preserve
  distinct signed heights and collapsed transforms rather than rewriting them.

Acceptance and limits:
The suite at code commit 9bcd8d16999eda8fb1829720ad11ec8114ff1dfd has 2,678
passing tests, zero failing, cancelled, skipped or todo. This leg adds 25 tests.
Exact old-depth before/after traces cover 120 steps each with positive, negative,
fractional and collapsed inherited scales, including unrelated collapsed planes.
Full-envelope tests reach dormant captured floors and real landed rule execution.
Native action code/rule/project parity, prepared history, file/raw/gzip/clipboard
and actual single/group inspector handlers have added exact contracts.

A private pinned-source editor rehearsal at commit 92b494e exercised the actual
palette Rectangle handler, mounted Undo/Redo, real localStorage save/load and a
fresh-module page reload. Whole-project strings matched exactly. Signed XYZ,
signed floor and selected support/action axes survived. This used original branch
HTML/CSS/modules with only import resolution adapted in an isolated preview.
It was not a deployed branch, browser-process restart, standing workspace proof,
physical device test or whole migration acceptance. No rehearsal page was published.

Six prior candidate refusal cases now assert positive exact typed height
transport because their unsettled-semantics assumption was replaced by the above
contract. Frozen fixture data and arithmetic remain untouched. Two new fixtures
needed correction: negative-scale inverse zero must be negative zero; a cloned
Transform expectation must retain its prototype. Exact assertions remain. None
of the tests were removed or disabled. GitHub Actions supplies test execution;
no local shell or Node execution is claimed.

Remaining inventory is explicit: browser-process storage restart, broader tilted
and grouped/degenerate acceptance, complete all-system before/after migration
goldens and the standing old workspace migrated trace are not certified. Source
and focused acceptance do not dispose of those gates. Automatic historical
conversion, schema publication and new-project-only removable authored-color
Z=0 ground remain unimplemented. Existing projects receive no authored floor.
Only ci.yml is present in the inspected workflow directory and it deploys no
branch. Live proof was not attempted and waits for the separately approved merge
if main remains the deployment route. The third-run capture recipe is retained.

## 2026-12-12: Run twenty-two mounted persistence and grouped plane admission

This leg advances remaining acceptance doors on z-core-cutover. It does not
publish a migrated schema, change the production codec or authorize a merge.
The code checkpoint at 9a24de3cc172359c9bb18727af42ece4d4403361 passes all
2,696 tests with zero fail, cancelled, skipped or todo. The starting suite had
2,678 tests. Final documentation HEAD evidence belongs in the build report.

The real grouped transform surface had an atomicity gap: transformGroup wrote
earlier representable roots, then silently skipped a later collapsed parent.
workspace-tools.js now prepares every inverse point, representable axis, angle
and planar scale before the first write. Any invalid member rejects the entire
sample. parentDelta refuses nonfinite inputs, determinants and inverse results;
valid scalar evaluation order is unchanged. editor-ui.js routes Move and
rotation/scale samples through that shared result and reports one rejection per
gesture. This is a real source conversion, not a test-only surface certificate.

Seven appended semantic-DOM contracts cover atomic collapsed/nonfinite/overflow
code admission, mounted mixed-parent Move at pitches 0, 0.4 and -0.6, and inverse
admission. No pre-run test is edited, removed, disabled or tolerance-relaxed.

A dependency-free Chromium acceptance harness now serves unchanged repository
bytes at an isolated loopback origin and mounts the actual editor. Node built-in
HTTP, child processes and WebSocket are test tooling only. CI supplies installed
Chrome; missing Chrome is an explicit failure, never a skip or npm dependency.
The same on-disk browser profile survives complete OS-process shutdown and a
new process launch. Native signed XYZ, collapsed signed scales, selected support
and state axes, exact localStorage text, real palette edits, mounted Undo/Redo
and session-only history all pass. A second actual-editor test multi-selects
three tree rows and changes their shared support axis, preserving distinct signed
heights and transforms through exact history and process restart.

Six more Chromium cases mount the production editor UI in a real iframe DOM
with explicit pitch. Trusted native pointer input exercises valid and collapsed
mixed-parent Move at 0, 0.4 and -0.6. Exact full-graph comparison uses the shared
code API and the actual delivered CSS samples. Chromium rounds fractional CDP
coordinates; assuming an ideal requested delta was a broken fixture assumption,
not grounds to add epsilon comparisons. The fixture waits for a committed iframe
document and compositor frames, keeps the pressed button explicit, records native
capture/input evidence and asserts that the intended gesture really activated.
This is not a second editor entry point, substitute transform solver or visual
pixel proof. Group rotation/scale share converted admission, but their expanded
native-browser tilted acceptance is not certified by these Move cases.

Three actual standalone-player cases load signed tilted native projects through
file input, raw hash and gzip hash. They compare exact admitted graphs, enter
Start with real native user activation, and verify step-zero play, return and
invalid-import retirement. Only the platform frame queue is held to observe the
admission/start boundary. The production renderer, input, loop and shared step
modules are unmodified. No stepped tilted runtime trace is claimed.

Several new fixtures required repair: missing stable inspector IDs, premature
iframe input/capture, idealized fractional pointer deltas and synthetic Start
activation. Full exact comparisons remain. Transient failed CI runs and their
counts are retained in the report. Frozen fixture data/arithmetic and standing
canonical contracts remain unchanged and green.

Inventory coherence for automatic migration is not yet established. Actual
detached structured-clone runtime capture, expanded native grouped rotation/scale
and the rest of the whole-inventory tilted/degenerate runtime acceptance remain
open. File/link admission at step zero is not all-system simulation proof. The
production project.js remains byte-identical to this leg's starting point,
publishing 17 and normalizing the historical chain to 17. Automatic conversion
to 18, all-system migration goldens, the migrated standing zero-pitch trace and
new-project-only removable authored-color Z=0 ground remain unimplemented.
Migration creates no floor for existing projects. No legacy runtime flag, new
volumetric stacking solver, engine genre knowledge or dependency is introduced.

The workflow directory still contains only ci.yml and no branch deployment.
No live proof was attempted, no standing live workspace was touched and the
supplied third-run page-realm capture recipe remains the later live-proof route.
Live proof waits for a separately approved merge if main remains the deployment
route. Main is not a substitute branch acceptance environment.


## 2026-12-12: Run twenty-three native execution and mounted acceptance

This is an acceptance leg, not a production codec cutover. Code checkpoint
888149f872c46f343cfa6f063e279f14fb22de20 passes 2,732 tests, all passing,
with zero fail, cancelled, skipped or todo. Starting count was 2,696, all passing.
The build report records final documentation HEAD, exact readbacks and final CI.
No existing test assertion, frozen fixture or oracle arithmetic was changed,
removed, disabled or tolerance-relaxed. The one mounted-browser file appends
36 tests and hardens only its browser tooling. Engine dependencies remain zero.

### Actual detached execution, beyond admission

Three real editor/play.html popup tests use the actual same-origin opener ready
handshake and postMessage structured clone, at pitches 0, 0.4 and -0.6. Following
the supplied page-realm recipe, a temporary wrapper around the exact imported
Node prototype always calls its original method and retains the real deserialized
root. Only the platform animation-frame scheduler is held. Genuine production
loop callbacks initialize at dt zero and then produce 120 fixed updates, retaining
121 complete exact serialized states. Every state matches an independently
stepped shared-runtime copy; the final state must differ from the first. Native
signed zeros, mirrored parent scale, independent depth and XYZ Drift are present.
Pause, Resume clock rebase, Stop stale-callback retirement and unchanged opener
authored data pass. The wrapper and scheduler are restored and popup is closed.
This proves actual receiveWorld execution for these graphs, not migration goldens.

### Expanded native mounted doors

Twelve trusted-pointer Chromium cases exercise production grouped Rotate/Scale
at the same three pitches with valid and collapsed mixed-parent selections.
Canonical worldEntries poses and explicit-depth inverse rays are compared with
the shared code door using actual delivered browser samples, never an epsilon.
The complete graph, independent signed depth and single whole-group refusal are
asserted. Three more standalone tests advance the actual file/raw/gzip player
loops for 120 fixed steps after initialization, with 121 exact graph comparisons
and exact observed update counts. Return and rejected replacement still retire
play. Their initial admission tests remain unchanged.

Twelve native palette cases cover drag and keyboard activation at the three
pitches through a translated, rotated, mirrored root and a collapsed root.
Projected inverse placement matches the code API; a collapsed root creates
nothing and retains its complete graph. Six actual Alt-drag reparent cases cover
valid native poses and atomic descendant-cycle refusal, again at three pitches.
These fixtures use real Chromium iframe DOM and production UI, not a replacement
transform implementation. They are explicit-view fixtures, not a second full
editor-main mount, deployed-branch proof or canvas-pixel certification.

The relevant production doors were already canonical in the committed source:
editor/play.html receiveWorld; player/player.js start/update; editor-ui.js
creationPoint, canonical rotation/scale poses, applyGroupSample and Alt-drop;
and workspace-tools.js transformGroup. This run exercises them without claiming
a fresh source conversion or inventing a source change merely to accompany tests.
Passing cases do not certify every branch of any entire surface.

### Tooling repairs and honest boundary

The isolated test browser permits popups. A stalled grouped case produced a
DevTools timeout and left its old workflow pending; that superseded workflow was
cancelled. Browser teardown now has a bounded forced-cleanup guard, and forced
cleanup fails rather than passing a restart proof. Exceptions are reported
immediately and loopback server cleanup runs even when browser cleanup fails.
Later full checkpoints pass every grouped case, without weakening assertions.
The palette fixture originally placed its button below dynamically mounted
inspector content. Keeping the button visible corrected native drag delivery.
Keyboard activation also required the actual native Enter character. No engine
behavior was changed to accommodate those fixtures. Transient runs remain in
GitHub history; final counts belong in the PDF.

The inventory is still not established coherent enough for automatic migration.
Full native tilted/degenerate tile strokes, input inverse/control integration,
camera-control and remaining nonfinite/sheared mounted permutations have not
been discharged by this bounded case set. Production project.js is byte-identical
to the starting checkpoint: publication 17 at line 98, unsupported-schema gate
153, normalization 306/308. Do not wire the candidate codecs based on these
focused proofs. Full all-system before/after migration goldens and the migrated
standing schema 17 exact zero-pitch trace remain required. The frozen standing
before traces and arithmetic remain intact. New projects alone need removable
authored-color Z=0 ground; migration must never author any floor. Existing planar
collider support remains untouched, with no new volumetric stacking solver.

The workflow directory was freshly enumerated and contains only ci.yml. It runs
Node tests on main and z-core-cutover and provides no branch deployment. Migration
has not landed, so the live-proof gate did not open. No live workspace was opened
or instrumented. Main stays 1fae8a6270eb61aef9c0caa482466457e603a7ea. No merge,
release, schema increase, new ground default or complete-cutover claim is made.


### Run twenty-three final teardown follow-up

The documentation checkpoint b28986c31dcf81dc59f2766dc4a62853cca92282
exposed one harness-only failure: 2,732 tests, 2,731 pass, one fail, with the raw
error DevTools timed out: Browser.close. Chrome can end the DevTools transport
before acknowledging that command. Commit d7ca1fd940a26ed24e0e136435a5267f8a091e3d
sends Browser.close and observes actual OS process termination instead of
requiring the optional closing-transport acknowledgement. The bounded forced
cleanup remains a failure, never a passing restart. No runtime or test assertion
changed. Its full run 48970684358 passes 2,732 of 2,732, with zero fail, cancelled,
skipped or todo, including the canonical frozen and schema 17 equivalence tests.
The PDF records the final documentation HEAD and CI. Earlier transient failures
remain visible, not reclassified as successful runs.


## 2026-12-12: Run twenty-four native surface ownership and control admission

This bounded leg fixes three real source seams without opening production
migration. Tiles retain the stroke-owning node for every inverse sample even
when selection changes. Invalid viewport dimensions, zoom or nonfinite screen
coordinates cannot manufacture a tile coordinate. Capture loss retires the
existing stroke. The input adapter cancels an owned touch at its last admitted
screen sample if layout disappears before release or cancellation, rather than
stranding a held pointer. The camera catch-up shortcut displays a common value
only when all native X, Y and Z smoothing channels agree.

The appended mounted acceptance uses actual Chromium pointer, touch, keyboard
and wheel delivery and production state APIs. It adds thirty tile tool cases
across pitches 0, 0.4 and -0.6, inherited shear/reflection and collapsed refusal;
six CSS-scaled touch and layout-loss cases; three camera shortcut and disposable
zoom cases; and twelve grouped Rotate/Scale shear or finite-authored overflow
cases. Exact integer cells, complete graph equality, signed depth, transaction
ownership and atomic group refusal remain asserted. Overflow means finite
authored values composing to an unrepresentable world plane, not admission of
nonfinite authored project data. These are finite acceptance boundaries, not
blanket certification of any whole source surface or migration goldens.

All pre-run mounted test bytes remain an exact prefix. No old assertion, frozen
fixture or oracle arithmetic changed. New fixture repairs moved a release
observer before a consuming handler, used the shortcut's valid 0.1 step, and
corrected CDP Shift bit 8 instead of Alt bit 1. Production validation and modifier
guards were retained, not bypassed. Final immutable SHAs and CI totals belong in
the run report and any later green checkpoint entry. No dependency was added.

The remaining inventory is not yet established coherent enough to wire
editor/js/project.js. Its production schema publication, rejection and
normalization remain unchanged. Candidate authored/project codecs stay unwired.
No migration-authored floor, new-project ground, migration golden, engine legacy
flag or compatibility branch is introduced here. Existing planar support and
exact signed zero contracts remain standing gates. No main edit or merge is
authorized by these tests. The eventual live proof still uses the supplied
third-run page-realm capture recipe and waits for an approved deployment gate.


## 2026-12-12: Run twenty-five bounded surface ownership and integration

Tile metadata owns a transaction boundary, not a deferred reinterpretation of
an old stroke. mountTiles closes the owning stroke before cloning a map for
layer or dimension changes. A pending rectangle writes to its original layer
and original grid first. Cancellation and capture loss have no trustworthy new
cell, so they retire at the last admitted sample. Another pointer cannot replace
an open owner; blur and panel disposal retire it once. Existing selection-plane
ownership is retained.

A paused touch surface rejects new begin and move samples without stranding
owned pointers. An owned end or cancellation retires at the last admitted sample
as cancelled. This changes disposable input only, not authored project data,
physics, coordinate semantics or a runtime compatibility mode.

The appended mounted acceptance inventory adds 66 bounded cases: 21 tile
metadata and retirement cases, 18 paused multi-touch cases, three actual
main-editor camera Play/history traces, six actual standalone-player touch
lifecycle cases and 18 grouped inverse-degeneracy cases. Pitches are 0, 0.4
and -0.6. Whole graph comparisons use the exact serializer, including -0.
The main-editor camera trace compares 121 actual loop states with independent
complete-graph shared-step parity, including XYZ follow, bounds and seeded
shake, then Pause, Stop, Undo and Redo. This is integration parity, not the
still-gated historical migration golden or a live deployed proof.

Browser activation is part of the acceptance contract. Actual Play and Start
must receive trusted mouse gestures so browser audio unlock can finish. A
synthetic click that leaves the production audio gate waiting is not a runtime
failure. The camera fixture holds only the named production frame callback;
unrelated UI frame callbacks retain native delivery. These repairs change only
new fixtures, never a standing assertion or a production guard.

The standalone player retires a two-touch input session on Return or invalid
import and restores surface styles; a second Start owns a fresh world. The
inverse matrix adds atomic grouped Rotate/Scale refusal with positive-zero,
negative-zero and subnormal parent scales. No new source gap was asserted for
those passing integration paths merely to justify a source edit.

This leg does not certify every tile history, layer ordering and simultaneous
viewport/capture transition, every paused editor/detached/player input sequence,
every camera target-deletion/fallback/resize interaction, or every nested
mixed-degeneracy group. Focused green matrices do not certify whole surfaces.
Production codec wiring remains closed pending coherent inventory acceptance
and complete before/after migration goldens. New projects alone may receive
removable authored-color Z=0 ground; migration authors no ground for existing
projects. Existing planar support remains unchanged. No schema publication,
engine legacy flag, tolerance, zero normalization, dependency or main merge is
part of this leg. Final immutable SHAs and exact CI results are in the PDF.

## December 12, 2026: bounded workspace and preview integration acceptance

Run twenty-six extends real mounted acceptance without changing production
source, frozen fixtures or standing assertions. Passing paths receive no
invented source repair and no whole-surface certification.

- Actual main-workspace Tiles uses the existing transaction and codec doors.
  Native mouse rectangles close on layer reorder or resize as a stroke edge
  followed by a metadata edge. Mixed selection, tool, layout and capture loss
  retain the owning map and last admitted sample. Complete graph Undo/Redo and
  a genuine browser-process restart preserve the result. This matrix covers
  the main workspace at zero pitch only.
- Actual main-editor native multi-touch retains the remaining owner through
  Pause/Resume, cancels a paused release at its exact last sample with layout
  present or lost, and retires all owners on Stop. Another Play owns fresh
  input. Detached receiveWorld popups exercise the corresponding lifecycle
  through dispatched DOM pointers and a second fresh popup realm. Neither is
  a physical-device claim; detached events are not native touch automation.
- Actual camera traces span missing and worldStart-destroyed targets, seeded
  shake, timed zoom, two canvas resizes, three pitches and 121 exact states.
  Complete authored history survives Pause, Stop, Undo and Redo. Reference
  graphs use production shared passes, not substitute camera arithmetic.
- Nested grouped Rotate/Scale refusal adds two reflected, nonuniform ancestors
  around singular or subnormal inverse planes. Native gestures and capture
  loss cannot partially edit the group or normalize signed support data.

Acceptance fixtures observe pointer identities before production capture
handlers and compare samples by pointer identity, never array position. Native
contact delivery must change only the intended contacts; a fixture that
reintroduces a released contact does not establish a runtime defect. These
repairs preserve exact assertions and every pre-run test byte.

The inventory remains bounded: mixed nonfinite composed-plane gestures and
broader workspace and cross-mount camera/input transitions are not certified.
Production codec wiring, new-project ground and migration goldens stay closed
until the coherent inventory is green together. Existing projects never get
migration-authored ground. Main and the separate merge decision are untouched.

## December 12, 2026: live inverse and pitched workspace boundaries

Frozen group poses describe a requested world edit, not a lease on a parent
inverse. Before any selected write, native Move, Rotate and Scale samples
recheck every selected root against the live inherited parent plane. Finite
authored values can compose to a nonfinite plane or an unrepresentable inverse.
Both inverse basis vectors and every parent entry must remain representable.
A refused sample changes no selected node, preserves independent signed support
data and reports at most once per gesture. Capture loss retires ownership.
The mounted transition matrix covers Rotate and Scale at three pitches with
positive zero, negative zero, subnormal and finite-authored overflow parents.
It is not certification of every changing-valid-parent composition.

The actual main workspace shares the authored camera pitch across raster,
selection overlays, tile overlays and inverse tools. It reads the current
project at use time, so settings, Undo, Redo and model replacement cannot leave
a second stale pitch. Editor pan and magnification remain transient session
state. The pitched repeated tile matrix owns each stroke on its original layer
through reorder, removal and grid resize, with distinct complete-graph history
edges and actual browser-process restart. No alternate canvas runtime is added.

Late main-camera follow-target destruction, mixed user zoom, later authored
camera actions, seeded shake and canvas resize retain exact shared-pass parity
through Pause, Stop and workspace history. These are bounded native acceptance
traces, not migration before/after goldens. The frozen old-door arithmetic and
canonical assertions stay intact. No production codec wiring, new-project
ground, existing-project floor, compatibility runtime, dependency or merge is
a consequence of these proofs. Migration remains separately gated on the
coherent inventory and complete historical before/after trace contract.

## December 12, 2026: current inverses and runtime UI ownership

A pointer gesture freezes its requested world origins and source angular basis,
not the inverse of an ancestor that another authoring door may change. Each
sample must preflight every current parent before any selected root is written.
A representable live inverse converts the frozen world edit back to local data.
The source angular basis stays distinct from that inverse so a valid parent
rotation cannot silently redefine the gesture's starting axis. Existing local
scale-factor semantics and independent native-depth support remain unchanged.
Collapsed, nonfinite and unrepresentable planes still refuse the whole group.

The visual and code doors share this preparation law. Runtime UI input must
publish into the same consumable key snapshot as keyboard input, in the actual
editor, detached preview and standalone player mounts. Binding a UI adapter
without its publication callback is not full code parity. Topmost release hits
may complete only their own admitted press. Visibility changes, removal, capture
loss, cancellation and retired worlds must not donate a press to another owner.
Runtime presentation overrides and input sessions remain outside authored data.

Acceptance records must distinguish native Chromium activation from dispatched
DOM pointer samples. Audio unlock and Start belong to the real activation path;
a fixture that never clears an audio gate has not exercised runtime UI. History
edges must cross actual runtime mounts without disposable play state entering
Undo, Redo or durable workspace storage. A new browser process owns a new frame
scheduler; an old instrumentation lease does not survive that process boundary.

These laws add no engine schema branch, dependency, tolerance or signed-zero
normalization. Frozen oracle data and arithmetic remain standing constraints.
Bounded mounted proofs do not certify every mixed composition or lifecycle.
Migration remains gated on a coherent inventory and exact before/after goldens.
Existing projects never gain migration-authored ground. Only new projects may
receive removable authored-color ground at native Z=0. Existing planar support
continues unchanged; no new volumetric stacking solver is authorized here.


## 2026-12-12: live UI press ownership and current reparent ancestry

A screen-button ID is a lookup key, not a lease on a held press. Successful
replacement, removal or hiding of that button retires the session-only owner.
Showing or re-adding the same ID cannot complete a retired press. A concurrent
press on another ID keeps its own owner. The ownership tokens live in a weak
root-keyed session map, never in authored records, project JSON or migration.
The actual editor, detached and standalone bindUIInput mounts share this law.
Pointer cancellation and capture loss still retire only their own pointer.

A native Alt-Move drop resolves its destination from the release sample and
uses the full current XYZ ancestry. Valid ancestor translation, rotation, depth
and mixed nonuniform scale changes during capture are not a cached-inverse
lease. Group Move retains its frozen projected origins while rotation and
scale retain their frozen canonical origins and source axes; all convert through
current parents after atomic preflight. Independent support depth remains data.

Run twenty-nine adds bounded native and cross-mount acceptance for these actual
source surfaces. No passing finite matrix alone certifies a coherent production
cutover. Zero-Z bit identity, signed-zero exact JSON, the frozen oracle and old
authored admission remain standing constraints. No runtime compatibility branch,
new dependency or volumetric stacking solver is introduced. Production codec
wiring and migration-authored floor remain prohibited while inventory is open.


### Unconditional migrated-project floor prohibition

Regardless of inventory status or any later migration release, migration never
authors ground or floor for an existing project. Only newly created projects
may receive the removable authored-color Z=0 ground default. This prohibition
is independent of the production-codec and merge gates.


## December 12, 2026: canvas input mount ownership

A canvas has one live screen-UI input binding. Installing a replacement binding
retires the previous binding's listeners and held contacts before the new mount
can receive input. Reusing the same root, button ID or pointer ID is not transfer
of an old press. Cleanup is idempotent and owner-checked: delayed cleanup from a
retired mount cannot release the current mount's canvas ownership. Bindings on
separate canvases remain independent even when they share one authored graph.

This ownership is disposable session state in weak maps. It never enters world
data, exact project JSON, history, exports or migration. Existing per-button
replacement and visibility tokens remain distinct from the canvas mount lease.
A new binding does not mutate authored transforms, camera settings or depth.

Native Move samples continue to invert through each live finite parent while
keeping requested origins frozen. Grid placement receives canonical entries,
not camera-projected target matrices. Square local grids and isometric world
lattices remain separate authored choices. Focused passing matrices are bounded
acceptance, never certification of all changing-parent or mount interleavings.


## December 12, 2026: recursive catalog retirement and absolute placement

Removing an image is one authored catalog edit across the complete graph. Direct
appearances, captured births inside inline sequences, nested captured children
and preset-owned birth templates share the same identity. Retirement clears only
matching appearance references. Native positions, signed zero, action offsets,
other assets and retained authored state are not rewritten. Preset catalogs must
be visited in their actual authored storage, not through detached listing copies.
Runtime queues remain disposable and are not a second authored catalog.

A Move sample requests an absolute origin. Magnetic bounds are derived directly
at that origin, not by subtracting the previous origin from its bounds and adding
the new origin back. The latter leaks cancellation rounding from a previous
pointer sample. Current target geometry and current parent inverses remain live;
requested gesture origins and source axes retain their established frozen roles.
No tolerance or zero normalization is an acceptable repair for this boundary.

The mounted acceptance inventory remains bounded. Passing magnetic, catalog or
preset cases does not authorize production migration, a new floor for an existing
project, branch deployment or merge. The closing build report records actual CI
outcomes and any new fixture corrections. Frozen oracle arithmetic is unchanged.


## December 12, 2026: each editor Play world owns initialization

The editor frame clock outlives disposable Play worlds. A clock already initialized
for editing or an earlier Play cannot stand in for a replacement world's zero-time
start. Each fresh preview receives exactly one shared stepPlay pass at dt zero
with worldStart, before positive fixed steps spend its queued actions. A draw-only
rebase frame must initialize the fresh world before rendering it. External input
and save preparation stay outside the simulation and precede that initial pass.
The editor, detached preview and standalone player retain the same ordered runtime
systems. No compatibility engine branch or authored lifecycle field is added.

Immediate worldStart effects and queued first-step effects are separate acceptance
conditions. Exact complete graphs across repeated history visits cover both; a
frame-zero graph unchanged by a queued action is not proof it was initialized.


## December 12, 2026: run thirty-two cancellation evidence boundary

Paused input rejects new samples but still retires each already-owned pointer on
end, cancellation or capture loss. Retirement uses the last admitted screen and
target set. It neither samples a new inverse nor rewrites authored coordinates.
The existing input reducer and browser binding remain the single implementation.

A native cancellation command acknowledgement and an observed pointer retirement
are different evidence. An isolated failure followed by an unchanged passing run
does not identify a cause. Repetition retains the exact assertion, frozen fixture
and arithmetic, with no retry-to-pass policy, tolerance or signed-zero normalization.
The build report records observed repetitions separately from source inspection.
No source repair is claimed without a demonstrated fault and acceptance proof.


### Run thirty-two clarification: inverse metadata versus ownership

The preceding no-new-inverse sentence describes the retirement admission gate,
not a ban on calculating event metadata. queueTouch still derives nullable world
metadata from the supplied screen point and current camera view. Retirement does
not require that inverse to succeed. The paused binding retains the admitted
screen and targets; it does not repick targets or admit a new pointer sample.
No claim that the entire event world record is frozen is made here.


## December 12, 2026: bounded live modifier and mixed-history acceptance

Move admission fixes the gesture kind at pointerdown. Later Alt, Shift or Meta
samples must not silently change that kind. Control is live placement data,
sampled on each Move and on release; release may change both position and
Control without a preceding matching move. The run thirty-three native matrix
checks complete graphs against the frozen original pose and current inverse,
retaining signed depth and independent grid snapping. No zero normalization or
tolerance is authorized.

Catalog, preset, native reparent, tile geometry/layer and inspector edits now
share a longer mounted history itinerary with recursive births. The appended
acceptance traces do not certify every operation ordering or branched history.
Mixed Undo/new-edit Redo invalidation, preset loading after hierarchy and tile
changes with later recursive asset retirement, and live magnetic tie ownership
remain explicit boundaries. No automatic migration, new-project ground or
release is claimed. Production codec and main remain untouched; the removable
authored-color ground may be added only to new projects when the coordinated
migration gate is genuinely ready. Existing projects never gain a migration floor.


### Run thirty-three continuation: abandoned Redo is a distinct ownership edge

Mixed Undo followed by preset rename now has mounted acceptance across the
three runtime doors and browser restart. The new authoring edge must retire the
abandoned Redo history without reviving its tile layer or inspector edit. The
prior boundary is narrowed only for this concrete itinerary. Preset loading
after hierarchy/tile changes and live magnetic tie ownership remain outside
this addition. The production migration gate stays closed.


### Run thirty-three continuation: loading does not escape recursive retirement

The appended mounted matrix loads a preset after hierarchy, tile and inspector
edits, then removes its image from catalogs, live nodes and captured templates.
All authored edges remain complete data through Undo/Redo, runtime admission and
process restart. This is bounded acceptance, not permission to infer untested
magnetic tie ownership under simultaneous modifier and target changes. That
remaining native boundary keeps the production migration gate closed.


### December 12, 2026: cancellation tripwire reproduced, cause still open

Run thirty-three full CI checkpoint 1545 has 3,298 tests, 3,297 pass and one
failure, with zero cancelled, skipped or todo. The unchanged standing paused
cancellation repetition 20 at pitch -0.6, layoutLost false and ending cancel
observes activeCount 2 instead of 0 at mounted-browser.test.js:3698. The tripwire
therefore reproduced the intermittent symptom. This supersedes only the earlier
not-reproduced observation, not the exact retirement contract.

The same test/runtime bytes pass in full checkpoints 1544 and 1546, each with
3,298 pass and zero failures. The failed run has no native handler-delivery trace
that establishes whether DevTools acknowledgement preceded delivery or whether
a runtime cause stranded the contacts. Neither explanation is proven. The input
reducer still deletes owned pointers synchronously when called; that source fact
is not proof that these native callbacks ran before the failing sample. No
production repair, retry, assertion relaxation or pre-run test edit is justified
by the available evidence. All twenty-four tripwires remain unchanged. This
unresolved cancellation boundary joins magnetic live tie ownership in keeping
the migration gate closed. Closing documentation CI belongs in the build report.


### December 12, 2026: run thirty-four native ordering and magnetic ownership

The cancellation investigation now has an isolated native diagnostic surface in
`tests/cancellation-order.test.js`. Eight cases preserve the standing cancellation
assertions while passive capture and bubble listeners record trusted callback
lifetimes beside DevTools send and acknowledgement order. The observer generation
labels are not production ownership tokens. Callback observers never sample,
prevent, capture or retire input. Exact localStorage bytes are logged before any
fixture authoring and restored afterward in each isolated browser profile.

Four deliberately early samples observe two held contacts before cancellation is
sent. These are artificial timing controls, not reproductions of the intermittent
post-cancellation failure. A passing timing control cannot establish the cause of
the retained run thirty-one and run thirty-three red evidence. Private reducer
Map state is not exposed by the sampled read API. The precise failing ownership
and retirement path remains an open gate until a failing native lifecycle trace
establishes it. All twenty-four original tripwires and their assertions remain
unchanged. Production input has not been repaired on speculation.

The magnetic ownership inventory gains two separately committed mounted surfaces
in `tests/magnetic-target-ties.test.js`, six cases each across pitches zero, 0.4
and -0.6 and release-to-attract or release-to-suppress. Native gestures combine
Control suppression, Shift, target-order reversal and live target geometry.
Target ties use explicit opposite four-unit corrections and code-unit identity.
Anchor ties use explicit five-unit corrections to distinguish target-anchor then
moving-anchor order. Release uses a new pointer position. Literal expected X
positions do not call the resolver as their oracle. Independent signed-zero
depth is checked with Object.is, without normalization or tolerance. These are
new acceptance cases, not edits to the frozen oracle or existing tests. Their
full-suite CI results and immutable commit identities belong to the build report;
committing cases alone is not a passing or full-inventory certification.

The migration gate remains closed because the native cancellation cause and
failing lifecycle are not established. Production project.js remains 26,079
characters, publishes schema 17 at line 98 and rejects unsupported schemas at
line 153. No automatic migration, migration goldens or new-project ground is
shipped by this checkpoint. Existing projects gain no floor. No compatibility
engine branch, dependencies, stacking solver or production snap change is added.

The workflow inventory still contains only test-only ci.yml. No branch deployment
is established and no deployed live proof is attempted. Mounted CI uses isolated
loopback documents and DOM/instrumentation, not screenshot or canvas-pixel proof.
Live proof waits for the separately approved merge. Main and daily-report/ are
not edited by this run.


### December 12, 2026: run thirty-four diagnostic controls and exact tie repair

The cancellation inventory adds one explicitly forced callback-entry probe. A
temporary DevTools source breakpoint at input.js line 180 reads the real reducer
owner keys, retained screens and target sets without changing them. The probe
then removes its breakpoint, resumes native delivery and requires both cancelled
contacts to retire. This is an active scheduling control, not passive evidence
that the intermittent final-sample failure has reproduced or been repaired.
The original eight passive cases and all twenty-four standing tripwires remain.

Intermediate full checkpoints 1552, 1553 and 1554 are red with respectively three,
ten and seven failures, all in the new magnetic cases. New-test assumptions are
repaired, not production source: the intended Shift sample now uses DevTools bit
eight and asserts the delivered modifier. The tilted inverse of origin 120 can
be 119.99999999999999, so those fixtures were not exact ties. Binary origin 128
is used instead, with an exact requested-origin assertion and literal four-unit
and five-unit tie corrections. A trusted native-event delivery barrier replaces
the assumption that DevTools acknowledgement implies callback delivery. It waits
for the event, never for an expected position or guide. No tolerance or signed
zero normalization is introduced. Closing CI and actual diagnostic observations
remain in the build report; none of these edits asserts a repaired native flake.


### December 12, 2026: run thirty-four native evidence and remaining gate

The instrumented cancellation symptom reproduced in checkpoint 1559 and again
in the rapid native job at checkpoint 1567. The latter records cancellation
acknowledgement, a sample with two contacts, unbind completion, then trusted
callbacks for native pointer owners 2 and 3. The forced callback-entry probe
reads those real reducer owner keys and retained target/screen data; resuming
retires both correctly. This captured failure is explained by sampling and
teardown before delivery, not a demonstrated production retirement gap. Earlier
uninstrumented red runs are retained and are not retroactively assigned a cause.

The twenty-four standing tripwires now observe both trusted native cancellation
callbacks before sampling and unbinding. Their repetitions and original reducer,
end-event, retained-target, workspace and Stop assertions are unchanged. The
eight passive diagnostic cases use the same event-completion boundary. No retry,
expected-state polling, tolerance or production repair is introduced. CI keeps
the full test job and adds a separate rapid native-diagnostics job in ci.yml;
neither job deploys a branch. Closing immutable results are in the build report.

All twelve horizontal target and anchor ownership cases pass in the rapid 1567
job. A native trace exposed lostpointercapture before the first Move in the new
fixture; its held-button DevTools protocol is corrected. An instrumentation-only
quoting syntax error was also repaired. These are new tooling repairs, not
changes to the frozen oracle or engine semantics. Exact tie geometry, delivery
and modifier assertions remain.

This is not a complete acceptance inventory for automatic migration. In
particular horizontal ownership does not certify simultaneous equal-distance
vertical target/anchor ownership through pitched pointer quantization. The full
position-touching frozen before/after trace inventory and zero-pitch schema 17
migration golden are not delivered by this leg. The production codec remains
untouched and the migration gate stays closed. No existing project gains ground,
no new-project ground is added, and no deployed live proof or merge is claimed.


### December 12, 2026: run thirty-five measured vertical and position baseline

The working branch adds native vertical target and anchor tie ownership cases
through geometry and order changes, modifier transitions and release Control at
pitches 0, 0.4 and -0.6. Reciprocal-zoom displaced cases retain literal tie origin
128. Complementary ordinary-zoom cases hold quantized pointer height fixed at
the exact tie, then release one screen pixel away. All earlier horizontal cases
and twenty-four cancellation tripwires remain unchanged. A new-test expectation
incorrectly treated Control as disabling the independent unit grid; its four
failures are retained in run 1577. The repaired tests separately assert literal
raw release height and grid-rounded placement. No production snap repair or
universal cancellation-flake verdict is claimed. Closing CI is in the report.

A native capture now freezes actual observations for placement, transforms,
camera, tile painting, picking, depth ordering, magnetism, all 121 standing
fixed steps, save and load. The fixture is 88,566 bytes including final LF, with
378 negative-zero literals, committed without reserialization. Exact text and
strict numeric replay passed in focused run 1576. A tilemap absent from the
standing scene is exercised only as an explicitly disposable derivative at
Slider pose. Canvas recording calls the real methods and makes no pixel claim.
The source workspace hash, oracle fixture and oracle arithmetic stay immutable.

The full per-surface scope, provenance and remaining paths are recorded in
[tests/position-before-inventory.md](tests/position-before-inventory.md). The
complete migration gate remains closed: runtime capture uses explicit disposable
basis admission, while persistence records the real old authored chart. A
chart-labeled state contract and migrated production replay, plus the uncaptured
authored action, dynamic camera, nested-transform, animation, variable, joint,
servo, force and collider paths listed there, are not yet coherent goldens.
This measured standing baseline must not be promoted to complete acceptance.

Production project.js remains unchanged at 26,079 characters with blob
0637c1908156dd804fc3d2643aa18028870b2c60. No automatic migration, new-project
ground or existing-project ground is authored. No compatibility runtime branch,
dependency or new volumetric stacking solver is added. Existing planar support
is untouched. ci.yml remains test-only, now also running frozen trace replay in
its native-diagnostics job. No branch deployment is established; live proof
waits for the separately approved merge. Main and daily-report/ are untouched.


### December 12, 2026: run thirty-five workflow numbering correction

The preceding entry uses two incorrect workflow sequence numbers. The four
new unit-zoom release expectations failed in run 1578, not 1577. Exact frozen
fixture replay passed in run 1577, not 1576. The repaired focused job in run
1580 passes all 46 tests with zero failures, including the literal raw release
checks, final grid-rounded placement and exact frozen trace replay. The final
full-suite result is recorded separately in the build report.


## December 13, 2026: run thirty-six chart-labeled before contract

Run thirty-six on z-core-cutover freezes a lossless chart-labeled persistence
wrapper and broader actual Chromium before observations. The standing raw source,
run thirty-five golden bytes and arithmetic remain unchanged. Raw authored-XY
save/load envelopes are separate from explicitly admitted canonical-XZ runtime
poses; neither is relabeled as the other. Production saveWorkspace/loadWorkspace
transport and both zero signs are observed without touching the standing storage.

Committed golden additions cover three mutated nested hierarchy frames, seven
dynamic camera frames, and sampled animation/variable, movement/spawn,
gravity/servo and rigid-joint/planar-contact paths. The per-surface inventory in
tests/position-before-inventory.md records exact bytes, hashes, capture runs,
admission boundaries and unmeasured branches. Golden replay compares every byte
and strict numeric structure, with no tolerance or sign normalization.

Two new harness assumptions were corrected without changing existing tests:
queue segment identities require independent real browser processes for literal
recapture, and the old source omits a root identity that editor startup assigns
per session. The startup diagnostic selects poses and exact retained raw source,
not an invented stable root ID. No cancellation tripwire or passive native
synchronization was changed. Final failures and passing counts belong in the
build report, including intermediate new harness failures.

Actual editor startup is now observed without manual basis admission. Its gate
verdict is data, not a passing migration assertion. The old-chart Wall pose is
not the canonical before pose. Broader authored branches, lossless canonical
persistence mapping and same-contract production replay remain unfinished.
Consequently the coherent migration gate stays closed: editor/js/project.js is
untouched, no automatic migration or new schema is published, and no ground is
authored. Existing projects never receive a floor. No compatibility engine path,
legacy runtime switch, dependency or volumetric stacking solver is introduced.
Existing planar collider support remains production-owned and measured.

Only the test workflow exists. No deployed branch proof is claimed. Main and
daily-report/ remain untouched. Any merge remains a separate owner decision after
the coherent runtime, migration and adapted acceptance contract are green.

## December 13, 2026: run thirty-seven measured branches and closed migration gate

Five additional lossless actual-Chromium fixtures now live in tests/. Their
per-surface scope, chart labels, bytes, hashes and capture runs are recorded in
position-before-inventory.md. None replace the earlier before traces.

The recursive persistence fixture separates valid frozen old source, prepared
canonical candidate data and actual production persistence doors. Birth-only
recursive templates and unused presets save/resave; the old positional-leaf
variant is rejected at the existing production preset gate. Both zero signs
remain explicit in fixture text and the zero-path ledgers.

Native mechanism fixtures exercise hinge and slider records, motor off/on,
compound parts, editor-captured internal joint recipes, recipe births and shared
stepPlay passes. A separate angularResponse-enabled hinge fixture proves an
actual angular difference without rewriting the earlier non-angular observation.
The variable fixture measures authored numeric condition gates driving position,
including the observed resumption of a timed glide after an instantaneous write.
These sources are already native XZ. They are not migrated old projects and do
not establish zero-Z equivalence against the old oracle.

The old authored mechanism map measures the unresolved production boundary:
old hinge and compound recipe inputs load but do not match prepared canonical
poses; the pure old vertical slider axis is rejected by native XZ axis validation;
the old variable-conditioned position action is rejected as invalid world data.
Actual editor startup still reports canonicalRuntimeMatch false. Wall remains
{x:200,y:200,z:0}, not frozen canonical {x:200,y:0,z:-200}.

All five new tests use the same mounted Chromium harness as the standing and
broader captures. Exact string replay and strict numeric structure pass all 56
focused tests in Actions run 49076575611, zero failures and zero skipped tests.
That shared file is not yet the coherent whole-inventory migrated acceptance
contract. Complete chart-labeled canonical save/reload and real-editor old-source
runtime replay remain open, including recursive birth execution. No zero-Z
bit-identity verdict is claimed. Final full-suite counts are in the build report.

The migration gate stays closed. editor/js/project.js is untouched at 26079
characters: schema publication 98, rejection 153, normalization 306/308,
deserializeScene 312 and direct pose copy 321. No automatic migration or new
schema is published. No ground is authored for new projects in this leg, and
existing projects receive no floor. No legacy runtime flag, compatibility engine
branch, dependency or volumetric stacking solver is introduced. Existing planar
support, frozen arithmetic, standing workspace bytes, all existing tests and the
24 passive-synchronized cancellation tripwires remain unchanged.

A new harness assumption and a retained partial editor replacement were repaired
without removing or weakening old tests. Failed intermediate commits remain
visible history. Canonical-door and frozen schema acceptance tests still belong
to the ordinary full suite; green diagnostics alone cannot replace them.

Only test-only ci.yml was present in the inspected workflow directory. No branch
deployment proof or live test is claimed. Main and daily-report/ are untouched.
The working branch continues to mature. Merge remains a separate owner decision
after the coherent runtime, migration and adapted acceptance contract are green.

## December 13, 2026: run thirty-eight recursive acceptance boundary

The source audit now names the missing canonical persistence or production
replay observation for each standing, broader and recursive fixture surface in
tests/position-before-inventory.md. This is not whole-inventory completion.
Old authored envelopes, old save/resave strings, prepared payloads and admitted
canonical runtime remain distinct. An already-native control cannot stand in
for a migrated old project. The candidate payload has no published schema and
must not be mislabeled as an old loadable project to manufacture acceptance.

A new appended Chromium test measures a native recursive birth graph through
production serializeScene, deserializeScene and stepPlay. The retained golden
is position-native-recursive-before.json, 14006 bytes including final LF. It
contains the separate 2375-character raw/save/resave strings and thirteen
shared-clock frames. Both zero signs survive dormant catalog round trips.
Repeated capture uses a genuine fresh Chromium process. The first capture
passed all 57 native diagnostics in Actions run 49080190851. The appended
contract also checks actual editor startup, unused presets, mounted Play and
Stop without exposing mutable runtime objects. Final CI results belong in the
build report, not an inferred promise here.

The old recursive rejection is precise: frozen old moveBy has dx/dy; native
copyMoveAction requires dx/dz. The old validator still admits its own graph.
Transport maps the zero-valued old leaf to native dx/dz without normalizing
either sign. Separately, worldStart is the global first Play edge, not a
per-birth callback. The new executable descendant graph uses ordinary after
triggers. The initial new test assumed otherwise and failed; only that new
test was corrected, with its movement assertion retained. No existing test
was removed, disabled or weakened, and no engine semantic was changed.

The actual standing old-source editor startup remains a separate gate. No
claim is made that its canonicalRuntimeMatch became true. Whole-inventory
canonical save/reload mapping and coherent old-source production replay are
still incomplete. Therefore editor/js/project.js stays unchanged. No automatic
migration, new-project ground, migrated floor, legacy runtime flag, engine
compatibility branch, dependency or volumetric stacking solver is introduced.
The existing planar support, frozen oracle, standing source and passive native
cancellation synchronization remain untouched. No branch deployment is proved;
test-only ci.yml is not deployment. Main and daily-report/ stay untouched and
merge remains a separate owner decision.

## December 13, 2026: run thirty-nine persistence observations, gate closed

Four measured surface maps now separate old authored input, real old production
save/resave/runtime, explicit disposable canonical admission and native canonical
save/resave/runtime. The maps cover three mutated nested hierarchies, five tile
paint boundaries with existing planar colliders, four picking points with native
Canvas depth calls at three pitches, and seven dynamic camera command samples
from persisted camera data. The camera old-chart derivative is independently
admitted by the frozen old validator. It is not an automatically migrated project.

The four immutable Chromium goldens total 205140 UTF-8 bytes including final
line feeds. Complete strings and strict numeric structures are checked, with no
signed-zero normalization or tolerance. Captures repeat in genuinely fresh
Chromium processes. The first complete measurement passed 61 native diagnostics
in Actions run 49087818989, job 150997301669. Mandatory frozen golden replay is
now required. Closing full-suite results belong in the build report.

All ten old production comparisons are canonicalRuntimeMatch false. Actual
mounted old-source startup also remains false: Wall is {x:200,y:200,z:0}, not
{x:200,y:0,z:-200}. Native controls do not close old-source rows. All fourteen
whole-inventory production acceptance rows remain open, with four now carrying
additional persistence controls. Camera commands still need an authored graph;
placement, force/servo, animation/variables, movement/births, joints/support,
recursive catalogs, motors/recipes, active hinge, variable scheduling and actual
workspace migration replay remain required as itemized in the test inventory.

The production codec stays unchanged. No automatic migration or new-project
ground ships here, and no existing project receives a floor. There is no zero-Z
bit-identity migration verdict, legacy runtime flag, engine compatibility branch,
dependency or new volumetric stacking solver. Existing tests, frozen arithmetic,
standing workspace and passive native-delivery synchronization remain unchanged.
Only test-only CI coverage expands. Main and daily-report/ stay untouched.
There is no branch deployment proof; live proof waits for the separately
approved merge after the single coherent acceptance contract is actually green.

## December 13, 2026: run forty exact persistence controls and an unopened migration gate

This leg ships measured chart-labeled placement/snapping, force/gravity/servo,
animation/variable and movement/birth maps. Together the four new frozen maps
contain 185232 UTF-8 bytes including final line feeds. They retain complete old
and native canonical persistence envelopes, strict numeric structure and both
zero signs. The authored animation/read and move/spawn requests now persist as
actual rules on independently old-validator-admitted derivatives. Native saved
graphs reload through the real editor decoder before frame execution. Movement
uses four genuine Chromium processes to retain literal process-owned queue and
birth identities. No fixture arithmetic, raw standing workspace or oracle changes.

The fourteen-row production admission diagnostic calls actual deserializeScene,
not a test-only production shim. Its original frozen map records 24 initial
case observations: 21 admissions, zero canonical initial-pose matches and three
explicit rejections. An added observation folds in the new persisted authored
graphs while retaining the original assertion. These are initial-door diagnostics,
not a coherent whole-inventory dynamic runtime acceptance contract. Eight groups
have native persistence controls, six still lack a new map, and zero of fourteen
production migration rows close. The inventory lists each remaining boundary.

A native run recorded four failures before repair: three existing cases failed
before DevTools became available, and a new force-probe argument re-encoding lost
fourteen negative-zero expected leaves. Instrumentation was retained first. The
force probe now passes exact fixture text; CI serializes test files without
changing existing tests, deadlines, instrumentation or repetitions. Successful
native repeats do not erase that failure or close delivery synchronization.

The startup wall still has old {x:200,y:200,z:0}, not canonical
{x:200,y:0,z:-200}. Normalization at project.js 306/308 retains old coordinates;
decode directly copies transforms at 321 with no authored basis transport. Old
recursive preset rejection remains at 281, old move grammar at 268/285, and old
vertical slider axes fail the native XZ magnitude gate in src/joints.js 113-117.
No production fix is claimed or shipped. The production codec remains 26079
characters, blob 0637c1908156dd804fc3d2643aa18028870b2c60.

The migration gate stays closed. Whole-inventory dynamic acceptance and zero-Z
bit identity are unproven. No automatic migration, default ground or floor is
authored. Existing projects receive no floor. No engine compatibility branch,
legacy runtime flag, dependency or volumetric stacking solver is added. Existing
planar collider support remains untouched. The workflow is test-only; live proof
waits for the separately approved merge. Main and daily-report/ are untouched.

## December 13, 2026: run forty-one measured persistence boundaries

Run forty-one adds chart-labeled joint/contact and mounted workspace maps, plus
old-door observations paired with independent native motor/recipe, active hinge,
variable scheduling and recursive preset controls. Complete envelope strings and
strict numeric structures are frozen. Both zero signs remain data. Fresh Chromium
processes recapture literal observations; ordinary JSON argument transport is not
used for expected fixture data. No standing workspace or frozen oracle is edited.

The joint map retains existing rigid endpoint and planar circle-contact traces.
The motor/recipe controls separately retain compound parts and recipe births;
these narrow observations are not a new volumetric stacking solver. The mounted
native workspace matches the detached admitted poses and adds no floor. Actual
old-source startup still reports canonicalRuntimeMatch false: Wall remains
{x:200,y:200,z:0}, not {x:200,y:0,z:-200}. An independently authored native control
is never promoted to old-source migration equivalence.

The production contract is not coherent across the whole inventory. All fourteen
old-source dynamic production acceptance rows remain open. The direct transform
copy at editor/js/project.js 321 still has no authored basis transport after
validation at 313. Old recursive preset and conditioned command grammar gates
remain at 268, 281 and 285; the old vertical slider reaches the native XZ-axis
rejection at src/joints.js 113-117. Shipping an unconditional old-chart transport
without proving native save/load and every affected surface would be dishonest.
The production codec, candidate codecs, schema publication and defaults remain
untouched. Schema rejection, canonical-door assertions and frozen arithmetic are
not weakened. No legacy flag, compatibility branch, genre logic or dependency is
introduced. Existing planar support remains intact and migrated projects receive
no floor. Automatic migration and live proof remain gated; only test CI exists.
Main and daily-report/ are untouched. No pre-run test is removed or disabled.

The stronger same-source prepared-envelope experiment is separately instrumented.
Actions 49097759430 native job 151028588859 records two dynamic replay failures
in the motor/recipe and hinge checks, while variable and recursive preparations
pass. This is a stop, not permission to revise frozen arithmetic. Complete
before/save-load traces are captured before any semantic repair. Independent
native controls remain separate from this stronger experiment.

### Run forty-one prepared replay diagnosis and measured follow-up

The initial two prepared replay failures are fully instrumented in Actions
49098066651. Both have zero numeric leaf differences and thirteen hinge record
key-order differences. The new test had assumed identical insertion order for
referenceAngle across two production constructors. That assumption is corrected,
not the engine: strict Object.is structure is required and both raw record orders
are retained in byte-exact goldens. The first full failure is frozen separately.
Actions 49098512822 native job 151031021107 then passes all six early map tests.
Same-source prepared motor/slider/recipe, active-hinge, variable and recursive
maps are now committed and mandatory replay is wired. These use an explicit
disposable native-door envelope after the committed preparation kernel. They do
not change actual old-source production admission, prove every frozen before
trace equivalent, or open the migration gate. All fourteen dynamic production
rows remain open. The per-surface inventory records each narrower boundary.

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


### December 13, 2026: actual old-source fixed-Play admission evidence

Run forty-two adds a mounted Chromium diagnostic to
`tests/position-production-contract.test.js`. It sends the exact frozen old
source strings through the real `deserializeScene` door, not through a prepared
native envelope. All fourteen groups are enumerated. Of 26 observations, 22
admit and execute thirteen fixed Play samples each, with independent resave
replay; four reject at the unchanged production gates. This is 286 samples per
pass, not 26 distinct projects or fourteen closed runtime contracts.

The exact capture and strict difference report are retained in
`tests/position-run42-old-source-dynamic-evidence.json`, from Actions
[49131205810](https://github.com/thefoundationsofgaming/gkiln/actions/runs/49131205810),
native job 151134492843. The new test initially confused cross-constructor
property insertion order with value divergence. Before repair, full traces
showed zero strict value differences; Motors/recipes case zero and Active hinge
case zero each had thirteen joint referenceAngle key-order differences. The
repair changes only that new assumption: both raw trace orders are frozen
byte-for-byte, and strict save/load numeric structure, signed zeros, fresh
Chromium process replay and all original assertions remain mandatory. No frozen
before fixture or arithmetic is edited. Closing CI counts belong to the build
report, not this pre-close evidence checkpoint.

The diagnostic is not mounted wall-clock execution, camera adapter execution,
picking or draw-order certification, edited placement/paint replay, or canonical
old-source dynamic equivalence. Its scheduler adapter counts requests only.
The old recursive dormant catalog also has absent optional transforms in the
planned snapshot versus runtime defaults; that shape mismatch alone proves no
numeric transport defect. The executable recursive preset still rejects.

Production remains unchanged: project.js 312/313 validates before admission,
321 directly copies poses, 268 gates old move grammar, 281 rejects presets and
285 rejects invalid worlds. src/joints.js 113-117 rejects the old vertical slider
because its native XZ axis magnitude is zero. Unknown schemas 0, 18 and 99 still
reject. Zero of fourteen whole-runtime old-source rows close. The full-inventory
canonical trace contract and zero-Z bit identity are not proven, so the first
production basis candidate, candidate codecs, automatic migration and new-only
ground default remain gated. Existing projects receive no floor; planar support
is unchanged. No legacy runtime flag, compatibility branch or genre knowledge
is added.

The unchanged passive eighteen-case touch diagnostic now repeats three times
per native CI job, stopping on the first failure with full event-entry logs.
Actions 49131205810 passes all three repetitions, 54/54, without a new failing
observation. This does not explain or close the preserved cancellation failure
at mounted-browser.test.js 991. No input timing repair, wait, deadline change,
removed assertion or disabled test is introduced. Only test CI is present; no
branch deployment or live proof is claimed. Main and daily-report/ stay outside
this run.


### December 13, 2026: run forty-three authored-contract audit

The new position-run43-contract-audit.test.js exercises all fourteen committed
source groups and twenty-six observations with the existing basis kernel and
authored transport. The first seventeen checks pass in Actions 49143421926.
The added publication witness also passes in Actions 49143604942, for eighteen
checks. These are authored-data and initial-pose proofs, not whole-runtime row
closures. Source text, optional field absence and both zero signs are retained.
No historical test, fixture, arithmetic, deadline or assertion is replaced.

A concrete boundary witness uses the already committed nested native control,
not a newly relabeled candidate. Both its old source and canonical saved control
publish schema 17. Its canonical Wall position {x:200,y:0,z:-200} becomes
{x:200,y:-200,z:-0} if the old authored transport is applied again. Thus adding
an unconditional rotation at deserializeScene while serializeScene still
publishes the same chart-ambiguous envelope is not a coherent save/load fix.
This is a measured constraint on a seam-only patch, not a claim that the full
cutover is impossible or that the basis mathematics is defective.

Production project.js, joints.js and both candidate codecs remain unchanged.
All fourteen complete old-source dynamic production rows remain open. The
coordinated single-chart persistence boundary and adapted acceptance proof
remain required before publication changes. Automatic migration and new-only
removable ground are not shipped. Existing projects gain no floor. No legacy
runtime flag, compatibility branch, genre logic, dependency or volumetric
stacking solver is introduced. Existing planar collider support is untouched.
The CI workflow now runs the exact audit early and retains its original three
passive repetitions and serialized full suite. Final counts belong to the
build report. Main and daily-report/ are unchanged; no merge or live proof.

### December 13, 2026: run forty-four paired persistence candidate

The shutdown tripwire now records raw process-exit events, elapsed times,
Browser.close acknowledgement or error, process state and complete stderr
before the unchanged graceful-shutdown assertion. Its 5000ms deadline is
unchanged. Actions 49148708102 contract job passes 36/36 magnetic cases:
36 exit-code-zero processes, no signal, no forced cleanup and no deadline
observation. Request-to-exit durations range from 64.396 to 96.522ms. This is
passing evidence, not a cause for the prior intermittent shutdown failure.
Neither a broken test assumption nor a product defect has been established.
No assertion, deadline, frozen source, fixture arithmetic or tripwire is removed.

src/z-up-persistence-contract.js is an isolated prospective paired boundary,
not imported by the editor or player. Candidate publication writes canonical
schema 18. Candidate admission transports schema 17 and older once, through
frozen authored validation, and never transports 18. Unknown schemas reject.
The explicit private schema-17 envelope adapter exercises the current native
validator and constructor without coordinate transport. This adapter is proof
scaffolding, not production publication or an engine compatibility branch.

The seventeen-check candidate audit passes all fourteen groups and twenty-six
sources: exact authored initial poses, detached input, schema discrimination,
canonical save/resave bytes and thirteen fixed Play samples per source before
and after reload. The committed Wall witness remains {x:200,y:0,z:-200} after
candidate save/load; zero-depth signs retain exact identity. Independent fresh
Chromium processes additionally match the unchanged movement/birth golden for
76 frames, including literal queue identities, and both force/servo goldens for
five steps each. Actions 49149235878 reports 19/19 candidate checks. Raw paired
observations precede strict comparisons; no golden is rewritten.

This does not close a whole-runtime production row. project.js remains the
original publisher/admission implementation, and joints.js is unchanged.
The actual production grammar stops at 268/281/285 and vertical slider rejection
at joints.js 113-117 remain. Candidate preparation admits those old forms before
native validation, but production does not yet use it. Full edited hierarchy,
camera adapter, paint/support, picking/draw order, contact, angular, scheduled
callback and mounted startup equivalence are still required. Self replay is not
before-trace equivalence. No one-time automatic migration, production schema
change or new-project ground default is wired. Existing projects receive no
floor. The standing schema-twelve workspace remains immutable. Main and
daily-report/ are untouched. The original paused cancellation red remains
unexplained; the unchanged passive three-observation workflow stays enabled.




## December 13, 2026: run forty-five coordinated production persistence

The public project validation, publication and construction doors now use the
shared persistence boundary. Frozen supported authored schemas transport once;
canonical schema 18 admission never transports again. Publication writes 18.
Native grammar and construction are exposed as an immutable primitive table,
not a runtime chart flag. The internal schema-17 envelope adapter remains
private scaffolding; the two frozen schema17 codecs and oracle arithmetic are
unchanged. Old movement, recursive preset, conditioned-position and vertical
slider sources reach native validation only after coordinated authored transport.
Sharing, detached preview and the standalone player admit supported schema tags
through the same boundary instead of rejecting new canonical exports.

Actions 49159082125 production job 151223445647 passes the new real-door
Chromium diagnostic: fourteen groups, twenty-six accepted source observations,
zero rejects, exact canonical constructed initial poses and 338 fixed Play
samples per pass before and after reload. Fresh processes repeat 415985 bytes,
SHA256 fb1978ce46cd23eb80da1255496268d70af01d1c151ba01d75b45cd5b7ebc33d.
The independent production replay matches 76 movement/birth frames and ten
force/servo steps without changing fixture bytes, arithmetic or numeric signs.
Mounted startup now proves canonicalRuntimeMatch true, nativeStartupMatch true
and sameRuntime true. The old Wall mounts at {x:200,y:0,z:-200}; the original
1473-character workspace stays byte-identical in disposable storage, with three
children and no added floor. Standing workspace storage is not edited.

These close admission and exact fixed save/load subcontracts for all fourteen
groups, not all fourteen whole-runtime acceptance rows. Editing, hierarchy
gestures, camera adapters, paint/support, picking/draw order, complete contact
and recipe dynamics, actual schedules and universal frozen before-trace parity
remain separate scopes in tests/position-before-inventory.md. The fixed trace
counts schedule requests and uses a no-op camera adapter. Selected independent
movement/force goldens do not certify every position-touching execution path.
Historical pre-cutover snapshot tests still expose changed chart assumptions
and branch acceptance is not green at this checkpoint. Those assertions and
frozen snapshots are retained, not rewritten to declare success.

The migration gate remains CLOSED. No automatic storage rewrite or new-project
ground default is authored. Existing projects receive no floor. No runtime
legacy flag, genre knowledge, dependency, planar collider change or merge is
introduced. Main and daily-report/ remain untouched. Only test CI exists, so
no branch live proof is attempted. Passive cancellation diagnostics, all twenty-
four tripwires and magnetic shutdown telemetry retain their original assertions
and deadlines. A green observation does not establish either ghost's cause.


### December 13, 2026: run forty-six acceptance chart repair, partial

The production contract is unchanged in this leg. Public authored admission owns
the single XY/depth transport, canonical publication owns schema 18, and a native
save must not be relabeled as old authored input. Tests now distinguish these
three facts instead of assuming the public door still returns the old chart.
Literal pose, velocity, camera-channel and signed-zero assertions replace only
those obsolete assumptions. Frozen old validators remain independent references.

Four historical captures have paired new witnesses, not overwritten originals.
Lossless reporter observations prove their only changes are 26 schema tokens.
Every other raw byte, property order, numeric leaf and optional absence is exact.
position-run46-schema-only-audit.test.js hashes both sides and rejects any other
byte change. All 77 incoming suite failures and 27 repeated native failures are
frozen in position-run46-incoming-*.json. No unresolved numeric difference is
classified as harness weather. Full per-case disposition belongs to the run46
triage account and the closing report, not an inferred green claim here.

The standing baseline no longer explicitly rotates a world after public
admission already rotated it. Its authored bytes and frame goldens are unchanged.
Raw paired observations and a lossless reporter add evidence only, not scheduling
repairs. No original test or deadline is removed, skipped or relaxed.

Whole-runtime closure is still not established. Migration, automatic storage
rewrite and default new-project ground remain gated. Existing projects receive
no floor. Main, daily-report/, frozen authored sources and engine code are untouched.


## December 13, 2026: Run forty-six solver capture checkpoint

Force/servo and joint/contact public-door captures no longer perform a second basis transport in the test. The original raw sources, original outer fixtures and independent canonical before/runtime frames remain unchanged. Both old and new full outer observations are preserved; new hash and frame audits require exact signed zeros and insertion order. New outer witnesses reflect canonical publication and public/native runtime equality, not an automatic stored-project migration. Final CI remains required. No whole-runtime row is promoted, and the migration and new-project ground gate remains closed.
