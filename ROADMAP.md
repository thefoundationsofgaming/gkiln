# The Gaming Kiln: Roadmap

**You can wake worlds.**

Designed and Made by Relic & Ember Studios

The Gaming Kiln is the full name, gKILN is the brandmark, and `gkiln` is the technical name. We are building a general-purpose game engine native to the browser. Unreal, Unity, and Godot are the class of tool we aspire to build, not a claim about what works today. The [founding canon](DESIGN.md) records the decisions behind this roadmap.

## Who it is for

Everyone. A non-coder should be able to make a real game in the visual editor without ever seeing code. A coder should be able to work just as easily in script. The rule is simple: everything the editor can do visually, code can do through the same API underneath. No feature lives only behind a panel.

## Founding principles

We settled these on December 7, 2026:

- **General-purpose from day one.** gKILN is its own project, not The RPG Foundation grown up. It is not built around the needs of any one studio game.
- **2D first, perfected.** 3D comes later as a selectable mode, not a rewrite. The scene model is dimension-agnostic from day one: transforms carry `z` even when 2D ignores it, and cameras and renderers sit behind one seam. Adding 3D means adding a renderer, not starting over.
- **In-house, with zero dependencies.** We build the render engine, sound engine, input system, scene graph, asset pipeline, and editor ourselves. We are not starting with someone else's engine or borrowing those systems.
- **Any game.** RTS, RPG, FPS, side-scroller, visual novel, or something without a name yet: the engine never knows what genre it is running. Its core provides genre-neutral primitives for scenes, rendering, input mapping, collision, audio, UI, scripting, and save and load. Makers assemble genres from those pieces. Templates and examples may ship on top of the engine, never inside it. An RTS maker and a visual-novel maker are equally first-class.

## What exists today

**First stone, December 7.** We laid down the repo scaffold, README, [DESIGN.md](DESIGN.md), `.gitignore`, and a zero-dependency `package.json` that uses ES modules and runs `node --test` through `npm test`. We built and tested the dimension-agnostic Transform kernel in [src/transform.js](src/transform.js), and set up CI on Node 24.x. The source has JSDoc and comments that explain why decisions were made. That matters to us because Relic reads the source to learn from it.

**Walking skeleton, December 7.** [src/loop.js](src/loop.js) runs updates and draws with a variable delta and start and stop controls. Fixed timestep versus variable delta is still open. [src/node.js](src/node.js) gives the first scene node a name, a Transform, children, and an ordered update. [src/renderer2d.js](src/renderer2d.js) draws to Canvas 2D by hand, without a camera for now. We added loop and node tests, [demo/index.html](demo/index.html), and a README note. The [live demo](https://thefoundationsofgaming.github.io/gkiln/demo/) is served by GitHub Pages from the root of `main`. It moves one shape. It is not a playable game or a usable editor. The skeleton modules are explicitly pre-canon: the founding scene model may reshape or replace them.

### What we decided for creators

On December 7 we made eight creator-side rulings. These are design decisions, not a list of features that already work.

1. **Editor first.** Make the tools work before making a welcome screen. First-run and welcome design can wait until release.
2. **The project is the whole workspace.** It lives in the browser and autosaves. A creator can export one `projectname.gkiln` file and import it later to restore everything as of that export. A schema version lets future gKILN read older exports. Export is all-or-nothing: a partial snapshot never passes for a complete project.
3. **Four panels, with ease of use as the test.** Start with a scene tree, viewport, inspector, and assets panel, plus play controls. Keep what helps and improve what gets in the way. Familiarity alone is not a reason to keep something.
4. **Drag and drop first.** Pull a placeable thing from the palette into the viewport and move it by hand with pointer-native, touch-friendly controls. The scene tree and right-click creation are power shortcuts. All paths edit the same world through the same API that code uses.
5. **Three doors into one house for logic.** Start with a library of modifiable functions, actions, and behaviors you can attach to assets and sprites. When-then rules are the native tongue for connecting them; node graphs are the deeper workshop. JavaScript sits underneath. All three doors share execution semantics, with nothing reserved for panels or code alone.
6. **Play without risking the project.** Play runs a disposable preview copy, never the real workspace. It happens in place by default, with the editor controls stepping aside, or in a new tab if the creator chooses.
7. **Import and creation both count.** Drag in common image and sound formats first. Built-in creation tools follow as an equal part of the engine. Imported assets are embedded in the workspace and travel inside the project export, rather than depending on links that can break.
8. **Publish through the studio site.** Every creator can publish finished games through our site. Certain paid tiers will unlock downloading and self-hosting the game as a single self-contained HTML file with the engine, world, and assets together. Pricing and tier contents are deferred.

## The road ahead

These phases are in working order, not on a calendar. The scene model is the next design conversation, and what we learn there can change how the following work takes shape.

1. **Scene model ruling.** Decide what a node is, how behavior attaches, and how the world updates. Nothing in the walking skeleton gets to settle those questions by default.
2. **Editor shell v0.** Get the four panels on screen. Drag something from the palette into the viewport, select it, and move it by hand while the scene tree keeps up. This is the first point where gKILN should feel like a tool.
3. **Projects.** Give the browser workspace autosave and build complete `.gkiln` export and import. A round trip should restore the workshop as it was at export.
4. **Play loop.** Press Play to enter a disposable preview world and Stop to leave it. The real workshop should be exactly as it was before Play.
5. **Logic v0.** Ship the first when-then rules and built-in behaviors. Make them work through the same execution model before expanding the library.
6. **Assets v0.** Import images and sounds, give them a home in the asset panel, and add an asset viewer. Start by viewing images; model files follow when 3D arrives.
7. **Sound engine and sound editor.** Build the in-house audio engine first, then build the editor that lets creators edit what that engine plays.
8. **Creation tools.** Add a sprite painter and other built-in making tools. Making something in the workshop should be as natural as bringing a file into it.
9. **Sharing and the hosted service.** Let creators publish through the studio site. Build the single-file game download and self-hosting path for eligible paid tiers. This is separate from exporting an editable project.
10. **Selectable 3D mode.** Add 3D after 2D is perfected. Use the shared scene model and the camera and renderer seam instead of rewriting the engine.

## Open questions

- **License:** unruled.
- **Scripting surface:** JavaScript sits underneath and visual and script access must stay at parity, but the exact creator-facing surface is open.
- **Editor form:** largely ruled on December 7. The four panels and interaction priorities are set; the details still have to earn their place in use.
- **Export story:** ruled on December 7. Complete versioned workspace export and import, and a separate self-contained HTML download for eligible published games, are design decisions, not shipped features.
- **The RPG Foundation:** the long-term relationship is open. gKILN's independence is not.
- **Business:** deferred, including pricing and what each tier contains.
- **Loop timing:** fixed timestep versus variable delta is still open. The skeleton uses variable delta for now.

## A note from the workshop

The Gaming Kiln is only days old as we write this. We founded it on December 7, 2026, and that same evening the walking skeleton moved its first shape. One shape is not much of a world, but it was good to see it move. The road is long, and the kiln is warm.

## Destination Platforms

**December 7, 2026.** We want games made with gKILN to be played everywhere people play. Browser games come first. This phase is browser only, by decision. In the long run that means games on the mobile web and in native mobile apps, and phone apps that can open and view `.gkiln` project files.

Two rules keep those doors open:

- **The world is portable data.** A `.gkiln` file is plain JSON today and stays readable everywhere.
- **The core stays headless.** The engine's core modules stay free of the DOM so they can follow gKILN to other platforms.

Mobile support is not scheduled in any of the ten phases above. It is a long-run direction, not a near-term promise.


## One-way platform milestone

December 10, 2026. One-way body and rectangular part flags now expose the
composed local top as a supporting face while sides and underside stay open.
The inspector and shared code APIs author the same optional data. Detection,
mutual layer filtering, sensors and ordinary solid response retain their own
roles. The dated founding canon and README describe the precise contact and
sweep contract, compatibility, controls and executable regression coverage.
Per-part mass, per-part layers, rotational sweep, joints and a rules-language
drop-through request remain future work. No dependency or schema change is
introduced.


## Distance joints milestone

December 10, 2026. The first joints shelf adds project-level RIGID and SPRING
distance links, composed node-local attachments and fixed world anchors. The
Distance joints panel and shared code API edit the same validated optional data,
with target capture, spring settings, a selected attachment gizmo, bounded
admission and endpoint retirement. The dated canon and README document force
integration, fixed-count partial rigid projection, collision priority, numerical
damping and variable-step spring stability limits. The absent-list path and
schema remain unchanged, with no new dependency. Hinges, sliders, motors,
angular dynamics, per-part mass, per-part layers, rotational sweep, a
rules-language drop-through command and spawn-recipe cross-instance joints
remain open ground.


## Drop-through command milestone

December 10, 2026. The rules-language door for deliberate one-way passage now
shares the existing key trigger, exact-name and tag selectors, visual action
picker and code command. A single runtime-only thirty-collision-pass window
refreshes without stacking and ends early at full admitted geometric clearance.
Normal solids and detection are unchanged. Optional position FIFO dispatch uses
the existing queue caps, labels and destroy retirement. The dated canon and
README explain expiry and support-plane limits. Deterministic headless tests
exercise physics, rules, codec, queues and the mounted editor in ordinary CI.
No schema change or dependency is introduced. Hinges, sliders, motors, angular
dynamics, per-part mass, per-part layers, rotational sweep and spawn-recipe
cross-instance joints remain future work.


## Slider joint milestone

December 10, 2026. The second joints shelf adds SLIDER records with RIGID and
SPRING modes beside the existing distance records. A-local composed axes,
optional signed world-distance stops and perpendicular response use the shared
solver, mass, cap and retirement machinery. The common Joints panel exposes
axis and limits, spring parameters, code parity and the composed rail gizmo.
Dated canon and README append the precise partial projection, spring stability,
clamps-not-motors and collision-final-authority rulings. Deterministic CI tests
exercise motion, contacts, rotation, limits, validation, codec and editor parity.
No dependency or schema change is needed. Hinges, motors, angular dynamics,
per-part mass, per-part layers, rotational sweep, limit bounce and spawn-recipe
cross-instance joints remain future work.


## Per-part collision layers milestone

December 10, 2026. Compound rectangles can carry optional layer overrides.
Omission inherits body membership; explicit names replace membership for that
part in every narrow-phase admission path. Body permission lists remain mutual.
The shared part setter, codec, inspector selector and visible unknown-name
warnings expose the same power to code and visual authors. Rename propagates
to captured templates; removal retains explicit part references failed closed
while preserving historical body-reference retargeting to Default.
Deterministic ordinary CI covers contacts, events, impact gates, sensors,
one-way passage, codec, replay and mounted inspector parity. No schema change
or dependency is needed. Hinges, motors, angular dynamics, per-part mass,
rotational sweep, limit bounce and spawn-recipe joints remain open ground.


## Per-part mass milestone

December 10, 2026. Optional positive finite collision-part mass now weights
the chosen contact correction while absent values retain whole-node behavior.
The inspector has a blank-inherit field beside the shared code API. Codec,
snapshots and spawn templates preserve the optional data without a schema bump
or dependency. Gravity, node-owned bounce and friction, and whole-node joints
are unchanged. No center of mass, torque or tipping is implied. Hinges, motors,
angular dynamics, rotational sweep, limit bounce, spawn-recipe joints and
per-part mass flowing into joints remain open ground.


## Angular dynamics first slice milestone

December 10, 2026. Optional body angularResponse and finite spin now share the
physics copier, code state API, inspector, codec, snapshots and spawn records.
Opt-in spin integrates radians per second after linear movement and before
glides. Origin-based composed inertia sums base and per-part mass contributions.
Chosen contact correction, normal stopping/bounce and tangent friction impulses
produce bounded spin kicks. Gravity and joints remain torque-free. No schema
change or dependency is introduced; absent fields retain the legacy path.

The dated canon and README record support-patch contact points, mass bases,
affine inertia, the per-contact twenty-radians-per-second clamp, warning on
unusable inertia, rotation glide authority and the non-momentum-conserving
linear response boundary. Deterministic ordinary CI exercises sign, centered
controls, inertia, integration, serialization, spawn and lifecycle contracts;
the production inspector parity test uses real event handlers.

Hinges and motors remain open ground. Also open: limit bounce, rotational
sweep, spawn-recipe joints, per-part mass flowing into joints, center of mass,
joint torque and residual-time multi-impact integration.


## Hinge joints milestone

December 10, 2026. HINGE adds a RIGID point-to-point pin to the common joint
list, cap, validation, identity binding, retirement and codec. Composed local
anchors use the existing eight partial projections and whole-node mass sharing.
Hinge corrections now carry origin-based torque through the shared collision
angular impulse machinery. Distance and slider constraints stay torque-free.
Optional angle clamps are measured from the authored initial pose; equal bounds
lock, outward relative spin is removed by inverse-inertia sharing, and inward
motion remains free. The panel exposes anchors and degree limits beside the
same code API, with an allowed-swing wedge. The dated canon documents the
origin-near-anchor door pattern and possible offset-origin wobble honestly.
Absent hinges preserve the old path without a schema bump or new dependency.

Motors, SPRING hinge, limit bounce, rotational sweep, spawn-recipe joints,
per-part mass in joint translation, center of mass, joint torque beyond hinges
and residual-time multi-impact integration remain open ground.


## Hinge speed motor milestone

December 10, 2026. Optional motorEnabled, motorSpeed and motorStrength fields
extend HINGE without a new kind. The signed speed servo applies an acceleration
cap on relative spin, defaulting to 360 degrees per second squared, shared by
inverse origin inertia. Authoring accepts degrees; storage uses radians.
Stops outrank outward drive, inward reversal works, collision stays last, and
the off or absent path preserves existing free and limited hinge behavior.
The actual panel exposes on/off, speed, optional strength and a drive arrow;
its code example and editor state share the production validation API.
Deterministic ordinary CI exercises acceleration, signed steady targets, inertia,
static partners, jitter-free stops, admission, project roundtrip, replay and
mounted panel parity alongside the existing movement and collision protections.

Motors change spin only. They do not translate or roll a wheel through surface
friction. Gravity remains torque-free; offset-origin hinge wobble remains.
Position servos, slider motors, a separate MOTOR kind, rules-language motor
speed actions, SPRING hinge, limit bounce, rotational sweep, spawn-recipe joints,
per-part joint mass, center of mass and rolling from spin remain open ground.
Node templates carry angular state but do not create project joint endpoints.
No new dependency or schema change is required.


## Rules drive hinge motors milestone

December 10, 2026. The Rules panel and shared code API now author setJointMotorSpeed. Required finite speed is entered in degrees per second and stored in radians per second. Optional on preserves enabled state when absent, or explicitly enables or disables. A plain hinge gets an enabled motor, authored speed and default strength on first use; explicit off still wins. Enabled zero speed brakes relative spin to zero and holds rather than selecting an angle.

The rule's acting node addresses every live hinge attached at either endpoint, with no joint-name or node-selector targeting. Missing hinges warn once per firing and do nothing. This warning is explicit for the new motor rule; older impossible movement targets remain silent. Writes affect the next movement pass. Existing key consumption, condition rechecks, ordered rules, origin-inertia sharing, retirement, limits and collision authority remain unchanged. Real simulation, codec, replay and mounted panel handlers execute in ordinary CI. No dependency or schema change is introduced.

Open ground: joint name selectors, position servos, slider motors, a separate MOTOR kind, SPRING hinge, limit bounce, rotational sweep, spawn-recipe joints, per-part mass in joints, center of mass, rolling from spin and residual-time multi-impact integration.


## Contact traction milestone

December 10, 2026. Optional physics.traction couples angular contact-point slip
into node-owned Drift and spin. The inspector toggle beside Angular response and
the code API share copyBehavior validation. Missing flags retain legacy data.
The existing resolved contact chooses the origin arms; whole-node inverse mass
and origin inertia share a no-overshoot impulse. The larger endpoint friction
rate gives its exponential slip budget. Angular-off or nonphysics partners are
kinematic reaction sinks but contribute measured translation to relative slip.
For a centered circle on a stationary horizontal floor, vx = omega*R. General
no-slip means equal tangential v + omega cross r at the chosen origin arms.

Collision remains final after joints and before rules. Gravity is torque-free.
Sensors and bypassed one-way passes never roll. Existing impact torque retains
its twenty-radians-per-second clamp; rolling has a separate coupled friction
budget, not a second impact kick. Headless CI executes signed motor travel,
shove-to-spin, friction caps, part inertia, layer gates, bypasses, joint authority,
limits, moving platforms, serialization, replay and mounted inspector parity.
No new dependency or schema change is required.

Boundaries: no center of mass, far-origin wobble, no rest or sleep, no rolling
resistance, no rotational sweep, and slope behavior limited by contact normals.
Open ground: position servo, slider motors, separate MOTOR kind, joint name
selectors, limit bounce, rotational sweep, spawn-recipe joints, per-part mass in
joints, center of mass, rest and sleep, SPRING hinge and residual-time multi-impact
integration. Pure no-slip rolling does not decay merely because friction exists.


## Spawn joint recipe milestone

December 10, 2026. Captured subtrees now carry their internal joints as optional
jointRecipes. Both node endpoints must be inside the captured subtree; external
links and fixed world anchors are excluded. Each birth maps captured keys to its
new nodes and installs fresh records through the shared validated joint path.
The shared joint cap includes pending reservations. Overflow skips the whole
birth without consuming IDs or advancing cooldown, just like subtree admission.
A missing mapping logs an error and admits nothing half-wired. Same-body and
immovable no-ops, identity guards, destroy retirement and collision authority
remain intact. Absent recipes preserve old template bytes and behavior.

The existing Spawn rule section shows the captured joint count. The shared
makeSpawnAction API and captureJointRecipes with snapshotNode plus spawnAction
provide the same power to code. Snapshots and project save/load retain recipes
without a schema change or dependency. Deterministic ordinary CI exercises
all joint kinds, hierarchy remapping, cap reservations, validation, retirement,
legacy absence, codec roundtrips, replay and code/editor parity.

Open ground: position servo, slider motors, a separate MOTOR kind, joint name
selectors, limit bounce, rotational sweep, per-part mass in joints, center of
mass, rest and sleep, and one-endpoint capture if ever wanted. SPRING hinges
and residual-time multi-impact integration remain separate future work.


## Position servo delivered

December 10, 2026. The node's optional physics.positionServo now drives its
origin to a world target and holds there. Speed and strength are the complete
control contract: default 120 world units per second and 360 world units per
second squared, both positive finite. Missing or disabled stays inert. Targets
are finite world coordinates; a moving parent carries the child first, and the
child fights back within the same caps. There is no local-space mode here.

The drive is torque-free, follows gravity before linear integration, and yields
to position glides, joint projection and final collision response. It holds at
zero offset against affordable gravity. Pushes beyond strength cause temporary
yield and a bounded return after release, not an infinite constraint. Disabling
releases retained velocity immediately. Singular parent transforms warn once
and remain no-ops. The Physics controls, display-only selected target crosshair,
code data, snapshots and spawn recipes share the same validation and storage.

No servo rules action ships in this leg. Remaining ground: setServoTarget rules
action, slider motors, separate MOTOR kind, joint name selectors, limit bounce,
rotational sweep, per-part mass in joints, center of mass, rest and sleep,
rolling resistance and local-space servo targets. The existing headless CI suite
executes the bounded profile, hold, push, gravity, torque, parent, glide,
collision, capture, validation, parity and deterministic replay contracts.


## Slider speed motor milestone

December 10, 2026. SLIDER now accepts optional motorEnabled, motorSpeed and
motorStrength on its own joint record. Signed B-minus-A speed uses world units
per second in panel, code and storage, without angular conversion. Strength is
a positive finite acceleration cap, default 360 world units per second squared.
Existing inverse whole-node mass sharing gives an immovable partner zero share.
Stops outrank outward drive, and the motor is translation-only and torque-free.
Absent or off is the prior numerical path; zero speed brakes relative velocity.

The existing setJointMotorSpeed action gains an optional jointKind, default
HINGE for legacy units and explicit SLIDER for linear units. All live matching
attached joints receive in-place writes from the firing actor, with three-state
on, first-use defaults, preserved stops and bindings, next-movement effect and
one warning per unmatched firing. The joint panel adds house-style controls
and a display-only signed rail arrow. The Rules panel and code use the same
validated kind-aware helper. Captured and spawned internal recipes carry the
motor fields and fresh endpoint identities as ordinary detached data.

Gravity, Drift and position servos compete through their normal caps with no
motor-specific exception. Joint projection enforces the rail afterward, glides
still own their channels and collision remains final. Contact traction can
respond to driven translation without turning the slider into a torque joint.
Headless CI covers fixed and varying steps, signed acceleration, stops, exact
hold, braking, inverse mass, immovable partners, disabled parity, interactions,
rule lifetimes, recipe remapping, mounted panel parity and deterministic replay.

Remaining ground: a separate MOTOR kind, joint name selectors, limit bounce,
rotational sweep, per-part mass in joints, center of mass, rest and sleep,
rolling resistance, setServoTarget rules action and local-space servo targets.
No dependency or project migration is introduced.


## Servo target action milestone

December 10, 2026. setServoTargetAction({x,y},{on}) makes the position servo
rule-addressable. Rules and code share finite world X and Y plus a three-state
on selector. Existing speed, strength, fields and property order survive in-place
writes. Absent on preserves existing enabled state; first use on Physics creates
enabled true, speed 120 and strength 360 unless explicitly off. Off without a
servo is a harmless no-op. Off retains Drift and releases immediately. No Physics
body warns once per firing by the motor precedent; immovable servo warnings
remain solely the field own once-per-live-body responsibility, never doubled.

The exact rule actor owns the servo. No other node selector is implied. Ordered
rules run after movement, so target writes steer next pass. Capture and spawn
carry detached plain-data action leaves. Fixed and varying-step headless tests
cover caps, arrival, first-use defaults, release, order preservation, node scope,
immovable warnings, validation, recipes, replay and legacy inertness. A mounted
Rules test compares actual panel-built and code-built leaves and their firing.

Remaining ground: servo speed and strength actions if wanted, a separate MOTOR
kind, joint name selectors, limit bounce, rotational sweep, per-part mass in
joints, center of mass, rest and sleep, rolling resistance and local-space servo
targets. No dependency or project migration is introduced.


## Joint name selector milestone

December 10, 2026. Rules can drive one named joint on a multi-joint body instead
of every attached motor of the selected kind. The existing joint name field
and unique nonblank-name validator are reused. Names may now be absent or empty;
nonblank names stay exact, case-sensitive and scene-unique. Unnamed joints stay
individually editable by session-only list selection. The Rules motor name
selector lists project names through the same jointMotorSpeedAction code API.

The optional jointName narrows live actor attachment and still requires the
chosen HINGE or SLIDER kind, protecting angular and linear units. No selector
retains the bit-identical legacy all-matching-kind writes. Missing, detached,
retired and wrong-kind names warn once per firing. Cap, destroy retirement,
identity guards, next-movement timing and in-place motor fields are unchanged.
setServoTargetAction remains a node-owned servo command, not a joint action.

Capture carries plain names and selectors. Spawn keeps the existing
newborn-root-id:recipe-index:original-name namespace, appending colons on
collision with live or pending names. Unnamed records stay unnamed. Captured
internal rule and sequence selectors follow the same remap; nested births own
their later maps, while project presets remain shared. Headless CI exercises
naming, duplicate rejection, named-only writes, absent-selector equivalence,
liveness, kind mismatch, warnings, recipes, collision remapping, mounted panels,
fixed and varying steps, replay and old-project inertness.

Remaining ground: a separate MOTOR kind, limit bounce, rotational sweep,
per-part mass in joints, center of mass, rest and sleep, rolling resistance,
servo speed and strength actions and local-space servo targets. No dependency
or project migration is introduced.


## Computed center of mass milestone

December 10, 2026. Optional physics.centerOfMass selects the computed mass
pivot when angularResponse is also true. The opt-in follows existing physics
features and preserves the numerical origin path and absent data for old
projects. The distribution follows existing inertia: body mass at the visible
base center plus each part's explicit mass or body-mass fallback at local X,Y.
There is no area weighting. Zero distribution mass falls back to the origin.

Spin now preserves that composed center while the transform origin orbits it.
Inertia shifts each contribution by parallel axis, and impact, traction and
hinge arms are measured from the active pivot. Uniform gravity remains
torque-free as a consequence. The position servo keeps its world-origin target
and torque-free Drift steering. Parent carry, behavior/glide order and final
collision authority remain unchanged. Existing contact spin clamp is unchanged.

COM hinges couple linear and angular anchor mobility, improving off-origin
mass balance instead of relying on an origin near the pin. The regression door
swings toward its true mass under gravity and settles after motor braking.
Legacy doors can also settle under braking; this is not a claim of universal
old pin jitter. Finite projection, contact conflicts, affine approximation and
large steps remain boundaries. Free undamped bodies are not promised sleep.

The actual inspector and code share the optional boolean and part masses.
Both mass authoring and physics panels show local computed coordinates; the
selected-body cyan crosshair is display-only. Computed COM and inertia never
serialize, so capture and spawn require no new recipe field. Ordinary headless
CI executes analytic mass/inertia, conservation, contacts, hinges, limits,
motors, gravity, servo, parent carry, recipes, replay, fixed/varying steps,
legacy inertness and mounted control/marker parity. No dependency or project
migration is introduced.

Remaining ground: a separate MOTOR kind, limit bounce, rotational sweep,
per-part mass in joint translation, rest and sleep, rolling resistance,
servo speed and strength actions, and local-space servo targets.


## Parent-frame servo target milestone

December 10, 2026. Position servos can now hold parent-local marks on moving
assemblies. Optional targetSpace accepts world or local only. Missing means
world with legacy arithmetic and field absence preserved. Local uses the full
composed parent affine transform through composeWorldTransform, the COM path,
recomputed every movement pass. Parentless local equals world without warning.

Existing corrective speed and strength caps, torque-free node-origin steering,
yield-brake-return, disable release, singular-parent warning, glide priority and
final collision authority are unchanged. Parent carry is not capped: a caught
local mark rides freely, while correction that cannot beat motion stays bounded
best-effort, without a fast-parent special case. Rules preserve the stored space
unless explicitly set; panel and code use the same API. The display-only editor
crosshair recomposes local marks every draw. Captured and spawned data remain
detached; space is not an ID and needs no remapping, including different birth
parents and nested newborn frames.

Headless fixed and varying-step tests cover analytic translation, rotation,
scale, reflection, ancestry, parentless fallback, moving and rotating parents,
caps, world parity, glides, collision, release, validation, rules, capture/spawn,
replay and continuation. Mounted panel handlers and marker drawing share code
contracts. No dependency or project migration is introduced.

Remaining ground: a separate MOTOR kind, limit bounce, rotational sweep, per-part
mass in joint translation, rest and sleep, rolling resistance, servo speed and
strength actions, and COM-relative servo targeting.


## Rolling resistance milestone

December 10, 2026. Optional physics.rollingResistance gives creators a gentle
coast-down without changing old projects. Absent or false is the old path;
a positive finite coefficient is deceleration in world units per second squared.
The Physics toggle starts at 12, stopping a 60 units/second pure roll in five
seconds. Code supplies that same plain number through attachBehavior. Validation
rejects zero, negatives, nonfinite and nonnumeric values. No rules action ships.

Only active nonzero-friction traction contacts brake. Existing traction removes
its full slip budget first, then resistance removes only previously matched
linear/spin rolling motion. Pure sliding gets no extra brake in that contact.
Inverse whole-node mass and active-pivot inertia share linear impulses and
rolling couples. The dated canon and README give the exact slip-preserving,
energy-dissipating formula and bounded zero-speed clamp. Coefficient magnitude
controls stopping time, never a reversal or a new rest latch. Gravity stays
torque-free and may roll a stopped uphill body downhill; resistance cannot.

COM arms, parent carry, servo steering, motors, limits/stops, impact clamp and
final collision authority retain their contracts. A driven wheel can overcome
the brake; a free rolling wheel coasts down. Sensors and bypassed one-way faces
remain exempt, while admitted top faces retain ordinary traction. Capture and
spawn carry detached optional physics data, without computed or recipe fields.
Headless CI executes analytic deceleration, coast distance/time, fixed/varying
steps, energy/slip bounds, mass sharing, COM, motor, gravity, bypass, validation,
legacy parity, capture/spawn and replay contracts. No dependency or migration.

Remaining ground: a separate MOTOR kind, limit bounce, rotational sweep, per-part
mass in joint translation, rest and sleep, servo speed and strength actions,
and COM-relative servo targeting. Earlier entries remain historical.


### Rolling numerical rest acceptance

December 10, 2026. A real tapped push revealed residual exponential slip after
matched rolling had almost vanished. The numerical settling clarification now
finishes both relative modes only below 1e-8 world units per second, when the
rolling deceleration budget covers them and a prior rolling match exists.
Pure sliding keeps the old response. An isolated owned roll on a stationary
surface reaches actual zero Drift and spin without a position snap or sleep
flag. Fixed and varying-step exact-rest and continued-hold contracts execute
in ordinary CI. The dated canon contains the precise impulse and tolerance.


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


## Rest and sleep milestone

December 10, 2026. Optional physics.sleep adds a deterministic per-body rest
window after final collision. Defaults are 0.01 world units/s, 0.001 rad/s and
0.5 simulation seconds. Supplied dt accumulates for fixed and varying steps.
Absent or false retains the old numerical path. Runtime sleep lives in weak
maps, never authored data, projects or recipes; loaded and spawned bodies earn
rest anew. Pause retains it. Capture needs no new recipe fields.

Sleeping skips its own movement work but remains an obstacle and a complete
rule actor. Gravity supported by collision can settle. Active servo, glides,
pushing behaviors, motors and awake dynamic joint partners prevent rest.
Contacts, support changes, joint forces, motion commands, parenting and servo
retarget wake without resetting the supplied motion or snapping position.
Parent carry and awake child traversal retain the existing tree contract.
The dated canon specifies exact wake-on-write and conservative servo behavior.

Physics panel and code share validation for enablement, thresholds and window.
The cyan play readout lists sleeping names and is display-only. Detached
readSleepState(node), readSleepWork(world) and gkilnRest.inspect() expose runtime
proof without authoring sleep. Ordinary headless CI exercises schedules, actual
integration-work reduction, contact and joint wakes, live rules, exact holds,
servo release, parenting, codec/spawn, rejection and real panel handlers.
Collision geometry/pair tests and rule traversal are not claimed free. The
retained time-zero ground sweep limitation remains separate from sleep.

Open ground: separate MOTOR kind, limit bounce, rotational sweep, per-part mass
in joint translation, servo speed and strength actions, COM-relative servo
targeting, island-wide sleep grouping, sleep-aware broad phase and the retained
incline impact boundary. No dependencies are added. Earlier entries remain
historical rather than being rewritten to describe this milestone.


## Servo chase tuning from rules

December 10, 2026. Set servo speed and Set servo strength now expose the other
two position-servo dials to logic. Separate plain leaves share positive finite
validation, actor scope, sequences, presets, codec and code builders with the
Rules panel. Each offers Leave unchanged; omitted values are no-ops. Existing
off servos accept tuning without enabling. No target is invented when missing.

Writes preserve the current chase and Drift, apply next movement pass, remain
visible to later rules in the same pass and do not wake by themselves. Active
servos still prevent sleep; retarget still wakes. Persistence matches
setServoTargetAction exactly: detached Play changes are discarded at Stop,
while an explicit live-scene snapshot retains changed values. No authored
physics fields, recipe fields, schema change or dependency is introduced.
Deterministic fixed and varying-step CI covers closure rates, opposing loads,
validation, order, sleep, persistence, replay, resumption and mounted panel parity.

Open ground: a separate MOTOR kind, limit bounce, rotational sweep, per-part
mass in joint translation, COM-relative servo targeting and island-wide sleep
grouping. Earlier milestones remain historical.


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


## Limit rebound delivered

December 11, 2026. Hinge angular limits and slider axial stops gain optional
limitBounce, a finite fraction from 0 to 1. Missing and zero keep exact legacy
dead stops. Positive values clamp position as before and return the approaching
relative speed away from the stop in the same movement pass. Inward motion is
free. Equal bounds lock. Approach at or below 1e-8 stops dead, measured in
radians/s for hinges and world units/s for sliders.

The stop mode obeys vAfter=-e*vBefore and EAfter=e*e*EBefore<=EBefore. Without
added work, |v_n|=e^n*|v_0|; settling by decay requires e<1. Bounce 1 preserves
speed. Motors retain their pre-integration hard-stop gate: drive, impact,
rebound and renewed drive can finish holding when that gate cancels the return.
Continuous motor work is not claimed to settle by restitution alone. No extra
anti-chatter rule or motor change is hidden in this feature.

Joints panel and code share the validated field and blank-to-absence behavior.
Captured recipes, spawned endpoints and project save/load retain it as plain
data without remapping the fraction. There is no schema change or dependency.
Distance joints, one-way platforms, COM pivots, anchor impact arms and collision
impact clamps are untouched. Existing sleep thresholds and conservative joint
wake propagation are unchanged: rebound is motion; settled world-anchored
bodies can sleep, while motors and awake dynamic partners remain active.

Deterministic headless acceptance covers fixed and varying steps, signed
fractional reflection, elastic equality, geometric decay to numerical rest,
threshold and locked limits, legacy parity, motor gating, sleep and wake,
COM pivot response, atomic rejection, mounted panel parity, recipes, codec,
replay and saved resumption. Tests run through ordinary CI discovery.

Open ground: a separate MOTOR kind, rotational sweep, per-part mass in joint
translation and island-wide sleep grouping. Earlier milestones remain historical.


## Rotational sweep milestone

December 11, 2026. Per-body boolean physics.rotationalSweep now admits sampled
intermediate orientation poses, preserving absent/false behavior. Shared code,
project validation, captured recipes and the Physics panel use the same field.
No schema migration, rule action or dependency is added.

The movement snapshot retains unwrapped ancestor/local angles in weak runtime
state. Sampling composes through the same parent path and anchors each pose at
the final active origin or COM. Count uses angular travel and collider extent,
a two-degree maximum interval before extent refinement, and a hard 64-interval
cap. Sixteen bisections refine the first hitting sampled interval. The earliest
admitted catch clamps orientation under collision's final authority and uses
contact-pose arms, inertia, existing contact wakes and impact response with the
20 rad/s spin-change clamp. Joints and one-way policy retain their own logic.

Sensors observe the realized sampled arc without response, including crossings
with endpoint-clear geometry and excluding sensors beyond an angular blocker.
Sleeping bodies have no own movement to sweep. Authored spin, rotation glides
and motor-driven spin use the same arc. PositionServo stays torque-free and
can coexist with spin; it is not an angular servo. Code and panel parity and
plain-data recipe round-trip hold. Runtime snapshots are never serialized.

Translation is NOT swept by this addition. Existing linear continuous sweeps
already present in the engine remain unchanged; combined linear/angular sweep
and cap-limited misses remain open. Earlier endpoint-only descriptions are
historical, not a replacement for that existing source behavior.

Open ground: separate MOTOR kind, per-part mass in joint translation,
island-wide sleep grouping and linear sweep generalization for combined motion.


## Editor shell phase: professional workspace milestone

December 11, 2026. Phase 2 now has the professional shell rebuild rather than
the earlier fixed four-panel skeleton. A menu bar and real-action toolbar
surround a quiet graphite viewport workspace, scene hierarchy at left,
collapsible inspector at right, bottom Assets/Rules/Console workshop and a
selection/coordinates/play-state status bar. Kiln-fire amber marks active work;
colors, spacing and typography are centralized theme tokens.

Scene rows share selection with the viewport, expand and collapse, rename
inline and drag onto a parent or the scene root through the existing
world-preserving reparent API. Editor-only eyes do not change project data or
Play. Dock edges resize with pointer or keyboard, and View can hide/restore
docks. This is resizable docking, not free-floating drag-and-redock.

All preceding image, drawing, sound, behavior, physics, joint, rules, variable,
sequence, queue, camera, project, history, gesture and shortcut capabilities
have explicit homes in the README capability map. Existing panel builders
still mount the real controls. Ordinary CI adds mounted shell contracts for
menu dispatch, tab switching, tree/viewport selection, reparent parity,
inspector controls, dock resizing, theme-token wiring, console lifecycle and
unchanged workspace roundtrips. The prior tests retain their contracts.

The engine and project codec remain untouched, with no new dependency or
engine hook. Free-floating docks and the agreed next authoring powers remain
later work. Existing undo/redo, group editing and sequence presets are retained
without expanding them. Node graphs remain a future editor surface, not a
stub offered as a working feature. Earlier roadmap milestones are append-only
history rather than descriptions of the new shell.


## Island-wide sleep grouping milestone

December 11, 2026. The physics rest and sleep work now groups dynamic bodies
through live joints and sustained final solid contacts. One island sleeps only
when every member enables sleep and earns its own unchanged quiet window. A
non-enabled, restless or motor-driven member blocks the group. Any existing
member wake reaches the full connected island without clearing motion. Static
ground remains outside islands, and sleeping children still ride parents.

Personal windows survive membership churn. Final solid support must persist
across consecutive collision passes; swept departures and sensor-only overlap
do not become support edges. Splits and later joins can settle again, without
saved island state or new editor fields. Collision events, obstacle duty, rules
and child traversal remain live. Serialization and project data are unchanged.

CI adds production-path rest, wake, motor, non-enabled, topology, transitive,
sensor, bounce, rule, replay and persistence coverage without weakening the
existing sleep assertions. Group traversal is seeded from awake dynamic members
or explicit wakes and their reachable neighbors, reusing the movement index.
Contact bookkeeping still follows the collision snapshot, including sleeping
supports; broad-phase and total-frame sleeping remain separate open ground.
The retained incline impact limitation and other historical open items are not
silently claimed solved. Zero dependencies are added. Earlier milestones stay
historical.

## Play loop camera milestone

December 11, 2026. The camera leg extends the play loop phase with one authored
project camera, per-axis follow catch-up and offsets, center bounds, zoom and
deterministic seeded shake. Camera commands have matching rules and code doors,
including timed eased zoom and move-to. View > Camera edits the shared config
inside the existing inspector. No genre-specific behavior or new dock ships.

Movement, collision, rules and camera now share the actual player fixed step;
rendering observes the result. In-place, detached and fullscreen play share the
camera module. Authored config roundtrips through the new project envelope;
transient position, tweens, player zoom and shake remain disposable. Stop keeps
the original workshop and its authored view. The dated camera canon states
center-clamp, easing, initialization, migration and legacy-helper boundaries.

The ordered 2D completion arc continues with text and UI, animation, tilemaps,
player save data, gamepad and touch, then sharing. This milestone implements
only camera. Multiple cameras, camera nodes and replay recording remain open.
Zero dependencies and the completed shell layout/theme are preserved.


## Creator-facing text and UI milestone

December 11, 2026. The creator-facing authoring and play phases now include words in the world and an independent screen UI layer. World text uses normal nodes and parenting; screen labels, panels and buttons use a UI bottom dock and the existing inspector. Nine viewport anchors, offsets, size, colors, browser font stacks, alignment, manual wrapping and authored visibility are shared data and code operations. Text and UI are render-only, outside physics. Native button events join the fixed-step rules input path, with literal/string text writes, color and disposable visibility actions.

This milestone ships primitives, not dialog, inventory or tutorial systems. Browser font metrics remain render-side; no dependency or font asset is added. Play modes share rendering/input, while Stop retains the authored workshop. The new project envelope migrates existing projects with an empty UI layer. The settled shell layout and theme remain intact.

The ordered 2D completion arc continues with animation, tilemaps, player save data, gamepad and touch, then sharing. UI images, sliders, text entry and scrolling remain future ground. Earlier milestones and their historical boundaries remain untouched.


## Creator milestone: authored animation primitives

December 11, 2026. Following project camera and text/UI, the next 2D leg adds
project clips with local-property keyframes, in-house easing, transient tweens
and image frame grids. The Animations dock uses clip and track lists and a
time/value/easing table within the settled shell. Named clip and tween rules
share the code APIs and fixed simulation pass before camera. Disposable Play
preserves authored state on Stop across in-place and detached players.

This is genre-neutral motion, not a walk-cycle wizard or cutscene system.
There is no visual scrubbing timeline or draggable playhead. Animation can
fight dynamic physics; render-only nodes or children are the recommended
starting point. Color is RGB; opacity is not included. See the dated animation
ruling in DESIGN for exact timing, looping and concurrent-write boundaries.

The ruled sequence continues with tilemaps, player save data, gamepad and touch,
then sharing. Those remain future work, not claims of this milestone.


## Creator milestone: reusable tile worlds

December 11, 2026. The fourth leg after camera, text/UI and animation adds
ordinary transformable tilemap nodes. Creators reuse one image frame grid,
paint ordered named layers in the Tiles dock and viewport, and opt chosen
layers and tile indices into static collision. Brush, erase, inclusive rectangle,
bounded flood and eyedropper share code APIs and the existing undo transactions.
Tile reads, writes and rectangle fills are available to rules and scripts.

The new project envelope migrates old work without inventing maps. Rendering
culls camera-visible cells only, while simulation retains the full map. Runtime
writes stay in the disposable Play copy; Stop preserves authored data. This is
genre-neutral level-layout infrastructure, not built-in platformer tiles,
RPG terrain, autotiling or template behavior. The settled shell is extended by
one dock tab and creation option, not redesigned.

One tileset per map, no tile events, flat sentinel arrays and one unmerged static
rectangle per solid cell are deliberate boundaries. Sparse maps up to 256 by 256
and a separate 64-cell solid floor are tested, not dense-maximum performance.
The current pairwise solver still pays for body counts despite resting islands.
The dated DESIGN ruling records transform, culling, static-motion and migration
semantics. The completion arc continues with player save data, gamepad and touch,
then sharing. Those legs remain future work.


## Creator milestone: player memory primitives

December 11, 2026. The fifth ruled 2D leg gives creators browser-local memory
through named variable slots. Save, load and clear are Rules dock actions and
shared code APIs. All project variables, including numbers, strings and booleans,
are captured by value. Literal and string-variable slot names enable creator-made
multi-file or per-player keys without an engine genre system. A small Play menu
count and confirmable Clear player data command support testing without a new dock.

Storage is project-root-identity namespaced localStorage with plain JSON, not
cloud storage or an account service. Loads apply prepared storage input during
the deterministic frame; failures consume and explain rather than crash or retry.
An explicit local-position-to-variables bridge supports creator-composed place
saving. There are no built-in checkpoints, save points, inventories or progress
trackers, and no automatic world or position restoration. World capture and a
save-loaded trigger are future ground.

The project schema stays at 16: no player slots enter project export or workspace
history. Stop keeps authored state and leaves browser saves alone. Exporting a
project does not export its player's memory. In-place, detached and fullscreen
Play on one origin share saves; other origins, browsers and devices do not.
The detailed dated save law in DESIGN defines root identity, drift and failures.
Gamepad and touch come next in the ordered arc, then sharing. Templates may
compose genre meaning above these primitives later, never inside the engine.


## Creator milestone: gamepad and touch primitives

December 11, 2026. The sixth ruled 2D leg opens standard controllers and touch
pointers through the existing Rules picker and code APIs. One connected
lowest-browser-index standard pad supplies button, release and directional
axis crossings. Per-pointer touch begin/end targets the screen or a fully
transformed node; creators copy recent canvas-pixel or camera-mapped world
coordinates into ordinary numeric variables. Existing UI buttons now use
Pointer Events so phone players need no new button recipes. The Console dock
has a passive connected-pad readout; no new dock or theme is introduced.

This is input infrastructure, not virtual controls or genre semantics. There
is no synthesized tap, joystick widget, d-pad overlay, hysteresis or multi-pad
policy. The threshold itself is the axis dead zone and drift can re-fire.
Gamepads are snapshots sampled once before each fixed update; physical edges
wholly between polls are unknowable. Touch edges are buffered, end retains
begin targets, and degenerate world mappings fail closed. Stop discards runtime
input and keeps authored work. Old projects migrate without new bindings.
The dated input ruling in DESIGN records spaces, lifecycle and code parity.
Sharing follows this milestone; templates remain above these primitives.


## Creator milestone: serverless sharing closes phase 9

December 11, 2026. The seventh and final ruled 2D leg gives completed games two
ways out of the editor: the whole readable .gkiln file and a packed play link.
The standalone /gkiln/player/ page accepts file input, guarded drag and drop,
or its URL hash. It validates before showing the named Start game gate, then
uses the exact shared fixed-step runtime modules with fullscreen and a return
to the gate. File > Share delegates file download to the existing exporter and
packs the identical JSON for clipboard links. The project schema stays at 17;
sharing adds no authored data or triggers.

This milestone closes phase 9's sharing scope. Although this phase could have
exceeded static hosting, sharing deliberately remains serverless. No backend
enters this leg. Hosted galleries, accounts, comments and analytics are
explicitly left out, along with a storefront or hosting service. Earlier
publishing and tier plans are historical, not features claimed by this build.
Open project JSON is the format's feature: friends can inspect and edit a
shared file or extract a shared link. No obfuscation, lock or DRM ships.

The tested link boundary is 16384 bytes of exported UTF-8 JSON. Platform gzip
and explicitly flagged raw base64url fallback both roundtrip at that boundary;
real-browser hashes measured 11484 and 21860 characters respectively, including
#. The first is fixture-dependent; the second is the maximum raw encoded size.
Over-boundary sharing explains the file alternative and never truncates.
Corrupt transport and unknown schemas fail plainly before play. Same-origin,
same-root player slots remain visible to the editor's existing clear command.

CI acceptance covers the codec, stream flags and fallback, damage and size
limits, gate lifecycle, exported-file and packed-link runtime equality, saves,
file input and drops, fullscreen, return-to-start and both dialog actions.
The pre-existing animation source-order assertion now follows the shared step
instead of requiring copied inline passes. Browser proof used real editor
rule and variable authoring, clipboard and export actions, player state, DOM
and storage. Exact pretest workspace restoration is checked after reload.
No physical phone or gamepad, pixel-correct canvas, OS file-picker transfer or
separately isolated profile is claimed. The dated DESIGN sharing law records
these acceptance seams and the explicit no-storefront boundary.


## 2.5D Z core milestone opened

December 11, 2026. The 2D completion arc is closed. The approved path is now
2.5D and then 3D. The dated Z core ruling in DESIGN governs this milestone.
This entry opens the work; it does not mark the runtime delivered.

The delivery gate is one automatic coordinate migration and one shared runtime:
X/Y ground, Z height, negative Z gravity, stable per-node floors, landing events,
oblique orthographic camera pitch, authored removable ground and shadow data,
deterministic depth order, inverse picking and touch, Z animation, vertical X/Z
tilemaps, full visual/code parity, saves and packed-player round trips.
Existing games must keep their zero-pitch behavior without a legacy runtime.

Migration is the risk center. First preserve the exact standing workspace and
capture a reproducible preconversion trace. Enumerate all coordinate surfaces
before changing them. Keep the schema unchanged until the complete runtime and
codec conversion can pass the old suite and the new golden comparisons together.
An additive baseline test is preparation, not evidence of a migrated world.

Deliberately excluded from this leg: body-on-body Z resting, flat ground
tilemaps, view rotation, perspective and 3D colliders. Painting ground on the
X/Y plane under the tilted camera is the named next leg. No genre semantics,
platformer helpers, new dock, theme overhaul, dependencies or backend enter here.


## Z core typed payload checkpoint, milestone still open

December 11, 2026. Typed authored transport now has an isolated implementation
and 79 additional CI tests. The existing suite and six frozen preconversion
baselines are unchanged. This checkpoint transports validated payloads for
transforms, gravity, linear behavior, servos, transform queues, joints,
animation and camera data. It is not an automatic project migration and is
not connected to the codec or any runtime entry point.

The absolute planar action audit adds an explicit preservation invariant:
an old move-to or scale-to action must not overwrite the transported dormant
depth axis. Only addressed axes travel in its candidate endpoint. Signed
slider travel follows the transported axis, while vertical camera intervals
reverse endpoints. Vertical animation values change sign, scale channels do
not, and all eight easing curves keep their timing and identifiers.

Still required before this milestone can close: the complete recursive codec
migration and old-schema chain; all rule/preset/spawn and variable/touch
surfaces; collision geometry, one-way faces, COM and sleep/island parity;
negative Z dynamics and stable removable per-node floors; landing and code
parity; pitch projection, inverse input and degeneracy; authored editable and
removable ground and shadows; depth order; vertical tile rendering, picking
and collision; editor controls; shared preview/player execution; saves and
tilted packed-link round trips; the plain-language README guide; and the full
live editor acceptance with exact workspace restoration. No release gate is
satisfied merely by candidate payload or easing-curve equivalence.

The owner preservation rulings remain binding: migrated projects acquire no
ground or floor, new projects receive ordinary removable authored defaults,
and the ban on new volumetric stacking does not remove existing planar
body support. The new helpers introduce none of those runtime features.
The Z core milestone remains incomplete.


### Z core fourth-run runtime checkpoint, December 11, 2026

The milestone remains open. Unlike the earlier transport-only checkpoints,
shared movement now integrates optional Z velocity and world Z gravity, the
transform chain carries independent Z translation and scale, and sleep observes
Z motion. Explicit per-body removable groundHeight data supports falling floor
contact, stable resting and wake on positive Z velocity. Sensors remain
nonresponding. Planar contact support and island grouping are unchanged.

Direct Z state reads and setters are exported. Push, Stop and Reverse share the
XYZ velocity core between code and rules; optional Z impulse data roundtrips.
Landing is only a one-step state read in this checkpoint, not a rule trigger.
Twenty-five added runtime tests execute alongside every unchanged original test
and frozen baseline. No before/after migrated gameplay equivalence is claimed.

Still required: the complete one-time schema migration and matching conjugated
runtime across the canon inventory, full new-read/action authoring parity,
new-project removable authored default ground/floor and color, and the exact
standing-workspace state proof after migration becomes live. The codec continues
to publish schema 17 and reject schema 18. No old-project floor is invented.
Camera pitch is not started because the conversion gate is not open. The other
deferred visual and editor work remains deferred. This checkpoint does not
close or relax any owner release condition.


## Z core fifth-run authoring checkpoint, December 11, 2026

Partial delivery. The coherent basis conversion and automatic migration remain
open, not completed milestones. DESIGN records the exact acceptance boundary.

Shipped: one shared validated Z state action core; typed Z position, velocity,
grounded and authored ground-height reads into variables; Z setters and real
floor removal; name/tag setter targets; codec and headless editor admission;
inspector action controls, Push/Drift/Bounce Z and gravity Z; optional removable
per-body floor controls; internal spawn Z-read identity remaps. Landing is now
a rule trigger with a pass-start event snapshot and consumed failed conditions.
A first-gravity support bug found by the new key-jump acceptance test is fixed:
creation at the floor is not falling contact. Twenty-two new CI tests include
two identical production-step key jumps with exactly one landing. No existing
test file changed or test was removed.

Still required before release: conjugate the transform chain and spawn and all
canon position surfaces, then connect whole-project authored migration and
publish the matching codec schema together. Existing planar body support must
survive. Migration must add no ground/floor, while new projects need ordinary
removable default ground/floor and authored color. The new optional per-body
floor controls do not fulfill that project default. Cross-system migrated
goldens, the standing workspace live migration proof and exact storage restore
remain unperformed. The standing workspace was not touched. Pitch and inverse
input remain behind the gate; no tilted rendering or player-link proof ships.


## December 11, 2026: partial sixth-run affine checkpoint

The production transform chain now computes conjugated Z-up affine geometry
and exposes its exact Canvas projection at the existing API boundary. Composed
spawn placement and initial vectors read that same canonical geometry. Seven
new contracts exercise exact independent frozen arithmetic, geometry and real
spawn admission. Existing tests and the frozen workspace baselines are retained.

The full Z core milestone remains open. Authored inputs and the solver, motion,
servo, COM, joint, collision, animation, tile, camera, input, editor and transport
surfaces still require a coordinated basis cutover. The dated DESIGN inventory
records the remaining boundaries and narrow screen-only distinctions. This is
not migrated gameplay acceptance or a claim of an entirely Z-up runtime.

No automatic migration, schema publication change, new-project ground default,
authored ground color, migrated golden project, live workspace proof, pitch or
visual follow-up ships. Existing worlds receive no floor. Existing planar body
support remains. No legacy flag, dependency or genre-specific rule was added.
Next: complete the remaining position inventory, replace the authored adapter
at that cutover, then prove whole-project migration before opening its gate.


## Seventh-run force dependency checkpoint

December 11, 2026. Partial only. Production gravity and origin-servo inverses
now use the shared canonical affine subspace solve; existing floor samples
read the same geometry. Seven independent frozen-arithmetic CI contracts cover
the force dependency, singular admission, nonmutation, exact multi-step traces,
overflow rejection and one reflected-parent landing. All 2450 pre-run tests are
unchanged and pass with the seven additions. An incomplete movement replacement
was repaired by restoring its complete immutable original suffix.

The coherent movement integration and authored adapter cutovers remain open.
movement.js still integrates old vy into position.y and additive vz into
position.z. No per-surface sweep row is newly closed by the force dependency.
The appended DESIGN inventory records every open geometry, solver, animation,
tile, camera, input, editor, rules, persistence and link boundary. No positional
subsystem is waived as visual. No automatic migration, schema increase,
new-project default ground, migrated golden project or live acceptance ships.
The owner no-migrated-floor and preserved planar support rulings remain binding.
The standing workspace was not opened or changed. No live instrumentation,
visual verification, physical phone or gamepad exercise is claimed.


## 2026-12-11: Ninth-run staged Z integration delivery, milestone remains open

Movement stage 1 landed: a detached canonical local velocity integrator with
frozen-standing-step and nested affine equivalence contracts. Stage 2 arithmetic
routing now shares that core in production Drift and Bounce. Current published
records still cross an explicit old-chart admission boundary; native canonical
authored movement is not yet published. Stage 3 integration contracts add
nonzero-Z deterministic arcs, reflected nested composition, signed-zero and
nonmutation proof. Five new tests cover this integration scope.

Adapter stage 4 is only a transform-door slice: a direct canonical authored
transform consumer and three new tests cover direct Z height, roundtrips,
projection command parity, nested affine geometry and collapsed scales. The
old production authored mapping is unchanged. Full stage 4 canonical records
for physics, gravity, animation, rules/variables, tiles, joints, servos and COM
remain open. Stages 5 and 6 have not shipped. Eight new tests are added and no
pre-run test or frozen fixture was changed or removed. Actions is the test proof.

The DESIGN ninth-run inventory records each remaining world-position surface.
Collision/one-way geometry, joints/axes, servos/COM/torque, pursuit/wander/Bounce
walls/spin/glides, sleep/islands, animation/tweens, tiles, rendering/picking,
camera, touch/world bridges, editor manipulation/painting/placement, nested
rules/spawn/presets, typed variables, and persistence/history/saves/links remain
open. Screen pixels and asset-local raster pixels remain distinct.

Migration stays closed, with no schema increase or release claim. Existing
projects must receive no authored floor. New-project ground must be removable
ordinary Z=0 data with authored color. Existing planar vertical body support
must survive; no new volumetric stacking solver is required. No live editor,
workspace changes, instrumentation, canvas, phone or gamepad proof is claimed.


## 2026-12-11: Tenth-run bounded depth transport correction

Typed Drift and Bounce candidate transport now preserves accepted independent
depth velocity instead of dropping it. Canonical vy receives old vz; canonical
vz remains negative old vy. Eight new CI contracts cover both kinds, exact
240-step conjugated integration, invalid depth, absent depth and signed zeros.
No existing test or frozen baseline is changed or removed. Actions at the
source/test checkpoint reports 2473 tests, 2473 pass, zero fail, cancelled,
skipped or todo. This is not whole migrated scene or landing acceptance.

The requested native movement flip is NOT delivered. The current-chart map at
movement.js lines 389-392 remains. Adapter stage 4 remains a transform-only
production-independent door plus candidate typed transport helpers. Whole-record
canonical authored admission and production stages 5 and 6 are NOT delivered.
No schema flag, dependency, legacy runtime switch or user-facing release claim
was added. The tenth-run DESIGN inventory keeps every remaining surface open:
collision/one-way, joints/axes, authored servos/COM/torque, pursuit/wander/Bounce
walls/spin/glides, sleep/islands, animation/tweens, tiles, rendering/picking,
camera, touch/position bridges, editor manipulation, nested rules/spawn/presets,
typed variables, and persistence/history/saves/links.

The coordinated cutovers were not completed, rather than blocked by sign-in or
commit permission. Runtime coherence and the migration gate remain unproved.
Automatic migration, schema-18 acceptance, new-project default ground and golden
migration traces remain unshipped. Existing projects receive no authored floor;
new-project ground must be removable ordinary Z=0 data with authored color.
Existing planar vertical body support survives; only a new volumetric stacking
solver is excluded. Screen and asset-local raster pixels are not world vectors.

The standing workspace was not opened or modified. No live state proof,
instrumentation, storage backup/restore, reload/restart equality, visual canvas
verification, physical phone or gamepad exercise is claimed. The retained
third-run mounted page-realm capture recipe remains the after-gate proof route.


## 2026-12-11: Eleventh-run opening map removal, central cutovers incomplete

Shipped first, before new tests: movement.js calls integrateZUpVelocity with
parent-local XYZ position and velocity directly, without the current-chart
map-in/map-out. Commit 9be1d032ad0e4e959249c3529ed2238d981ca7a2 received
exact immutable readback and Actions run 48922516535 passed all 2473 tests.
All existing tests remain unchanged, including all 2396 originals. No tests
were added or removed. No shell or local Node runner was used.

This is not the requested native movement end-to-end cutover. Gravity, servos,
Bounce walls, pursuit, spin, glides and floor geometry retain old-chart
assumptions. The production adapter at transform.js lines 120-123 remains
unchanged. Full typed authored admission and adapter stages 5 and 6 did not
land. The implementation is incomplete; no website permission blocker is claimed.
No side helper or replacement test package is presented as either cutover.

Every positional surface remains open as listed in the eleventh-run DESIGN
entry: collision/one-way support, joints/axes, servos/COM/torque, movement
behaviors, sleep/islands, animation/tweens, tiles, rendering/picking, camera,
touch/world-position bridges, editor manipulation, recursive rules/spawn/presets,
typed position variables and persistence/history/saves/links. No whole surface
was closed or declared positionless. Screen and raster pixels remain distinct.

Runtime coherence is unproved. Automatic project migration, new-project Z=0
ground, migration goldens and mounted migrated proof remain gated and unshipped.
Existing projects must receive no new floor. Only new projects receive ordinary
removable authored ground. Existing planar body-on-body support must survive;
only a new volumetric stacking solver is excluded. No runtime compatibility flag,
schema branch, dependency or genre knowledge was introduced.

The third-run capture recipe was read, not re-derived. The standing workspace
was not opened or changed. No migrated live state trace, key jump, one-shot
landing, storage restoration or restart hash verification is claimed. Canvas
appearance was not verified; no physical phone or gamepad was exercised.


## 2026-12-11: Twelfth-run branch production flip, merge gate closed

The owner chose green main with an isolated z-core-cutover working branch.
Main and Pages remain at 1fae8a6270eb61aef9c0caa482466457e603a7ea.
No branch code is live. Merge requires the coherent canonical runtime, codec
migration, adapted acceptance harness and goldens to pass together.

Branch implementation checkpoints, each one-file with complete readback:
- aa00ec3f25dcc965e6e6260439cfd4c7498673ee: production transform flip.
- bbc7f2a22d9758b0b72c2db1a67cca81f4b71ffd: canonical servo target reads.
- cbcedd483838ddd36f52680b8556fb36401774c7: direct canonical gravity.
- f48bcbc1568246538816c2436147985621ab0f8d: movement behaviors/glides/floor.
- 1a633aa859709852a85f2179b34669e751edb134: enable full branch Actions tests.
- 84a146d3dbd6cffc6243720ef7eb5455864433f9: ten production-path contracts.
- 4b14f922c32c3ed96ba8a713a4b39507cfca04da: typed XYZ servo actions.

Source-checkpoint Actions 48924552941 failed: 2483 tests, 1875 pass, 608 fail,
0 cancelled, 0 skipped, 0 todo. All ten new contracts passed in that raw log.
https://github.com/thefoundationsofgaming/gkiln/actions/runs/48924552941
This is not full native runtime acceptance or a zero-pitch identity proof.
All existing tests, frozen data and oracle arithmetic remain unchanged.
The frozen production harness still needs the owner-approved canonical-fixture
re-homing plus old-chart schema 17 acceptance equivalence. Nothing was removed.

Leg 1 production flip landed on branch, but whole typed admission is unfinished.
Legs 2 through 4 have source checkpoints, not complete coherent acceptance.
Leg 5 has ten narrow contracts; old-schema/rejection/whole-record contracts remain.
Leg 6 inventory remains open, including collision/one-way planar support,
joints/axes/motors, authored servos, COM/inertia/torque, spin, sleep/islands,
animation/tweens, tiles, rendering/picking, camera, touch/world bridges, editor
manipulation, nested rules/spawn/presets, typed position variables and
persistence/history/saves/links. The full current list is appended in DESIGN.
No whole positional surface was waived or declared complete.

Concrete next repairs: mass-properties rotateAboutMassCenter still reads/writes
old rotation Z and position Y; canonical spin cannot be claimed. Old-schema
validation in z-up-authored and project must be separated from runtime copiers
that now expect canonical servo targets and glide payloads. Never solve this
with a legacy runtime flag or engine compatibility branch.

Leg 7 codec migration and new-project ground are not wired. project.js still
publishes and normalizes 17 and rejects unsupported data. Leg 8 migrated golden
traces and the live proof remain gated. Existing projects get no authored floor;
only new projects get ordinary removable Z=0 ground with authored color.
Existing planar body-on-body support survives; only a new volumetric stacking
solver is excluded. Screen, world and asset-local raster pixels stay distinct.

The third-run capture recipe was retained, not re-derived. The standing workspace
was not opened or changed. No storage backup/restore, mounted migrated trace,
key jump, landing proof, reload/restart fingerprint or visual canvas acceptance
is claimed. No physical phone or gamepad was exercised. No shell or local Node
was used. No dependency, schema flag or genre knowledge was introduced.
Continue the isolated branch. Main must stay untouched until the full gate passes.


## 2026-12-11: Thirteenth Z-core branch checkpoint, still red

The coherent release is not delivered. Keep main untouched and do not merge.
Source checkpoint `3327c6aa9c7da26c43da57d72c3e30916c38c360` has 2488 tests,
2110 pass, 378 fail, zero cancelled/skipped/todo. Initial branch had 608 failures.
https://github.com/thefoundationsofgaming/gkiln/actions/runs/48928156153
All ten cutover contracts and the explicit old-chart transport equivalence pass.
The append-only DESIGN ledger records ordered commits and broken assumptions.

Shipped on the isolated branch this run:

- Canonical mass-center spin/orbit and collision/one-way motion bridges.
- Codec-only old movement/servo/joint/animation admission, detached from runtime.
- Canonical joint endpoint/axis/motor bridges; projected solver/gizmo rows remain.
- Canonical sleep motion norms and rotation observations; island identity remains
  positionless. Adapted sleep/island tests pass, not migrated-state goldens.
- Native animation Z/scaleZ/Y rotation, independent Y, four new passing contracts.
- Canonical tile collider placement, unchanged raster/screen draw/pick math.
- Canonical fixtures for collision geometry, COM, glides, targeted actions and tiles.
- Frozen oracle arithmetic/data retained, canonical production input and separate
  schema 17 transport proof for old {x:0,y:11,z:-1}; full codec proof still pending.

No inherited test was removed or disabled. DESIGN lists every changed test and
its broken-assumption reason. A retained-prefix oracle edit was caught by full
immutable readback and repaired by exact replacement. Whole raw-file reads
recovered API truncation. No unresolved login/source/commit blocker occurred.

Remaining inventory, still required together before migration/release:

- Compound collision/one-way, physics and rolling acceptance; existing planar
  body support retained, no new volumetric stacking solver.
- Joint, servo actions/anchor/local-space acceptance and full editor/code parity.
- Movement authoring inspector/controls, general rendering and world picking.
- Camera follow/offset/bounds/shake/pitch/inverse and touch/world position bridges.
- Editor drag/snap/reparent/painting/asset placement.
- Nested rules, spawn, presets and explicitly typed position variables.
- Persistence/history/saves/exports/links and whole authored admission.
- Frozen inverse/force/spawn/baseline harness conversion and per-system goldens.

Schema 18 remains closed; `editor/js/project.js` is unchanged. No automatic
migration, new-project ground or migrated golden exists yet. Old projects must
receive no floor. Only new projects may receive ordinary removable Z=0 ground
with authored color. Unknown-schema rejection remains a required invariant.

The standing workspace was not opened or modified. No backup, migrated mounted
trace, jump/landing proof, instrumentation or restoration was attempted. The
third-run mounted-page capture recipe remains available, not re-derived. Proof
requires coherent green migration and an actual branch deployment, never main
as a substitute. No canvas visual, physical phone or gamepad proof is claimed.

This is an incomplete coordinated conversion within the run, not a GitHub
permission failure. Continue `z-core-cutover`; merge remains a separate owner
decision after coherent runtime, migration and adapted acceptance are green.


## 2026-12-12: Run fourteen isolated Z core checkpoint

Branch not green. Main remains `1fae8a6270eb61aef9c0caa482466457e603a7ea`.
No merge, release or coherent migration acceptance is claimed. The measured
implementation checkpoint at `1e48d1b0591e6093b05ce6b48764d930e4bdbf4e`
has 2491 tests, 2482 pass, 9 fail, zero cancelled/skipped/todo, versus 378
failures at start. https://github.com/thefoundationsofgaming/gkiln/actions/runs/48938248504
Its runtime independence fixture had an accidental Proxy identifier substring
rename; the next repair restores the positionless canvas recorder. Final CI
must be read after this repair, not inferred from the earlier measurement.

Shipped source surfaces: camera codec/runtime validation isolation first;
canonical fixed/runtime follow traversal and identity repair; native spawn
XYZ offsets, velocities and captured depth preservation; projected alignment
writeback to native Z; servo XYZ fields/overlay; joint XYZ endpoints and axes;
canonical XZ scale action defaults, factors and relinking. Harness admission
was conjugated for compound collision, physics, one-way/drop support, rolling,
mass/inertia, joints, servos, movement, camera/input, painting, recursive queues,
spawn/rules and inherited force/transform/integration proofs. Three independent
native spawn contracts were added. No tests removed or disabled. Frozen oracle
fixture/arithmetic and frozen baseline data remain intact. Exact full-text
immutable readbacks were required for every accepted changed file.

Detailed 58-commit implementation ledger and broken-assumption reasons are
appended to DESIGN in `f8f23087ac3db0561a07f39b51eca67a4ed74331`. The following
Proxy repair is a harness correction, not a relaxed assertion.

Open in exact order: editor-snapping line 223 repair acceptance; five isometric
create/parented Move cases near line 588 and editor-state addNode/moveNode
old XY native writes near 532-556; frozen standing baseline line 462; two
exact integration affine signed-zero cases at lines 52 and 100. The index 6
-0/+0 mismatch is not waived or normalized. Screen grid, pixels and raster
data remain distinct from native world positions. Existing planar body support
is retained, and no new volumetric stacking solver is introduced.

Beyond measured failures: complete editor drag/snap/reparent/placement/paste/
rotation/scale and move controls; renderer/picking; camera authored XYZ/pitch/
bounds/shake/inverse; touch/position bridges; typed position variables; authored
inventory; persistence/history/saves/exports/links; inherited whole-tree
conjugation. These cannot be inferred complete from focused green tests.

Schema 18 is still closed and editor/js/project.js untouched. Automatic
one-time migration, migrated goldens and new-project ground are not delivered.
Migration must author no floor for existing projects. New projects later get
ordinary removable authored-color Z=0 ground. Unknown-schema rejection stays
honest. Runtime, adapted harness and migration must become coherent together.

The standing workspace was not opened or modified. No backup, mounted migrated
state trace, arc/landing proof, instrumentation, restoration or hash verification
occurred. Retain the supplied third-run page-realm recipe. Only ci.yml was found
in the inspected branch workflow directory, and it provides tests, not a branch
deployment. Live proof waits for a valid deployment or a separately approved
merge, never main as a substitute. No canvas visual or physical phone/gamepad
verification is claimed. This is unfinished work within run capacity, not a
GitHub permission blocker. Continue on z-core-cutover and do not merge.

## December 12, 2026: run fifteen remaining gates

The original eight acceptance failures are repaired. Continue from the native
editor and exact persistence checkpoint, not from the former XY writeback.
Position-variable optional Z is wired through runtime and mounted controls;
partial XZ selection and old authored mapping are not yet complete. The DESIGN
entry of this date records the source surfaces and deliberate boundaries.

Before any schema change, finish the renderer/picking and camera world XYZ,
pitch, bounds, offsets, shake and inverse inventory; touch/position bridges;
remaining editor manipulation and authored leaves; typed position variables;
persistence, history, saves, exports and links; and full inherited conjugation.
Focused green tests do not certify these whole surfaces. Preserve bit identity,
all ten cutover contracts, frozen arithmetic, canonical door and schema 17 proof.

Then wire one automatic schema 17-and-older chain to 18 in project.js with honest
unknown-schema rejection, whole inventory goldens and identical zero-pitch
traces. Existing projects receive no floor. Only new projects default to ordinary
removable authored-color ground at Z=0. No compatibility engine branch. Existing
planar body support carries through; no new volumetric stacking solver is added.

The mounted migrated proof remains unopened. Workflow directory still contains
only ci.yml for tests, without branch deployment. It waits for the separate
merge decision if no valid branch deployment exists. Do not touch main. Retain
the supplied third-run page-realm recipe and durable pretest snapshot before
opening the standing workspace. Restore exact original bytes after proof and
verify reload/restart length and SHA256. Canvas appearance and physical phone
or gamepad acceptance are not established by state-only browser tests.

All run fifteen edits are on z-core-cutover with full immutable file readback.
Append-only canon prefixes remain intact. Branch Actions are the test proof;
no shell or local Node was used. Unfinished full inventory, migration and live
proof are capacity boundaries, not a source-access or permission failure.

## December 12, 2026: run sixteen native source continuation

Continue only on z-core-cutover. Main stays at the protected green revision;
merge remains a separate owner decision, never part of this source leg.

Delivered: full-chain pitch projection and stable tilted drawing order; actual
pitched touch-node plane inverse; native XYZ first-class camera follow, offsets,
bounds, moves and X/Z deterministic shake; camera XYZ/pitch controls and shared
three-axis/zoom shortcut setters; native reference-plane touch XYZ; independent
partial position/touch variable channels with atomic writes and Z rename;
authored finite read-unit multipliers with overflow rejection; typed old-world
position/touch destination mapping preserving scalar values and signed zero;
real mounted/action/code parity; raw/gzip play-link exact native-data acceptance.
The exact 121-step camera before-equation trace and frozen standing workspace
trace stay independent. Frozen original bytes, goldenProject, goldenTrace and
arithmetic are unchanged. A neutral current camera envelope was admitted only
at comparisons, not by modifying those frozen fixtures.

Next source work, before any migration wiring:
1. Audit and unify the remaining no-authored-camera projected route in
   src/renderer2d.js updatePlay/drawPlay and src/play-camera.js playCameraSession.
   The first-class camera is native, but those code callers remain a separate
   source door. No compatibility runtime branch or schema flag may be added.
2. Complete pitched tile, mounted editor manipulation/picking and diagnostics
   caller review. Native touch hit testing is not proof of every editor caller.
3. Wire typed authored read maps through the complete recursive authored
   traversal, including inherited tree transforms, presets and captured spawn
   templates. Review all remaining action leaves and their scalar consumers.
4. Complete inherited persistence, history/snapshots, save/export and links audit.
   The named raw/gzip transport proof is not certification of the whole surface.
   Keep standard JSON negative-zero tokens lossless at every actual boundary.

Only after the complete real inventory and adapted acceptance are coherent and
green may project.js step validated schema 17 and older through the existing
chain to 18. Current publish is line 98, unknown-schema rejection 146-147,
normalization 300/302 in the inspected checkpoint. Preserve honest rejection.
Migration authors no ground, ever. Only new projects get ordinary removable
Z=0 authored-color ground. Then add full inventory migration goldens and a real
schema 17 project with identical zero-pitch state traces. Existing planar
body-on-body support remains intact; no new volumetric stacking solver is added.

Fresh workflow inventory contains only ci.yml, npm test on main and the working
branch, not branch deployment. Do not substitute live main for branch proof.
Live migration acceptance therefore waits for the separately approved merge if
no branch deployment is provided. The standing workspace was not opened. Retain
the supplied third-run page-realm recipe and durable exact backup before eventual
instrumentation, then restore bytes and verify reload/restart hash and length.
No canvas appearance, physical phone/gamepad, tilted player/link, jump or floor
landing proof is claimed by this leg.

This remains a partial source inventory checkpoint, not migration or release.
All source work uses full immutable readback. The retained renderer text and the
single-leaf versus sequence test setup were repaired explicitly. No test was
removed or disabled. Append-only prefixes are retained. Final Actions totals,
ordered immutable SHAs and exact continuation boundaries belong to the build
report. No shell or local Node was run, and nothing outside this repo changed.

## December 12, 2026: run seventeen continuation gates

Landed: unified no-authored-camera renderer/session path; real pitched tile grid
and pointer paths; canonical mounted selection/translation planes with child
depth retained; native servo target depth; signed preset/spawn/inherited batch
source paths; native height/ground preset actions; exact numeric persistence
seams for rule UI, queue observations, sleep signatures, drawings/assets, joint
code/signatures and settings. Added actual-caller and signed-data tests. The
text UI exact clone helper is dormant and is not a claimed live behavior fix.

Next source surfaces remain pitched editor creation, grid snapping, rotation,
scale and reparenting, plus joint endpoint/hinge/slider diagnostic projection.
Whole recursive old-authored tree/preset/spawn conjugation and complete
persistence semantics remain open despite the 52-file JSON seam scan.
Do not infer completeness from focused tests or the absence of another literal
JSON clone. Keep every knot small and verify full immutable source after commit.

Only after a coherent green inventory, wire editor/js/project.js migration
through the existing chain from 17 and older to 18. Unknown schemas must still
fail honestly. Add removable authored-color Z=0 ground only for new projects,
never migrated ones. Prove every position-touching system with exact before/
after goldens, preserving the frozen baseline and standing workspace before
traces. No tolerance, signed-zero normalization, disabled assertion, legacy
runtime flag or new volumetric stacking solver is allowed.

No branch deployment is defined beyond test-only ci.yml. Live proof waits for
the separately approved merge if this remains true. Do not touch main to open
that gate. Preserve the third-run page-realm capture recipe and workspace bytes.
No live storage, canvas visual, physical phone/gamepad, tilted player/link, arc
or landing acceptance was performed in this run. Migration and merge are not
claimed. Final raw CI counts and all immutable SHAs are in the build report.


## December 12, 2026: Run eighteen continuation inventory

Working-branch source work only. No merge, migration or release is claimed.

Delivered real callers: pitched palette drop and keyboard root-plane inversion;
canonical rotation/scale gesture poses and native-depth rays; canonical magnetic
and lattice Move targets; pitched world diamond-grid projection; source-depth
magnetic guide overlays; native-depth joint endpoints, hinge wedges and motors,
slider rails, drive arrows and limit ticks. Native Alt-drag reparenting was audited
and exercised through its actual caller without rewriting an already-native
solver. COM receives an already-projected matrix and was not double-projected.

Continue from these current editor locations:
- editor-ui.js creationPoint 282 and gesturePoint 294; canonical rotation/scale
  poses 2092; canonical snap targets 2118; guide overlay 2293; lattice 2362;
  projected COM call 2349 and drawMassCenter 2498.
- joints-panel.js point projection 201, hinge ellipse 211, slider rail 239 and
  jointOverlayPoint 311. These are real source conversions, not test-only helpers.

The next large gate remains recursive authored conjugation. src/z-up-authored.js
contains typed leaf transport but no whole-tree walker. Audit all nested rule
sequences, presets and spawn templates, preserving arbitrary scalar variables,
selectors, screen pixels, signed zero and absent fields. Then complete the real
persistence semantics audit through project.js copyRuleContents, snapshotNode,
serializeScene and validateProject plus history/save/export/link doors. Broader
group and degenerate-plane acceptance is not certified by this leg's focused
contracts. One knot per commit and full immutable readback remain mandatory.

Do not publish schema 18 prematurely. project.js still publishes 17 at 98, rejects
unsupported schemas at 146-147 and normalizes at 300/302. Only after coherent
inventory and green shared runtime should automatic one-time migration and
all-system before/after goldens be wired. New projects alone need removable
authored-color Z=0 ground. Migrated projects must never gain a floor.

Only ci.yml exists in the workflow inventory and it runs tests, not branch Pages
deployment. No live migration proof was attempted. That gate waits for a branch
deployment or the separately approved merge; never use main as a shortcut.
The existing live workspace and its storage were untouched. Final build status,
counts, exact immutable SHAs and boundaries belong to the build report.


### December 12, 2026: run nineteen continuation after recursive transport

Delivered this leg on z-core-cutover, without enabling migration:
1. Recursive admitted authored transport now exists at src/z-up-authored.js:
   action walker 207, subtree walker 244 and preset catalog walker 260. Children,
   captured rules, sequence leaves, template offsets/velocity and dormant
   definitions no longer depend on manual leaf-only conversion. This does not
   validate an old project or integrate its complete envelope.
2. project.js validateProject at 109 detaches the complete input before its
   normalization. Real nested rules and birth captures through copyRuleContents
   (39), snapshotNode (73), export/save/load/decode have exact nonaliasing and
   signed-zero contracts. No finite input was JSON-normalized before validation.
3. Group property reads/writes now distinguish signed zero, including inherited
   selected records. Group alignment no longer rewrites inverse zero to +0.
   Plane-collapse rejection and independent-depth-collapse acceptance are tested
   atomically, with exact history strings and preserved depth.

The next codec work is still gated. Audit complete old-schema admission through
frozen XY copiers, including rules, presets and recursively captured templates.
Do not run old data through native validators as a substitute. Integrate gravity,
camera, clip and joint catalogs with the recursive tree/preset walkers, and settle
all authored Z-state/ground-height extension semantics. Focused inherited-plane
and persistence isolation proof is not all-system migration acceptance.

History's exact strings and shared deserialize boundary, raw/gzip shared links,
and signed player variable-slot paths were inspected. Mounted undo/redo, browser
storage restart, every shared-link door, and broader grouped/degenerate authoring
acceptance are not certified complete. Continue at those real doors rather than
calling the inventory finished from this leg's added tests.

Current project.js publication remains 17 at 98, unsupported-schema rejection
153, normalization 306/308. Automatic schema 17-and-older conversion to 18,
new-project-only removable authored-color Z=0 ground, all-system before/after
migration goldens and the standing old-workspace identical trace remain pending.
Migration authors no ground or floor. Main is unchanged and no merge is approved
by this leg. Frozen oracle fixture data, arithmetic and standing assertions stay
unchanged; all new acceptance is appended.

The inspected immutable workflow directory contains only ci.yml, which runs tests
and deploys no working branch. No live proof was attempted. It waits for the
separately approved merge unless a branch deployment is supplied. The third-run
page-realm recipe is retained and the standing live workspace remains untouched.
Final full SHAs, immutable equality and CI summary are in the run-nineteen PDF.


### December 12, 2026: run twenty continuation after frozen project admission

Shipped on z-core-cutover only: frozen old XY rule/read/input/sequence/preset
admission; complete old graph admission through dedicated codec copiers;
old spawn-envelope and template-local joint mapping checks; and a coordinated
schema-less authored candidate containing world, presets, gravity, camera, clips
and joints. See DESIGN's dated inventory and the run-twenty PDF for exact SHAs.
The new schema17-project-codec test file adds 39 exact acceptance tests. Existing
pre-run tests and frozen baselines are unchanged, not removed or disabled.

Continuation source locations:
1. src/schema17-project-codec.js:34 admitSpawnEnvelope and :65
   validateSchema17Project are the frozen old admission boundary. Do not route
   old XY records back through native XYZ runtime validators.
2. src/z-up-authored.js:209 action, :246 tree, :262 preset and :275 whole-envelope
   preparation coordinate admitted data. The preparation payload has no schema
   marker and is not a migrated project. It explicitly refuses old Z-state
   actions, physics groundHeight and landed triggers through every captured tree
   and dormant preset. Settle that old-depth-to-native-Y source contract next.
3. src/systems/movement.js:237-313 reads/writes native Z and resolves only native
   world Z floor contact. This is the concrete unresolved semantic boundary.
   Preserve old trajectories through general-purpose data/runtime semantics,
   not a legacy runtime flag or compatibility branch. Do not remove refusal
   merely to make a project load or reinterpret depth floors as new Z floors.
4. Mounted undo/redo, storage restart, every shared-link door and broader grouped/
   degenerate acceptance still need complete source and acceptance work.
5. Only after whole-inventory coherence: wire project.js's existing historical
   chain to the committed authored/basis transport, publish 18 and retain honest
   unknown-schema rejection. Current project.js is unchanged, publishes 17 at
   :98, rejects unsupported schemas at :153 and normalizes at :306/:308.
6. Then implement full position-system before/after goldens and the migrated
   standing schema 17 project's exact zero-pitch state traces. New projects alone
   receive removable authored-color Z=0 ground. Migration never authors a floor.
7. Live proof remains gated: only ci.yml exists, test-only with no branch deploy.
   It waits for the separately approved merge unless a branch deploy is added
   under separate authority. Keep the supplied third-run page-realm recipe.

The new recursive tests exposed one missing spawn-admission binding; repaired
in source. The new catalog test used an invented DISTANCE/length record; repaired
to real RIGID/distance fields without assertion changes. Each transient run had
one failure. Final counts and immutable readback evidence are in the build PDF.
No automatic migration, floor default, whole-inventory completion or live proof
is claimed. Main, README, account settings and standing storage were untouched.


### December 12, 2026: run twenty-one continuation after native support semantics

The height-state knot now has ordinary native axis data. Old depth remains native
Y; old Z-state actions select Y; authored old depth floors select world Y. Landed
is the falling-contact edge of that selected plane. Exact independent affine
arithmetic and old admission remain separate from native runtime validation.
The whole-envelope candidate accepts these semantics without a schema marker.
It is deliberately still not wired into production project migration.

Source continuation map after this leg:
1. src/systems/movement.js:245 selected state reads, :278 selected world support
   writes, :296 supportCoordinate and :308 resolveGround. The independent Y
   subspace retains old scalar evaluation order and signed inverse results.
   Native planar support is separate from the existing collider solver.
2. src/z-state-actions.js:18 copyZAction and :40 executeZAction preserve ordinary
   optional axis data. src/z-up-authored.js:212 action, :253 tree and :283
   prepareZUpAuthoredProject coordinate old admitted depth exactly once.
   The old codec modules are unchanged by this leg.
3. editor/js/workspace-tools.js:15 createHistory accepts preparation callbacks
   before stack mutation. editor/js/editor-main.js:104 restore uses complete
   native validation/decode there, then remounts and autosaves.
4. editor/js/sharing.js:30 admitSharedProject is common native admission;
   :36 readSharedProject feeds files and :77 unpackProject feeds raw/gzip hashes.
   editor/play.html receiveWorld uses the same gate on structured clone before
   deserialize. player/player.js file/hash routes and share-dialog file/clipboard
   source paths were inspected. Current strict known schema remains 17.
5. editor/js/editor-ui.js:1126 exposes selected support normal and :1461 exposes
   selected state channel. Existing defaults still mean Z without materializing
   absent axis fields. Grouped edits retain each other field and its zero sign.

Added acceptance spans exact 120-step old-depth floor traces for scales 1, -1,
0.3, -1.7, 0 and -0; real landed rules; recursive captured/dormant floor/state
transport; native state code/rule/project parity; prepared history; actual file,
raw/gzip, clipboard and detached admission; and real single/group axis inspector
handlers with collapsed transforms. The code-close suite has 2,678 pass and zero
fail, cancelled, skipped or todo. Final documentation HEAD proof and full ordered
SHAs belong in this run's PDF report, not a premature release declaration.

Private mounted evidence was obtained from immutable branch source at 92b494e:
actual palette creation, mounted undo and redo, localStorage save/load and fresh
module reload all preserved exact project strings and signed support data. This
is not browser-process restart or live deployment acceptance. The standing live
workspace was never opened, changed or instrumented.

Remaining work, not discharged by focused tests:
- Verify storage through an actual browser-process restart on an approved branch
  environment. Preserve the supplied standing-workspace capture recipe.
- Complete the broader tilted/grouped/degenerate surface inventory, including
  actual detached and tilted link runtime acceptance. Source gates are unified,
  but that is not full visual/device or migrated-project certification.
- Keep production editor/js/project.js unchanged until the inventory is coherent.
  It still publishes 17 at :98, rejects unsupported at :153 and normalizes 17 at
  :306/:308. The next implementation boundary is wiring the existing historical
  chain through frozen old admission and committed basis/authored preparation,
  once, then publishing 18 with honest unknown-schema rejection.
- Implement full all-system migration goldens and a migrated schema 17 standing
  project with identical zero-pitch state traces. Frozen fixture arithmetic and
  canonical-door/old acceptance proof stay intact, without tolerances.
- Add removable authored-color Z=0 ground to new projects only. Migration must
  never create ground or a floor for existing projects. No new volumetric
  stacking solver, genre-aware engine or runtime compatibility flag is allowed.

The inspected .github/workflows directory still contains only ci.yml, which
runs tests and does not deploy this branch. No live migration proof was attempted.
It waits for a separately approved merge if main remains the deployment route.
No merge is authorized by this green leg. Main was freshly verified unchanged at
1fae8a6270eb61aef9c0caa482466457e603a7ea.

Test changes are explicit: six obsolete unsettled-height refusal cases became
positive exact transport contracts. One new signed-zero expectation and one new
Transform prototype fixture were corrected without loosening their assertions.
No existing frozen test was changed, removed or disabled. This leg remains a
partial whole-build delivery despite its green code boundary.

## 2026-12-12: Run twenty-two acceptance workdown, migration still closed

Code checkpoint 9a24de3cc172359c9bb18727af42ece4d4403361 is green:
2,696 tests, 2,696 pass, zero fail/cancelled/skipped/todo. This adds 18 tests to
the starting 2,678. The build report records the final documentation HEAD and CI.
This is a bounded acceptance/source leg, not completed whole-build migration.

Per-surface continuation after this leg:
1. editor/js/workspace-tools.js:108 parentDelta refuses nonfinite/overflow
   inverse candidates; :124 transformGroup stages all selected root poses before
   any mutation. Earlier valid members no longer change when a later parent is
   collapsed. All finite valid arithmetic keeps its existing evaluation order.
2. editor/js/editor-ui.js:294 gesturePoint retains the explicit depth ray;
   :2118 applyGroupSample consumes complete-group admission with one error per
   gesture; :2127 moveSample and the rotation/scale handler share it. Expanded
   native grouped rotation/scale acceptance remains outstanding, not certified
   by a shared helper alone.
3. tests/mounted-browser.test.js:124 actual-editor restart uses a real process
   termination, a different OS process and the same disk profile/loopback origin.
   Exact signed storage, mounted palette, Undo/Redo and session-history reset pass.
   :164 real tree multi-selection edits support axis while retaining independent
   signed floors and collapsed transforms through history and another restart.
4. The same test file :215 mounts production UI on real Chromium DOM at pitches
   0, 0.4 and -0.6, with valid/collapsed mixed-parent Move. Native pointer delivery
   and capture are observed. Expected exact code parity uses delivered CSS
   coordinates, not ideal fractional CDP requests. No epsilon or zero repair is
   introduced. Committed iframe load, compositor readiness and explicit pressed
   button continuity are test-platform preconditions, not alternate engine math.
5. The same test file :284 uses actual standalone-player file, raw hash and gzip
   hash routes on signed tilted graphs. Exact admitted data, trusted Start,
   step-zero play, Return and invalid-import retirement pass. Platform rAF is
   held only to inspect admission/start. This is not stepped tilted runtime or
   detached structured-clone acceptance.
6. Seven appended editor-snapping.test.js contracts cover grouped code atomicity,
   mounted semantic-DOM tilted mixed-parent rejection and inverse admission.
   Existing pre-run tests and frozen oracle fixtures/arithmetic are unchanged.

New fixture assumptions were corrected rather than weakened: stable authored
IDs precede inspector mounting; native iframe documents must finish loading;
Chromium fractional pointer delivery must be compared exactly as delivered;
Start needs actual activation; a native drag keeps its left button explicit.
Transient failures, full ordered SHAs and exact code readbacks are in the report.
No test was removed, disabled or tolerance-relaxed. Chromium is installed CI test
tooling, not an engine or npm dependency. Missing Chrome fails rather than skips.

The inventory is not coherent enough to wire production migration. Stop before
editor/js/project.js:98 schema publication, :153 unsupported rejection and
:306/:308 historical normalization. Its complete text is unchanged from this
leg's starting HEAD. Known-schema shared admission remains strict. No old codec
or candidate preparation is rewired by this acceptance leg.

Remaining implementation/acceptance boundary:
- Actual detached receiveWorld structured-clone runtime capture, plus expanded
  grouped rotation/scale and the rest of the tilted/degenerate mounted inventory.
  Reuse the supplied third-run page-realm Node/rAF capture technique for eventual
  live proof; no standing live workspace was opened or instrumented in this leg.
- Full before/after migration goldens for every position-touching system and the
  migrated standing schema 17 identical zero-pitch state trace. Existing frozen
  baselines remain the before traces; source-only or step-zero admission tests
  do not discharge these requirements.
- Once coherent and green together, wire the existing historical chain through
  frozen admission, basis kernel and authored/candidate preparation exactly once,
  then publish 18 with honest unknown-schema rejection and no engine legacy mode.
- New projects alone need removable authored-color Z=0 ground. Migrated projects
  receive no new ground or floor. Existing planar support remains; no new
  volumetric stacking solver is introduced.

The freshly enumerated workflow directory still contains only ci.yml and no
branch deployment. No live proof was attempted. It waits for the separately
approved merge if main remains the deployment route. Main was not touched and
no merge is authorized by this leg's green acceptance checkpoint.


## 2026-12-12: Run twenty-three acceptance continuation map

Code checkpoint 888149f872c46f343cfa6f063e279f14fb22de20 is green with
2,732 tests, 2,732 pass and zero fail/cancelled/skipped/todo. The 36 added tests
are actual Chromium acceptance, with no existing test assertions removed or
changed. Final canon HEAD, ordered full SHAs and raw CI totals belong in the PDF.
This is still a partial cutover, not a migration or release.

Fresh source and acceptance map:
1. editor/play.html receiveWorld is exercised through a real popup, actual opener
   ready handshake and same-origin structured-clone message. The source already
   uses admitSharedProject and shared stepPlay. tests/mounted-browser.test.js:336
   now records 121 exact complete graphs through zero initialization and 120
   actual loop updates, at pitches 0, 0.4 and -0.6. Pause, Resume rebase, Stop
   retirement and untouched opener authored data pass. The platform queue alone
   is controlled; these are genuinely stepped runtime traces, not admission.
2. editor/js/editor-ui.js:294 gesturePoint and :2104 canonical pose selection
   feed :2118 applyGroupSample and workspace-tools.js:124 transformGroup.
   tests/mounted-browser.test.js:404 adds twelve native grouped Rotate/Scale
   cases for three pitches and valid/collapsed mixed parents. Exact expected
   arithmetic uses actual delivered pointer coordinates. The whole selection
   refuses together with one message. Signed independent depth remains intact.
3. player/player.js start/update remains the actual file/raw/gzip runtime door.
   tests/mounted-browser.test.js:473 adds three stepped standalone tests: 121
   exact graphs and update counts, followed by real Return and bad-import
   retirement. The earlier step-zero admission tests remain untouched.
4. editor/js/editor-ui.js:282 creationPoint, palette pointerup and keyboard click
   now have twelve native acceptance cases at tests/mounted-browser.test.js:539.
   Translated/rotated/mirrored roots invert through real projected geometry;
   collapsed roots create nothing and retain exact complete state. Visible
   palette placement and the actual native Enter character are fixture repairs,
   not engine changes or relaxed assertions.
5. editor/js/editor-ui.js:2179 Alt-drop calls state.reparentSelection. Six native
   cases at tests/mounted-browser.test.js:583 cover three pitches, valid full
   poses and atomic descendant-cycle rejection. These are explicit-view native
   DOM fixtures, not a second full editor-main mount or a pixel certificate.
6. The browser harness enables real popups, bounds teardown and reports errors
   immediately. Forced process cleanup fails the test rather than satisfying
   restart acceptance. The superseded stalled workflow 48969086086 was cancelled.
   Later complete checkpoints pass every grouped case. Tests, source and frozen
   arithmetic were not altered to hide its timeout.

Production sources listed above were already canonical. This leg adds bounded
acceptance, not a fresh source conversion and not a claim that their whole
surfaces are complete. Only tests/mounted-browser.test.js and append-only canon
are changed. No schema, default ground, source runtime, README or main change.

Next acceptance boundary before migration:
- Broader actual tilted/degenerate native tile strokes and panel integration
  (editor/js/tiles-panel.js), touch inverse/control integration (src/input.js),
  play-camera control integration (editor/js/play-camera-controls.js), and the
  remaining shear/nonfinite mounted permutations. These sources were inspected,
  but this run's finite case matrix does not certify every path through them.
- Retain the complete frozen canonical-door arithmetic and schema 17 old-door
  equivalence contracts. Signed zero stays an exact JSON -0 token, never a
  normalization or a tolerance. Existing planar support is not a new volumetric
  stacking solver and must carry through.

Only after whole-inventory coherence and green acceptance: wire the existing
historical chain once through frozen admission, committed basis/authored transport
and schema-less candidate codecs. editor/js/project.js remains exactly unchanged,
publishes 17 at :98, rejects unsupported at :153 and normalizes at :306/:308.
Unknown-schema rejection must stay honest; no engine legacy flag or compatibility
branch is allowed. Do not infer migration readiness from the focused tests here.

Still required in that gated migration stage: full before/after traces for every
position-touching system, using frozen standing baselines as before traces, and
the migrated schema 17 standing project's identical zero-pitch trace. New projects
alone need removable authored-color ground at Z=0. Existing projects receive no
migration-authored ground or floor, ever.

The freshly inspected workflow directory still has only test-only ci.yml, no
branch deployment. Migration did not land and live proof was not attempted. It
waits for the separately approved merge if main remains the deployment route.
The supplied third-run page-realm capture recipe remains the eventual live-proof
recipe. Main stays 1fae8a6270eb61aef9c0caa482466457e603a7ea, with no merge.


Run twenty-three source-map clarification: canonical row selection in
editor/js/editor-ui.js begins at :2099; the nearby :2104 location above is the
shared pivot expression, not the row-selection statement. This correction is
append-only and changes no acceptance or migration boundary.


Run twenty-three final harness follow-up: b28986c31dcf81dc59f2766dc4a62853cca92282
finished with one failure in 2,732 tests, specifically DevTools timed out:
Browser.close. This was teardown, not a relaxed native assertion. The repaired
code checkpoint d7ca1fd940a26ed24e0e136435a5267f8a091e3d observes real OS
process exit without requiring an acknowledgement from a transport being closed.
Run 48970684358 passes all 2,732 tests with zero fail/cancelled/skipped/todo.
The forced-cleanup guard still fails if used. Test source locations above refer
to the earlier 888149f code checkpoint; the shutdown intent comments add three
lines before those current test definitions. No acceptance assertion or migration
gate changed. Final HEAD and final raw CI counts are in the PDF.


## 2026-12-12: Run twenty-four source seams and acceptance continuation

This is a bounded implementation and mounted-acceptance leg, not the production
cutover. Three source knots were changed, rather than certifying an entire
surface from focused tests:

1. editor/js/tiles-panel.js mountTiles now holds strokeNode independently of
   selection, so point samples use the same owning inherited plane as the
   stroke writer. It refuses missing/nonfinite viewport inverses and retires
   on lostpointercapture. Thirty native pointer cases cover brush, rectangle,
   erase, flood and eyedropper at pitches 0, 0.4 and -0.6, inherited shear and
   reflection, selection changes, exact cells and collapsed refusal. Still
   outside this matrix: layer/resize changes during an open stroke, invalid
   viewport and explicit capture-loss combinations, and broader panel history.
2. src/input.js bindTouchInput retires an owned pointer as cancelled at the last
   admitted screen sample when layout vanishes before end/cancel. Six native
   touch cases cover CSS/backing scaling, inherited planes, explicit native Y
   reference-plane inversion through the camera, capture targets, layout loss
   and style/listener cleanup. These use actual Chromium touch delivery, not a
   physical phone. Wider paused/unpaused multi-pointer and all player-surface
   lifecycle combinations remain outside this matrix.
3. editor/js/play-camera-controls.js mountCameraInspector now treats the quick
   smoothing field as XYZ, never XY alone. Three native keyboard/wheel cases
   cover unequal-Z display, the common-axis shortcut, zoom, paused/text-focus
   guards, unbinding, unchanged pitch and exact authored graph preservation.
   This local mounted control fixture is not the full editor-main Play/history
   path or every follow-target/bounds/shake interaction.
4. editor/js/editor-ui.js canonical group poses and workspace-tools.js
   transformGroup required no new source change for twelve native Rotate/Scale
   cases with inherited shear and finite-authored overflow. Overflow is an
   unrepresentable composed plane from finite data, not permission for imported
   Infinity or NaN. Whole-group refusal, signed depth and exact code parity
   remain asserted. Further nonfinite and degenerate mounted permutations are
   still an inventory task, not certified complete here.

All 51 tests are appended to tests/mounted-browser.test.js. Its pre-run bytes
remain an exact prefix. No old test, frozen fixture or oracle arithmetic was
changed, removed or disabled. The new fixture-only repairs preserve assertions:
observe pointerup before a consuming handler, use valid 0.1 shortcut increments,
and deliver CDP Shift bit 8 rather than Alt bit 1. Final ordered immutable SHAs
and exact closing CI totals are in the PDF. Code checkpoint 075afaf is green;
canon HEAD must receive its own closing CI check.

Migration gate remains closed. editor/js/project.js is byte-identical to the
run start: publication 17 at line 98, unsupported-schema rejection at line 153,
normalization to 17 at lines 306 and 308. Inventory coherence has not yet been
established across the remaining mounted paths above. Stop before wiring the
schema-less candidate codecs or changing this production door. When coherent
and green, retain the existing historical admission chain and transport the
whole authored inventory once with honest unknown-schema rejection. No runtime
legacy mode or compatibility branch is permitted.

Still required at that gated stage: complete before/after migration goldens for
every position-touching system, frozen standing traces as the before baseline,
and identical zero-pitch traces for the migrated schema 17 standing project.
New projects alone receive removable authored-color Z=0 ground. Existing
projects never receive migration-authored ground or floor. Existing planar
collider support is preserved, not replaced by a new volumetric stacking solver.

The immutable workflow directory at f61da6c contains only test-only ci.yml, no
branch deployment. Migration did not land and no live proof was attempted.
The third-run page-realm capture recipe remains the eventual proof recipe.
If main remains the deployment route, that proof waits for the separately
approved merge. Main is not touched or merged by this leg.


## 2026-12-12: Run twenty-five per-surface continuation inventory

This bounded source and mounted-acceptance leg does not open migration.
Two real source seams change: tile metadata/capture ownership in
editor/js/tiles-panel.js and paused owned-touch retirement in src/input.js.
The complete pre-run mounted test file remains an exact prefix. No old test,
frozen fixture or oracle arithmetic is removed, disabled or tolerance-relaxed.

Current additions by surface:

1. Tiles: 21 native rectangle cases at pitches 0, 0.4 and -0.6 exercise layer
   rename/removal, grid resize, invalid viewport plus cancellation, explicit
   cancellation/capture loss and panel disposal. Metadata closes the original
   stroke before cloning, using its original layer/grid. Cancellation admits
   no guessed event-zero cell. Remaining: real main-workspace tile Undo/Redo
   across layer ordering/resize and combinations of selection, invalid layout,
   capture and tool changes. The bounded count is not whole-panel certification.
2. Touch: 18 native two-pointer paused cases span layout retained/lost and
   end/cancel/capture-loss retirement. Paused begins and moves are ignored;
   owned releases cancel at their last admitted screen samples with retained
   target sets. Six actual standalone-player cases retire held touches through
   Return or invalid import and prove fresh input on another Start. Remaining:
   actual main-editor and detached preview pause/Resume/Stop multi-pointer
   sequences, surface replacement and additional mixed-owner transitions.
   No physical-phone proof is claimed.
3. Camera: three actual main-editor Play tests drive 121 loop states at each
   pitch through native follow, XYZ bounds and seeded shake, exact authored
   signed camera data, Pause, Stop, Undo and Redo. Independent graph parity
   runs the same production shared passes, not substitute physics. Remaining:
   target removal/missing-target fallback, resize during follow and shake,
   mixed camera action/zoom/history sequences and their detached/player mounts.
   The new fixtures require real activation gestures and isolate only the
   production frame callback; standing tests and audio guards stay intact.
4. Grouped transforms: 18 new native Rotate/Scale cases span positive-zero,
   negative-zero and subnormal parent inverses, three pitches and exact atomic
   refusal. These extend inherited shear and finite-overflow coverage without
   authoring Infinity/NaN or relaxing graph equality. Remaining: deeper nested,
   mixed singular/nonfinite composed planes and gesture capture transitions.

Inventory is not coherent enough to wire the production codec. Stop before
editor/js/project.js publication 17 at line 98, unsupported-schema rejection at
153 and normalization at 306/308. Its bytes remain equal to run start. The
coordinated schema-less candidates remain deliberately unwired. The gated
stage still needs one-time historical-chain migration through basis/authored
transport, honest unknown-schema rejection and before/after goldens for every
position-touching system, including the frozen standing project's identical
zero-pitch trace. Existing projects never receive migration-authored ground or
floor. New projects alone need removable authored-color Z=0 ground. Existing
planar collider support carries through; no volumetric stacking solver is added.

The inspected immutable workflow directory still contains only test-only
ci.yml. Migration did not land; no branch live proof is attempted. The supplied
third-run page-realm recipe remains the eventual deployed proof recipe. With
main as the deployment route, live proof waits for separately approved merge.
Main remains untouched. Final commit order, transient fixture failures and
closing CI counts are recorded in the build PDF rather than predicted here.
## December 12, 2026: run twenty-six bounded integration inventory

Thirty-nine appended mounted cases extend the standing inventory. The code
checkpoint passes 2,888 tests with no failures, cancelled, skipped or todo.
Final canon commits receive their own CI check; the build PDF records it.
No production source gap was exposed by these passing paths, so this leg
changes acceptance and canon only, not engine source or standing test bytes.

1. Tiles: three actual main-workspace native rectangle cases cover layer
   reorder, resize and a mixed selection/tool/layout/capture-loss path. Exact
   complete-graph Undo/Redo keeps distinct stroke and metadata edges; an actual
   Chromium process restart restores the final graph. This is zero-pitch main
   workspace acceptance. Remaining: broader layer ordering/removal/resize
   combinations with repeated ownership changes and a real pitched workspace
   view, not merely the already covered mounted-panel pitched matrix.
2. Touch: six actual main-editor native cases at pitches 0, 0.4 and -0.6 cover
   Pause release with layout retained/lost, Resume replacement, Stop retirement
   and fresh Play. Six actual detached receiveWorld cases run two popup realms
   each through corresponding pause/replacement/Stop sequences with exact
   authored preservation. Detached pointers are dispatched DOM events, not
   native browser touch or physical-phone evidence. Remaining: native detached
   delivery, page/fullscreen replacement, overlapping UI/canvas owners and
   richer mixed cancellation sequences across all runtime mounts.
3. Camera: six actual main-editor cases at the three pitches cover missing
   and worldStart-destroyed targets, seeded shake, timed zoom, canvas resize
   during shake and later zoom, authored offset edit, Pause/Stop and exact
   Undo/Redo. Each captures 121 complete graph/session/view states against an
   independent production-step graph. Remaining: late target deletion during
   follow, user zoom mixed with later camera actions and cross-mount history,
   including detached/player resize and fallback combinations. These are not
   migration before/after goldens.
4. Group transforms: eighteen native Rotate/Scale cases add two reflected,
   nonuniform ancestors around positive-zero, negative-zero or subnormal
   inverse planes, at the three pitches. Capture loss closes ownership and
   exact whole-group refusal preserves signed support data. Remaining: mixed
   finite-authored overflow/nonfinite composed planes at greater depth and
   transitions between valid and invalid parent inverses during a gesture.

This is not yet a coherent completed inventory. Production editor/js/project.js
remains byte-identical to run start: publication 17 at line 98, unknown-schema
rejection near 153 and normalization at 306/308 remain unchanged. The two
coordinated schema-less candidates are deliberately unwired. No automatic
migration, new-project ground or migration golden lands in this leg. The gated
stage still requires the historical migration chain, complete authored vertical
remapping, frozen before traces and identical migrated zero-pitch state traces.
New projects alone receive removable authored-color Z=0 ground. Existing
projects never receive a migration-authored floor; planar support survives.

The inspected workflow directory contains only test-only ci.yml. No branch
deployment or live migration proof exists in this leg. The third-run page-realm
recipe remains retained for the eventual deployed proof. With main as the
deployment route, that proof waits for the separately approved merge. Main is
untouched; green branch CI is not merge authorization.


## December 12, 2026: run twenty-seven bounded integration inventory

This leg repairs two real authoring source gaps: the actual workspace now reads
the current authored camera pitch, and grouped samples preflight live parent
planes before writing any selected root. Frozen poses cannot authorize a stale
inverse after another authoring door changes an ancestor. The preflight checks
finite parent entries and representable inverse basis vectors. No tolerance,
zero normalization, schema dispatch or alternate engine path is introduced.

Forty-five appended mounted acceptance cases extend, but do not certify, the
whole remaining inventory. The final full-suite outcome and immutable commit
order are recorded in the build PDF, not predicted by this entry. All original
mounted test bytes remain an exact prefix; no standing assertion is weakened.

1. Tiles: three actual main-workspace cases at pitches 0, 0.4 and -0.6 repeat
   rectangle/erase ownership through layer reorder, column resize, layer removal
   and row resize. Each stroke and metadata change has a distinct exact complete-
   graph Undo/Redo edge; an actual browser-process restart retains the graph and
   current pitch. The owning layer never becomes the next metadata target.
2. Detached input: six added cases deliver native contacts to the actual popup
   Chromium target, enter real fullscreen, release one paused pointer with layout
   retained/lost, Resume, Stop and replace the page realm before fresh input.
   receiveWorld is deliberately one-shot. Posting a second world into a retired
   module realm is not replacement; the fixture now reloads and rearms the real
   page. Exact authored graphs and listener-owned styles remain the boundary.
3. Overlapping input: six added real-canvas adapter cases combine two native
   contacts, overlapping screen UI buttons and underlying world hits. A paused
   release retires its own identity at its last admitted sample; a fresh release
   clicks only the topmost UI button once. Adapter replacement cannot inherit
   held contacts or UI starts. These are actual DOM adapters, not a claim that
   every whole-editor/player UI overlap sequence is certified.
4. Camera: three actual main-editor and three standalone file/raw/gzip cases
   combine late target destruction during follow, user zoom through the real
   wheel adapter, later authored camera actions, seeded shake and resize. Each
   compares 121 exact complete graph/session/view states with an independent
   graph using production passes. Main Pause/Stop/history and player Return and
   invalid-import retirement remain active. These are not migration goldens.
5. Group transforms: 24 native Rotate/Scale cases mutate a valid nested parent
   after pointerdown to positive zero, negative zero, subnormal or composed
   overflow planes at three pitches. All authored scalars stay finite. Atomic
   refusal retains the exact externally edited graph and independent signed
   support data; capture loss retires the gesture. The shared UI guard also
   protects Move, but this new transition matrix does not certify Move or every
   changing-valid-parent composition.

Remaining boundaries keep the inventory short of a coherent production cutover:
detached camera late-removal/zoom/resize traces and mixed cross-mount history;
richer UI visibility/removal/capture ownership combinations across whole runtime
mounts; further changing-valid-parent and mixed inherited overflow transitions.
Native Chromium delivery is not physical-phone or hardware fullscreen evidence.
A bounded passing matrix never silently promotes these whole surfaces to done.

Production editor/js/project.js remains unchanged: publication 17 at line 98,
unsupported-schema rejection at 153 and normalization at 306/308 remain closed.
The coordinated schema-less candidates stay unwired. No automatic historical
chain migration, authored vertical remap, new-project ground or before/after
migration golden lands here. Existing projects never receive migration-authored
ground or floor. New projects alone need removable authored-color Z=0 ground.
Existing planar support carries through; no volumetric stacking solver is added.

The inspected workflow directory still contains only test-only ci.yml. No branch
migration deployment or live proof is attempted. The supplied third-run page-
realm recipe remains the eventual deployed proof path. With main as deployment
route, live proof waits for the separately approved merge. Main is untouched.


## December 12, 2026: run twenty-eight bounded acceptance inventory

This leg repairs actual source gaps rather than promoting a focused matrix to
whole-surface completion. Grouped pointer samples previously checked current
parents but still applied a frozen inverse. workspace-tools now distinguishes
frozen angular source axes from the parent used for inverse conversion, and the
actual editor UI supplies each current parent after atomic preflight. The
standalone player now publishes UI clicks into its consumable runtime key
snapshot, matching the existing editor and detached mount contract.

Thirty new mounted cases extend the inventory. The closing build PDF records
immutable commit order and actual full-suite outcome; this entry does not
predict green. All pre-run mounted test bytes remain an exact prefix. Only this
leg's added fixtures are repaired. No standing assertion, frozen oracle data or
arithmetic is removed, disabled, tolerance-adjusted or zero-normalized.

1. Detached camera: three receiveWorld cases at pitches 0, 0.4 and -0.6 compare
   121 exact complete graph/session/view states. Late follow-target destruction,
   real wheel adapters, resize, admitted authored zoom and seeded shake share
   production passes with an independent graph. Pause/Resume rebases and Stop
   retirement remain asserted. New fixture rules must be accepted on editable
   scene nodes, not silently rejected on the noneditable Scene root.
2. Whole runtime UI: six editor/player cases at the same three pitches combine
   overlapping buttons, runtime visibility, removal/re-addition, capture loss,
   pointercancel and Stop/restart with a held identity. Editor Pause/Resume is
   included. Fresh hits fire only the topmost admitted owner. Exact authored
   snapshots and editor history remain protected. Start uses native Chromium
   activation; the UI sequences themselves use dispatched DOM PointerEvents.
3. Group transforms: eighteen native Rotate/Scale cases change valid ancestor
   translation, rotation or scale after pointerdown across the three pitches.
   Mixed nested compositions retain external edits, signed independent depth
   support and frozen requested world origins/source axes while converting
   through current inverses. Existing invalid-transition refusal cases remain.
4. Cross-mount history: three cases traverse three exact authored camera-history
   states with five Undo/Redo visits. Each visit enters actual editor Play and a
   fresh one-shot detached page, comparing 121 complete graphs per runtime.
   Three captured edges then enter actual standalone raw/gzip links with native
   Start. A real process restart retains the latest authored graph. Standalone
   replay follows the editor itinerary so its separate document cannot erase
   the history being measured. Instrumentation is rearmed in the new process.

This remains a bounded inventory, not a coherent production cutover. Remaining
boundaries include valid-changing-parent Move and valid reparent transitions,
broader depth/shear/scale compositions with mixed ancestor edits, UI visibility
and removal with native multi-contact capture across detached and whole mounts,
and richer editing/history interleavings beyond the captured camera edges.
Physical-phone, physical-wheel and hardware fullscreen proof is not claimed.

Production editor/js/project.js stays unchanged. Its publication, unsupported
schema rejection and normalization gate remain at the historical contract. The
schema-less coordinated candidates remain unwired. No automatic migration,
whole-inventory historical authored vertical remap, new-project ground or
before/after migration goldens are delivered. Existing projects never acquire
migration-authored ground or floor. New projects alone require removable
authored-color Z=0 ground. Existing planar support remains untouched; no new
volumetric stacking solver, dependency or alternate engine runtime is added.

The current workflow directory contains only test-only ci.yml, not a branch
migration deployment. No live migration proof is attempted. The supplied
third-run page-realm recipe remains the eventual proof path after the separately
approved merge if main is still the deployment route. Main is untouched and
merge authorization remains a separate owner decision after all gates are green.


## 2026-12-12: run twenty-nine current-parent and UI-owner workdown

The actual shared text UI source now gives each held press a disposable button
owner, not merely a reusable string ID. Successful replacement, removal or hiding
retires that owner's presses without retiring another button. Tokens are weakly
root-owned session state and never authored project fields. Editor, detached and
standalone players use the same production binding. The closing build PDF records
actual CI results, immutable commit order and any fixture repairs, not a predicted
green result in this inventory.

Forty-eight appended mounted cases extend the remaining boundaries. Every pre-run
test byte remains an exact prefix. No existing assertion, fixture oracle, frozen
arithmetic, signed zero or tolerance is changed, removed or disabled.

1. Valid-changing-parent Move: nine native cases at pitches 0, 0.4 and -0.6
   combine translation, rotation or scale edits after capture with current
   projected inverses, frozen requested origins and complete exact graphs.
2. Reparent transitions: nine native Move/Rotate/Scale cases use the actual state
   reparent door during a held gesture. Nine additional native Alt-Move cases
   drop through the actual viewport source path after valid destination ancestry
   translation, rotation or mixed depth/scale changes. Complete subtree data and
   independently signed support fields remain in the expected graph.
3. Mixed composition: nine native cases at the three pitches edit nested
   rotations, nonuniform mirrored scale, depth and ancestor origins together.
   These extend rather than replace existing finite-overflow and inverse-refusal
   proofs. Actual source conversion is checked through current parent rows.
4. UI lifecycle: six whole editor/player cases and three actual detached-popup
   target cases use concurrent native Chromium contacts. Remove/re-add, hide/show,
   per-pointer capture loss, fresh activation and held Stop share the repaired
   owner path; detached Pause/Resume is included. Explicit capture loss is a DOM
   event, not a physical hardware claim. Chromium touchEnd names changed contacts,
   so the new fixtures release the intended upper contact rather than its sibling.
5. Non-camera history: three cases edit actual inspector node X and mirrored
   Scale Z fields, visit five Undo/Redo states through real editor Play and fresh
   detached receiveWorld, compare 121 complete graphs per runtime, replay captured
   standalone raw/gzip edges in fresh documents and retain the latest graph after
   an actual browser-process restart. This is not a migration golden.

Inventory judgment: still not coherent enough for production migration. These
bounded matrices do not close every snap/grid and changing-parent composition,
every concurrent UI replacement/mount interleaving, or full-graph history across
reparent, tile/catalog, preset and mixed authored edits. Further source gaps must
be repaired when those actual mounted paths expose them, not certified by focused
headless passes. The new cases do not erase these boundaries.

editor/js/project.js is not changed in this leg. Historical-chain schema 17 and
older migration into 18, whole-inventory authored vertical remap, before/after
goldens and new-project-only removable authored-color Z=0 ground remain closed.
Migration must never author ground or floor for an existing project, regardless
of when any other gate opens. Unknown-schema rejection stays honest. Existing
planar collider support is retained; no new volumetric stacking solver, legacy
runtime flag, compatibility engine branch or dependency is introduced.

The inspected workflow directory contains only test-only ci.yml, no branch
migration deployment. No live migration proof is attempted. The supplied
third-run page-realm recipe is retained, not rederived. If main remains the
only deployment route, live proof waits for the separately approved merge.
Main is not edited or merged in this leg.


## December 12, 2026: run thirty bounded acceptance inventory

The actual shared screen-UI source now leases one binding per canvas. A new
binding retires previous listeners and contacts before mounting. Late cleanup
cannot retire its successor. Separate canvases remain independent. These weak
session owners never enter authored data or the project codec. The per-button
ownership repair from the preceding leg remains distinct and unchanged.

Thirty appended cases extend, but do not certify, the remaining surfaces:
1. Three focused contracts cover same-root and different-root canvas replacement,
   late cleanup, final disposal and independent canvases sharing one graph.
2. Six Chromium cases combine native concurrent contacts, same/different roots,
   held-contact remount, one-button replacement, fresh activation and final
   disposal at pitches 0, 0.4 and -0.6. They mount the actual shared binding on
   a browser canvas and consume snapshots through production stepPlay. They are
   not whole editor/player/detached runtime-mount lifecycle certification.
3. Nine square and nine isometric native Move cases enable a 7.5 grid after
   fixture creation and edit parent translation, rotation or scale during capture
   at the same three pitches. Complete exact graphs compare live projected
   inversion and canonical placement against the actual code door. Node magnet
   attraction is disabled in this bounded matrix, not silently certified.
4. Three native Alt reparent plus mirrored Scale Z history itineraries extend
   actual main-editor authoring, five Undo/Redo visits, editor Play and detached
   receiveWorld traces, raw/gzip standalone edges and actual process restart.
   Exact full graphs, not only the edited node, are the history payload.

The build report records actual CI counts and outcomes, not a prediction here.
A newly added remount fixture initially expected session variable values to
rewrite authored variable starts in exact JSON. Only that new assertion is
corrected: untouched first-root authored data must remain identical when the
replacement uses another root. All prior test bytes remain exact prefixes.
No standing test, frozen fixture, oracle arithmetic or signed zero is changed,
removed, skipped, disabled or tolerance-relaxed.

Inventory judgment remains insufficiently coherent for production migration.
Remaining boundaries include magnet/grid and changing-parent compositions beyond
this matrix, whole-runtime UI replacement and mount interleavings, and full-graph
history across tile/catalog edits, presets and further mixed authoring. Passing
bounded cases never discharge every composition or authoring door. Repair actual
source gaps as the next mounted surfaces expose them.

Production editor/js/project.js is not rewired. Historical stepping to 18, the
whole-inventory authored vertical remap, standing-workspace zero-pitch equivalence
and all before/after migration goldens remain closed. Existing projects must
never receive migration-authored ground or floor. New projects alone still need
removable authored-color Z=0 ground. Unknown schemas remain honestly rejected.
Existing planar support remains; no new volumetric stacking solver, dependency,
engine legacy flag or compatibility runtime branch is introduced.

The inspected workflow directory contains only test-only ci.yml, not a branch
deployment. No live proof is attempted. The supplied third-run page-realm recipe
is retained without rederiving it. If main remains the deployment route, live
proof waits for the separately approved merge. Main is untouched. Green CI alone
is never merge authorization.


## December 12, 2026: run thirty tile-history continuation

Three additional cases bring this leg's appended acceptance count to thirty-three.
At pitches 0, 0.4 and -0.6, the actual main-editor Tiles dock changes map columns
and layer order. Independent full-project expected edges preserve cropped cell
rows, signed depth and all unrelated graph data. Five Undo/Redo visits then use
the existing editor Play, detached receiveWorld, raw/gzip standalone and real
browser-process restart itinerary. This extends tile geometry and layer history;
it does not certify catalog mutation, presets or every mixed history sequence.

The new native reparent history fixture now supplies an explicit exposed browser
viewport and checks both drag endpoints against the actual canvas before input.
A native Alt press must open the actual workspace transaction. A hidden or
out-of-viewport destination is not evidence of a failed reparent implementation.
These platform preconditions do not change authored math or relax exact graph
assertions. The build report retains red intermediate counts and actual outcomes.
No pre-run test is edited or disabled. Migration and merge gates above stay shut.


## December 12, 2026: run thirty-one bounded catalog and placement workdown

Two production source boundaries are repaired in this leg. Asset retirement now
visits inline sequence births and preset-owned captured graphs, recursively,
without changing native coordinates or unrelated appearances. Magnetic placement
now derives bounds at the absolute requested origin instead of carrying prior
sample cancellation through translated bounds. The build report records exact
commit order, immutable readback and actual CI outcomes, including red checkpoints.

The appended acceptance remains per surface, not a whole-cutover certificate:
1. Magnetic square Move: nine native Chromium cases at pitches 0, 0.4 and -0.6
   combine grid 7.5, enabled attraction, stationary target changes and live parent
   translation, rotation or scale. Complete graphs and code-door parity remain
   exact; moving roots must never attract one another. Attraction uses a broad
   threshold of 1000. Threshold boundaries and every modifier composition are
   not certified by this matrix.
2. Magnetic isometric Move: nine corresponding native cases exercise the diamond
   grid with the same changing ancestry and target contract. The initial square
   matrix exposed exact negative-pitch discrepancies; no assertion is relaxed.
3. Catalog mutation: three complete mounted history itineraries rename and remove
   an image referenced by nodes, nested inline sequence births and preset-owned
   templates. Five Undo/Redo visits compare full graphs, editor Play and detached
   traces, standalone raw/gzip admissions and real browser-process restart.
   Three focused contracts supplement this path with exact recursive retirement,
   missing-identity no-op and repeat-removal idempotence.
4. Presets: three mounted rename and explicit source-loading itineraries retain
   signed-zero native Z queue actions through the same full history and runtime
   doors. This is not every preset creation, update, deletion or birth sequence.

Inventory judgment: still insufficiently coherent for automatic production
migration. Broader magnet/grid threshold, modifier and changing-parent mixtures,
whole-runtime UI replacement/mount interleavings, and additional mixed histories
across reparenting, tiles, catalog edits and presets remain. These appended cases
do not erase prior inventory boundaries. Further demonstrated source gaps must be
repaired at their real authoring and mounted paths.

editor/js/project.js stays unchanged. Historical-chain stepping from schema 17
and older to 18, whole-inventory vertical remap, migration before/after goldens
and the new-project-only removable authored-color ground remain closed. Existing
projects must never receive migration-authored ground or floor. Unknown-schema
rejection, exact signed zero, zero-Z identity, frozen canonical oracle arithmetic
and existing planar support remain binding. No compatibility engine branch,
legacy runtime flag, dependency or new volumetric stacking solver is introduced.

No merge or main edit is authorized. Live proof is conditional on a branch
migration deployment and is not supplied by ordinary test CI. If main remains
the deployment route, the retained third-run page-realm recipe waits for the
separately approved merge. The closing report states the verified deployment gate.


### Run thirty-one continuation: repeat-sample contracts and fixture admission

Two focused magnetic cases supplement the mounted matrices by repeating identical
absolute candidates on square and isometric grids through a mirrored, rotated
parent. Stationary targets and independent signed depth remain exact. These do
not substitute for native input or whole-runtime composition proofs.

The new preset fixture initially supplied scaleBy X=-1, which is invalid:
multiplicative factors must be finite and positive. Only that new factor becomes
0.75. The existing mirrored authored parent scale remains. No production rule,
standing test, frozen oracle, tolerance or signed-zero policy is relaxed.

The first source-repair checkpoint after absolute magnetic bounds is green:
3,068 tests pass, zero fail, cancelled, skipped or todo. Earlier red checkpoints
are retained in the build report. Later preset and closing-head results are
reported there from actual CI, never inferred from this checkpoint. The overall
inventory and migration gates above remain closed.


### Run thirty-one continuation: repeated Play world initialization

The preset history path exposed three exact frame-one mismatches after the
positive-factor fixture correction: 3,073 tests, 3,070 pass and three failures.
The editor's persistent loop had already initialized its clock on an earlier
world. Replacement Play worlds could therefore miss their zero-time shared pass.
The actual editor source now gives each fresh preview one zero-time worldStart
before elapsed fixed steps, including draw-only rebase frames. This changes no
project codec or authored coordinates.

The same three newly appended preset cases now include immediate source and
loaded-preset colors, independently exercising frame zero as well as queued
movement at frame one. First-difference diagnostics retain exact full-graph
comparisons. No pre-run test, frozen baseline or arithmetic is edited. Final CI
results belong in the build report; these changes do not predict green or close
the remaining inventory, migration, deployment or separate merge gates.


## December 12, 2026: run thirty-two cancellation and mounted inventory

The exact paused native touch cancellation case from the previous leg is repeated
in twenty-four independent browser sessions without retries. At the restored
checkpoint, all twenty-four pass in the full 3,097-test suite with zero failures,
cancelled, skipped or todo. The earlier failure was not reproduced. No cause or
justified runtime source repair is established. Paused owned-pointer retirement
is synchronous once its handler runs and has no successful-inverse admission
gate. queueTouch still calculates nullable world metadata. Browser delivery
ordering relative to the DevTools acknowledgement remains unproven.

An intermediate edit used a truncated source-helper response and caused a syntax
failure. Full immutable range reads restored all 382,422 original test characters
as an exact prefix before the passing checkpoint. No original assertion, fixture,
frozen arithmetic or signed zero remains removed or changed. The build report
retains the bad commit, repair and actual red counts rather than concealing them.

The appended real mounted acceptance inventory is bounded, with closing results
recorded in the build report rather than predicted here:
1. Magnetic Move: seventy-two native cases combine thresholds 0, 0.125 and 8,
   plus threshold 1000 with Control held, square and isometric grid 7.5, pitches
   0, 0.4 and -0.6, and changing parent translation, rotation or scale. Native
   pointer release samples the final position and modifier. Complete graphs,
   independent signed depth and moving-root target exclusions remain exact.
   Zero threshold and Control disable attraction, not the grid. Positive guides
   must remain inside the inclusive threshold. This does not certify every
   modifier transition, threshold tie or hierarchy composition.
2. Whole-runtime UI: six actual editor/player cases carry two held native contacts
   across Stop or Return and replacement Play or Start before releasing them.
   A fresh world must reject old releases, retain the retired click state,
   accept new individual contacts and preserve authored history. The itinerary
   also retains removal/replacement, hide/show and pointer-local capture loss.
   Detached replacement and every asynchronous mount interleaving remain outside
   this bounded addition.
3. Mixed catalog and preset histories: three pitch cases add actual preset rename
   between image rename and recursive image removal. Four exact authored edges
   receive seven Undo/Redo visits, real editor Play and detached traces, raw/gzip
   standalone admission and browser-process restart. Short nested birth timers
   in this new fixture require real runtime graph growth, not inert templates.
   This does not complete every reparent, tile, catalog, preset and edit mixture.

These paths use the existing production controls, native input and shared runtime,
not a substitute engine. No new runtime source repair is claimed by these tests.
Inventory judgment remains insufficiently coherent for automatic migration.
Further threshold/modifier transitions, detached whole-runtime replacement and
further mixed authoring histories remain, as do any genuine faults exposed by CI.
Passing a focused test or this bounded matrix does not certify a surface complete.

Production editor/js/project.js stays unwired. Historical schema stepping to 18,
whole-inventory authored vertical remap, exact before/after migration goldens and
new-project-only removable authored-color Z=0 ground remain closed. Existing
projects must never receive migration-authored ground or floor. Unknown-schema
rejection, signed zero, zero-Z identity, frozen canonical arithmetic and existing
planar support remain requirements. No compatibility engine branch, dependency or
new volumetric stacking solver is introduced.

The inspected workflow directory contains only test-only ci.yml, with no branch
migration deployment. Live proof is not attempted. The supplied third-run
page-realm recipe is retained, not rederived. Main is untouched and no merge is
authorized by green CI. Live proof waits for the separately approved merge if
main remains the deployment route.


### Run thirty-two continuation: detached replacement and fixture contracts

Three additional native-popup cases extend held-contact replacement to the actual
detached receiveWorld door at pitches 0, 0.4 and -0.6. Stop and replacement occur
before the held contacts release. A fresh graph must reject those releases,
accept new individual contacts and retain the retired complete graph exactly.
This extends the earlier editor/player addition; it does not certify every
asynchronous or concurrent replacement schedule across the three doors.

The magnetic checkpoint is green: 3,169 tests pass with zero failures, cancelled,
skipped or todo, including all seventy-two new threshold/modifier cases. All
three mixed catalog/preset birth histories pass in their first full run, but that
run remains red on the six newly added editor/player replacement cases. The
closing build report records full counts and the later corrected results.

Those new replacement fixtures had two broken assumptions, not an established
production fault. Their DevTools touchEnd command named the lower contact while
asserting the upper button result. The corrected command names the upper contact;
the exact U then UL assertions remain. Their frame interceptor also ignored
cancelAnimationFrame. A stopped standalone loop therefore left a stale callback
in the test queue alongside the replacement loop. The new fixture now uses
unique negative handles and a cancellable Map while preserving the one-pending-
frame assertion. Native platform callbacks retain their original scheduling and
cancellation. The same ended-contact correction applies only to the new detached
replacement cases. No pre-run test or runtime source is changed for these fixes.

The full original test bytes and canon prefixes remain exact. The malformed first
intermediate replacement is audited as 458,439 characters with retained portions,
not misreported as a simple truncation. Its syntax failure and exact restoration
remain in the build report. No runtime repair is claimed without evidence.

Inventory and release gates above remain closed. Further threshold/modifier
transitions and mixed reparent, tile, catalog, preset and edit histories still
need coherent mounted acceptance. Production migration, new-project ground,
migration goldens and branch live proof are not delivered by this continuation.


### Run thirty-two continuation: detached documents admit one world

The corrected full checkpoint has 3,181 tests, 3,178 pass and three failures,
with zero cancelled, skipped or todo. Only the three new detached replacement
cases fail, at their fresh-graph assertion. The editor/player replacement cases
and all mixed recursive-birth histories pass at that checkpoint.

The detached fixture had assumed that a second world message after Stop would
replace a world in the same document. Actual editor/play.html deliberately
removes receiveWorld after one snapshot and instructs the editor to open a new
preview after Stop. That one-admission contract is retained. Only the new fixture
now navigates the popup to a fresh document, waits for its real ready message and
uses the existing admission path. The native contact sequence crosses that actual
document boundary. Fresh graph identity, absence of phantom clicks, new contact
activation and exact retained retired-graph assertions remain. No same-document
second-message replacement is claimed or added to production.

This is a correction to the new acceptance itinerary, not a runtime repair or
relaxed assertion. Closing results remain in the build report. All earlier
inventory, migration, new-ground, deployment and separate merge gates remain.


## December 12, 2026: run thirty-three live modifiers and mixed histories

The mounted inventory advances through the real editor sources, not a new
placement implementation. editor-ui.js samples Control in moveSample and again
on pointerup, while Alt reparent admission is frozen at pointerdown. No source
repair is justified by passing cases alone. Closing CI belongs in the build report.

1. Seventy-two native Move cases use masks [0,2,0], [2,0,2], [0,1,8,4,0]
   and [2,15,2,0,2]. Each intermediate native sample compares the complete graph
   against the frozen-pose code path through the live parent inverse. Control
   suppresses attraction; releasing it restores nonempty guides. Alt admitted
   after pointerdown, Shift and Meta must not turn Move into reparenting. Square
   and isometric grid 7.5, threshold 1000, pitches 0, 0.4 and -0.6, and changing
   translation, rotation and scale retain signed depth and moving-root exclusion.
2. Thirty-six more native cases flip Control only on release, at a point distinct
   from the last move. Both release-to-attract and release-to-suppress compare
   exact complete graphs. This converts that previously unproved event boundary,
   not every magnetic threshold tie or simultaneous settings/target mutation.
3. Three mixed authoring cases combine image rename, preset rename, recursive
   asset removal, native Alt reparent, tile column resize, layer reorder and
   inspector Scale Z in one history. Eight exact authored edges receive fifteen
   Undo/Redo visits. Every visit executes recursive births and compares 121 full
   states in real editor and detached runtimes. All eight edges also cross raw
   or gzip standalone admission after actual process restart. The authored
   catalog/tile/inspector expectations are independent data edits, while the
   reparent expectation uses the public code-parity operation on a separate graph.

All pre-run test bytes and canon prefixes remain exact. No existing assertion,
fixture, frozen arithmetic or negative zero is changed, removed or disabled.
No production codec, runtime source, dependency or engine compatibility branch
is added by this bounded mounted leg. Native means Chromium delivery, not a
physical-device or pixel proof. The cancellation repetitions remain unchanged.

The migration gate remains closed pending coherent acceptance of the remaining
inventory. In particular this leg does not cover a mixed Undo followed by a new
edit that truncates Redo, or preset loading after hierarchy/tile changes followed
by recursive catalog retirement. Magnetic threshold tie ownership during live
modifier/target changes also remains outside this bounded addition. Passing the
new cases cannot certify those distinct paths. Any demonstrated source gap must
be repaired before a later gate judgment.

editor/js/project.js remains at schema 17, including its existing older-schema
chain and honest unknown-schema rejection. The candidate codecs remain unwired.
Schema 18 whole-inventory conversion, exact migration before/after goldens and
new-project-only removable authored-color Z=0 ground do not land. Existing
projects receive no migration-authored floor. Signed zero and zero-Z identity,
existing planar support and full code parity remain binding. Main is untouched.

The inspected workflow inventory contains only test-only ci.yml. No branch
deployment or live proof is attempted. The supplied third-run page-realm recipe
is retained without rederivation. Live proof waits for the separately approved
merge while main remains the deployment route. Green branch CI is not merge
authorization.


### Run thirty-three continuation: mixed Undo and a new authoring branch

Three further pitch cases start from the seven-edit mixed itinerary, Undo the
inspector scale and tile-layer reorder, then rename a preset on that earlier
edge. The abandoned Redo branch must be disabled and its control must not change
the complete authored graph. Seven surviving edges receive thirteen Undo/Redo
visits, recursive-birth editor/detached traces, raw/gzip standalone admission and
process restart. This converts the specific mixed Undo/new-edit boundary named
above, not all branched authoring histories. Closing CI remains in the report.

The remaining gate boundaries are now preset loading after hierarchy and tile
changes followed by recursive catalog retirement, and magnetic threshold tie
ownership during live modifier/target changes. The earlier linear and newly
branched itineraries do not certify these paths. Production migration and its
goldens remain closed; no codec or runtime repair is inferred from tests alone.


### Run thirty-three continuation: loaded presets after hierarchy and tile edits

Three additional pitch cases defer recursive image retirement until after native
reparent, tile column resize, layer reorder, inspector Scale Z and loading the
preset into the source rule for editing. Nine authored edges receive seventeen
Undo/Redo visits, 121-frame complete editor/detached traces, all-edge standalone
raw/gzip admission and actual process restart. The loaded action tree is checked
against independently copied preset data. Recursive image retirement is checked
against an independent traversal through the whole authored envelope.

This narrows the concrete preset-loading boundary above. The gate judgment is
still not coherent enough to wire production migration: the mounted matrix does
not yet settle magnetic equal-distance target/anchor ownership while modifiers
and target geometry/order change during the same gesture. Existing threshold
and live-modifier cases compare the public placement path but do not isolate
that simultaneous tie boundary. It must not be inferred from a green aggregate.

The run adds 117 cases across five test knots. The full pre-run 430,330-character
mounted file remains an exact prefix. Closing full-suite results, all immutable
commit SHAs and any red checkpoints belong in the build report. No passing claim
is made here before CI. No production codec, runtime source or main change is
part of these additions. The migration, new-project ground, exact migration
goldens, live branch proof and separate merge gates remain closed.


### December 12, 2026: run thirty-three cancellation red checkpoint

The standing twenty-four-case cancellation tripwire reproduced the intermittent
symptom in checkpoint 1545, commit 2f66c30441e6159ac815e85f586df28f81842df6.
That full run has 3,298 tests, 3,297 pass, one fail and zero cancelled, skipped or
todo. Repetition 20, pitch -0.6, layoutLost false, ending cancel fails at
mounted-browser.test.js:3698 with activeCount 2 rather than 0. No new run
thirty-three acceptance case fails in that checkpoint.

The immediately surrounding full checkpoints 1544 and 1546 each pass all 3,298
tests with no failures, cancelled, skipped or todo. Test and runtime source are
identical across these documentation checkpoints. No workflow rerun was used to
replace the red evidence. The earlier not-reproduced verdict no longer describes
the complete observation history: the symptom is now reproduced, with cause
still unproven. The failed sample has no native callback-order trace, so neither
a delivery-before-acknowledgement assumption nor a specific runtime fault is
established. No production source repair or test relaxation is claimed.

Remaining acceptance gates now explicitly include this native cancellation
ordering/retirement investigation and magnetic equal-distance target/anchor
ownership during simultaneous live modifier and target changes. All twenty-four
original repetitions, their exact assertions, frozen baselines and signed zero
remain intact. The 117 new cases pass at the full green checkpoints, but cannot
certify these remaining boundaries. Production migration, migration goldens,
new-project ground, live proof and merge remain closed. Final documentation-head
CI and the retained red evidence are reported together in the build report.

## Daily reports: 2026-12-12

Added daily-report/ for simple-terms project status reports, written only when the owner asks. Each day's file is named report-<date>.md, with <date> in YYYY-MM-DD form, one file per date and no version numbers anywhere. Reports explain what the project currently is and has and its current features for a non-coder, with no jargon, no test counts as the main story, and no em dashes or en dashes. The folder starts with README.md only; no dated report was created today.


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

## December 13, 2026: run thirty-eight recursive proof and closed gate

The per-surface source audit now separates old authored input, old persistence,
prepared canonical payload and actually admitted runtime. The whole-inventory
canonical save/reload map is not complete; the table names remaining work.

A new native recursive positional-birth golden records thirteen exact shared
Play frames and separate identical raw/save/resave strings. Fresh Chromium
process capture is required. The appended test checks frozen old leaf rejection,
lossless axis transport, dormant preset zero signs, actual native editor startup
and real mounted recursive Play/Stop. Trusted browser input supplies the Play
activation; the initial DOM click probe stalled at the audio-gated start.
Native diagnostics pass 57 of 57 in run 49080541668, including the retained
24 cancellation tripwires. Final branch full-suite results are in the report.

Two mistakes in the new test were corrected without weakening any existing
test: worldStart is not a per-birth hook, and DOM click is not native activation.
Ordinary after triggers run born descendant actions. The frozen old graph
remains valid old data but its dx/dy leaf is not native dx/dz. This is not
permission to bypass the missing whole-project migration boundary.

Next: finish every chart-labeled canonical persistence row, prove coherent
old-source editor replay including the standing startup diagnostic, and only
then judge automatic migration. The old standing diagnostic remains false.
No schema publication, production codec, new-project ground, migrated floor,
compatibility engine path, dependency or new stacking solver ships here.
Only test-only ci.yml was found, so no branch live proof is attempted. Main,
daily-report/ and the immutable standing workspace remain untouched. Merge
requires the separate owner decision after the entire contract is green.

### Run thirty-eight CI evidence clarification

The 24 standing repeated paused cancellation cases belong to the full suite
in mounted-browser.test.js, not the narrower native-diagnostics job. All 24
passed at 935aec4c1979589eda71ff53230fa931af8e1e6a in run 49081029328.
That run reports 3355 full-suite passes, zero failures, and separately 57
native-diagnostics passes, zero failures. The native job includes eight passive
cancellation repetitions and one forced callback-entry ownership control.
Neither green result closes the migration gap or the intermittent-question
boundary by itself. This clarifies the earlier sentence about which job holds
the standing cases; no assertion or synchronization was changed.

## December 13, 2026: run thirty-nine persistence map milestone

Measured, chart-labeled canonical save/reload controls now cover four additional
surface groups: nested transforms, painted tiles and existing planar colliders,
picking/depth ordering, and dynamic camera configuration/commands. Four frozen
Chromium maps total 205140 UTF-8 bytes. Native measurement passed 61 diagnostics
with zero failures in run 49087818989, job 150997301669. Complete golden text and
strict numeric replay are required, including both zero signs and fresh browser
processes. Final full-suite results are recorded in the build report.

This does not close production migration acceptance. All ten measured old-source
comparisons are false, and actual old editor startup still observes Wall at
{x:200,y:200,z:0} rather than {x:200,y:0,z:-200}. Fourteen production rows remain
open in tests/position-before-inventory.md. The remaining work includes persisted
placement, authored camera commands, force/servo, animation/variables, movement
and births, joints/compound support, recursive catalogs, motors/recipes, active
hinge, variable scheduling and whole-workspace startup under one real acceptance
contract. Native controls must never be substituted for those old-source proofs.

The next gate is still coherent old-source production replay with exact zero-Z
identity, before changing the production codec. Automatic migration, new-project
ground and deployment are not shipped by this leg. Existing projects receive no
floor. Main, daily-report/, standing workspace, frozen oracle and existing tests
stay unchanged. Merge and live proof remain separately approved future work.

## December 13, 2026: run forty partial persistence and admission checkpoint

Shipped four further chart-labeled frozen controls: placement/snapping,
physics/gravity/servo, authored animation/variable rules and authored move/birth
rules. Their exact goldens total 185232 UTF-8 bytes including final line feeds.
Every envelope and runtime leaf is compared without tolerance or signed-zero
normalization. The move/birth map retains literal process-owned queue identities
across four genuine fresh Chromium processes. Existing frozen data and arithmetic
remain intact. The inventory records byte counts, hashes and measurement jobs.

Eight of fourteen groups now have measured native persistence controls. The six
still lacking new capture maps are joints/compound support, recursive presets,
motors/recipes, active hinge, variable scheduling and workspace startup. The next
capture leg must build those maps, not infer them from native positive controls.

A frozen fourteen-row diagnostic now exercises actual old-source production
admission without a shim. The initial observation records 24 cases, 21 accepted,
zero canonical initial-pose matches and three explicit rejections. A further
observation adds the persisted authored animation and move/spawn graphs while
retaining the original test. This is initial-door evidence, not whole-inventory
dynamic runtime acceptance. All fourteen production migration rows remain open.

The actual mounted startup still reports the old Wall position, not its canonical
XZ position. project.js 306/308 normalizes without basis transport and 321 copies
old transforms directly. Old recursive presets reject at 281; old move data meets
the native grammar at 268/285; vertical old sliders fail src/joints.js 113-117.
No production semantic is changed here. Before editing the production codec,
finish the whole-inventory authored/runtime contract and prove zero-Z bit identity.
Only then may the existing migration gate be reconsidered. No existing project
may receive a floor. New-project ground remains unimplemented in this leg.

Native failure evidence remains part of the result: a run had 59/63 pass, three
pre-DevTools launch failures and one new force-harness signed-zero transport
failure. Exact text transport and serial CI execution yield successful native
repeats without weakening existing assertions or deadlines. Neither a repeat nor
this checkpoint establishes that native delivery synchronization can never fail.
No pre-run test is removed, disabled or edited. The workflow remains test-only,
main and daily-report/ stay untouched, and live proof waits for the separate
merge decision after coherent runtime, migration and adapted acceptance are green.

## December 13, 2026: run forty-one capture maps and retained gates

Six new chart-labeled map paths now distinguish source envelopes, persistence,
independent native controls and mounted startup. Joint/contact, motor/recipe,
active-hinge, variable-scheduling, recursive-preset and workspace goldens retain
complete observation bytes. Each new test uses exact fixture text and genuine
Chromium process recapture. Native controls are not old-project migration proof.
The existing eight persistence-control groups remain unchanged.

A stronger same-source prepared-envelope experiment initially failed two checks.
Full Actions 49098066651 native job 151029570236 traces show zero strict numeric
leaf differences, but thirteen hinge referenceAngle property-order differences
per failing case. The new test's assumption that two production constructors
insert keys in the same order was broken. The correction compares exact numeric
structure with Object.is, preserving both raw record orders in the observations.
The original failure is committed as position-prepared-replay-order-evidence.json.
No frozen oracle arithmetic, fixture data, production implementation, prior test,
assertion deadline or zero sign is changed to make this observation pass.

Whole-inventory old-source dynamic production equivalence is still unproven.
Do not wire the production basis transport, automatic migration, new defaults or
floor policy from these controls alone. The source door and slider/grammar stops
remain exactly where run forty diagnosed them. No existing project gets a floor.
No legacy flag, compatibility branch, genre logic, dependency or new volumetric
stacking solver is introduced. Existing planar support remains untouched. Only
test CI exists, so live proof waits for the separately approved merge. Main and
daily-report/ remain unchanged. Closing counts belong to the build report, not
an inferred success from a narrower native repeat.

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


### December 13, 2026: actual old-door dynamic diagnostic, not migration readiness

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


### December 13, 2026: run forty-three safe contract checkpoint

Shipped: an eighteen-check audit over all fourteen frozen authored source
groups, twenty-six observations, recursive captured births, source immutability,
unknown-schema rejection and the standing workspace hash. CI runs the audit
before the unchanged passive native diagnostics. Full immutable readback is
required after each commit. No original test is removed, disabled or relaxed.

The measured native nested control already publishes schema 17, just as its
old source does. Reapplying old transport to its canonical Wall moves
{x:200,y:0,z:-200} to {x:200,y:-200,z:-0}. This witnesses the repeated-transport
hazard of an admission-only patch with the existing serializer. It does not
establish a complete dynamic contract or make migration safe.

Next production knot: prove a coordinated chart-labeled persistence boundary
against frozen before-traces and canonical controls without double transport,
then replace the actual admission pose-copy and old grammar stops. Include the
vertical slider axis before native joint validation, recursive dx/dy presets,
conditioned reads, authored animation and owner-local births. Retain exact
zero-Z identity and both zero signs. Adapt historical observation harnesses
without rewriting their frozen evidence into successful acceptance fixtures.

No production row closes at this checkpoint. Camera, editing, native picking
and draw order, tile/support equivalence and mounted wall-clock execution stay
separate from fixed Play samples. Migration, schema publication, new-project
ground and live proof remain gated. Existing projects receive no floor. Main
is not merged, daily-report/ is untouched, and only test CI is present. The
paused cancellation failure at mounted-browser.test.js 991 remains unexplained
regardless of clean repeats. Closing counts and exact SHAs are in the report.

### December 13, 2026: run forty-four prospective paired boundary

The isolated candidate now pairs old authored admission with canonical schema
18 publication. Seventeen checks cover fourteen groups and twenty-six frozen
sources, including exact poses, signed zeros, idempotent canonical admission,
Wall reload and save/resave identity. Fresh Chromium replay adds 76 movement
and birth frames with literal queue identities and ten force/servo observations
against unchanged independent committed goldens. Actions 49149235878 candidate
step passes 19/19. This proves the candidate slice, not production cutover.

Before wiring, replace the temporary native-validator envelope adapter with
the coherent production boundary and adapt only observation assumptions that
are actually invalidated, retaining their raw before evidence. Close complete
dynamic scope for all fourteen inventory rows, including edited hierarchy,
camera execution, paint/support, picking/draw order, contact and angular frames,
conditioned scheduled callbacks and mounted startup. project.js 98, 268/281/285,
312/313 and 321 plus joints.js 113-117 are still unchanged production stops.

Shutdown process telemetry preserves the exact assertion and 5000ms deadline.
The first dedicated observation passes 36/36 with no forced process exit, but
the prior failure remains intermittent and unexplained. No test assumption is
repaired without a reproduced observation. Passive paused-touch diagnostics
still repeat three times unchanged; the older cancellation red remains open.

Migration and new-only removable ground remain gated. Existing projects never
receive a floor. No runtime legacy flag, genre knowledge, dependencies, new
volumetric stacking solver, main merge or daily-report/ change is introduced.
Closing CI counts, shutdown and cancellation observations belong to the report.
# The Gaming Kiln: Roadmap

**You can wake worlds.**

Designed and Made by Relic & Ember Studios

The Gaming Kiln is the full name, gKILN is the brandmark, and `gkiln` is the technical name. We are building a general-purpose game engine native to the browser. Unreal, Unity, and Godot are the class of tool we aspire to build, not a claim about what works today. The [founding canon](DESIGN.md) records the decisions behind this roadmap.

## Who it is for

Everyone. A non-coder should be able to make a real game in the visual editor without ever seeing code. A coder should be able to work just as easily in script. The rule is simple: everything the editor can do visually, code can do through the same API underneath. No feature lives only behind a panel.

## Founding principles

We settled these on December 7, 2026:

- **General-purpose from day one.** gKILN is its own project, not The RPG Foundation grown up. It is not built around the needs of any one studio game.
- **2D first, perfected.** 3D comes later as a selectable mode, not a rewrite. The scene model is dimension-agnostic from day one: transforms carry `z` even when 2D ignores it, and cameras and renderers sit behind one seam. Adding 3D means adding a renderer, not starting over.
- **In-house, with zero dependencies.** We build the render engine, sound engine, input system, scene graph, asset pipeline, and editor ourselves. We are not starting with someone else's engine or borrowing those systems.
- **Any game.** RTS, RPG, FPS, side-scroller, visual novel, or something without a name yet: the engine never knows what genre it is running. Its core provides genre-neutral primitives for scenes, rendering, input mapping, collision, audio, UI, scripting, and save and load. Makers assemble genres from those pieces. Templates and examples may ship on top of the engine, never inside it. An RTS maker and a visual-novel maker are equally first-class.

## What exists today

**First stone, December 7.** We laid down the repo scaffold, README, [DESIGN.md](DESIGN.md), `.gitignore`, and a zero-dependency `package.json` that uses ES modules and runs `node --test` through `npm test`. We built and tested the dimension-agnostic Transform kernel in [src/transform.js](src/transform.js), and set up CI on Node 24.x. The source has JSDoc and comments that explain why decisions were made. That matters to us because Relic reads the source to learn from it.

**Walking skeleton, December 7.** [src/loop.js](src/loop.js) runs updates and draws with a variable delta and start and stop controls. Fixed timestep versus variable delta is still open. [src/node.js](src/node.js) gives the first scene node a name, a Transform, children, and an ordered update. [src/renderer2d.js](src/renderer2d.js) draws to Canvas 2D by hand, without a camera for now. We added loop and node tests, [demo/index.html](demo/index.html), and a README note. The [live demo](https://thefoundationsofgaming.github.io/gkiln/demo/) is served by GitHub Pages from the root of `main`. It moves one shape. It is not a playable game or a usable editor. The skeleton modules are explicitly pre-canon: the founding scene model may reshape or replace them.

### What we decided for creators

On December 7 we made eight creator-side rulings. These are design decisions, not a list of features that already work.

1. **Editor first.** Make the tools work before making a welcome screen. First-run and welcome design can wait until release.
2. **The project is the whole workspace.** It lives in the browser and autosaves. A creator can export one `projectname.gkiln` file and import it later to restore everything as of that export. A schema version lets future gKILN read older exports. Export is all-or-nothing: a partial snapshot never passes for a complete project.
3. **Four panels, with ease of use as the test.** Start with a scene tree, viewport, inspector, and assets panel, plus play controls. Keep what helps and improve what gets in the way. Familiarity alone is not a reason to keep something.
4. **Drag and drop first.** Pull a placeable thing from the palette into the viewport and move it by hand with pointer-native, touch-friendly controls. The scene tree and right-click creation are power shortcuts. All paths edit the same world through the same API that code uses.
5. **Three doors into one house for logic.** Start with a library of modifiable functions, actions, and behaviors you can attach to assets and sprites. When-then rules are the native tongue for connecting them; node graphs are the deeper workshop. JavaScript sits underneath. All three doors share execution semantics, with nothing reserved for panels or code alone.
6. **Play without risking the project.** Play runs a disposable preview copy, never the real workspace. It happens in place by default, with the editor controls stepping aside, or in a new tab if the creator chooses.
7. **Import and creation both count.** Drag in common image and sound formats first. Built-in creation tools follow as an equal part of the engine. Imported assets are embedded in the workspace and travel inside the project export, rather than depending on links that can break.
8. **Publish through the studio site.** Every creator can publish finished games through our site. Certain paid tiers will unlock downloading and self-hosting the game as a single self-contained HTML file with the engine, world, and assets together. Pricing and tier contents are deferred.

## The road ahead

These phases are in working order, not on a calendar. The scene model is the next design conversation, and what we learn there can change how the following work takes shape.

1. **Scene model ruling.** Decide what a node is, how behavior attaches, and how the world updates. Nothing in the walking skeleton gets to settle those questions by default.
2. **Editor shell v0.** Get the four panels on screen. Drag something from the palette into the viewport, select it, and move it by hand while the scene tree keeps up. This is the first point where gKILN should feel like a tool.
3. **Projects.** Give the browser workspace autosave and build complete `.gkiln` export and import. A round trip should restore the workshop as it was at export.
4. **Play loop.** Press Play to enter a disposable preview world and Stop to leave it. The real workshop should be exactly as it was before Play.
5. **Logic v0.** Ship the first when-then rules and built-in behaviors. Make them work through the same execution model before expanding the library.
6. **Assets v0.** Import images and sounds, give them a home in the asset panel, and add an asset viewer. Start by viewing images; model files follow when 3D arrives.
7. **Sound engine and sound editor.** Build the in-house audio engine first, then build the editor that lets creators edit what that engine plays.
8. **Creation tools.** Add a sprite painter and other built-in making tools. Making something in the workshop should be as natural as bringing a file into it.
9. **Sharing and the hosted service.** Let creators publish through the studio site. Build the single-file game download and self-hosting path for eligible paid tiers. This is separate from exporting an editable project.
10. **Selectable 3D mode.** Add 3D after 2D is perfected. Use the shared scene model and the camera and renderer seam instead of rewriting the engine.

## Open questions

- **License:** unruled.
- **Scripting surface:** JavaScript sits underneath and visual and script access must stay at parity, but the exact creator-facing surface is open.
- **Editor form:** largely ruled on December 7. The four panels and interaction priorities are set; the details still have to earn their place in use.
- **Export story:** ruled on December 7. Complete versioned workspace export and import, and a separate self-contained HTML download for eligible published games, are design decisions, not shipped features.
- **The RPG Foundation:** the long-term relationship is open. gKILN's independence is not.
- **Business:** deferred, including pricing and what each tier contains.
- **Loop timing:** fixed timestep versus variable delta is still open. The skeleton uses variable delta for now.

## A note from the workshop

The Gaming Kiln is only days old as we write this. We founded it on December 7, 2026, and that same evening the walking skeleton moved its first shape. One shape is not much of a world, but it was good to see it move. The road is long, and the kiln is warm.

## Destination Platforms

**December 7, 2026.** We want games made with gKILN to be played everywhere people play. Browser games come first. This phase is browser only, by decision. In the long run that means games on the mobile web and in native mobile apps, and phone apps that can open and view `.gkiln` project files.

Two rules keep those doors open:

- **The world is portable data.** A `.gkiln` file is plain JSON today and stays readable everywhere.
- **The core stays headless.** The engine's core modules stay free of the DOM so they can follow gKILN to other platforms.

Mobile support is not scheduled in any of the ten phases above. It is a long-run direction, not a near-term promise.


## One-way platform milestone

December 10, 2026. One-way body and rectangular part flags now expose the
composed local top as a supporting face while sides and underside stay open.
The inspector and shared code APIs author the same optional data. Detection,
mutual layer filtering, sensors and ordinary solid response retain their own
roles. The dated founding canon and README describe the precise contact and
sweep contract, compatibility, controls and executable regression coverage.
Per-part mass, per-part layers, rotational sweep, joints and a rules-language
drop-through request remain future work. No dependency or schema change is
introduced.


## Distance joints milestone

December 10, 2026. The first joints shelf adds project-level RIGID and SPRING
distance links, composed node-local attachments and fixed world anchors. The
Distance joints panel and shared code API edit the same validated optional data,
with target capture, spring settings, a selected attachment gizmo, bounded
admission and endpoint retirement. The dated canon and README document force
integration, fixed-count partial rigid projection, collision priority, numerical
damping and variable-step spring stability limits. The absent-list path and
schema remain unchanged, with no new dependency. Hinges, sliders, motors,
angular dynamics, per-part mass, per-part layers, rotational sweep, a
rules-language drop-through command and spawn-recipe cross-instance joints
remain open ground.


## Drop-through command milestone

December 10, 2026. The rules-language door for deliberate one-way passage now
shares the existing key trigger, exact-name and tag selectors, visual action
picker and code command. A single runtime-only thirty-collision-pass window
refreshes without stacking and ends early at full admitted geometric clearance.
Normal solids and detection are unchanged. Optional position FIFO dispatch uses
the existing queue caps, labels and destroy retirement. The dated canon and
README explain expiry and support-plane limits. Deterministic headless tests
exercise physics, rules, codec, queues and the mounted editor in ordinary CI.
No schema change or dependency is introduced. Hinges, sliders, motors, angular
dynamics, per-part mass, per-part layers, rotational sweep and spawn-recipe
cross-instance joints remain future work.


## Slider joint milestone

December 10, 2026. The second joints shelf adds SLIDER records with RIGID and
SPRING modes beside the existing distance records. A-local composed axes,
optional signed world-distance stops and perpendicular response use the shared
solver, mass, cap and retirement machinery. The common Joints panel exposes
axis and limits, spring parameters, code parity and the composed rail gizmo.
Dated canon and README append the precise partial projection, spring stability,
clamps-not-motors and collision-final-authority rulings. Deterministic CI tests
exercise motion, contacts, rotation, limits, validation, codec and editor parity.
No dependency or schema change is needed. Hinges, motors, angular dynamics,
per-part mass, per-part layers, rotational sweep, limit bounce and spawn-recipe
cross-instance joints remain future work.


## Per-part collision layers milestone

December 10, 2026. Compound rectangles can carry optional layer overrides.
Omission inherits body membership; explicit names replace membership for that
part in every narrow-phase admission path. Body permission lists remain mutual.
The shared part setter, codec, inspector selector and visible unknown-name
warnings expose the same power to code and visual authors. Rename propagates
to captured templates; removal retains explicit part references failed closed
while preserving historical body-reference retargeting to Default.
Deterministic ordinary CI covers contacts, events, impact gates, sensors,
one-way passage, codec, replay and mounted inspector parity. No schema change
or dependency is needed. Hinges, motors, angular dynamics, per-part mass,
rotational sweep, limit bounce and spawn-recipe joints remain open ground.


## Per-part mass milestone

December 10, 2026. Optional positive finite collision-part mass now weights
the chosen contact correction while absent values retain whole-node behavior.
The inspector has a blank-inherit field beside the shared code API. Codec,
snapshots and spawn templates preserve the optional data without a schema bump
or dependency. Gravity, node-owned bounce and friction, and whole-node joints
are unchanged. No center of mass, torque or tipping is implied. Hinges, motors,
angular dynamics, rotational sweep, limit bounce, spawn-recipe joints and
per-part mass flowing into joints remain open ground.


## Angular dynamics first slice milestone

December 10, 2026. Optional body angularResponse and finite spin now share the
physics copier, code state API, inspector, codec, snapshots and spawn records.
Opt-in spin integrates radians per second after linear movement and before
glides. Origin-based composed inertia sums base and per-part mass contributions.
Chosen contact correction, normal stopping/bounce and tangent friction impulses
produce bounded spin kicks. Gravity and joints remain torque-free. No schema
change or dependency is introduced; absent fields retain the legacy path.

The dated canon and README record support-patch contact points, mass bases,
affine inertia, the per-contact twenty-radians-per-second clamp, warning on
unusable inertia, rotation glide authority and the non-momentum-conserving
linear response boundary. Deterministic ordinary CI exercises sign, centered
controls, inertia, integration, serialization, spawn and lifecycle contracts;
the production inspector parity test uses real event handlers.

Hinges and motors remain open ground. Also open: limit bounce, rotational
sweep, spawn-recipe joints, per-part mass flowing into joints, center of mass,
joint torque and residual-time multi-impact integration.


## Hinge joints milestone

December 10, 2026. HINGE adds a RIGID point-to-point pin to the common joint
list, cap, validation, identity binding, retirement and codec. Composed local
anchors use the existing eight partial projections and whole-node mass sharing.
Hinge corrections now carry origin-based torque through the shared collision
angular impulse machinery. Distance and slider constraints stay torque-free.
Optional angle clamps are measured from the authored initial pose; equal bounds
lock, outward relative spin is removed by inverse-inertia sharing, and inward
motion remains free. The panel exposes anchors and degree limits beside the
same code API, with an allowed-swing wedge. The dated canon documents the
origin-near-anchor door pattern and possible offset-origin wobble honestly.
Absent hinges preserve the old path without a schema bump or new dependency.

Motors, SPRING hinge, limit bounce, rotational sweep, spawn-recipe joints,
per-part mass in joint translation, center of mass, joint torque beyond hinges
and residual-time multi-impact integration remain open ground.


## Hinge speed motor milestone

December 10, 2026. Optional motorEnabled, motorSpeed and motorStrength fields
extend HINGE without a new kind. The signed speed servo applies an acceleration
cap on relative spin, defaulting to 360 degrees per second squared, shared by
inverse origin inertia. Authoring accepts degrees; storage uses radians.
Stops outrank outward drive, inward reversal works, collision stays last, and
the off or absent path preserves existing free and limited hinge behavior.
The actual panel exposes on/off, speed, optional strength and a drive arrow;
its code example and editor state share the production validation API.
Deterministic ordinary CI exercises acceleration, signed steady targets, inertia,
static partners, jitter-free stops, admission, project roundtrip, replay and
mounted panel parity alongside the existing movement and collision protections.

Motors change spin only. They do not translate or roll a wheel through surface
friction. Gravity remains torque-free; offset-origin hinge wobble remains.
Position servos, slider motors, a separate MOTOR kind, rules-language motor
speed actions, SPRING hinge, limit bounce, rotational sweep, spawn-recipe joints,
per-part joint mass, center of mass and rolling from spin remain open ground.
Node templates carry angular state but do not create project joint endpoints.
No new dependency or schema change is required.


## Rules drive hinge motors milestone

December 10, 2026. The Rules panel and shared code API now author setJointMotorSpeed. Required finite speed is entered in degrees per second and stored in radians per second. Optional on preserves enabled state when absent, or explicitly enables or disables. A plain hinge gets an enabled motor, authored speed and default strength on first use; explicit off still wins. Enabled zero speed brakes relative spin to zero and holds rather than selecting an angle.

The rule's acting node addresses every live hinge attached at either endpoint, with no joint-name or node-selector targeting. Missing hinges warn once per firing and do nothing. This warning is explicit for the new motor rule; older impossible movement targets remain silent. Writes affect the next movement pass. Existing key consumption, condition rechecks, ordered rules, origin-inertia sharing, retirement, limits and collision authority remain unchanged. Real simulation, codec, replay and mounted panel handlers execute in ordinary CI. No dependency or schema change is introduced.

Open ground: joint name selectors, position servos, slider motors, a separate MOTOR kind, SPRING hinge, limit bounce, rotational sweep, spawn-recipe joints, per-part mass in joints, center of mass, rolling from spin and residual-time multi-impact integration.


## Contact traction milestone

December 10, 2026. Optional physics.traction couples angular contact-point slip
into node-owned Drift and spin. The inspector toggle beside Angular response and
the code API share copyBehavior validation. Missing flags retain legacy data.
The existing resolved contact chooses the origin arms; whole-node inverse mass
and origin inertia share a no-overshoot impulse. The larger endpoint friction
rate gives its exponential slip budget. Angular-off or nonphysics partners are
kinematic reaction sinks but contribute measured translation to relative slip.
For a centered circle on a stationary horizontal floor, vx = omega*R. General
no-slip means equal tangential v + omega cross r at the chosen origin arms.

Collision remains final after joints and before rules. Gravity is torque-free.
Sensors and bypassed one-way passes never roll. Existing impact torque retains
its twenty-radians-per-second clamp; rolling has a separate coupled friction
budget, not a second impact kick. Headless CI executes signed motor travel,
shove-to-spin, friction caps, part inertia, layer gates, bypasses, joint authority,
limits, moving platforms, serialization, replay and mounted inspector parity.
No new dependency or schema change is required.

Boundaries: no center of mass, far-origin wobble, no rest or sleep, no rolling
resistance, no rotational sweep, and slope behavior limited by contact normals.
Open ground: position servo, slider motors, separate MOTOR kind, joint name
selectors, limit bounce, rotational sweep, spawn-recipe joints, per-part mass in
joints, center of mass, rest and sleep, SPRING hinge and residual-time multi-impact
integration. Pure no-slip rolling does not decay merely because friction exists.


## Spawn joint recipe milestone

December 10, 2026. Captured subtrees now carry their internal joints as optional
jointRecipes. Both node endpoints must be inside the captured subtree; external
links and fixed world anchors are excluded. Each birth maps captured keys to its
new nodes and installs fresh records through the shared validated joint path.
The shared joint cap includes pending reservations. Overflow skips the whole
birth without consuming IDs or advancing cooldown, just like subtree admission.
A missing mapping logs an error and admits nothing half-wired. Same-body and
immovable no-ops, identity guards, destroy retirement and collision authority
remain intact. Absent recipes preserve old template bytes and behavior.

The existing Spawn rule section shows the captured joint count. The shared
makeSpawnAction API and captureJointRecipes with snapshotNode plus spawnAction
provide the same power to code. Snapshots and project save/load retain recipes
without a schema change or dependency. Deterministic ordinary CI exercises
all joint kinds, hierarchy remapping, cap reservations, validation, retirement,
legacy absence, codec roundtrips, replay and code/editor parity.

Open ground: position servo, slider motors, a separate MOTOR kind, joint name
selectors, limit bounce, rotational sweep, per-part mass in joints, center of
mass, rest and sleep, and one-endpoint capture if ever wanted. SPRING hinges
and residual-time multi-impact integration remain separate future work.


## Position servo delivered

December 10, 2026. The node's optional physics.positionServo now drives its
origin to a world target and holds there. Speed and strength are the complete
control contract: default 120 world units per second and 360 world units per
second squared, both positive finite. Missing or disabled stays inert. Targets
are finite world coordinates; a moving parent carries the child first, and the
child fights back within the same caps. There is no local-space mode here.

The drive is torque-free, follows gravity before linear integration, and yields
to position glides, joint projection and final collision response. It holds at
zero offset against affordable gravity. Pushes beyond strength cause temporary
yield and a bounded return after release, not an infinite constraint. Disabling
releases retained velocity immediately. Singular parent transforms warn once
and remain no-ops. The Physics controls, display-only selected target crosshair,
code data, snapshots and spawn recipes share the same validation and storage.

No servo rules action ships in this leg. Remaining ground: setServoTarget rules
action, slider motors, separate MOTOR kind, joint name selectors, limit bounce,
rotational sweep, per-part mass in joints, center of mass, rest and sleep,
rolling resistance and local-space servo targets. The existing headless CI suite
executes the bounded profile, hold, push, gravity, torque, parent, glide,
collision, capture, validation, parity and deterministic replay contracts.


## Slider speed motor milestone

December 10, 2026. SLIDER now accepts optional motorEnabled, motorSpeed and
motorStrength on its own joint record. Signed B-minus-A speed uses world units
per second in panel, code and storage, without angular conversion. Strength is
a positive finite acceleration cap, default 360 world units per second squared.
Existing inverse whole-node mass sharing gives an immovable partner zero share.
Stops outrank outward drive, and the motor is translation-only and torque-free.
Absent or off is the prior numerical path; zero speed brakes relative velocity.

The existing setJointMotorSpeed action gains an optional jointKind, default
HINGE for legacy units and explicit SLIDER for linear units. All live matching
attached joints receive in-place writes from the firing actor, with three-state
on, first-use defaults, preserved stops and bindings, next-movement effect and
one warning per unmatched firing. The joint panel adds house-style controls
and a display-only signed rail arrow. The Rules panel and code use the same
validated kind-aware helper. Captured and spawned internal recipes carry the
motor fields and fresh endpoint identities as ordinary detached data.

Gravity, Drift and position servos compete through their normal caps with no
motor-specific exception. Joint projection enforces the rail afterward, glides
still own their channels and collision remains final. Contact traction can
respond to driven translation without turning the slider into a torque joint.
Headless CI covers fixed and varying steps, signed acceleration, stops, exact
hold, braking, inverse mass, immovable partners, disabled parity, interactions,
rule lifetimes, recipe remapping, mounted panel parity and deterministic replay.

Remaining ground: a separate MOTOR kind, joint name selectors, limit bounce,
rotational sweep, per-part mass in joints, center of mass, rest and sleep,
rolling resistance, setServoTarget rules action and local-space servo targets.
No dependency or project migration is introduced.


## Servo target action milestone

December 10, 2026. setServoTargetAction({x,y},{on}) makes the position servo
rule-addressable. Rules and code share finite world X and Y plus a three-state
on selector. Existing speed, strength, fields and property order survive in-place
writes. Absent on preserves existing enabled state; first use on Physics creates
enabled true, speed 120 and strength 360 unless explicitly off. Off without a
servo is a harmless no-op. Off retains Drift and releases immediately. No Physics
body warns once per firing by the motor precedent; immovable servo warnings
remain solely the field own once-per-live-body responsibility, never doubled.

The exact rule actor owns the servo. No other node selector is implied. Ordered
rules run after movement, so target writes steer next pass. Capture and spawn
carry detached plain-data action leaves. Fixed and varying-step headless tests
cover caps, arrival, first-use defaults, release, order preservation, node scope,
immovable warnings, validation, recipes, replay and legacy inertness. A mounted
Rules test compares actual panel-built and code-built leaves and their firing.

Remaining ground: servo speed and strength actions if wanted, a separate MOTOR
kind, joint name selectors, limit bounce, rotational sweep, per-part mass in
joints, center of mass, rest and sleep, rolling resistance and local-space servo
targets. No dependency or project migration is introduced.


## Joint name selector milestone

December 10, 2026. Rules can drive one named joint on a multi-joint body instead
of every attached motor of the selected kind. The existing joint name field
and unique nonblank-name validator are reused. Names may now be absent or empty;
nonblank names stay exact, case-sensitive and scene-unique. Unnamed joints stay
individually editable by session-only list selection. The Rules motor name
selector lists project names through the same jointMotorSpeedAction code API.

The optional jointName narrows live actor attachment and still requires the
chosen HINGE or SLIDER kind, protecting angular and linear units. No selector
retains the bit-identical legacy all-matching-kind writes. Missing, detached,
retired and wrong-kind names warn once per firing. Cap, destroy retirement,
identity guards, next-movement timing and in-place motor fields are unchanged.
setServoTargetAction remains a node-owned servo command, not a joint action.

Capture carries plain names and selectors. Spawn keeps the existing
newborn-root-id:recipe-index:original-name namespace, appending colons on
collision with live or pending names. Unnamed records stay unnamed. Captured
internal rule and sequence selectors follow the same remap; nested births own
their later maps, while project presets remain shared. Headless CI exercises
naming, duplicate rejection, named-only writes, absent-selector equivalence,
liveness, kind mismatch, warnings, recipes, collision remapping, mounted panels,
fixed and varying steps, replay and old-project inertness.

Remaining ground: a separate MOTOR kind, limit bounce, rotational sweep,
per-part mass in joints, center of mass, rest and sleep, rolling resistance,
servo speed and strength actions and local-space servo targets. No dependency
or project migration is introduced.


## Computed center of mass milestone

December 10, 2026. Optional physics.centerOfMass selects the computed mass
pivot when angularResponse is also true. The opt-in follows existing physics
features and preserves the numerical origin path and absent data for old
projects. The distribution follows existing inertia: body mass at the visible
base center plus each part's explicit mass or body-mass fallback at local X,Y.
There is no area weighting. Zero distribution mass falls back to the origin.

Spin now preserves that composed center while the transform origin orbits it.
Inertia shifts each contribution by parallel axis, and impact, traction and
hinge arms are measured from the active pivot. Uniform gravity remains
torque-free as a consequence. The position servo keeps its world-origin target
and torque-free Drift steering. Parent carry, behavior/glide order and final
collision authority remain unchanged. Existing contact spin clamp is unchanged.

COM hinges couple linear and angular anchor mobility, improving off-origin
mass balance instead of relying on an origin near the pin. The regression door
swings toward its true mass under gravity and settles after motor braking.
Legacy doors can also settle under braking; this is not a claim of universal
old pin jitter. Finite projection, contact conflicts, affine approximation and
large steps remain boundaries. Free undamped bodies are not promised sleep.

The actual inspector and code share the optional boolean and part masses.
Both mass authoring and physics panels show local computed coordinates; the
selected-body cyan crosshair is display-only. Computed COM and inertia never
serialize, so capture and spawn require no new recipe field. Ordinary headless
CI executes analytic mass/inertia, conservation, contacts, hinges, limits,
motors, gravity, servo, parent carry, recipes, replay, fixed/varying steps,
legacy inertness and mounted control/marker parity. No dependency or project
migration is introduced.

Remaining ground: a separate MOTOR kind, limit bounce, rotational sweep,
per-part mass in joint translation, rest and sleep, rolling resistance,
servo speed and strength actions, and local-space servo targets.


## Parent-frame servo target milestone

December 10, 2026. Position servos can now hold parent-local marks on moving
assemblies. Optional targetSpace accepts world or local only. Missing means
world with legacy arithmetic and field absence preserved. Local uses the full
composed parent affine transform through composeWorldTransform, the COM path,
recomputed every movement pass. Parentless local equals world without warning.

Existing corrective speed and strength caps, torque-free node-origin steering,
yield-brake-return, disable release, singular-parent warning, glide priority and
final collision authority are unchanged. Parent carry is not capped: a caught
local mark rides freely, while correction that cannot beat motion stays bounded
best-effort, without a fast-parent special case. Rules preserve the stored space
unless explicitly set; panel and code use the same API. The display-only editor
crosshair recomposes local marks every draw. Captured and spawned data remain
detached; space is not an ID and needs no remapping, including different birth
parents and nested newborn frames.

Headless fixed and varying-step tests cover analytic translation, rotation,
scale, reflection, ancestry, parentless fallback, moving and rotating parents,
caps, world parity, glides, collision, release, validation, rules, capture/spawn,
replay and continuation. Mounted panel handlers and marker drawing share code
contracts. No dependency or project migration is introduced.

Remaining ground: a separate MOTOR kind, limit bounce, rotational sweep, per-part
mass in joint translation, rest and sleep, rolling resistance, servo speed and
strength actions, and COM-relative servo targeting.


## Rolling resistance milestone

December 10, 2026. Optional physics.rollingResistance gives creators a gentle
coast-down without changing old projects. Absent or false is the old path;
a positive finite coefficient is deceleration in world units per second squared.
The Physics toggle starts at 12, stopping a 60 units/second pure roll in five
seconds. Code supplies that same plain number through attachBehavior. Validation
rejects zero, negatives, nonfinite and nonnumeric values. No rules action ships.

Only active nonzero-friction traction contacts brake. Existing traction removes
its full slip budget first, then resistance removes only previously matched
linear/spin rolling motion. Pure sliding gets no extra brake in that contact.
Inverse whole-node mass and active-pivot inertia share linear impulses and
rolling couples. The dated canon and README give the exact slip-preserving,
energy-dissipating formula and bounded zero-speed clamp. Coefficient magnitude
controls stopping time, never a reversal or a new rest latch. Gravity stays
torque-free and may roll a stopped uphill body downhill; resistance cannot.

COM arms, parent carry, servo steering, motors, limits/stops, impact clamp and
final collision authority retain their contracts. A driven wheel can overcome
the brake; a free rolling wheel coasts down. Sensors and bypassed one-way faces
remain exempt, while admitted top faces retain ordinary traction. Capture and
spawn carry detached optional physics data, without computed or recipe fields.
Headless CI executes analytic deceleration, coast distance/time, fixed/varying
steps, energy/slip bounds, mass sharing, COM, motor, gravity, bypass, validation,
legacy parity, capture/spawn and replay contracts. No dependency or migration.

Remaining ground: a separate MOTOR kind, limit bounce, rotational sweep, per-part
mass in joint translation, rest and sleep, servo speed and strength actions,
and COM-relative servo targeting. Earlier entries remain historical.


### Rolling numerical rest acceptance

December 10, 2026. A real tapped push revealed residual exponential slip after
matched rolling had almost vanished. The numerical settling clarification now
finishes both relative modes only below 1e-8 world units per second, when the
rolling deceleration budget covers them and a prior rolling match exists.
Pure sliding keeps the old response. An isolated owned roll on a stationary
surface reaches actual zero Drift and spin without a position snap or sleep
flag. Fixed and varying-step exact-rest and continued-hold contracts execute
in ordinary CI. The dated canon contains the precise impulse and tolerance.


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


## Rest and sleep milestone

December 10, 2026. Optional physics.sleep adds a deterministic per-body rest
window after final collision. Defaults are 0.01 world units/s, 0.001 rad/s and
0.5 simulation seconds. Supplied dt accumulates for fixed and varying steps.
Absent or false retains the old numerical path. Runtime sleep lives in weak
maps, never authored data, projects or recipes; loaded and spawned bodies earn
rest anew. Pause retains it. Capture needs no new recipe fields.

Sleeping skips its own movement work but remains an obstacle and a complete
rule actor. Gravity supported by collision can settle. Active servo, glides,
pushing behaviors, motors and awake dynamic joint partners prevent rest.
Contacts, support changes, joint forces, motion commands, parenting and servo
retarget wake without resetting the supplied motion or snapping position.
Parent carry and awake child traversal retain the existing tree contract.
The dated canon specifies exact wake-on-write and conservative servo behavior.

Physics panel and code share validation for enablement, thresholds and window.
The cyan play readout lists sleeping names and is display-only. Detached
readSleepState(node), readSleepWork(world) and gkilnRest.inspect() expose runtime
proof without authoring sleep. Ordinary headless CI exercises schedules, actual
integration-work reduction, contact and joint wakes, live rules, exact holds,
servo release, parenting, codec/spawn, rejection and real panel handlers.
Collision geometry/pair tests and rule traversal are not claimed free. The
retained time-zero ground sweep limitation remains separate from sleep.

Open ground: separate MOTOR kind, limit bounce, rotational sweep, per-part mass
in joint translation, servo speed and strength actions, COM-relative servo
targeting, island-wide sleep grouping, sleep-aware broad phase and the retained
incline impact boundary. No dependencies are added. Earlier entries remain
historical rather than being rewritten to describe this milestone.


## Servo chase tuning from rules

December 10, 2026. Set servo speed and Set servo strength now expose the other
two position-servo dials to logic. Separate plain leaves share positive finite
validation, actor scope, sequences, presets, codec and code builders with the
Rules panel. Each offers Leave unchanged; omitted values are no-ops. Existing
off servos accept tuning without enabling. No target is invented when missing.

Writes preserve the current chase and Drift, apply next movement pass, remain
visible to later rules in the same pass and do not wake by themselves. Active
servos still prevent sleep; retarget still wakes. Persistence matches
setServoTargetAction exactly: detached Play changes are discarded at Stop,
while an explicit live-scene snapshot retains changed values. No authored
physics fields, recipe fields, schema change or dependency is introduced.
Deterministic fixed and varying-step CI covers closure rates, opposing loads,
validation, order, sleep, persistence, replay, resumption and mounted panel parity.

Open ground: a separate MOTOR kind, limit bounce, rotational sweep, per-part
mass in joint translation, COM-relative servo targeting and island-wide sleep
grouping. Earlier milestones remain historical.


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


## Limit rebound delivered

December 11, 2026. Hinge angular limits and slider axial stops gain optional
limitBounce, a finite fraction from 0 to 1. Missing and zero keep exact legacy
dead stops. Positive values clamp position as before and return the approaching
relative speed away from the stop in the same movement pass. Inward motion is
free. Equal bounds lock. Approach at or below 1e-8 stops dead, measured in
radians/s for hinges and world units/s for sliders.

The stop mode obeys vAfter=-e*vBefore and EAfter=e*e*EBefore<=EBefore. Without
added work, |v_n|=e^n*|v_0|; settling by decay requires e<1. Bounce 1 preserves
speed. Motors retain their pre-integration hard-stop gate: drive, impact,
rebound and renewed drive can finish holding when that gate cancels the return.
Continuous motor work is not claimed to settle by restitution alone. No extra
anti-chatter rule or motor change is hidden in this feature.

Joints panel and code share the validated field and blank-to-absence behavior.
Captured recipes, spawned endpoints and project save/load retain it as plain
data without remapping the fraction. There is no schema change or dependency.
Distance joints, one-way platforms, COM pivots, anchor impact arms and collision
impact clamps are untouched. Existing sleep thresholds and conservative joint
wake propagation are unchanged: rebound is motion; settled world-anchored
bodies can sleep, while motors and awake dynamic partners remain active.

Deterministic headless acceptance covers fixed and varying steps, signed
fractional reflection, elastic equality, geometric decay to numerical rest,
threshold and locked limits, legacy parity, motor gating, sleep and wake,
COM pivot response, atomic rejection, mounted panel parity, recipes, codec,
replay and saved resumption. Tests run through ordinary CI discovery.

Open ground: a separate MOTOR kind, rotational sweep, per-part mass in joint
translation and island-wide sleep grouping. Earlier milestones remain historical.


## Rotational sweep milestone

December 11, 2026. Per-body boolean physics.rotationalSweep now admits sampled
intermediate orientation poses, preserving absent/false behavior. Shared code,
project validation, captured recipes and the Physics panel use the same field.
No schema migration, rule action or dependency is added.

The movement snapshot retains unwrapped ancestor/local angles in weak runtime
state. Sampling composes through the same parent path and anchors each pose at
the final active origin or COM. Count uses angular travel and collider extent,
a two-degree maximum interval before extent refinement, and a hard 64-interval
cap. Sixteen bisections refine the first hitting sampled interval. The earliest
admitted catch clamps orientation under collision's final authority and uses
contact-pose arms, inertia, existing contact wakes and impact response with the
20 rad/s spin-change clamp. Joints and one-way policy retain their own logic.

Sensors observe the realized sampled arc without response, including crossings
with endpoint-clear geometry and excluding sensors beyond an angular blocker.
Sleeping bodies have no own movement to sweep. Authored spin, rotation glides
and motor-driven spin use the same arc. PositionServo stays torque-free and
can coexist with spin; it is not an angular servo. Code and panel parity and
plain-data recipe round-trip hold. Runtime snapshots are never serialized.

Translation is NOT swept by this addition. Existing linear continuous sweeps
already present in the engine remain unchanged; combined linear/angular sweep
and cap-limited misses remain open. Earlier endpoint-only descriptions are
historical, not a replacement for that existing source behavior.

Open ground: separate MOTOR kind, per-part mass in joint translation,
island-wide sleep grouping and linear sweep generalization for combined motion.


## Editor shell phase: professional workspace milestone

December 11, 2026. Phase 2 now has the professional shell rebuild rather than
the earlier fixed four-panel skeleton. A menu bar and real-action toolbar
surround a quiet graphite viewport workspace, scene hierarchy at left,
collapsible inspector at right, bottom Assets/Rules/Console workshop and a
selection/coordinates/play-state status bar. Kiln-fire amber marks active work;
colors, spacing and typography are centralized theme tokens.

Scene rows share selection with the viewport, expand and collapse, rename
inline and drag onto a parent or the scene root through the existing
world-preserving reparent API. Editor-only eyes do not change project data or
Play. Dock edges resize with pointer or keyboard, and View can hide/restore
docks. This is resizable docking, not free-floating drag-and-redock.

All preceding image, drawing, sound, behavior, physics, joint, rules, variable,
sequence, queue, camera, project, history, gesture and shortcut capabilities
have explicit homes in the README capability map. Existing panel builders
still mount the real controls. Ordinary CI adds mounted shell contracts for
menu dispatch, tab switching, tree/viewport selection, reparent parity,
inspector controls, dock resizing, theme-token wiring, console lifecycle and
unchanged workspace roundtrips. The prior tests retain their contracts.

The engine and project codec remain untouched, with no new dependency or
engine hook. Free-floating docks and the agreed next authoring powers remain
later work. Existing undo/redo, group editing and sequence presets are retained
without expanding them. Node graphs remain a future editor surface, not a
stub offered as a working feature. Earlier roadmap milestones are append-only
history rather than descriptions of the new shell.


## Island-wide sleep grouping milestone

December 11, 2026. The physics rest and sleep work now groups dynamic bodies
through live joints and sustained final solid contacts. One island sleeps only
when every member enables sleep and earns its own unchanged quiet window. A
non-enabled, restless or motor-driven member blocks the group. Any existing
member wake reaches the full connected island without clearing motion. Static
ground remains outside islands, and sleeping children still ride parents.

Personal windows survive membership churn. Final solid support must persist
across consecutive collision passes; swept departures and sensor-only overlap
do not become support edges. Splits and later joins can settle again, without
saved island state or new editor fields. Collision events, obstacle duty, rules
and child traversal remain live. Serialization and project data are unchanged.

CI adds production-path rest, wake, motor, non-enabled, topology, transitive,
sensor, bounce, rule, replay and persistence coverage without weakening the
existing sleep assertions. Group traversal is seeded from awake dynamic members
or explicit wakes and their reachable neighbors, reusing the movement index.
Contact bookkeeping still follows the collision snapshot, including sleeping
supports; broad-phase and total-frame sleeping remain separate open ground.
The retained incline impact limitation and other historical open items are not
silently claimed solved. Zero dependencies are added. Earlier milestones stay
historical.

## Play loop camera milestone

December 11, 2026. The camera leg extends the play loop phase with one authored
project camera, per-axis follow catch-up and offsets, center bounds, zoom and
deterministic seeded shake. Camera commands have matching rules and code doors,
including timed eased zoom and move-to. View > Camera edits the shared config
inside the existing inspector. No genre-specific behavior or new dock ships.

Movement, collision, rules and camera now share the actual player fixed step;
rendering observes the result. In-place, detached and fullscreen play share the
camera module. Authored config roundtrips through the new project envelope;
transient position, tweens, player zoom and shake remain disposable. Stop keeps
the original workshop and its authored view. The dated camera canon states
center-clamp, easing, initialization, migration and legacy-helper boundaries.

The ordered 2D completion arc continues with text and UI, animation, tilemaps,
player save data, gamepad and touch, then sharing. This milestone implements
only camera. Multiple cameras, camera nodes and replay recording remain open.
Zero dependencies and the completed shell layout/theme are preserved.


## Creator-facing text and UI milestone

December 11, 2026. The creator-facing authoring and play phases now include words in the world and an independent screen UI layer. World text uses normal nodes and parenting; screen labels, panels and buttons use a UI bottom dock and the existing inspector. Nine viewport anchors, offsets, size, colors, browser font stacks, alignment, manual wrapping and authored visibility are shared data and code operations. Text and UI are render-only, outside physics. Native button events join the fixed-step rules input path, with literal/string text writes, color and disposable visibility actions.

This milestone ships primitives, not dialog, inventory or tutorial systems. Browser font metrics remain render-side; no dependency or font asset is added. Play modes share rendering/input, while Stop retains the authored workshop. The new project envelope migrates existing projects with an empty UI layer. The settled shell layout and theme remain intact.

The ordered 2D completion arc continues with animation, tilemaps, player save data, gamepad and touch, then sharing. UI images, sliders, text entry and scrolling remain future ground. Earlier milestones and their historical boundaries remain untouched.


## Creator milestone: authored animation primitives

December 11, 2026. Following project camera and text/UI, the next 2D leg adds
project clips with local-property keyframes, in-house easing, transient tweens
and image frame grids. The Animations dock uses clip and track lists and a
time/value/easing table within the settled shell. Named clip and tween rules
share the code APIs and fixed simulation pass before camera. Disposable Play
preserves authored state on Stop across in-place and detached players.

This is genre-neutral motion, not a walk-cycle wizard or cutscene system.
There is no visual scrubbing timeline or draggable playhead. Animation can
fight dynamic physics; render-only nodes or children are the recommended
starting point. Color is RGB; opacity is not included. See the dated animation
ruling in DESIGN for exact timing, looping and concurrent-write boundaries.

The ruled sequence continues with tilemaps, player save data, gamepad and touch,
then sharing. Those remain future work, not claims of this milestone.


## Creator milestone: reusable tile worlds

December 11, 2026. The fourth leg after camera, text/UI and animation adds
ordinary transformable tilemap nodes. Creators reuse one image frame grid,
paint ordered named layers in the Tiles dock and viewport, and opt chosen
layers and tile indices into static collision. Brush, erase, inclusive rectangle,
bounded flood and eyedropper share code APIs and the existing undo transactions.
Tile reads, writes and rectangle fills are available to rules and scripts.

The new project envelope migrates old work without inventing maps. Rendering
culls camera-visible cells only, while simulation retains the full map. Runtime
writes stay in the disposable Play copy; Stop preserves authored data. This is
genre-neutral level-layout infrastructure, not built-in platformer tiles,
RPG terrain, autotiling or template behavior. The settled shell is extended by
one dock tab and creation option, not redesigned.

One tileset per map, no tile events, flat sentinel arrays and one unmerged static
rectangle per solid cell are deliberate boundaries. Sparse maps up to 256 by 256
and a separate 64-cell solid floor are tested, not dense-maximum performance.
The current pairwise solver still pays for body counts despite resting islands.
The dated DESIGN ruling records transform, culling, static-motion and migration
semantics. The completion arc continues with player save data, gamepad and touch,
then sharing. Those legs remain future work.


## Creator milestone: player memory primitives

December 11, 2026. The fifth ruled 2D leg gives creators browser-local memory
through named variable slots. Save, load and clear are Rules dock actions and
shared code APIs. All project variables, including numbers, strings and booleans,
are captured by value. Literal and string-variable slot names enable creator-made
multi-file or per-player keys without an engine genre system. A small Play menu
count and confirmable Clear player data command support testing without a new dock.

Storage is project-root-identity namespaced localStorage with plain JSON, not
cloud storage or an account service. Loads apply prepared storage input during
the deterministic frame; failures consume and explain rather than crash or retry.
An explicit local-position-to-variables bridge supports creator-composed place
saving. There are no built-in checkpoints, save points, inventories or progress
trackers, and no automatic world or position restoration. World capture and a
save-loaded trigger are future ground.

The project schema stays at 16: no player slots enter project export or workspace
history. Stop keeps authored state and leaves browser saves alone. Exporting a
project does not export its player's memory. In-place, detached and fullscreen
Play on one origin share saves; other origins, browsers and devices do not.
The detailed dated save law in DESIGN defines root identity, drift and failures.
Gamepad and touch come next in the ordered arc, then sharing. Templates may
compose genre meaning above these primitives later, never inside the engine.


## Creator milestone: gamepad and touch primitives

December 11, 2026. The sixth ruled 2D leg opens standard controllers and touch
pointers through the existing Rules picker and code APIs. One connected
lowest-browser-index standard pad supplies button, release and directional
axis crossings. Per-pointer touch begin/end targets the screen or a fully
transformed node; creators copy recent canvas-pixel or camera-mapped world
coordinates into ordinary numeric variables. Existing UI buttons now use
Pointer Events so phone players need no new button recipes. The Console dock
has a passive connected-pad readout; no new dock or theme is introduced.

This is input infrastructure, not virtual controls or genre semantics. There
is no synthesized tap, joystick widget, d-pad overlay, hysteresis or multi-pad
policy. The threshold itself is the axis dead zone and drift can re-fire.
Gamepads are snapshots sampled once before each fixed update; physical edges
wholly between polls are unknowable. Touch edges are buffered, end retains
begin targets, and degenerate world mappings fail closed. Stop discards runtime
input and keeps authored work. Old projects migrate without new bindings.
The dated input ruling in DESIGN records spaces, lifecycle and code parity.
Sharing follows this milestone; templates remain above these primitives.


## Creator milestone: serverless sharing closes phase 9

December 11, 2026. The seventh and final ruled 2D leg gives completed games two
ways out of the editor: the whole readable .gkiln file and a packed play link.
The standalone /gkiln/player/ page accepts file input, guarded drag and drop,
or its URL hash. It validates before showing the named Start game gate, then
uses the exact shared fixed-step runtime modules with fullscreen and a return
to the gate. File > Share delegates file download to the existing exporter and
packs the identical JSON for clipboard links. The project schema stays at 17;
sharing adds no authored data or triggers.

This milestone closes phase 9's sharing scope. Although this phase could have
exceeded static hosting, sharing deliberately remains serverless. No backend
enters this leg. Hosted galleries, accounts, comments and analytics are
explicitly left out, along with a storefront or hosting service. Earlier
publishing and tier plans are historical, not features claimed by this build.
Open project JSON is the format's feature: friends can inspect and edit a
shared file or extract a shared link. No obfuscation, lock or DRM ships.

The tested link boundary is 16384 bytes of exported UTF-8 JSON. Platform gzip
and explicitly flagged raw base64url fallback both roundtrip at that boundary;
real-browser hashes measured 11484 and 21860 characters respectively, including
#. The first is fixture-dependent; the second is the maximum raw encoded size.
Over-boundary sharing explains the file alternative and never truncates.
Corrupt transport and unknown schemas fail plainly before play. Same-origin,
same-root player slots remain visible to the editor's existing clear command.

CI acceptance covers the codec, stream flags and fallback, damage and size
limits, gate lifecycle, exported-file and packed-link runtime equality, saves,
file input and drops, fullscreen, return-to-start and both dialog actions.
The pre-existing animation source-order assertion now follows the shared step
instead of requiring copied inline passes. Browser proof used real editor
rule and variable authoring, clipboard and export actions, player state, DOM
and storage. Exact pretest workspace restoration is checked after reload.
No physical phone or gamepad, pixel-correct canvas, OS file-picker transfer or
separately isolated profile is claimed. The dated DESIGN sharing law records
these acceptance seams and the explicit no-storefront boundary.


## 2.5D Z core milestone opened

December 11, 2026. The 2D completion arc is closed. The approved path is now
2.5D and then 3D. The dated Z core ruling in DESIGN governs this milestone.
This entry opens the work; it does not mark the runtime delivered.

The delivery gate is one automatic coordinate migration and one shared runtime:
X/Y ground, Z height, negative Z gravity, stable per-node floors, landing events,
oblique orthographic camera pitch, authored removable ground and shadow data,
deterministic depth order, inverse picking and touch, Z animation, vertical X/Z
tilemaps, full visual/code parity, saves and packed-player round trips.
Existing games must keep their zero-pitch behavior without a legacy runtime.

Migration is the risk center. First preserve the exact standing workspace and
capture a reproducible preconversion trace. Enumerate all coordinate surfaces
before changing them. Keep the schema unchanged until the complete runtime and
codec conversion can pass the old suite and the new golden comparisons together.
An additive baseline test is preparation, not evidence of a migrated world.

Deliberately excluded from this leg: body-on-body Z resting, flat ground
tilemaps, view rotation, perspective and 3D colliders. Painting ground on the
X/Y plane under the tilted camera is the named next leg. No genre semantics,
platformer helpers, new dock, theme overhaul, dependencies or backend enter here.


## Z core typed payload checkpoint, milestone still open

December 11, 2026. Typed authored transport now has an isolated implementation
and 79 additional CI tests. The existing suite and six frozen preconversion
baselines are unchanged. This checkpoint transports validated payloads for
transforms, gravity, linear behavior, servos, transform queues, joints,
animation and camera data. It is not an automatic project migration and is
not connected to the codec or any runtime entry point.

The absolute planar action audit adds an explicit preservation invariant:
an old move-to or scale-to action must not overwrite the transported dormant
depth axis. Only addressed axes travel in its candidate endpoint. Signed
slider travel follows the transported axis, while vertical camera intervals
reverse endpoints. Vertical animation values change sign, scale channels do
not, and all eight easing curves keep their timing and identifiers.

Still required before this milestone can close: the complete recursive codec
migration and old-schema chain; all rule/preset/spawn and variable/touch
surfaces; collision geometry, one-way faces, COM and sleep/island parity;
negative Z dynamics and stable removable per-node floors; landing and code
parity; pitch projection, inverse input and degeneracy; authored editable and
removable ground and shadows; depth order; vertical tile rendering, picking
and collision; editor controls; shared preview/player execution; saves and
tilted packed-link round trips; the plain-language README guide; and the full
live editor acceptance with exact workspace restoration. No release gate is
satisfied merely by candidate payload or easing-curve equivalence.

The owner preservation rulings remain binding: migrated projects acquire no
ground or floor, new projects receive ordinary removable authored defaults,
and the ban on new volumetric stacking does not remove existing planar
body support. The new helpers introduce none of those runtime features.
The Z core milestone remains incomplete.


### Z core fourth-run runtime checkpoint, December 11, 2026

The milestone remains open. Unlike the earlier transport-only checkpoints,
shared movement now integrates optional Z velocity and world Z gravity, the
transform chain carries independent Z translation and scale, and sleep observes
Z motion. Explicit per-body removable groundHeight data supports falling floor
contact, stable resting and wake on positive Z velocity. Sensors remain
nonresponding. Planar contact support and island grouping are unchanged.

Direct Z state reads and setters are exported. Push, Stop and Reverse share the
XYZ velocity core between code and rules; optional Z impulse data roundtrips.
Landing is only a one-step state read in this checkpoint, not a rule trigger.
Twenty-five added runtime tests execute alongside every unchanged original test
and frozen baseline. No before/after migrated gameplay equivalence is claimed.

Still required: the complete one-time schema migration and matching conjugated
runtime across the canon inventory, full new-read/action authoring parity,
new-project removable authored default ground/floor and color, and the exact
standing-workspace state proof after migration becomes live. The codec continues
to publish schema 17 and reject schema 18. No old-project floor is invented.
Camera pitch is not started because the conversion gate is not open. The other
deferred visual and editor work remains deferred. This checkpoint does not
close or relax any owner release condition.


## Z core fifth-run authoring checkpoint, December 11, 2026

Partial delivery. The coherent basis conversion and automatic migration remain
open, not completed milestones. DESIGN records the exact acceptance boundary.

Shipped: one shared validated Z state action core; typed Z position, velocity,
grounded and authored ground-height reads into variables; Z setters and real
floor removal; name/tag setter targets; codec and headless editor admission;
inspector action controls, Push/Drift/Bounce Z and gravity Z; optional removable
per-body floor controls; internal spawn Z-read identity remaps. Landing is now
a rule trigger with a pass-start event snapshot and consumed failed conditions.
A first-gravity support bug found by the new key-jump acceptance test is fixed:
creation at the floor is not falling contact. Twenty-two new CI tests include
two identical production-step key jumps with exactly one landing. No existing
test file changed or test was removed.

Still required before release: conjugate the transform chain and spawn and all
canon position surfaces, then connect whole-project authored migration and
publish the matching codec schema together. Existing planar body support must
survive. Migration must add no ground/floor, while new projects need ordinary
removable default ground/floor and authored color. The new optional per-body
floor controls do not fulfill that project default. Cross-system migrated
goldens, the standing workspace live migration proof and exact storage restore
remain unperformed. The standing workspace was not touched. Pitch and inverse
input remain behind the gate; no tilted rendering or player-link proof ships.


## December 11, 2026: partial sixth-run affine checkpoint

The production transform chain now computes conjugated Z-up affine geometry
and exposes its exact Canvas projection at the existing API boundary. Composed
spawn placement and initial vectors read that same canonical geometry. Seven
new contracts exercise exact independent frozen arithmetic, geometry and real
spawn admission. Existing tests and the frozen workspace baselines are retained.

The full Z core milestone remains open. Authored inputs and the solver, motion,
servo, COM, joint, collision, animation, tile, camera, input, editor and transport
surfaces still require a coordinated basis cutover. The dated DESIGN inventory
records the remaining boundaries and narrow screen-only distinctions. This is
not migrated gameplay acceptance or a claim of an entirely Z-up runtime.

No automatic migration, schema publication change, new-project ground default,
authored ground color, migrated golden project, live workspace proof, pitch or
visual follow-up ships. Existing worlds receive no floor. Existing planar body
support remains. No legacy flag, dependency or genre-specific rule was added.
Next: complete the remaining position inventory, replace the authored adapter
at that cutover, then prove whole-project migration before opening its gate.


## Seventh-run force dependency checkpoint

December 11, 2026. Partial only. Production gravity and origin-servo inverses
now use the shared canonical affine subspace solve; existing floor samples
read the same geometry. Seven independent frozen-arithmetic CI contracts cover
the force dependency, singular admission, nonmutation, exact multi-step traces,
overflow rejection and one reflected-parent landing. All 2450 pre-run tests are
unchanged and pass with the seven additions. An incomplete movement replacement
was repaired by restoring its complete immutable original suffix.

The coherent movement integration and authored adapter cutovers remain open.
movement.js still integrates old vy into position.y and additive vz into
position.z. No per-surface sweep row is newly closed by the force dependency.
The appended DESIGN inventory records every open geometry, solver, animation,
tile, camera, input, editor, rules, persistence and link boundary. No positional
subsystem is waived as visual. No automatic migration, schema increase,
new-project default ground, migrated golden project or live acceptance ships.
The owner no-migrated-floor and preserved planar support rulings remain binding.
The standing workspace was not opened or changed. No live instrumentation,
visual verification, physical phone or gamepad exercise is claimed.


## 2026-12-11: Ninth-run staged Z integration delivery, milestone remains open

Movement stage 1 landed: a detached canonical local velocity integrator with
frozen-standing-step and nested affine equivalence contracts. Stage 2 arithmetic
routing now shares that core in production Drift and Bounce. Current published
records still cross an explicit old-chart admission boundary; native canonical
authored movement is not yet published. Stage 3 integration contracts add
nonzero-Z deterministic arcs, reflected nested composition, signed-zero and
nonmutation proof. Five new tests cover this integration scope.

Adapter stage 4 is only a transform-door slice: a direct canonical authored
transform consumer and three new tests cover direct Z height, roundtrips,
projection command parity, nested affine geometry and collapsed scales. The
old production authored mapping is unchanged. Full stage 4 canonical records
for physics, gravity, animation, rules/variables, tiles, joints, servos and COM
remain open. Stages 5 and 6 have not shipped. Eight new tests are added and no
pre-run test or frozen fixture was changed or removed. Actions is the test proof.

The DESIGN ninth-run inventory records each remaining world-position surface.
Collision/one-way geometry, joints/axes, servos/COM/torque, pursuit/wander/Bounce
walls/spin/glides, sleep/islands, animation/tweens, tiles, rendering/picking,
camera, touch/world bridges, editor manipulation/painting/placement, nested
rules/spawn/presets, typed variables, and persistence/history/saves/links remain
open. Screen pixels and asset-local raster pixels remain distinct.

Migration stays closed, with no schema increase or release claim. Existing
projects must receive no authored floor. New-project ground must be removable
ordinary Z=0 data with authored color. Existing planar vertical body support
must survive; no new volumetric stacking solver is required. No live editor,
workspace changes, instrumentation, canvas, phone or gamepad proof is claimed.


## 2026-12-11: Tenth-run bounded depth transport correction

Typed Drift and Bounce candidate transport now preserves accepted independent
depth velocity instead of dropping it. Canonical vy receives old vz; canonical
vz remains negative old vy. Eight new CI contracts cover both kinds, exact
240-step conjugated integration, invalid depth, absent depth and signed zeros.
No existing test or frozen baseline is changed or removed. Actions at the
source/test checkpoint reports 2473 tests, 2473 pass, zero fail, cancelled,
skipped or todo. This is not whole migrated scene or landing acceptance.

The requested native movement flip is NOT delivered. The current-chart map at
movement.js lines 389-392 remains. Adapter stage 4 remains a transform-only
production-independent door plus candidate typed transport helpers. Whole-record
canonical authored admission and production stages 5 and 6 are NOT delivered.
No schema flag, dependency, legacy runtime switch or user-facing release claim
was added. The tenth-run DESIGN inventory keeps every remaining surface open:
collision/one-way, joints/axes, authored servos/COM/torque, pursuit/wander/Bounce
walls/spin/glides, sleep/islands, animation/tweens, tiles, rendering/picking,
camera, touch/position bridges, editor manipulation, nested rules/spawn/presets,
typed variables, and persistence/history/saves/links.

The coordinated cutovers were not completed, rather than blocked by sign-in or
commit permission. Runtime coherence and the migration gate remain unproved.
Automatic migration, schema-18 acceptance, new-project default ground and golden
migration traces remain unshipped. Existing projects receive no authored floor;
new-project ground must be removable ordinary Z=0 data with authored color.
Existing planar vertical body support survives; only a new volumetric stacking
solver is excluded. Screen and asset-local raster pixels are not world vectors.

The standing workspace was not opened or modified. No live state proof,
instrumentation, storage backup/restore, reload/restart equality, visual canvas
verification, physical phone or gamepad exercise is claimed. The retained
third-run mounted page-realm capture recipe remains the after-gate proof route.


## 2026-12-11: Eleventh-run opening map removal, central cutovers incomplete

Shipped first, before new tests: movement.js calls integrateZUpVelocity with
parent-local XYZ position and velocity directly, without the current-chart
map-in/map-out. Commit 9be1d032ad0e4e959249c3529ed2238d981ca7a2 received
exact immutable readback and Actions run 48922516535 passed all 2473 tests.
All existing tests remain unchanged, including all 2396 originals. No tests
were added or removed. No shell or local Node runner was used.

This is not the requested native movement end-to-end cutover. Gravity, servos,
Bounce walls, pursuit, spin, glides and floor geometry retain old-chart
assumptions. The production adapter at transform.js lines 120-123 remains
unchanged. Full typed authored admission and adapter stages 5 and 6 did not
land. The implementation is incomplete; no website permission blocker is claimed.
No side helper or replacement test package is presented as either cutover.

Every positional surface remains open as listed in the eleventh-run DESIGN
entry: collision/one-way support, joints/axes, servos/COM/torque, movement
behaviors, sleep/islands, animation/tweens, tiles, rendering/picking, camera,
touch/world-position bridges, editor manipulation, recursive rules/spawn/presets,
typed position variables and persistence/history/saves/links. No whole surface
was closed or declared positionless. Screen and raster pixels remain distinct.

Runtime coherence is unproved. Automatic project migration, new-project Z=0
ground, migration goldens and mounted migrated proof remain gated and unshipped.
Existing projects must receive no new floor. Only new projects receive ordinary
removable authored ground. Existing planar body-on-body support must survive;
only a new volumetric stacking solver is excluded. No runtime compatibility flag,
schema branch, dependency or genre knowledge was introduced.

The third-run capture recipe was read, not re-derived. The standing workspace
was not opened or changed. No migrated live state trace, key jump, one-shot
landing, storage restoration or restart hash verification is claimed. Canvas
appearance was not verified; no physical phone or gamepad was exercised.


## 2026-12-11: Twelfth-run branch production flip, merge gate closed

The owner chose green main with an isolated z-core-cutover working branch.
Main and Pages remain at 1fae8a6270eb61aef9c0caa482466457e603a7ea.
No branch code is live. Merge requires the coherent canonical runtime, codec
migration, adapted acceptance harness and goldens to pass together.

Branch implementation checkpoints, each one-file with complete readback:
- aa00ec3f25dcc965e6e6260439cfd4c7498673ee: production transform flip.
- bbc7f2a22d9758b0b72c2db1a67cca81f4b71ffd: canonical servo target reads.
- cbcedd483838ddd36f52680b8556fb36401774c7: direct canonical gravity.
- f48bcbc1568246538816c2436147985621ab0f8d: movement behaviors/glides/floor.
- 1a633aa859709852a85f2179b34669e751edb134: enable full branch Actions tests.
- 84a146d3dbd6cffc6243720ef7eb5455864433f9: ten production-path contracts.
- 4b14f922c32c3ed96ba8a713a4b39507cfca04da: typed XYZ servo actions.

Source-checkpoint Actions 48924552941 failed: 2483 tests, 1875 pass, 608 fail,
0 cancelled, 0 skipped, 0 todo. All ten new contracts passed in that raw log.
https://github.com/thefoundationsofgaming/gkiln/actions/runs/48924552941
This is not full native runtime acceptance or a zero-pitch identity proof.
All existing tests, frozen data and oracle arithmetic remain unchanged.
The frozen production harness still needs the owner-approved canonical-fixture
re-homing plus old-chart schema 17 acceptance equivalence. Nothing was removed.

Leg 1 production flip landed on branch, but whole typed admission is unfinished.
Legs 2 through 4 have source checkpoints, not complete coherent acceptance.
Leg 5 has ten narrow contracts; old-schema/rejection/whole-record contracts remain.
Leg 6 inventory remains open, including collision/one-way planar support,
joints/axes/motors, authored servos, COM/inertia/torque, spin, sleep/islands,
animation/tweens, tiles, rendering/picking, camera, touch/world bridges, editor
manipulation, nested rules/spawn/presets, typed position variables and
persistence/history/saves/links. The full current list is appended in DESIGN.
No whole positional surface was waived or declared complete.

Concrete next repairs: mass-properties rotateAboutMassCenter still reads/writes
old rotation Z and position Y; canonical spin cannot be claimed. Old-schema
validation in z-up-authored and project must be separated from runtime copiers
that now expect canonical servo targets and glide payloads. Never solve this
with a legacy runtime flag or engine compatibility branch.

Leg 7 codec migration and new-project ground are not wired. project.js still
publishes and normalizes 17 and rejects unsupported data. Leg 8 migrated golden
traces and the live proof remain gated. Existing projects get no authored floor;
only new projects get ordinary removable Z=0 ground with authored color.
Existing planar body-on-body support survives; only a new volumetric stacking
solver is excluded. Screen, world and asset-local raster pixels stay distinct.

The third-run capture recipe was retained, not re-derived. The standing workspace
was not opened or changed. No storage backup/restore, mounted migrated trace,
key jump, landing proof, reload/restart fingerprint or visual canvas acceptance
is claimed. No physical phone or gamepad was exercised. No shell or local Node
was used. No dependency, schema flag or genre knowledge was introduced.
Continue the isolated branch. Main must stay untouched until the full gate passes.


## 2026-12-11: Thirteenth Z-core branch checkpoint, still red

The coherent release is not delivered. Keep main untouched and do not merge.
Source checkpoint `3327c6aa9c7da26c43da57d72c3e30916c38c360` has 2488 tests,
2110 pass, 378 fail, zero cancelled/skipped/todo. Initial branch had 608 failures.
https://github.com/thefoundationsofgaming/gkiln/actions/runs/48928156153
All ten cutover contracts and the explicit old-chart transport equivalence pass.
The append-only DESIGN ledger records ordered commits and broken assumptions.

Shipped on the isolated branch this run:

- Canonical mass-center spin/orbit and collision/one-way motion bridges.
- Codec-only old movement/servo/joint/animation admission, detached from runtime.
- Canonical joint endpoint/axis/motor bridges; projected solver/gizmo rows remain.
- Canonical sleep motion norms and rotation observations; island identity remains
  positionless. Adapted sleep/island tests pass, not migrated-state goldens.
- Native animation Z/scaleZ/Y rotation, independent Y, four new passing contracts.
- Canonical tile collider placement, unchanged raster/screen draw/pick math.
- Canonical fixtures for collision geometry, COM, glides, targeted actions and tiles.
- Frozen oracle arithmetic/data retained, canonical production input and separate
  schema 17 transport proof for old {x:0,y:11,z:-1}; full codec proof still pending.

No inherited test was removed or disabled. DESIGN lists every changed test and
its broken-assumption reason. A retained-prefix oracle edit was caught by full
immutable readback and repaired by exact replacement. Whole raw-file reads
recovered API truncation. No unresolved login/source/commit blocker occurred.

Remaining inventory, still required together before migration/release:

- Compound collision/one-way, physics and rolling acceptance; existing planar
  body support retained, no new volumetric stacking solver.
- Joint, servo actions/anchor/local-space acceptance and full editor/code parity.
- Movement authoring inspector/controls, general rendering and world picking.
- Camera follow/offset/bounds/shake/pitch/inverse and touch/world position bridges.
- Editor drag/snap/reparent/painting/asset placement.
- Nested rules, spawn, presets and explicitly typed position variables.
- Persistence/history/saves/exports/links and whole authored admission.
- Frozen inverse/force/spawn/baseline harness conversion and per-system goldens.

Schema 18 remains closed; `editor/js/project.js` is unchanged. No automatic
migration, new-project ground or migrated golden exists yet. Old projects must
receive no floor. Only new projects may receive ordinary removable Z=0 ground
with authored color. Unknown-schema rejection remains a required invariant.

The standing workspace was not opened or modified. No backup, migrated mounted
trace, jump/landing proof, instrumentation or restoration was attempted. The
third-run mounted-page capture recipe remains available, not re-derived. Proof
requires coherent green migration and an actual branch deployment, never main
as a substitute. No canvas visual, physical phone or gamepad proof is claimed.

This is an incomplete coordinated conversion within the run, not a GitHub
permission failure. Continue `z-core-cutover`; merge remains a separate owner
decision after coherent runtime, migration and adapted acceptance are green.


## 2026-12-12: Run fourteen isolated Z core checkpoint

Branch not green. Main remains `1fae8a6270eb61aef9c0caa482466457e603a7ea`.
No merge, release or coherent migration acceptance is claimed. The measured
implementation checkpoint at `1e48d1b0591e6093b05ce6b48764d930e4bdbf4e`
has 2491 tests, 2482 pass, 9 fail, zero cancelled/skipped/todo, versus 378
failures at start. https://github.com/thefoundationsofgaming/gkiln/actions/runs/48938248504
Its runtime independence fixture had an accidental Proxy identifier substring
rename; the next repair restores the positionless canvas recorder. Final CI
must be read after this repair, not inferred from the earlier measurement.

Shipped source surfaces: camera codec/runtime validation isolation first;
canonical fixed/runtime follow traversal and identity repair; native spawn
XYZ offsets, velocities and captured depth preservation; projected alignment
writeback to native Z; servo XYZ fields/overlay; joint XYZ endpoints and axes;
canonical XZ scale action defaults, factors and relinking. Harness admission
was conjugated for compound collision, physics, one-way/drop support, rolling,
mass/inertia, joints, servos, movement, camera/input, painting, recursive queues,
spawn/rules and inherited force/transform/integration proofs. Three independent
native spawn contracts were added. No tests removed or disabled. Frozen oracle
fixture/arithmetic and frozen baseline data remain intact. Exact full-text
immutable readbacks were required for every accepted changed file.

Detailed 58-commit implementation ledger and broken-assumption reasons are
appended to DESIGN in `f8f23087ac3db0561a07f39b51eca67a4ed74331`. The following
Proxy repair is a harness correction, not a relaxed assertion.

Open in exact order: editor-snapping line 223 repair acceptance; five isometric
create/parented Move cases near line 588 and editor-state addNode/moveNode
old XY native writes near 532-556; frozen standing baseline line 462; two
exact integration affine signed-zero cases at lines 52 and 100. The index 6
-0/+0 mismatch is not waived or normalized. Screen grid, pixels and raster
data remain distinct from native world positions. Existing planar body support
is retained, and no new volumetric stacking solver is introduced.

Beyond measured failures: complete editor drag/snap/reparent/placement/paste/
rotation/scale and move controls; renderer/picking; camera authored XYZ/pitch/
bounds/shake/inverse; touch/position bridges; typed position variables; authored
inventory; persistence/history/saves/exports/links; inherited whole-tree
conjugation. These cannot be inferred complete from focused green tests.

Schema 18 is still closed and editor/js/project.js untouched. Automatic
one-time migration, migrated goldens and new-project ground are not delivered.
Migration must author no floor for existing projects. New projects later get
ordinary removable authored-color Z=0 ground. Unknown-schema rejection stays
honest. Runtime, adapted harness and migration must become coherent together.

The standing workspace was not opened or modified. No backup, mounted migrated
state trace, arc/landing proof, instrumentation, restoration or hash verification
occurred. Retain the supplied third-run page-realm recipe. Only ci.yml was found
in the inspected branch workflow directory, and it provides tests, not a branch
deployment. Live proof waits for a valid deployment or a separately approved
merge, never main as a substitute. No canvas visual or physical phone/gamepad
verification is claimed. This is unfinished work within run capacity, not a
GitHub permission blocker. Continue on z-core-cutover and do not merge.

## December 12, 2026: run fifteen remaining gates

The original eight acceptance failures are repaired. Continue from the native
editor and exact persistence checkpoint, not from the former XY writeback.
Position-variable optional Z is wired through runtime and mounted controls;
partial XZ selection and old authored mapping are not yet complete. The DESIGN
entry of this date records the source surfaces and deliberate boundaries.

Before any schema change, finish the renderer/picking and camera world XYZ,
pitch, bounds, offsets, shake and inverse inventory; touch/position bridges;
remaining editor manipulation and authored leaves; typed position variables;
persistence, history, saves, exports and links; and full inherited conjugation.
Focused green tests do not certify these whole surfaces. Preserve bit identity,
all ten cutover contracts, frozen arithmetic, canonical door and schema 17 proof.

Then wire one automatic schema 17-and-older chain to 18 in project.js with honest
unknown-schema rejection, whole inventory goldens and identical zero-pitch
traces. Existing projects receive no floor. Only new projects default to ordinary
removable authored-color ground at Z=0. No compatibility engine branch. Existing
planar body support carries through; no new volumetric stacking solver is added.

The mounted migrated proof remains unopened. Workflow directory still contains
only ci.yml for tests, without branch deployment. It waits for the separate
merge decision if no valid branch deployment exists. Do not touch main. Retain
the supplied third-run page-realm recipe and durable pretest snapshot before
opening the standing workspace. Restore exact original bytes after proof and
verify reload/restart length and SHA256. Canvas appearance and physical phone
or gamepad acceptance are not established by state-only browser tests.

All run fifteen edits are on z-core-cutover with full immutable file readback.
Append-only canon prefixes remain intact. Branch Actions are the test proof;
no shell or local Node was used. Unfinished full inventory, migration and live
proof are capacity boundaries, not a source-access or permission failure.

## December 12, 2026: run sixteen native source continuation

Continue only on z-core-cutover. Main stays at the protected green revision;
merge remains a separate owner decision, never part of this source leg.

Delivered: full-chain pitch projection and stable tilted drawing order; actual
pitched touch-node plane inverse; native XYZ first-class camera follow, offsets,
bounds, moves and X/Z deterministic shake; camera XYZ/pitch controls and shared
three-axis/zoom shortcut setters; native reference-plane touch XYZ; independent
partial position/touch variable channels with atomic writes and Z rename;
authored finite read-unit multipliers with overflow rejection; typed old-world
position/touch destination mapping preserving scalar values and signed zero;
real mounted/action/code parity; raw/gzip play-link exact native-data acceptance.
The exact 121-step camera before-equation trace and frozen standing workspace
trace stay independent. Frozen original bytes, goldenProject, goldenTrace and
arithmetic are unchanged. A neutral current camera envelope was admitted only
at comparisons, not by modifying those frozen fixtures.

Next source work, before any migration wiring:
1. Audit and unify the remaining no-authored-camera projected route in
   src/renderer2d.js updatePlay/drawPlay and src/play-camera.js playCameraSession.
   The first-class camera is native, but those code callers remain a separate
   source door. No compatibility runtime branch or schema flag may be added.
2. Complete pitched tile, mounted editor manipulation/picking and diagnostics
   caller review. Native touch hit testing is not proof of every editor caller.
3. Wire typed authored read maps through the complete recursive authored
   traversal, including inherited tree transforms, presets and captured spawn
   templates. Review all remaining action leaves and their scalar consumers.
4. Complete inherited persistence, history/snapshots, save/export and links audit.
   The named raw/gzip transport proof is not certification of the whole surface.
   Keep standard JSON negative-zero tokens lossless at every actual boundary.

Only after the complete real inventory and adapted acceptance are coherent and
green may project.js step validated schema 17 and older through the existing
chain to 18. Current publish is line 98, unknown-schema rejection 146-147,
normalization 300/302 in the inspected checkpoint. Preserve honest rejection.
Migration authors no ground, ever. Only new projects get ordinary removable
Z=0 authored-color ground. Then add full inventory migration goldens and a real
schema 17 project with identical zero-pitch state traces. Existing planar
body-on-body support remains intact; no new volumetric stacking solver is added.

Fresh workflow inventory contains only ci.yml, npm test on main and the working
branch, not branch deployment. Do not substitute live main for branch proof.
Live migration acceptance therefore waits for the separately approved merge if
no branch deployment is provided. The standing workspace was not opened. Retain
the supplied third-run page-realm recipe and durable exact backup before eventual
instrumentation, then restore bytes and verify reload/restart hash and length.
No canvas appearance, physical phone/gamepad, tilted player/link, jump or floor
landing proof is claimed by this leg.

This remains a partial source inventory checkpoint, not migration or release.
All source work uses full immutable readback. The retained renderer text and the
single-leaf versus sequence test setup were repaired explicitly. No test was
removed or disabled. Append-only prefixes are retained. Final Actions totals,
ordered immutable SHAs and exact continuation boundaries belong to the build
report. No shell or local Node was run, and nothing outside this repo changed.

## December 12, 2026: run seventeen continuation gates

Landed: unified no-authored-camera renderer/session path; real pitched tile grid
and pointer paths; canonical mounted selection/translation planes with child
depth retained; native servo target depth; signed preset/spawn/inherited batch
source paths; native height/ground preset actions; exact numeric persistence
seams for rule UI, queue observations, sleep signatures, drawings/assets, joint
code/signatures and settings. Added actual-caller and signed-data tests. The
text UI exact clone helper is dormant and is not a claimed live behavior fix.

Next source surfaces remain pitched editor creation, grid snapping, rotation,
scale and reparenting, plus joint endpoint/hinge/slider diagnostic projection.
Whole recursive old-authored tree/preset/spawn conjugation and complete
persistence semantics remain open despite the 52-file JSON seam scan.
Do not infer completeness from focused tests or the absence of another literal
JSON clone. Keep every knot small and verify full immutable source after commit.

Only after a coherent green inventory, wire editor/js/project.js migration
through the existing chain from 17 and older to 18. Unknown schemas must still
fail honestly. Add removable authored-color Z=0 ground only for new projects,
never migrated ones. Prove every position-touching system with exact before/
after goldens, preserving the frozen baseline and standing workspace before
traces. No tolerance, signed-zero normalization, disabled assertion, legacy
runtime flag or new volumetric stacking solver is allowed.

No branch deployment is defined beyond test-only ci.yml. Live proof waits for
the separately approved merge if this remains true. Do not touch main to open
that gate. Preserve the third-run page-realm capture recipe and workspace bytes.
No live storage, canvas visual, physical phone/gamepad, tilted player/link, arc
or landing acceptance was performed in this run. Migration and merge are not
claimed. Final raw CI counts and all immutable SHAs are in the build report.


## December 12, 2026: Run eighteen continuation inventory

Working-branch source work only. No merge, migration or release is claimed.

Delivered real callers: pitched palette drop and keyboard root-plane inversion;
canonical rotation/scale gesture poses and native-depth rays; canonical magnetic
and lattice Move targets; pitched world diamond-grid projection; source-depth
magnetic guide overlays; native-depth joint endpoints, hinge wedges and motors,
slider rails, drive arrows and limit ticks. Native Alt-drag reparenting was audited
and exercised through its actual caller without rewriting an already-native
solver. COM receives an already-projected matrix and was not double-projected.

Continue from these current editor locations:
- editor-ui.js creationPoint 282 and gesturePoint 294; canonical rotation/scale
  poses 2092; canonical snap targets 2118; guide overlay 2293; lattice 2362;
  projected COM call 2349 and drawMassCenter 2498.
- joints-panel.js point projection 201, hinge ellipse 211, slider rail 239 and
  jointOverlayPoint 311. These are real source conversions, not test-only helpers.

The next large gate remains recursive authored conjugation. src/z-up-authored.js
contains typed leaf transport but no whole-tree walker. Audit all nested rule
sequences, presets and spawn templates, preserving arbitrary scalar variables,
selectors, screen pixels, signed zero and absent fields. Then complete the real
persistence semantics audit through project.js copyRuleContents, snapshotNode,
serializeScene and validateProject plus history/save/export/link doors. Broader
group and degenerate-plane acceptance is not certified by this leg's focused
contracts. One knot per commit and full immutable readback remain mandatory.

Do not publish schema 18 prematurely. project.js still publishes 17 at 98, rejects
unsupported schemas at 146-147 and normalizes at 300/302. Only after coherent
inventory and green shared runtime should automatic one-time migration and
all-system before/after goldens be wired. New projects alone need removable
authored-color Z=0 ground. Migrated projects must never gain a floor.

Only ci.yml exists in the workflow inventory and it runs tests, not branch Pages
deployment. No live migration proof was attempted. That gate waits for a branch
deployment or the separately approved merge; never use main as a shortcut.
The existing live workspace and its storage were untouched. Final build status,
counts, exact immutable SHAs and boundaries belong to the build report.


### December 12, 2026: run nineteen continuation after recursive transport

Delivered this leg on z-core-cutover, without enabling migration:
1. Recursive admitted authored transport now exists at src/z-up-authored.js:
   action walker 207, subtree walker 244 and preset catalog walker 260. Children,
   captured rules, sequence leaves, template offsets/velocity and dormant
   definitions no longer depend on manual leaf-only conversion. This does not
   validate an old project or integrate its complete envelope.
2. project.js validateProject at 109 detaches the complete input before its
   normalization. Real nested rules and birth captures through copyRuleContents
   (39), snapshotNode (73), export/save/load/decode have exact nonaliasing and
   signed-zero contracts. No finite input was JSON-normalized before validation.
3. Group property reads/writes now distinguish signed zero, including inherited
   selected records. Group alignment no longer rewrites inverse zero to +0.
   Plane-collapse rejection and independent-depth-collapse acceptance are tested
   atomically, with exact history strings and preserved depth.

The next codec work is still gated. Audit complete old-schema admission through
frozen XY copiers, including rules, presets and recursively captured templates.
Do not run old data through native validators as a substitute. Integrate gravity,
camera, clip and joint catalogs with the recursive tree/preset walkers, and settle
all authored Z-state/ground-height extension semantics. Focused inherited-plane
and persistence isolation proof is not all-system migration acceptance.

History's exact strings and shared deserialize boundary, raw/gzip shared links,
and signed player variable-slot paths were inspected. Mounted undo/redo, browser
storage restart, every shared-link door, and broader grouped/degenerate authoring
acceptance are not certified complete. Continue at those real doors rather than
calling the inventory finished from this leg's added tests.

Current project.js publication remains 17 at 98, unsupported-schema rejection
153, normalization 306/308. Automatic schema 17-and-older conversion to 18,
new-project-only removable authored-color Z=0 ground, all-system before/after
migration goldens and the standing old-workspace identical trace remain pending.
Migration authors no ground or floor. Main is unchanged and no merge is approved
by this leg. Frozen oracle fixture data, arithmetic and standing assertions stay
unchanged; all new acceptance is appended.

The inspected immutable workflow directory contains only ci.yml, which runs tests
and deploys no working branch. No live proof was attempted. It waits for the
separately approved merge unless a branch deployment is supplied. The third-run
page-realm recipe is retained and the standing live workspace remains untouched.
Final full SHAs, immutable equality and CI summary are in the run-nineteen PDF.


### December 12, 2026: run twenty continuation after frozen project admission

Shipped on z-core-cutover only: frozen old XY rule/read/input/sequence/preset
admission; complete old graph admission through dedicated codec copiers;
old spawn-envelope and template-local joint mapping checks; and a coordinated
schema-less authored candidate containing world, presets, gravity, camera, clips
and joints. See DESIGN's dated inventory and the run-twenty PDF for exact SHAs.
The new schema17-project-codec test file adds 39 exact acceptance tests. Existing
pre-run tests and frozen baselines are unchanged, not removed or disabled.

Continuation source locations:
1. src/schema17-project-codec.js:34 admitSpawnEnvelope and :65
   validateSchema17Project are the frozen old admission boundary. Do not route
   old XY records back through native XYZ runtime validators.
2. src/z-up-authored.js:209 action, :246 tree, :262 preset and :275 whole-envelope
   preparation coordinate admitted data. The preparation payload has no schema
   marker and is not a migrated project. It explicitly refuses old Z-state
   actions, physics groundHeight and landed triggers through every captured tree
   and dormant preset. Settle that old-depth-to-native-Y source contract next.
3. src/systems/movement.js:237-313 reads/writes native Z and resolves only native
   world Z floor contact. This is the concrete unresolved semantic boundary.
   Preserve old trajectories through general-purpose data/runtime semantics,
   not a legacy runtime flag or compatibility branch. Do not remove refusal
   merely to make a project load or reinterpret depth floors as new Z floors.
4. Mounted undo/redo, storage restart, every shared-link door and broader grouped/
   degenerate acceptance still need complete source and acceptance work.
5. Only after whole-inventory coherence: wire project.js's existing historical
   chain to the committed authored/basis transport, publish 18 and retain honest
   unknown-schema rejection. Current project.js is unchanged, publishes 17 at
   :98, rejects unsupported schemas at :153 and normalizes at :306/:308.
6. Then implement full position-system before/after goldens and the migrated
   standing schema 17 project's exact zero-pitch state traces. New projects alone
   receive removable authored-color Z=0 ground. Migration never authors a floor.
7. Live proof remains gated: only ci.yml exists, test-only with no branch deploy.
   It waits for the separately approved merge unless a branch deploy is added
   under separate authority. Keep the supplied third-run page-realm recipe.

The new recursive tests exposed one missing spawn-admission binding; repaired
in source. The new catalog test used an invented DISTANCE/length record; repaired
to real RIGID/distance fields without assertion changes. Each transient run had
one failure. Final counts and immutable readback evidence are in the build PDF.
No automatic migration, floor default, whole-inventory completion or live proof
is claimed. Main, README, account settings and standing storage were untouched.


### December 12, 2026: run twenty-one continuation after native support semantics

The height-state knot now has ordinary native axis data. Old depth remains native
Y; old Z-state actions select Y; authored old depth floors select world Y. Landed
is the falling-contact edge of that selected plane. Exact independent affine
arithmetic and old admission remain separate from native runtime validation.
The whole-envelope candidate accepts these semantics without a schema marker.
It is deliberately still not wired into production project migration.

Source continuation map after this leg:
1. src/systems/movement.js:245 selected state reads, :278 selected world support
   writes, :296 supportCoordinate and :308 resolveGround. The independent Y
   subspace retains old scalar evaluation order and signed inverse results.
   Native planar support is separate from the existing collider solver.
2. src/z-state-actions.js:18 copyZAction and :40 executeZAction preserve ordinary
   optional axis data. src/z-up-authored.js:212 action, :253 tree and :283
   prepareZUpAuthoredProject coordinate old admitted depth exactly once.
   The old codec modules are unchanged by this leg.
3. editor/js/workspace-tools.js:15 createHistory accepts preparation callbacks
   before stack mutation. editor/js/editor-main.js:104 restore uses complete
   native validation/decode there, then remounts and autosaves.
4. editor/js/sharing.js:30 admitSharedProject is common native admission;
   :36 readSharedProject feeds files and :77 unpackProject feeds raw/gzip hashes.
   editor/play.html receiveWorld uses the same gate on structured clone before
   deserialize. player/player.js file/hash routes and share-dialog file/clipboard
   source paths were inspected. Current strict known schema remains 17.
5. editor/js/editor-ui.js:1126 exposes selected support normal and :1461 exposes
   selected state channel. Existing defaults still mean Z without materializing
   absent axis fields. Grouped edits retain each other field and its zero sign.

Added acceptance spans exact 120-step old-depth floor traces for scales 1, -1,
0.3, -1.7, 0 and -0; real landed rules; recursive captured/dormant floor/state
transport; native state code/rule/project parity; prepared history; actual file,
raw/gzip, clipboard and detached admission; and real single/group axis inspector
handlers with collapsed transforms. The code-close suite has 2,678 pass and zero
fail, cancelled, skipped or todo. Final documentation HEAD proof and full ordered
SHAs belong in this run's PDF report, not a premature release declaration.

Private mounted evidence was obtained from immutable branch source at 92b494e:
actual palette creation, mounted undo and redo, localStorage save/load and fresh
module reload all preserved exact project strings and signed support data. This
is not browser-process restart or live deployment acceptance. The standing live
workspace was never opened, changed or instrumented.

Remaining work, not discharged by focused tests:
- Verify storage through an actual browser-process restart on an approved branch
  environment. Preserve the supplied standing-workspace capture recipe.
- Complete the broader tilted/grouped/degenerate surface inventory, including
  actual detached and tilted link runtime acceptance. Source gates are unified,
  but that is not full visual/device or migrated-project certification.
- Keep production editor/js/project.js unchanged until the inventory is coherent.
  It still publishes 17 at :98, rejects unsupported at :153 and normalizes 17 at
  :306/:308. The next implementation boundary is wiring the existing historical
  chain through frozen old admission and committed basis/authored preparation,
  once, then publishing 18 with honest unknown-schema rejection.
- Implement full all-system migration goldens and a migrated schema 17 standing
  project with identical zero-pitch state traces. Frozen fixture arithmetic and
  canonical-door/old acceptance proof stay intact, without tolerances.
- Add removable authored-color Z=0 ground to new projects only. Migration must
  never create ground or a floor for existing projects. No new volumetric
  stacking solver, genre-aware engine or runtime compatibility flag is allowed.

The inspected .github/workflows directory still contains only ci.yml, which
runs tests and does not deploy this branch. No live migration proof was attempted.
It waits for a separately approved merge if main remains the deployment route.
No merge is authorized by this green leg. Main was freshly verified unchanged at
1fae8a6270eb61aef9c0caa482466457e603a7ea.

Test changes are explicit: six obsolete unsettled-height refusal cases became
positive exact transport contracts. One new signed-zero expectation and one new
Transform prototype fixture were corrected without loosening their assertions.
No existing frozen test was changed, removed or disabled. This leg remains a
partial whole-build delivery despite its green code boundary.

## 2026-12-12: Run twenty-two acceptance workdown, migration still closed

Code checkpoint 9a24de3cc172359c9bb18727af42ece4d4403361 is green:
2,696 tests, 2,696 pass, zero fail/cancelled/skipped/todo. This adds 18 tests to
the starting 2,678. The build report records the final documentation HEAD and CI.
This is a bounded acceptance/source leg, not completed whole-build migration.

Per-surface continuation after this leg:
1. editor/js/workspace-tools.js:108 parentDelta refuses nonfinite/overflow
   inverse candidates; :124 transformGroup stages all selected root poses before
   any mutation. Earlier valid members no longer change when a later parent is
   collapsed. All finite valid arithmetic keeps its existing evaluation order.
2. editor/js/editor-ui.js:294 gesturePoint retains the explicit depth ray;
   :2118 applyGroupSample consumes complete-group admission with one error per
   gesture; :2127 moveSample and the rotation/scale handler share it. Expanded
   native grouped rotation/scale acceptance remains outstanding, not certified
   by a shared helper alone.
3. tests/mounted-browser.test.js:124 actual-editor restart uses a real process
   termination, a different OS process and the same disk profile/loopback origin.
   Exact signed storage, mounted palette, Undo/Redo and session-history reset pass.
   :164 real tree multi-selection edits support axis while retaining independent
   signed floors and collapsed transforms through history and another restart.
4. The same test file :215 mounts production UI on real Chromium DOM at pitches
   0, 0.4 and -0.6, with valid/collapsed mixed-parent Move. Native pointer delivery
   and capture are observed. Expected exact code parity uses delivered CSS
   coordinates, not ideal fractional CDP requests. No epsilon or zero repair is
   introduced. Committed iframe load, compositor readiness and explicit pressed
   button continuity are test-platform preconditions, not alternate engine math.
5. The same test file :284 uses actual standalone-player file, raw hash and gzip
   hash routes on signed tilted graphs. Exact admitted data, trusted Start,
   step-zero play, Return and invalid-import retirement pass. Platform rAF is
   held only to inspect admission/start. This is not stepped tilted runtime or
   detached structured-clone acceptance.
6. Seven appended editor-snapping.test.js contracts cover grouped code atomicity,
   mounted semantic-DOM tilted mixed-parent rejection and inverse admission.
   Existing pre-run tests and frozen oracle fixtures/arithmetic are unchanged.

New fixture assumptions were corrected rather than weakened: stable authored
IDs precede inspector mounting; native iframe documents must finish loading;
Chromium fractional pointer delivery must be compared exactly as delivered;
Start needs actual activation; a native drag keeps its left button explicit.
Transient failures, full ordered SHAs and exact code readbacks are in the report.
No test was removed, disabled or tolerance-relaxed. Chromium is installed CI test
tooling, not an engine or npm dependency. Missing Chrome fails rather than skips.

The inventory is not coherent enough to wire production migration. Stop before
editor/js/project.js:98 schema publication, :153 unsupported rejection and
:306/:308 historical normalization. Its complete text is unchanged from this
leg's starting HEAD. Known-schema shared admission remains strict. No old codec
or candidate preparation is rewired by this acceptance leg.

Remaining implementation/acceptance boundary:
- Actual detached receiveWorld structured-clone runtime capture, plus expanded
  grouped rotation/scale and the rest of the tilted/degenerate mounted inventory.
  Reuse the supplied third-run page-realm Node/rAF capture technique for eventual
  live proof; no standing live workspace was opened or instrumented in this leg.
- Full before/after migration goldens for every position-touching system and the
  migrated standing schema 17 identical zero-pitch state trace. Existing frozen
  baselines remain the before traces; source-only or step-zero admission tests
  do not discharge these requirements.
- Once coherent and green together, wire the existing historical chain through
  frozen admission, basis kernel and authored/candidate preparation exactly once,
  then publish 18 with honest unknown-schema rejection and no engine legacy mode.
- New projects alone need removable authored-color Z=0 ground. Migrated projects
  receive no new ground or floor. Existing planar support remains; no new
  volumetric stacking solver is introduced.

The freshly enumerated workflow directory still contains only ci.yml and no
branch deployment. No live proof was attempted. It waits for the separately
approved merge if main remains the deployment route. Main was not touched and
no merge is authorized by this leg's green acceptance checkpoint.


## 2026-12-12: Run twenty-three acceptance continuation map

Code checkpoint 888149f872c46f343cfa6f063e279f14fb22de20 is green with
2,732 tests, 2,732 pass and zero fail/cancelled/skipped/todo. The 36 added tests
are actual Chromium acceptance, with no existing test assertions removed or
changed. Final canon HEAD, ordered full SHAs and raw CI totals belong in the PDF.
This is still a partial cutover, not a migration or release.

Fresh source and acceptance map:
1. editor/play.html receiveWorld is exercised through a real popup, actual opener
   ready handshake and same-origin structured-clone message. The source already
   uses admitSharedProject and shared stepPlay. tests/mounted-browser.test.js:336
   now records 121 exact complete graphs through zero initialization and 120
   actual loop updates, at pitches 0, 0.4 and -0.6. Pause, Resume rebase, Stop
   retirement and untouched opener authored data pass. The platform queue alone
   is controlled; these are genuinely stepped runtime traces, not admission.
2. editor/js/editor-ui.js:294 gesturePoint and :2104 canonical pose selection
   feed :2118 applyGroupSample and workspace-tools.js:124 transformGroup.
   tests/mounted-browser.test.js:404 adds twelve native grouped Rotate/Scale
   cases for three pitches and valid/collapsed mixed parents. Exact expected
   arithmetic uses actual delivered pointer coordinates. The whole selection
   refuses together with one message. Signed independent depth remains intact.
3. player/player.js start/update remains the actual file/raw/gzip runtime door.
   tests/mounted-browser.test.js:473 adds three stepped standalone tests: 121
   exact graphs and update counts, followed by real Return and bad-import
   retirement. The earlier step-zero admission tests remain untouched.
4. editor/js/editor-ui.js:282 creationPoint, palette pointerup and keyboard click
   now have twelve native acceptance cases at tests/mounted-browser.test.js:539.
   Translated/rotated/mirrored roots invert through real projected geometry;
   collapsed roots create nothing and retain exact complete state. Visible
   palette placement and the actual native Enter character are fixture repairs,
   not engine changes or relaxed assertions.
5. editor/js/editor-ui.js:2179 Alt-drop calls state.reparentSelection. Six native
   cases at tests/mounted-browser.test.js:583 cover three pitches, valid full
   poses and atomic descendant-cycle rejection. These are explicit-view native
   DOM fixtures, not a second full editor-main mount or a pixel certificate.
6. The browser harness enables real popups, bounds teardown and reports errors
   immediately. Forced process cleanup fails the test rather than satisfying
   restart acceptance. The superseded stalled workflow 48969086086 was cancelled.
   Later complete checkpoints pass every grouped case. Tests, source and frozen
   arithmetic were not altered to hide its timeout.

Production sources listed above were already canonical. This leg adds bounded
acceptance, not a fresh source conversion and not a claim that their whole
surfaces are complete. Only tests/mounted-browser.test.js and append-only canon
are changed. No schema, default ground, source runtime, README or main change.

Next acceptance boundary before migration:
- Broader actual tilted/degenerate native tile strokes and panel integration
  (editor/js/tiles-panel.js), touch inverse/control integration (src/input.js),
  play-camera control integration (editor/js/play-camera-controls.js), and the
  remaining shear/nonfinite mounted permutations. These sources were inspected,
  but this run's finite case matrix does not certify every path through them.
- Retain the complete frozen canonical-door arithmetic and schema 17 old-door
  equivalence contracts. Signed zero stays an exact JSON -0 token, never a
  normalization or a tolerance. Existing planar support is not a new volumetric
  stacking solver and must carry through.

Only after whole-inventory coherence and green acceptance: wire the existing
historical chain once through frozen admission, committed basis/authored transport
and schema-less candidate codecs. editor/js/project.js remains exactly unchanged,
publishes 17 at :98, rejects unsupported at :153 and normalizes at :306/:308.
Unknown-schema rejection must stay honest; no engine legacy flag or compatibility
branch is allowed. Do not infer migration readiness from the focused tests here.

Still required in that gated migration stage: full before/after traces for every
position-touching system, using frozen standing baselines as before traces, and
the migrated schema 17 standing project's identical zero-pitch trace. New projects
alone need removable authored-color ground at Z=0. Existing projects receive no
migration-authored ground or floor, ever.

The freshly inspected workflow directory still has only test-only ci.yml, no
branch deployment. Migration did not land and live proof was not attempted. It
waits for the separately approved merge if main remains the deployment route.
The supplied third-run page-realm capture recipe remains the eventual live-proof
recipe. Main stays 1fae8a6270eb61aef9c0caa482466457e603a7ea, with no merge.


Run twenty-three source-map clarification: canonical row selection in
editor/js/editor-ui.js begins at :2099; the nearby :2104 location above is the
shared pivot expression, not the row-selection statement. This correction is
append-only and changes no acceptance or migration boundary.


Run twenty-three final harness follow-up: b28986c31dcf81dc59f2766dc4a62853cca92282
finished with one failure in 2,732 tests, specifically DevTools timed out:
Browser.close. This was teardown, not a relaxed native assertion. The repaired
code checkpoint d7ca1fd940a26ed24e0e136435a5267f8a091e3d observes real OS
process exit without requiring an acknowledgement from a transport being closed.
Run 48970684358 passes all 2,732 tests with zero fail/cancelled/skipped/todo.
The forced-cleanup guard still fails if used. Test source locations above refer
to the earlier 888149f code checkpoint; the shutdown intent comments add three
lines before those current test definitions. No acceptance assertion or migration
gate changed. Final HEAD and final raw CI counts are in the PDF.


## 2026-12-12: Run twenty-four source seams and acceptance continuation

This is a bounded implementation and mounted-acceptance leg, not the production
cutover. Three source knots were changed, rather than certifying an entire
surface from focused tests:

1. editor/js/tiles-panel.js mountTiles now holds strokeNode independently of
   selection, so point samples use the same owning inherited plane as the
   stroke writer. It refuses missing/nonfinite viewport inverses and retires
   on lostpointercapture. Thirty native pointer cases cover brush, rectangle,
   erase, flood and eyedropper at pitches 0, 0.4 and -0.6, inherited shear and
   reflection, selection changes, exact cells and collapsed refusal. Still
   outside this matrix: layer/resize changes during an open stroke, invalid
   viewport and explicit capture-loss combinations, and broader panel history.
2. src/input.js bindTouchInput retires an owned pointer as cancelled at the last
   admitted screen sample when layout vanishes before end/cancel. Six native
   touch cases cover CSS/backing scaling, inherited planes, explicit native Y
   reference-plane inversion through the camera, capture targets, layout loss
   and style/listener cleanup. These use actual Chromium touch delivery, not a
   physical phone. Wider paused/unpaused multi-pointer and all player-surface
   lifecycle combinations remain outside this matrix.
3. editor/js/play-camera-controls.js mountCameraInspector now treats the quick
   smoothing field as XYZ, never XY alone. Three native keyboard/wheel cases
   cover unequal-Z display, the common-axis shortcut, zoom, paused/text-focus
   guards, unbinding, unchanged pitch and exact authored graph preservation.
   This local mounted control fixture is not the full editor-main Play/history
   path or every follow-target/bounds/shake interaction.
4. editor/js/editor-ui.js canonical group poses and workspace-tools.js
   transformGroup required no new source change for twelve native Rotate/Scale
   cases with inherited shear and finite-authored overflow. Overflow is an
   unrepresentable composed plane from finite data, not permission for imported
   Infinity or NaN. Whole-group refusal, signed depth and exact code parity
   remain asserted. Further nonfinite and degenerate mounted permutations are
   still an inventory task, not certified complete here.

All 51 tests are appended to tests/mounted-browser.test.js. Its pre-run bytes
remain an exact prefix. No old test, frozen fixture or oracle arithmetic was
changed, removed or disabled. The new fixture-only repairs preserve assertions:
observe pointerup before a consuming handler, use valid 0.1 shortcut increments,
and deliver CDP Shift bit 8 rather than Alt bit 1. Final ordered immutable SHAs
and exact closing CI totals are in the PDF. Code checkpoint 075afaf is green;
canon HEAD must receive its own closing CI check.

Migration gate remains closed. editor/js/project.js is byte-identical to the
run start: publication 17 at line 98, unsupported-schema rejection at line 153,
normalization to 17 at lines 306 and 308. Inventory coherence has not yet been
established across the remaining mounted paths above. Stop before wiring the
schema-less candidate codecs or changing this production door. When coherent
and green, retain the existing historical admission chain and transport the
whole authored inventory once with honest unknown-schema rejection. No runtime
legacy mode or compatibility branch is permitted.

Still required at that gated stage: complete before/after migration goldens for
every position-touching system, frozen standing traces as the before baseline,
and identical zero-pitch traces for the migrated schema 17 standing project.
New projects alone receive removable authored-color Z=0 ground. Existing
projects never receive migration-authored ground or floor. Existing planar
collider support is preserved, not replaced by a new volumetric stacking solver.

The immutable workflow directory at f61da6c contains only test-only ci.yml, no
branch deployment. Migration did not land and no live proof was attempted.
The third-run page-realm capture recipe remains the eventual proof recipe.
If main remains the deployment route, that proof waits for the separately
approved merge. Main is not touched or merged by this leg.


## 2026-12-12: Run twenty-five per-surface continuation inventory

This bounded source and mounted-acceptance leg does not open migration.
Two real source seams change: tile metadata/capture ownership in
editor/js/tiles-panel.js and paused owned-touch retirement in src/input.js.
The complete pre-run mounted test file remains an exact prefix. No old test,
frozen fixture or oracle arithmetic is removed, disabled or tolerance-relaxed.

Current additions by surface:

1. Tiles: 21 native rectangle cases at pitches 0, 0.4 and -0.6 exercise layer
   rename/removal, grid resize, invalid viewport plus cancellation, explicit
   cancellation/capture loss and panel disposal. Metadata closes the original
   stroke before cloning, using its original layer/grid. Cancellation admits
   no guessed event-zero cell. Remaining: real main-workspace tile Undo/Redo
   across layer ordering/resize and combinations of selection, invalid layout,
   capture and tool changes. The bounded count is not whole-panel certification.
2. Touch: 18 native two-pointer paused cases span layout retained/lost and
   end/cancel/capture-loss retirement. Paused begins and moves are ignored;
   owned releases cancel at their last admitted screen samples with retained
   target sets. Six actual standalone-player cases retire held touches through
   Return or invalid import and prove fresh input on another Start. Remaining:
   actual main-editor and detached preview pause/Resume/Stop multi-pointer
   sequences, surface replacement and additional mixed-owner transitions.
   No physical-phone proof is claimed.
3. Camera: three actual main-editor Play tests drive 121 loop states at each
   pitch through native follow, XYZ bounds and seeded shake, exact authored
   signed camera data, Pause, Stop, Undo and Redo. Independent graph parity
   runs the same production shared passes, not substitute physics. Remaining:
   target removal/missing-target fallback, resize during follow and shake,
   mixed camera action/zoom/history sequences and their detached/player mounts.
   The new fixtures require real activation gestures and isolate only the
   production frame callback; standing tests and audio guards stay intact.
4. Grouped transforms: 18 new native Rotate/Scale cases span positive-zero,
   negative-zero and subnormal parent inverses, three pitches and exact atomic
   refusal. These extend inherited shear and finite-overflow coverage without
   authoring Infinity/NaN or relaxing graph equality. Remaining: deeper nested,
   mixed singular/nonfinite composed planes and gesture capture transitions.

Inventory is not coherent enough to wire the production codec. Stop before
editor/js/project.js publication 17 at line 98, unsupported-schema rejection at
153 and normalization at 306/308. Its bytes remain equal to run start. The
coordinated schema-less candidates remain deliberately unwired. The gated
stage still needs one-time historical-chain migration through basis/authored
transport, honest unknown-schema rejection and before/after goldens for every
position-touching system, including the frozen standing project's identical
zero-pitch trace. Existing projects never receive migration-authored ground or
floor. New projects alone need removable authored-color Z=0 ground. Existing
planar collider support carries through; no volumetric stacking solver is added.

The inspected immutable workflow directory still contains only test-only
ci.yml. Migration did not land; no branch live proof is attempted. The supplied
third-run page-realm recipe remains the eventual deployed proof recipe. With
main as the deployment route, live proof waits for separately approved merge.
Main remains untouched. Final commit order, transient fixture failures and
closing CI counts are recorded in the build PDF rather than predicted here.
## December 12, 2026: run twenty-six bounded integration inventory

Thirty-nine appended mounted cases extend the standing inventory. The code
checkpoint passes 2,888 tests with no failures, cancelled, skipped or todo.
Final canon commits receive their own CI check; the build PDF records it.
No production source gap was exposed by these passing paths, so this leg
changes acceptance and canon only, not engine source or standing test bytes.

1. Tiles: three actual main-workspace native rectangle cases cover layer
   reorder, resize and a mixed selection/tool/layout/capture-loss path. Exact
   complete-graph Undo/Redo keeps distinct stroke and metadata edges; an actual
   Chromium process restart restores the final graph. This is zero-pitch main
   workspace acceptance. Remaining: broader layer ordering/removal/resize
   combinations with repeated ownership changes and a real pitched workspace
   view, not merely the already covered mounted-panel pitched matrix.
2. Touch: six actual main-editor native cases at pitches 0, 0.4 and -0.6 cover
   Pause release with layout retained/lost, Resume replacement, Stop retirement
   and fresh Play. Six actual detached receiveWorld cases run two popup realms
   each through corresponding pause/replacement/Stop sequences with exact
   authored preservation. Detached pointers are dispatched DOM events, not
   native browser touch or physical-phone evidence. Remaining: native detached
   delivery, page/fullscreen replacement, overlapping UI/canvas owners and
   richer mixed cancellation sequences across all runtime mounts.
3. Camera: six actual main-editor cases at the three pitches cover missing
   and worldStart-destroyed targets, seeded shake, timed zoom, canvas resize
   during shake and later zoom, authored offset edit, Pause/Stop and exact
   Undo/Redo. Each captures 121 complete graph/session/view states against an
   independent production-step graph. Remaining: late target deletion during
   follow, user zoom mixed with later camera actions and cross-mount history,
   including detached/player resize and fallback combinations. These are not
   migration before/after goldens.
4. Group transforms: eighteen native Rotate/Scale cases add two reflected,
   nonuniform ancestors around positive-zero, negative-zero or subnormal
   inverse planes, at the three pitches. Capture loss closes ownership and
   exact whole-group refusal preserves signed support data. Remaining: mixed
   finite-authored overflow/nonfinite composed planes at greater depth and
   transitions between valid and invalid parent inverses during a gesture.

This is not yet a coherent completed inventory. Production editor/js/project.js
remains byte-identical to run start: publication 17 at line 98, unknown-schema
rejection near 153 and normalization at 306/308 remain unchanged. The two
coordinated schema-less candidates are deliberately unwired. No automatic
migration, new-project ground or migration golden lands in this leg. The gated
stage still requires the historical migration chain, complete authored vertical
remapping, frozen before traces and identical migrated zero-pitch state traces.
New projects alone receive removable authored-color Z=0 ground. Existing
projects never receive a migration-authored floor; planar support survives.

The inspected workflow directory contains only test-only ci.yml. No branch
deployment or live migration proof exists in this leg. The third-run page-realm
recipe remains retained for the eventual deployed proof. With main as the
deployment route, that proof waits for the separately approved merge. Main is
untouched; green branch CI is not merge authorization.


## December 12, 2026: run twenty-seven bounded integration inventory

This leg repairs two real authoring source gaps: the actual workspace now reads
the current authored camera pitch, and grouped samples preflight live parent
planes before writing any selected root. Frozen poses cannot authorize a stale
inverse after another authoring door changes an ancestor. The preflight checks
finite parent entries and representable inverse basis vectors. No tolerance,
zero normalization, schema dispatch or alternate engine path is introduced.

Forty-five appended mounted acceptance cases extend, but do not certify, the
whole remaining inventory. The final full-suite outcome and immutable commit
order are recorded in the build PDF, not predicted by this entry. All original
mounted test bytes remain an exact prefix; no standing assertion is weakened.

1. Tiles: three actual main-workspace cases at pitches 0, 0.4 and -0.6 repeat
   rectangle/erase ownership through layer reorder, column resize, layer removal
   and row resize. Each stroke and metadata change has a distinct exact complete-
   graph Undo/Redo edge; an actual browser-process restart retains the graph and
   current pitch. The owning layer never becomes the next metadata target.
2. Detached input: six added cases deliver native contacts to the actual popup
   Chromium target, enter real fullscreen, release one paused pointer with layout
   retained/lost, Resume, Stop and replace the page realm before fresh input.
   receiveWorld is deliberately one-shot. Posting a second world into a retired
   module realm is not replacement; the fixture now reloads and rearms the real
   page. Exact authored graphs and listener-owned styles remain the boundary.
3. Overlapping input: six added real-canvas adapter cases combine two native
   contacts, overlapping screen UI buttons and underlying world hits. A paused
   release retires its own identity at its last admitted sample; a fresh release
   clicks only the topmost UI button once. Adapter replacement cannot inherit
   held contacts or UI starts. These are actual DOM adapters, not a claim that
   every whole-editor/player UI overlap sequence is certified.
4. Camera: three actual main-editor and three standalone file/raw/gzip cases
   combine late target destruction during follow, user zoom through the real
   wheel adapter, later authored camera actions, seeded shake and resize. Each
   compares 121 exact complete graph/session/view states with an independent
   graph using production passes. Main Pause/Stop/history and player Return and
   invalid-import retirement remain active. These are not migration goldens.
5. Group transforms: 24 native Rotate/Scale cases mutate a valid nested parent
   after pointerdown to positive zero, negative zero, subnormal or composed
   overflow planes at three pitches. All authored scalars stay finite. Atomic
   refusal retains the exact externally edited graph and independent signed
   support data; capture loss retires the gesture. The shared UI guard also
   protects Move, but this new transition matrix does not certify Move or every
   changing-valid-parent composition.

Remaining boundaries keep the inventory short of a coherent production cutover:
detached camera late-removal/zoom/resize traces and mixed cross-mount history;
richer UI visibility/removal/capture ownership combinations across whole runtime
mounts; further changing-valid-parent and mixed inherited overflow transitions.
Native Chromium delivery is not physical-phone or hardware fullscreen evidence.
A bounded passing matrix never silently promotes these whole surfaces to done.

Production editor/js/project.js remains unchanged: publication 17 at line 98,
unsupported-schema rejection at 153 and normalization at 306/308 remain closed.
The coordinated schema-less candidates stay unwired. No automatic historical
chain migration, authored vertical remap, new-project ground or before/after
migration golden lands here. Existing projects never receive migration-authored
ground or floor. New projects alone need removable authored-color Z=0 ground.
Existing planar support carries through; no volumetric stacking solver is added.

The inspected workflow directory still contains only test-only ci.yml. No branch
migration deployment or live proof is attempted. The supplied third-run page-
realm recipe remains the eventual deployed proof path. With main as deployment
route, live proof waits for the separately approved merge. Main is untouched.


## December 12, 2026: run twenty-eight bounded acceptance inventory

This leg repairs actual source gaps rather than promoting a focused matrix to
whole-surface completion. Grouped pointer samples previously checked current
parents but still applied a frozen inverse. workspace-tools now distinguishes
frozen angular source axes from the parent used for inverse conversion, and the
actual editor UI supplies each current parent after atomic preflight. The
standalone player now publishes UI clicks into its consumable runtime key
snapshot, matching the existing editor and detached mount contract.

Thirty new mounted cases extend the inventory. The closing build PDF records
immutable commit order and actual full-suite outcome; this entry does not
predict green. All pre-run mounted test bytes remain an exact prefix. Only this
leg's added fixtures are repaired. No standing assertion, frozen oracle data or
arithmetic is removed, disabled, tolerance-adjusted or zero-normalized.

1. Detached camera: three receiveWorld cases at pitches 0, 0.4 and -0.6 compare
   121 exact complete graph/session/view states. Late follow-target destruction,
   real wheel adapters, resize, admitted authored zoom and seeded shake share
   production passes with an independent graph. Pause/Resume rebases and Stop
   retirement remain asserted. New fixture rules must be accepted on editable
   scene nodes, not silently rejected on the noneditable Scene root.
2. Whole runtime UI: six editor/player cases at the same three pitches combine
   overlapping buttons, runtime visibility, removal/re-addition, capture loss,
   pointercancel and Stop/restart with a held identity. Editor Pause/Resume is
   included. Fresh hits fire only the topmost admitted owner. Exact authored
   snapshots and editor history remain protected. Start uses native Chromium
   activation; the UI sequences themselves use dispatched DOM PointerEvents.
3. Group transforms: eighteen native Rotate/Scale cases change valid ancestor
   translation, rotation or scale after pointerdown across the three pitches.
   Mixed nested compositions retain external edits, signed independent depth
   support and frozen requested world origins/source axes while converting
   through current inverses. Existing invalid-transition refusal cases remain.
4. Cross-mount history: three cases traverse three exact authored camera-history
   states with five Undo/Redo visits. Each visit enters actual editor Play and a
   fresh one-shot detached page, comparing 121 complete graphs per runtime.
   Three captured edges then enter actual standalone raw/gzip links with native
   Start. A real process restart retains the latest authored graph. Standalone
   replay follows the editor itinerary so its separate document cannot erase
   the history being measured. Instrumentation is rearmed in the new process.

This remains a bounded inventory, not a coherent production cutover. Remaining
boundaries include valid-changing-parent Move and valid reparent transitions,
broader depth/shear/scale compositions with mixed ancestor edits, UI visibility
and removal with native multi-contact capture across detached and whole mounts,
and richer editing/history interleavings beyond the captured camera edges.
Physical-phone, physical-wheel and hardware fullscreen proof is not claimed.

Production editor/js/project.js stays unchanged. Its publication, unsupported
schema rejection and normalization gate remain at the historical contract. The
schema-less coordinated candidates remain unwired. No automatic migration,
whole-inventory historical authored vertical remap, new-project ground or
before/after migration goldens are delivered. Existing projects never acquire
migration-authored ground or floor. New projects alone require removable
authored-color Z=0 ground. Existing planar support remains untouched; no new
volumetric stacking solver, dependency or alternate engine runtime is added.

The current workflow directory contains only test-only ci.yml, not a branch
migration deployment. No live migration proof is attempted. The supplied
third-run page-realm recipe remains the eventual proof path after the separately
approved merge if main is still the deployment route. Main is untouched and
merge authorization remains a separate owner decision after all gates are green.


## 2026-12-12: run twenty-nine current-parent and UI-owner workdown

The actual shared text UI source now gives each held press a disposable button
owner, not merely a reusable string ID. Successful replacement, removal or hiding
retires that owner's presses without retiring another button. Tokens are weakly
root-owned session state and never authored project fields. Editor, detached and
standalone players use the same production binding. The closing build PDF records
actual CI results, immutable commit order and any fixture repairs, not a predicted
green result in this inventory.

Forty-eight appended mounted cases extend the remaining boundaries. Every pre-run
test byte remains an exact prefix. No existing assertion, fixture oracle, frozen
arithmetic, signed zero or tolerance is changed, removed or disabled.

1. Valid-changing-parent Move: nine native cases at pitches 0, 0.4 and -0.6
   combine translation, rotation or scale edits after capture with current
   projected inverses, frozen requested origins and complete exact graphs.
2. Reparent transitions: nine native Move/Rotate/Scale cases use the actual state
   reparent door during a held gesture. Nine additional native Alt-Move cases
   drop through the actual viewport source path after valid destination ancestry
   translation, rotation or mixed depth/scale changes. Complete subtree data and
   independently signed support fields remain in the expected graph.
3. Mixed composition: nine native cases at the three pitches edit nested
   rotations, nonuniform mirrored scale, depth and ancestor origins together.
   These extend rather than replace existing finite-overflow and inverse-refusal
   proofs. Actual source conversion is checked through current parent rows.
4. UI lifecycle: six whole editor/player cases and three actual detached-popup
   target cases use concurrent native Chromium contacts. Remove/re-add, hide/show,
   per-pointer capture loss, fresh activation and held Stop share the repaired
   owner path; detached Pause/Resume is included. Explicit capture loss is a DOM
   event, not a physical hardware claim. Chromium touchEnd names changed contacts,
   so the new fixtures release the intended upper contact rather than its sibling.
5. Non-camera history: three cases edit actual inspector node X and mirrored
   Scale Z fields, visit five Undo/Redo states through real editor Play and fresh
   detached receiveWorld, compare 121 complete graphs per runtime, replay captured
   standalone raw/gzip edges in fresh documents and retain the latest graph after
   an actual browser-process restart. This is not a migration golden.

Inventory judgment: still not coherent enough for production migration. These
bounded matrices do not close every snap/grid and changing-parent composition,
every concurrent UI replacement/mount interleaving, or full-graph history across
reparent, tile/catalog, preset and mixed authored edits. Further source gaps must
be repaired when those actual mounted paths expose them, not certified by focused
headless passes. The new cases do not erase these boundaries.

editor/js/project.js is not changed in this leg. Historical-chain schema 17 and
older migration into 18, whole-inventory authored vertical remap, before/after
goldens and new-project-only removable authored-color Z=0 ground remain closed.
Migration must never author ground or floor for an existing project, regardless
of when any other gate opens. Unknown-schema rejection stays honest. Existing
planar collider support is retained; no new volumetric stacking solver, legacy
runtime flag, compatibility engine branch or dependency is introduced.

The inspected workflow directory contains only test-only ci.yml, no branch
migration deployment. No live migration proof is attempted. The supplied
third-run page-realm recipe is retained, not rederived. If main remains the
only deployment route, live proof waits for the separately approved merge.
Main is not edited or merged in this leg.


## December 12, 2026: run thirty bounded acceptance inventory

The actual shared screen-UI source now leases one binding per canvas. A new
binding retires previous listeners and contacts before mounting. Late cleanup
cannot retire its successor. Separate canvases remain independent. These weak
session owners never enter authored data or the project codec. The per-button
ownership repair from the preceding leg remains distinct and unchanged.

Thirty appended cases extend, but do not certify, the remaining surfaces:
1. Three focused contracts cover same-root and different-root canvas replacement,
   late cleanup, final disposal and independent canvases sharing one graph.
2. Six Chromium cases combine native concurrent contacts, same/different roots,
   held-contact remount, one-button replacement, fresh activation and final
   disposal at pitches 0, 0.4 and -0.6. They mount the actual shared binding on
   a browser canvas and consume snapshots through production stepPlay. They are
   not whole editor/player/detached runtime-mount lifecycle certification.
3. Nine square and nine isometric native Move cases enable a 7.5 grid after
   fixture creation and edit parent translation, rotation or scale during capture
   at the same three pitches. Complete exact graphs compare live projected
   inversion and canonical placement against the actual code door. Node magnet
   attraction is disabled in this bounded matrix, not silently certified.
4. Three native Alt reparent plus mirrored Scale Z history itineraries extend
   actual main-editor authoring, five Undo/Redo visits, editor Play and detached
   receiveWorld traces, raw/gzip standalone edges and actual process restart.
   Exact full graphs, not only the edited node, are the history payload.

The build report records actual CI counts and outcomes, not a prediction here.
A newly added remount fixture initially expected session variable values to
rewrite authored variable starts in exact JSON. Only that new assertion is
corrected: untouched first-root authored data must remain identical when the
replacement uses another root. All prior test bytes remain exact prefixes.
No standing test, frozen fixture, oracle arithmetic or signed zero is changed,
removed, skipped, disabled or tolerance-relaxed.

Inventory judgment remains insufficiently coherent for production migration.
Remaining boundaries include magnet/grid and changing-parent compositions beyond
this matrix, whole-runtime UI replacement and mount interleavings, and full-graph
history across tile/catalog edits, presets and further mixed authoring. Passing
bounded cases never discharge every composition or authoring door. Repair actual
source gaps as the next mounted surfaces expose them.

Production editor/js/project.js is not rewired. Historical stepping to 18, the
whole-inventory authored vertical remap, standing-workspace zero-pitch equivalence
and all before/after migration goldens remain closed. Existing projects must
never receive migration-authored ground or floor. New projects alone still need
removable authored-color Z=0 ground. Unknown schemas remain honestly rejected.
Existing planar support remains; no new volumetric stacking solver, dependency,
engine legacy flag or compatibility runtime branch is introduced.

The inspected workflow directory contains only test-only ci.yml, not a branch
deployment. No live proof is attempted. The supplied third-run page-realm recipe
is retained without rederiving it. If main remains the deployment route, live
proof waits for the separately approved merge. Main is untouched. Green CI alone
is never merge authorization.


## December 12, 2026: run thirty tile-history continuation

Three additional cases bring this leg's appended acceptance count to thirty-three.
At pitches 0, 0.4 and -0.6, the actual main-editor Tiles dock changes map columns
and layer order. Independent full-project expected edges preserve cropped cell
rows, signed depth and all unrelated graph data. Five Undo/Redo visits then use
the existing editor Play, detached receiveWorld, raw/gzip standalone and real
browser-process restart itinerary. This extends tile geometry and layer history;
it does not certify catalog mutation, presets or every mixed history sequence.

The new native reparent history fixture now supplies an explicit exposed browser
viewport and checks both drag endpoints against the actual canvas before input.
A native Alt press must open the actual workspace transaction. A hidden or
out-of-viewport destination is not evidence of a failed reparent implementation.
These platform preconditions do not change authored math or relax exact graph
assertions. The build report retains red intermediate counts and actual outcomes.
No pre-run test is edited or disabled. Migration and merge gates above stay shut.


## December 12, 2026: run thirty-one bounded catalog and placement workdown

Two production source boundaries are repaired in this leg. Asset retirement now
visits inline sequence births and preset-owned captured graphs, recursively,
without changing native coordinates or unrelated appearances. Magnetic placement
now derives bounds at the absolute requested origin instead of carrying prior
sample cancellation through translated bounds. The build report records exact
commit order, immutable readback and actual CI outcomes, including red checkpoints.

The appended acceptance remains per surface, not a whole-cutover certificate:
1. Magnetic square Move: nine native Chromium cases at pitches 0, 0.4 and -0.6
   combine grid 7.5, enabled attraction, stationary target changes and live parent
   translation, rotation or scale. Complete graphs and code-door parity remain
   exact; moving roots must never attract one another. Attraction uses a broad
   threshold of 1000. Threshold boundaries and every modifier composition are
   not certified by this matrix.
2. Magnetic isometric Move: nine corresponding native cases exercise the diamond
   grid with the same changing ancestry and target contract. The initial square
   matrix exposed exact negative-pitch discrepancies; no assertion is relaxed.
3. Catalog mutation: three complete mounted history itineraries rename and remove
   an image referenced by nodes, nested inline sequence births and preset-owned
   templates. Five Undo/Redo visits compare full graphs, editor Play and detached
   traces, standalone raw/gzip admissions and real browser-process restart.
   Three focused contracts supplement this path with exact recursive retirement,
   missing-identity no-op and repeat-removal idempotence.
4. Presets: three mounted rename and explicit source-loading itineraries retain
   signed-zero native Z queue actions through the same full history and runtime
   doors. This is not every preset creation, update, deletion or birth sequence.

Inventory judgment: still insufficiently coherent for automatic production
migration. Broader magnet/grid threshold, modifier and changing-parent mixtures,
whole-runtime UI replacement/mount interleavings, and additional mixed histories
across reparenting, tiles, catalog edits and presets remain. These appended cases
do not erase prior inventory boundaries. Further demonstrated source gaps must be
repaired at their real authoring and mounted paths.

editor/js/project.js stays unchanged. Historical-chain stepping from schema 17
and older to 18, whole-inventory vertical remap, migration before/after goldens
and the new-project-only removable authored-color ground remain closed. Existing
projects must never receive migration-authored ground or floor. Unknown-schema
rejection, exact signed zero, zero-Z identity, frozen canonical oracle arithmetic
and existing planar support remain binding. No compatibility engine branch,
legacy runtime flag, dependency or new volumetric stacking solver is introduced.

No merge or main edit is authorized. Live proof is conditional on a branch
migration deployment and is not supplied by ordinary test CI. If main remains
the deployment route, the retained third-run page-realm recipe waits for the
separately approved merge. The closing report states the verified deployment gate.


### Run thirty-one continuation: repeat-sample contracts and fixture admission

Two focused magnetic cases supplement the mounted matrices by repeating identical
absolute candidates on square and isometric grids through a mirrored, rotated
parent. Stationary targets and independent signed depth remain exact. These do
not substitute for native input or whole-runtime composition proofs.

The new preset fixture initially supplied scaleBy X=-1, which is invalid:
multiplicative factors must be finite and positive. Only that new factor becomes
0.75. The existing mirrored authored parent scale remains. No production rule,
standing test, frozen oracle, tolerance or signed-zero policy is relaxed.

The first source-repair checkpoint after absolute magnetic bounds is green:
3,068 tests pass, zero fail, cancelled, skipped or todo. Earlier red checkpoints
are retained in the build report. Later preset and closing-head results are
reported there from actual CI, never inferred from this checkpoint. The overall
inventory and migration gates above remain closed.


### Run thirty-one continuation: repeated Play world initialization

The preset history path exposed three exact frame-one mismatches after the
positive-factor fixture correction: 3,073 tests, 3,070 pass and three failures.
The editor's persistent loop had already initialized its clock on an earlier
world. Replacement Play worlds could therefore miss their zero-time shared pass.
The actual editor source now gives each fresh preview one zero-time worldStart
before elapsed fixed steps, including draw-only rebase frames. This changes no
project codec or authored coordinates.

The same three newly appended preset cases now include immediate source and
loaded-preset colors, independently exercising frame zero as well as queued
movement at frame one. First-difference diagnostics retain exact full-graph
comparisons. No pre-run test, frozen baseline or arithmetic is edited. Final CI
results belong in the build report; these changes do not predict green or close
the remaining inventory, migration, deployment or separate merge gates.


## December 12, 2026: run thirty-two cancellation and mounted inventory

The exact paused native touch cancellation case from the previous leg is repeated
in twenty-four independent browser sessions without retries. At the restored
checkpoint, all twenty-four pass in the full 3,097-test suite with zero failures,
cancelled, skipped or todo. The earlier failure was not reproduced. No cause or
justified runtime source repair is established. Paused owned-pointer retirement
is synchronous once its handler runs and has no successful-inverse admission
gate. queueTouch still calculates nullable world metadata. Browser delivery
ordering relative to the DevTools acknowledgement remains unproven.

An intermediate edit used a truncated source-helper response and caused a syntax
failure. Full immutable range reads restored all 382,422 original test characters
as an exact prefix before the passing checkpoint. No original assertion, fixture,
frozen arithmetic or signed zero remains removed or changed. The build report
retains the bad commit, repair and actual red counts rather than concealing them.

The appended real mounted acceptance inventory is bounded, with closing results
recorded in the build report rather than predicted here:
1. Magnetic Move: seventy-two native cases combine thresholds 0, 0.125 and 8,
   plus threshold 1000 with Control held, square and isometric grid 7.5, pitches
   0, 0.4 and -0.6, and changing parent translation, rotation or scale. Native
   pointer release samples the final position and modifier. Complete graphs,
   independent signed depth and moving-root target exclusions remain exact.
   Zero threshold and Control disable attraction, not the grid. Positive guides
   must remain inside the inclusive threshold. This does not certify every
   modifier transition, threshold tie or hierarchy composition.
2. Whole-runtime UI: six actual editor/player cases carry two held native contacts
   across Stop or Return and replacement Play or Start before releasing them.
   A fresh world must reject old releases, retain the retired click state,
   accept new individual contacts and preserve authored history. The itinerary
   also retains removal/replacement, hide/show and pointer-local capture loss.
   Detached replacement and every asynchronous mount interleaving remain outside
   this bounded addition.
3. Mixed catalog and preset histories: three pitch cases add actual preset rename
   between image rename and recursive image removal. Four exact authored edges
   receive seven Undo/Redo visits, real editor Play and detached traces, raw/gzip
   standalone admission and browser-process restart. Short nested birth timers
   in this new fixture require real runtime graph growth, not inert templates.
   This does not complete every reparent, tile, catalog, preset and edit mixture.

These paths use the existing production controls, native input and shared runtime,
not a substitute engine. No new runtime source repair is claimed by these tests.
Inventory judgment remains insufficiently coherent for automatic migration.
Further threshold/modifier transitions, detached whole-runtime replacement and
further mixed authoring histories remain, as do any genuine faults exposed by CI.
Passing a focused test or this bounded matrix does not certify a surface complete.

Production editor/js/project.js stays unwired. Historical schema stepping to 18,
whole-inventory authored vertical remap, exact before/after migration goldens and
new-project-only removable authored-color Z=0 ground remain closed. Existing
projects must never receive migration-authored ground or floor. Unknown-schema
rejection, signed zero, zero-Z identity, frozen canonical arithmetic and existing
planar support remain requirements. No compatibility engine branch, dependency or
new volumetric stacking solver is introduced.

The inspected workflow directory contains only test-only ci.yml, with no branch
migration deployment. Live proof is not attempted. The supplied third-run
page-realm recipe is retained, not rederived. Main is untouched and no merge is
authorized by green CI. Live proof waits for the separately approved merge if
main remains the deployment route.


### Run thirty-two continuation: detached replacement and fixture contracts

Three additional native-popup cases extend held-contact replacement to the actual
detached receiveWorld door at pitches 0, 0.4 and -0.6. Stop and replacement occur
before the held contacts release. A fresh graph must reject those releases,
accept new individual contacts and retain the retired complete graph exactly.
This extends the earlier editor/player addition; it does not certify every
asynchronous or concurrent replacement schedule across the three doors.

The magnetic checkpoint is green: 3,169 tests pass with zero failures, cancelled,
skipped or todo, including all seventy-two new threshold/modifier cases. All
three mixed catalog/preset birth histories pass in their first full run, but that
run remains red on the six newly added editor/player replacement cases. The
closing build report records full counts and the later corrected results.

Those new replacement fixtures had two broken assumptions, not an established
production fault. Their DevTools touchEnd command named the lower contact while
asserting the upper button result. The corrected command names the upper contact;
the exact U then UL assertions remain. Their frame interceptor also ignored
cancelAnimationFrame. A stopped standalone loop therefore left a stale callback
in the test queue alongside the replacement loop. The new fixture now uses
unique negative handles and a cancellable Map while preserving the one-pending-
frame assertion. Native platform callbacks retain their original scheduling and
cancellation. The same ended-contact correction applies only to the new detached
replacement cases. No pre-run test or runtime source is changed for these fixes.

The full original test bytes and canon prefixes remain exact. The malformed first
intermediate replacement is audited as 458,439 characters with retained portions,
not misreported as a simple truncation. Its syntax failure and exact restoration
remain in the build report. No runtime repair is claimed without evidence.

Inventory and release gates above remain closed. Further threshold/modifier
transitions and mixed reparent, tile, catalog, preset and edit histories still
need coherent mounted acceptance. Production migration, new-project ground,
migration goldens and branch live proof are not delivered by this continuation.


### Run thirty-two continuation: detached documents admit one world

The corrected full checkpoint has 3,181 tests, 3,178 pass and three failures,
with zero cancelled, skipped or todo. Only the three new detached replacement
cases fail, at their fresh-graph assertion. The editor/player replacement cases
and all mixed recursive-birth histories pass at that checkpoint.

The detached fixture had assumed that a second world message after Stop would
replace a world in the same document. Actual editor/play.html deliberately
removes receiveWorld after one snapshot and instructs the editor to open a new
preview after Stop. That one-admission contract is retained. Only the new fixture
now navigates the popup to a fresh document, waits for its real ready message and
uses the existing admission path. The native contact sequence crosses that actual
document boundary. Fresh graph identity, absence of phantom clicks, new contact
activation and exact retained retired-graph assertions remain. No same-document
second-message replacement is claimed or added to production.

This is a correction to the new acceptance itinerary, not a runtime repair or
relaxed assertion. Closing results remain in the build report. All earlier
inventory, migration, new-ground, deployment and separate merge gates remain.


## December 12, 2026: run thirty-three live modifiers and mixed histories

The mounted inventory advances through the real editor sources, not a new
placement implementation. editor-ui.js samples Control in moveSample and again
on pointerup, while Alt reparent admission is frozen at pointerdown. No source
repair is justified by passing cases alone. Closing CI belongs in the build report.

1. Seventy-two native Move cases use masks [0,2,0], [2,0,2], [0,1,8,4,0]
   and [2,15,2,0,2]. Each intermediate native sample compares the complete graph
   against the frozen-pose code path through the live parent inverse. Control
   suppresses attraction; releasing it restores nonempty guides. Alt admitted
   after pointerdown, Shift and Meta must not turn Move into reparenting. Square
   and isometric grid 7.5, threshold 1000, pitches 0, 0.4 and -0.6, and changing
   translation, rotation and scale retain signed depth and moving-root exclusion.
2. Thirty-six more native cases flip Control only on release, at a point distinct
   from the last move. Both release-to-attract and release-to-suppress compare
   exact complete graphs. This converts that previously unproved event boundary,
   not every magnetic threshold tie or simultaneous settings/target mutation.
3. Three mixed authoring cases combine image rename, preset rename, recursive
   asset removal, native Alt reparent, tile column resize, layer reorder and
   inspector Scale Z in one history. Eight exact authored edges receive fifteen
   Undo/Redo visits. Every visit executes recursive births and compares 121 full
   states in real editor and detached runtimes. All eight edges also cross raw
   or gzip standalone admission after actual process restart. The authored
   catalog/tile/inspector expectations are independent data edits, while the
   reparent expectation uses the public code-parity operation on a separate graph.

All pre-run test bytes and canon prefixes remain exact. No existing assertion,
fixture, frozen arithmetic or negative zero is changed, removed or disabled.
No production codec, runtime source, dependency or engine compatibility branch
is added by this bounded mounted leg. Native means Chromium delivery, not a
physical-device or pixel proof. The cancellation repetitions remain unchanged.

The migration gate remains closed pending coherent acceptance of the remaining
inventory. In particular this leg does not cover a mixed Undo followed by a new
edit that truncates Redo, or preset loading after hierarchy/tile changes followed
by recursive catalog retirement. Magnetic threshold tie ownership during live
modifier/target changes also remains outside this bounded addition. Passing the
new cases cannot certify those distinct paths. Any demonstrated source gap must
be repaired before a later gate judgment.

editor/js/project.js remains at schema 17, including its existing older-schema
chain and honest unknown-schema rejection. The candidate codecs remain unwired.
Schema 18 whole-inventory conversion, exact migration before/after goldens and
new-project-only removable authored-color Z=0 ground do not land. Existing
projects receive no migration-authored floor. Signed zero and zero-Z identity,
existing planar support and full code parity remain binding. Main is untouched.

The inspected workflow inventory contains only test-only ci.yml. No branch
deployment or live proof is attempted. The supplied third-run page-realm recipe
is retained without rederivation. Live proof waits for the separately approved
merge while main remains the deployment route. Green branch CI is not merge
authorization.


### Run thirty-three continuation: mixed Undo and a new authoring branch

Three further pitch cases start from the seven-edit mixed itinerary, Undo the
inspector scale and tile-layer reorder, then rename a preset on that earlier
edge. The abandoned Redo branch must be disabled and its control must not change
the complete authored graph. Seven surviving edges receive thirteen Undo/Redo
visits, recursive-birth editor/detached traces, raw/gzip standalone admission and
process restart. This converts the specific mixed Undo/new-edit boundary named
above, not all branched authoring histories. Closing CI remains in the report.

The remaining gate boundaries are now preset loading after hierarchy and tile
changes followed by recursive catalog retirement, and magnetic threshold tie
ownership during live modifier/target changes. The earlier linear and newly
branched itineraries do not certify these paths. Production migration and its
goldens remain closed; no codec or runtime repair is inferred from tests alone.


### Run thirty-three continuation: loaded presets after hierarchy and tile edits

Three additional pitch cases defer recursive image retirement until after native
reparent, tile column resize, layer reorder, inspector Scale Z and loading the
preset into the source rule for editing. Nine authored edges receive seventeen
Undo/Redo visits, 121-frame complete editor/detached traces, all-edge standalone
raw/gzip admission and actual process restart. The loaded action tree is checked
against independently copied preset data. Recursive image retirement is checked
against an independent traversal through the whole authored envelope.

This narrows the concrete preset-loading boundary above. The gate judgment is
still not coherent enough to wire production migration: the mounted matrix does
not yet settle magnetic equal-distance target/anchor ownership while modifiers
and target geometry/order change during the same gesture. Existing threshold
and live-modifier cases compare the public placement path but do not isolate
that simultaneous tie boundary. It must not be inferred from a green aggregate.

The run adds 117 cases across five test knots. The full pre-run 430,330-character
mounted file remains an exact prefix. Closing full-suite results, all immutable
commit SHAs and any red checkpoints belong in the build report. No passing claim
is made here before CI. No production codec, runtime source or main change is
part of these additions. The migration, new-project ground, exact migration
goldens, live branch proof and separate merge gates remain closed.


### December 12, 2026: run thirty-three cancellation red checkpoint

The standing twenty-four-case cancellation tripwire reproduced the intermittent
symptom in checkpoint 1545, commit 2f66c30441e6159ac815e85f586df28f81842df6.
That full run has 3,298 tests, 3,297 pass, one fail and zero cancelled, skipped or
todo. Repetition 20, pitch -0.6, layoutLost false, ending cancel fails at
mounted-browser.test.js:3698 with activeCount 2 rather than 0. No new run
thirty-three acceptance case fails in that checkpoint.

The immediately surrounding full checkpoints 1544 and 1546 each pass all 3,298
tests with no failures, cancelled, skipped or todo. Test and runtime source are
identical across these documentation checkpoints. No workflow rerun was used to
replace the red evidence. The earlier not-reproduced verdict no longer describes
the complete observation history: the symptom is now reproduced, with cause
still unproven. The failed sample has no native callback-order trace, so neither
a delivery-before-acknowledgement assumption nor a specific runtime fault is
established. No production source repair or test relaxation is claimed.

Remaining acceptance gates now explicitly include this native cancellation
ordering/retirement investigation and magnetic equal-distance target/anchor
ownership during simultaneous live modifier and target changes. All twenty-four
original repetitions, their exact assertions, frozen baselines and signed zero
remain intact. The 117 new cases pass at the full green checkpoints, but cannot
certify these remaining boundaries. Production migration, migration goldens,
new-project ground, live proof and merge remain closed. Final documentation-head
CI and the retained red evidence are reported together in the build report.

## Daily reports: 2026-12-12

Added daily-report/ for simple-terms project status reports, written only when the owner asks. Each day's file is named report-<date>.md, with <date> in YYYY-MM-DD form, one file per date and no version numbers anywhere. Reports explain what the project currently is and has and its current features for a non-coder, with no jargon, no test counts as the main story, and no em dashes or en dashes. The folder starts with README.md only; no dated report was created today.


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

## December 13, 2026: run thirty-eight recursive proof and closed gate

The per-surface source audit now separates old authored input, old persistence,
prepared canonical payload and actually admitted runtime. The whole-inventory
canonical save/reload map is not complete; the table names remaining work.

A new native recursive positional-birth golden records thirteen exact shared
Play frames and separate identical raw/save/resave strings. Fresh Chromium
process capture is required. The appended test checks frozen old leaf rejection,
lossless axis transport, dormant preset zero signs, actual native editor startup
and real mounted recursive Play/Stop. Trusted browser input supplies the Play
activation; the initial DOM click probe stalled at the audio-gated start.
Native diagnostics pass 57 of 57 in run 49080541668, including the retained
24 cancellation tripwires. Final branch full-suite results are in the report.

Two mistakes in the new test were corrected without weakening any existing
test: worldStart is not a per-birth hook, and DOM click is not native activation.
Ordinary after triggers run born descendant actions. The frozen old graph
remains valid old data but its dx/dy leaf is not native dx/dz. This is not
permission to bypass the missing whole-project migration boundary.

Next: finish every chart-labeled canonical persistence row, prove coherent
old-source editor replay including the standing startup diagnostic, and only
then judge automatic migration. The old standing diagnostic remains false.
No schema publication, production codec, new-project ground, migrated floor,
compatibility engine path, dependency or new stacking solver ships here.
Only test-only ci.yml was found, so no branch live proof is attempted. Main,
daily-report/ and the immutable standing workspace remain untouched. Merge
requires the separate owner decision after the entire contract is green.

### Run thirty-eight CI evidence clarification

The 24 standing repeated paused cancellation cases belong to the full suite
in mounted-browser.test.js, not the narrower native-diagnostics job. All 24
passed at 935aec4c1979589eda71ff53230fa931af8e1e6a in run 49081029328.
That run reports 3355 full-suite passes, zero failures, and separately 57
native-diagnostics passes, zero failures. The native job includes eight passive
cancellation repetitions and one forced callback-entry ownership control.
Neither green result closes the migration gap or the intermittent-question
boundary by itself. This clarifies the earlier sentence about which job holds
the standing cases; no assertion or synchronization was changed.

## December 13, 2026: run thirty-nine persistence map milestone

Measured, chart-labeled canonical save/reload controls now cover four additional
surface groups: nested transforms, painted tiles and existing planar colliders,
picking/depth ordering, and dynamic camera configuration/commands. Four frozen
Chromium maps total 205140 UTF-8 bytes. Native measurement passed 61 diagnostics
with zero failures in run 49087818989, job 150997301669. Complete golden text and
strict numeric replay are required, including both zero signs and fresh browser
processes. Final full-suite results are recorded in the build report.

This does not close production migration acceptance. All ten measured old-source
comparisons are false, and actual old editor startup still observes Wall at
{x:200,y:200,z:0} rather than {x:200,y:0,z:-200}. Fourteen production rows remain
open in tests/position-before-inventory.md. The remaining work includes persisted
placement, authored camera commands, force/servo, animation/variables, movement
and births, joints/compound support, recursive catalogs, motors/recipes, active
hinge, variable scheduling and whole-workspace startup under one real acceptance
contract. Native controls must never be substituted for those old-source proofs.

The next gate is still coherent old-source production replay with exact zero-Z
identity, before changing the production codec. Automatic migration, new-project
ground and deployment are not shipped by this leg. Existing projects receive no
floor. Main, daily-report/, standing workspace, frozen oracle and existing tests
stay unchanged. Merge and live proof remain separately approved future work.

## December 13, 2026: run forty partial persistence and admission checkpoint

Shipped four further chart-labeled frozen controls: placement/snapping,
physics/gravity/servo, authored animation/variable rules and authored move/birth
rules. Their exact goldens total 185232 UTF-8 bytes including final line feeds.
Every envelope and runtime leaf is compared without tolerance or signed-zero
normalization. The move/birth map retains literal process-owned queue identities
across four genuine fresh Chromium processes. Existing frozen data and arithmetic
remain intact. The inventory records byte counts, hashes and measurement jobs.

Eight of fourteen groups now have measured native persistence controls. The six
still lacking new capture maps are joints/compound support, recursive presets,
motors/recipes, active hinge, variable scheduling and workspace startup. The next
capture leg must build those maps, not infer them from native positive controls.

A frozen fourteen-row diagnostic now exercises actual old-source production
admission without a shim. The initial observation records 24 cases, 21 accepted,
zero canonical initial-pose matches and three explicit rejections. A further
observation adds the persisted authored animation and move/spawn graphs while
retaining the original test. This is initial-door evidence, not whole-inventory
dynamic runtime acceptance. All fourteen production migration rows remain open.

The actual mounted startup still reports the old Wall position, not its canonical
XZ position. project.js 306/308 normalizes without basis transport and 321 copies
old transforms directly. Old recursive presets reject at 281; old move data meets
the native grammar at 268/285; vertical old sliders fail src/joints.js 113-117.
No production semantic is changed here. Before editing the production codec,
finish the whole-inventory authored/runtime contract and prove zero-Z bit identity.
Only then may the existing migration gate be reconsidered. No existing project
may receive a floor. New-project ground remains unimplemented in this leg.

Native failure evidence remains part of the result: a run had 59/63 pass, three
pre-DevTools launch failures and one new force-harness signed-zero transport
failure. Exact text transport and serial CI execution yield successful native
repeats without weakening existing assertions or deadlines. Neither a repeat nor
this checkpoint establishes that native delivery synchronization can never fail.
No pre-run test is removed, disabled or edited. The workflow remains test-only,
main and daily-report/ stay untouched, and live proof waits for the separate
merge decision after coherent runtime, migration and adapted acceptance are green.

## December 13, 2026: run forty-one capture maps and retained gates

Six new chart-labeled map paths now distinguish source envelopes, persistence,
independent native controls and mounted startup. Joint/contact, motor/recipe,
active-hinge, variable-scheduling, recursive-preset and workspace goldens retain
complete observation bytes. Each new test uses exact fixture text and genuine
Chromium process recapture. Native controls are not old-project migration proof.
The existing eight persistence-control groups remain unchanged.

A stronger same-source prepared-envelope experiment initially failed two checks.
Full Actions 49098066651 native job 151029570236 traces show zero strict numeric
leaf differences, but thirteen hinge referenceAngle property-order differences
per failing case. The new test's assumption that two production constructors
insert keys in the same order was broken. The correction compares exact numeric
structure with Object.is, preserving both raw record orders in the observations.
The original failure is committed as position-prepared-replay-order-evidence.json.
No frozen oracle arithmetic, fixture data, production implementation, prior test,
assertion deadline or zero sign is changed to make this observation pass.

Whole-inventory old-source dynamic production equivalence is still unproven.
Do not wire the production basis transport, automatic migration, new defaults or
floor policy from these controls alone. The source door and slider/grammar stops
remain exactly where run forty diagnosed them. No existing project gets a floor.
No legacy flag, compatibility branch, genre logic, dependency or new volumetric
stacking solver is introduced. Existing planar support remains untouched. Only
test CI exists, so live proof waits for the separately approved merge. Main and
daily-report/ remain unchanged. Closing counts belong to the build report, not
an inferred success from a narrower native repeat.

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


### December 13, 2026: actual old-door dynamic diagnostic, not migration readiness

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


### December 13, 2026: run forty-three safe contract checkpoint

Shipped: an eighteen-check audit over all fourteen frozen authored source
groups, twenty-six observations, recursive captured births, source immutability,
unknown-schema rejection and the standing workspace hash. CI runs the audit
before the unchanged passive native diagnostics. Full immutable readback is
required after each commit. No original test is removed, disabled or relaxed.

The measured native nested control already publishes schema 17, just as its
old source does. Reapplying old transport to its canonical Wall moves
{x:200,y:0,z:-200} to {x:200,y:-200,z:-0}. This witnesses the repeated-transport
hazard of an admission-only patch with the existing serializer. It does not
establish a complete dynamic contract or make migration safe.

Next production knot: prove a coordinated chart-labeled persistence boundary
against frozen before-traces and canonical controls without double transport,
then replace the actual admission pose-copy and old grammar stops. Include the
vertical slider axis before native joint validation, recursive dx/dy presets,
conditioned reads, authored animation and owner-local births. Retain exact
zero-Z identity and both zero signs. Adapt historical observation harnesses
without rewriting their frozen evidence into successful acceptance fixtures.

No production row closes at this checkpoint. Camera, editing, native picking
and draw order, tile/support equivalence and mounted wall-clock execution stay
separate from fixed Play samples. Migration, schema publication, new-project
ground and live proof remain gated. Existing projects receive no floor. Main
is not merged, daily-report/ is untouched, and only test CI is present. The
paused cancellation failure at mounted-browser.test.js 991 remains unexplained
regardless of clean repeats. Closing counts and exact SHAs are in the report.

### December 13, 2026: run forty-four prospective paired boundary

The isolated candidate now pairs old authored admission with canonical schema
18 publication. Seventeen checks cover fourteen groups and twenty-six frozen
sources, including exact poses, signed zeros, idempotent canonical admission,
Wall reload and save/resave identity. Fresh Chromium replay adds 76 movement
and birth frames with literal queue identities and ten force/servo observations
against unchanged independent committed goldens. Actions 49149235878 candidate
step passes 19/19. This proves the candidate slice, not production cutover.

Before wiring, replace the temporary native-validator envelope adapter with
the coherent production boundary and adapt only observation assumptions that
are actually invalidated, retaining their raw before evidence. Close complete
dynamic scope for all fourteen inventory rows, including edited hierarchy,
camera execution, paint/support, picking/draw order, contact and angular frames,
conditioned scheduled callbacks and mounted startup. project.js 98, 268/281/285,
312/313 and 321 plus joints.js 113-117 are still unchanged production stops.

Shutdown process telemetry preserves the exact assertion and 5000ms deadline.
The first dedicated observation passes 36/36 with no forced process exit, but
the prior failure remains intermittent and unexplained. No test assumption is
repaired without a reproduced observation. Passive paused-touch diagnostics
still repeat three times unchanged; the older cancellation red remains open.

Migration and new-only removable ground remain gated. Existing projects never
receive a floor. No runtime legacy flag, genre knowledge, dependencies, new
volumetric stacking solver, main merge or daily-report/ change is introduced.
Closing CI counts, shutdown and cancellation observations belong to the report.
