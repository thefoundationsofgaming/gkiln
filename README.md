# gKILN — The Gaming Kiln

You can wake worlds

gKILN aims to be a browser-based game engine for everyone. Non-coders will have a visual editor, and coders will have the same power in script. Both will use the same engine, built entirely in-house.

**Status: first stone, nothing playable yet.**

Designed and Made by Relic & Ember Studios

The founding canon is in [DESIGN.md](DESIGN.md).

## Walking skeleton

The pre-canon walking skeleton runs a minimal frame loop, scene node, and Canvas 2D renderer. Open the [live demo](https://thefoundationsofgaming.github.io/gkiln/demo/) to watch the engine move a single shape.

Editor shell v0: https://thefoundationsofgaming.github.io/gkiln/editor/

Projects v0: autosave in the browser, plus .gkiln export and import.

Play Loop v0: Play/Stop runs a disposable preview world, with movement as the first system and Drift and Bounce as its first behaviors.

Editor redesign v0: a professional docked layout, four working scene tools, and a warm dark theme built on named CSS values.

Movement behaviors persist in `.gkiln` files (schema 2); schema 1 files still import and upgrade without behaviors.

phase 5 step 1: When-then rules respond to touch or world start with change color, destroy, stop, reverse, or push; projects save as schema 3.

phase 5 step 2: Key press rules support all physical key codes in held and tapped modes, independent of keyboard layout. The rule shape was built to grow: this adds an event kind, and schema 3 is unchanged.

## Behavior library, phase 5

Select a node and use the Behaviors section of the Inspector to attach, edit,
or remove each behavior. Choose a target node for Seek or Follow, then press Play.
Changes during play only affect the disposable scene. The same behavior records
persist in the existing project format.

| Behavior | Settings and effect |
| --- | --- |
| Wander | `speed` in units per second and `turn` in radians per second for a smoothly varying heading. |
| Seek | `target` node ID and `speed` in units per second; stops at the target without overshoot. |
| Follow | Seek settings plus trailing `distance` in world units; stays put when within that distance. |
| Pulse | `speed` in cycles per second and fractional `amount` from zero up to but not including one; oscillates around the starting XY scale. |

Pulse runs in the movement pass with the other behaviors, so scale is set before
collision, rules and rendering. Seek and Follow do nothing if their target is
unset, missing or the same node. Stop and Reverse rules still apply to Drift and
Bounce velocity; Push still adds or changes velocity independently.

Scripts use the same API as the inspector. With an editor state and two attached
nodes, use `target.id ??= crypto.randomUUID()`, then
`state.attachBehavior(node, { kind: 'seek', target: target.id, speed: 80 })`.
Call attach again with the same kind to edit it, or call
`state.detachBehavior(node, 'seek')` to remove it. Headless scripts can also
attach the same plain records under `node.behaviors[kind]`.

## Imported images

In Assets, choose **Import image** and select a PNG, JPEG, GIF, WebP, or SVG. Edit the name beside an image to rename it, or choose Remove to clear it from the project and from all nodes wearing it. Select a node and choose the image under **Appearance**. Choose **Plain shape** to unassign it. Images are centered and fitted proportionally inside the shape bounds, then drawn with the node transform. A node without a shape uses the image's natural size. Collision geometry does not change.

Scripts use the same operations from `src/assets.js`: `importAsset(root, name, dataURL)` takes a base64 image data URL and returns its record; `listAssets(root)` returns copies; `renameAsset(root, id, name)` and `removeAsset(root, id)` edit the catalog; `assignAsset(root, node, id)` applies an image and `assignAsset(root, node, null)` clears it. The editor autosaves these edits; scripts can use the existing project export and storage functions.

The complete catalog and appearances travel inside readable `.gkiln` JSON, with no external image files or links. Base64 uses roughly one third more space than the original image bytes. If browser storage fills up, export a complete project file to keep the edits.

## Editor history and viewport

Use **Undo** and **Redo** in the scene toolbar to step through recent project edits. On Windows and Linux use Ctrl+Z to undo, and Ctrl+Y or Ctrl+Shift+Z to redo. On Mac use Command+Z and Command+Shift+Z. Text inputs keep their native undo shortcuts while focused. A transform drag is one history step. Up to 64 edit steps are kept in memory for the current editor session; a new edit after undo discards the redo branch. History is not exported and cannot be used during Play.

Roll the wheel over the viewport to zoom toward the pointer. Middle-drag to pan, or use Shift+wheel to pan horizontally. **Reset view** returns to the default framing. View navigation does not edit the project, and Play uses its own scale.


## Spawn rules

Spawn copies the chosen node and its child tree into the rule as plain data, including appearance, behaviors, and rules. Editing or deleting the source does not change the snapshot. Image references use the project's embedded catalog; deleting an image clears its appearances in both the scene and templates.

In the inspector, add a rule, choose its event, choose **Spawn** under **Then**, and select the **Spawn source**. Spawn initially captures the ruling node. Selecting a source captures it again; editing offsets or cooldown does not. In script, pass `state.makeSpawnAction(source, { x, y, cooldown })` as `then` to `state.addRule(node, { when, then })`. For raw node data, use `spawnAction(template, { x, y, cooldown })` from the rules module with a serialized node record such as `snapshotNode(source)` from the project module.

The new subtree attaches to the play root and gets fresh node IDs. For touch, its root lands at the first matching touched node in collision order. For other events, it lands at the ruling node. Positions follow collision's translation-only world coordinates and optional X/Y offsets default to zero. Births render this frame and enter the other passes next frame. The saved project never receives them.

Cooldown is per rule in simulation milliseconds and defaults to 500 for touch and zero for world start or key events. A held key can fire every frame unless a cooldown is set. The cumulative limit is 500 born nodes per play session, including children and nodes later destroyed. A birth that would exceed the limit quietly does nothing. Spawn extends the accepted action kinds in the existing project format; earlier projects still load, but an older editor without spawn support rejects a project containing a spawn rule.

## Synthesized sounds

Open **Assets > Sounds** to create a sound or add Soft tone, Blip, Low thud, or Short sweep as a starter. Edit the name, waveform (sine, square, triangle, or sawtooth), start frequency and optional sweep end frequency in Hz, duration in seconds, linear volume from 0 to 1, and attack and release in seconds. The envelope times must fit within the duration. **Save recipe** commits the edit; **Preview** commits it and immediately plays it. **Remove sound** leaves existing rules silent until they are pointed at another sound.

Choose **Play sound** in a rule and pick a recipe. It works for touches, world start, and held or tapped keys. Touch uses the same default cooldown as Spawn. Use **Mute audio** to toggle the master gain without editing the project. A separate preview tab with sounds asks for a click to enable audio and inherits the editor mute setting when opened.

The project now stores its sound library alongside its image catalog. Older exports load with an empty sound library and keep their existing world and assets. The full library travels with the workspace export and the disposable Play copy.

Code uses the same catalog operations as the panel: import `defineSound(root, record)`, `listSounds(root)`, `editSound(root, id, patch)`, and `removeSound(root, id)` from `src/sounds.js`. A record has a stable string ID, a name, and its recipe fields. Pass `playSoundAction(id, options)` from `src/systems/rules.js` as the `then` value in `state.addRule(node, rule)`. The optional cooldown is in milliseconds. The headless rule runner takes an optional final callback receiving `{ sound, time }`, with time in simulation seconds.

Sounds are synthesized only. Audio file import is an open design question; there is no music sequencer, positional audio, or mixing beyond the master gain.


## Selecting and copying scene objects

- With Select, drag from empty canvas to draw a marquee. It selects nodes whose full world bounds fit inside the rectangle, including when the view is zoomed or panned. Shift-click a node to add or remove it. Click empty canvas to clear selection, or use Select all (Ctrl+A) to select every editable node.
- With Move, Rotate or Scale, drag a selected shape to transform the selection together. Groups rotate and scale around the center of their combined world bounding box. A selected descendant inherits the edit from its selected ancestor rather than getting it twice. Under nonuniformly scaled parents, rotation preserves the transformed local X direction but cannot represent additional shear. Inspector fields show and edit only the last selected node. Delete removes the selected subtrees. Undo (Ctrl+Z) restores a completed group gesture in one step.
- Toolbar commands: Copy (Ctrl+C), Cut (Ctrl+X), Paste (Ctrl+V) and Duplicate (Ctrl+D). Copy records a snapshot of the selected subtrees. Cut also removes them. Duplicate immediately pastes a fresh copy. Paste selects the new roots and offsets each by 20 world units on both axes when its parent transform is invertible. New nodes get fresh IDs. Cut, paste and duplicate each undo in one step. The shortcuts also accept Command on macOS.
- Paste keeps descendants, local transforms and attached data. Each pasted root goes under its source parent if still attached, otherwise under the scene root using its recorded local position. Asset, sound, rule target and behavior target references keep their original IDs, including references between copied nodes. They still point at originals if present and may be unresolved after cut, deletion or a project switch. The clipboard belongs to the editor session, survives undo and redo, and is not stored in the project file or retained after a reload.

## Draw images in the editor

In Assets, choose **Draw image**. Choose 64, 128, 256, or 512 pixels per side. Use the freehand brush with the color picker and brush size, or switch to the eraser. **Fill background** adds the picked color behind existing marks. **Clear drawing** restores transparency. **Undo drawing** remembers eight strokes, fills, or clears. Changing size starts a blank draft and resets history.

Enter an asset name and choose **Save as asset**. Each save creates a new PNG. Rename or remove it in Assets, or assign it with **Appearance**. Closing the dialog keeps the draft for the session, but only saved assets persist through autosave and export. Existing assets cannot be reopened as drafts. Shapes, layers, and filters are future work.

Scripts supply an embedded base64 image data URL directly. Use **importAsset(root, name, dataURL)**, **listAssets(root)**, **renameAsset(root, id, name)**, **removeAsset(root, id)**, and **assignAsset(root, node, id)** from **src/assets.js**. The panel uses the same API. Use the ID returned by importAsset to assign the image.

The painter now also has **Rectangle**, **Ellipse**, and **Line** buttons alongside Brush and Eraser. The active tool is highlighted. Press and drag from one corner to the opposite corner for a filled rectangle or ellipse, or from one endpoint to the other for a line. The shape previews live as you drag and commits when you release. All shapes use the current color; Line uses the current **Brush size** as its stroke width. **Undo drawing** removes each committed shape in one step, sharing the same eight-entry history with freehand strokes, fills, and clears.

Filled shapes have no outline mode or modifier to constrain squares and circles. Fill background is not a bucket for enclosed regions. Layers and filters are not included. Saving still creates a new PNG asset.

## Synthesized sounds: note helpers and game event starters

In **Assets > Sounds**, use **Start note** or **End note** to fill the corresponding hertz field. The adjacent **Nearest note** display updates as you type or choose a note. Pitch uses equal temperament with A4 at 440 Hz and sharp spelling. The hertz fields remain editable and the project still stores only numeric frequencies. Clear the end frequency for a sound without a sweep. Use **Save recipe** or **Preview** to apply edits. Scripts can use `noteToFrequency(note)` and `nearestNote(hz)` from `src/sounds.js`.

Five more options in **Starter recipe** are Coin pickup, Jump, Hit, Laser, and Success chime. Choose one and use **Add starter** to copy it into the project. Coin pickup uses one short rising blip with a sweep. A recipe has one oscillator and one envelope, so it cannot express two separate blips. Multi-event sounds remain future work.

These values were chosen by pitch math and sound-effect conventions, not by listening. They are starting points for the owner to tune by ear.

## Pause in-place play

While playing in the editor, click **Pause**, or press **Space** when the scene viewport has focus. **Resume** or another press of **Space** continues the same preview without restarting. **Stop** and the audio mute control still work while paused.

Pause holds the last rendered frame and skips movement, behaviors, collision, and rules. The simulation clock and touch cooldowns freeze together and continue with the same time remaining. Held keys are treated as released, pending taps are discarded, and presses during pause are ignored. Press a key again after resuming to use it in the game. Pause does not change the project, autosave, or undo history.

The shared headless API is the controller returned by `createLoop`: call `loop.pause()`, `loop.resume()`, or `loop.isPaused()`. Pause and resume are safe to call repeatedly. The first resumed frame gets zero elapsed time, so no paused wall time reaches the simulation.


## Move snapping and Alt-drag parenting

Turn on **Snap** in the toolbar and use the size field to pick 4, 8, 16, or
32 world units, or enter any positive spacing. The default is 16. These
preferences belong to the editor session, not the project. Snap affects
positions only during Move-tool drags. A single node lands its world origin
on the nearest grid intersection. A group snaps its shared world drag delta
instead, so spacing between nodes stays intact even if they started off grid.
Rotation snapping and snap-on-create are future work.

With **Move** active, hold **Alt** when starting a drag. The marker follows
the pointer and the shape under it is highlighted. Release over a node to
make the dragged node its child, or release over empty canvas to detach it
to the scene root. The node keeps its world XY origin. The new local XY
position is computed in the destination's coordinates; local rotation and
scale are left alone, so appearance can change under a differently
transformed parent. Dropping onto itself or a descendant is rejected with
an explanation and leaves the tree untouched. A successful drop is one undo
step; undo restores the original parent and exact local transform.

In code, call `reparentNode(root, nodeId, newParentId)` from `src/node.js`, or
`state.reparent(nodeId, newParentId)` on the editor state. Use `null` for the
root. Both use the same headless operation as the gesture and return
`{ changed, reason }`. IDs must identify attached nodes. The gesture assigns
IDs to older nodes without them when a drop succeeds.

### Reopen an image as a painter draft

In Assets, choose **Open in painter: name** next to a PNG. Painter drawings and imported square PNGs at a supported canvas size can reopen at their native size. Other formats are not offered, and PNGs with unsupported dimensions or decode errors are rejected without changing the project. Brush, Eraser, shapes, Fill background, and Clear drawing work on the draft.

**Save as asset** creates a separate PNG with a fresh asset ID. The suggested name is the original name followed by ` edit`, and **Asset name** is editable. The source image and its existing scene assignments stay unchanged. Overwrite in place is not available; editing an existing asset ID is future work.

**Undo drawing** retains up to eight edits in the current drawing session. Opening an image seeds the canvas without adding a drawing or project undo step. Clear affects only the draft. Each save creates one project undo step for the new asset.


## Group inspector update

This replaces the earlier last-selected-only inspector ruling for shared visual fields.
With multiple nodes selected, Color, Rotation, Scale X and Scale Y apply an absolute
value to each selected node. Width and Height appear when every selected node has
those fields; Radius appears when every selected node has a radius. Mixed values
are labeled and start blank. Enter a value and commit the field to set it on all
selected targets in one undo step.

Name stays on the last selected node because it identifies that node. X and Y
also stay on the last selected node: copying one position to every target would
stack them. Delta-based position editing remains future work. Appearance (asset
assignment), behaviors and rules remain last-selected only in this release.

Scripts can call `state.readInspectorProperty(ids, key)` to check support and
mixed values, and `state.applyInspectorProperty(ids, key, value)` to apply the
same absolute edit as the inspector. Keys are `color`, `rotation` (local degrees),
`scaleX`, `scaleY`, `w`, `h`, and `r`. All targets must support the field;
invalid or unsupported edits leave the scene unchanged.

## Play camera follow

Select a node and check **Camera follows this in play (one target only)**. Checking another node moves the target; unchecking the current target restores the fixed view. In a group selection this applies to the last selected node. The optional target is saved and exported with the workspace. Projects without a target and previews that lose their target use the fixed view.

Play hard centers on the target world position at fixed zoom, in place, in a separate tab, and in fullscreen. There is no smoothing, play-time zoom control, or world clamping: the view can follow into empty space. The camera only changes what is drawn, never movement, rules, or collisions. Pause holds the drawn frame; resume centers on the current position. Editor pan and zoom are unchanged.

Scripts can import `setCameraTarget(root, nodeId)` and `clearCameraTarget(root, nodeId)` from `src/transform.js`. Both return whether the choice changed. An unknown id does not replace the target. Omit the id to clear whichever target is marked. The inspector shares these headless operations. `playCameraView(root, width, height)` returns the view transform, or `undefined` for the fixed view.

### Import audio clips

The earlier synthesized-only description is superseded: in **Assets > Sounds**, use **Import audio** to select a WAV, MP3, Ogg, or M4A file. Playback depends on the browser's native decoder and its format support. Recipes and clips appear in the same library with their kind shown. Use **Save clip** to apply a name or linear volume change, **Preview** to apply and play it, or **Remove sound** to remove it. **Play sound** rules can target either kind by ID. Clip volume feeds the shared master gain, so **Mute audio** applies to clips and recipes.

Imported audio is embedded verbatim as a data URL in the workspace. Export is still all-or-nothing: big files make big projects and big autosaves. There is no compression or app-imposed file size cap. If native decoding fails, the Sounds panel shows an error, the clip remains in the project, and it will not preview or play. Clips have no trimming, looping, pitch, or speed controls.

The project schema has advanced from the recipe-only schema to the tagged sound schema. Older sound libraries load as recipes. Code can call `defineClip(root, { id, name, dataUrl, volume })`, `listClips(root)`, and `removeClip(root, id)` from `src/sounds.js`. Use `editSound` for clip names and volume and the same `playSoundAction(id, options)` for either kind. The headless engine emits timed cues without decoding audio.


### Movement over time rules

Move by and Move to act only on the node that owns the rule. Move by captures
its current local position and adds Delta X and Delta Y. Move to uses absolute
X and Y in that node's local parent space, not world space. Both offer Seconds
and an Easing picker in the Rules inspector. Seconds must be finite and
nonnegative. Zero seconds writes the endpoint immediately.

The easing choices use normalized progress t from zero to one:

- Linear: t.
- Ease in: t * t.
- Ease out: t * (2 - t).
- Smooth (ease in out): t * t * (3 - 2 * t).

Each move captures its start and endpoint when it fires. A second move replaces
the old one from the current interpolated position. There is no queue. Queueing
and targeting another node from a rule remain open ground. A held-key rule
replaces its move every frame while held; use Tapped for a single full glide.

Movement uses the play clock, just like touch cooldowns. Pause freezes progress;
Resume continues without counting paused wall time. The Stop rule cancels that
node's glide at its current position and zeros drift and bounce velocity. The
play surface Stop discards the disposable play world and all pending glides.
Starting Play again begins with the untouched editor project.

The frame remains movement, collision, rules, render. In the movement pass an
active glide owns local XY, temporarily skipping drift, bounce, wander, seek and
follow on that node. Pulse still changes scale. Positional behaviors resume on
the next movement pass after landing or cancellation, with their saved settings.
This means bounce bounds do not constrain an active glide. Other code that
writes XY during a glide can change the current rendered position, but the next
movement pass writes the captured glide interpolation again. Replacing a move
captures whatever the current position is at that moment. Rules run after the
movement pass, so a newly fired timed move first advances on the next frame;
a zero-second move takes effect in the firing frame. No editor drag edits the
play copy.

#### Movement code API

Rules and code share the DOM-free implementation in src/systems/movement.js:

~~~js
import { moveBy, moveTo, update } from './src/systems/movement.js';

// Use the disposable play tree, never the editable workspace.
moveBy(playWorld, 'hero', { dx: 120, dy: 0, seconds: 2, easing: 'smooth' });
moveTo(playWorld, 'hero', { x: 240, y: 160, seconds: 1, easing: 'ease-out' });
// The existing play loop calls this once per unpaused frame.
update(playWorld, dt);
~~~

The by-ID functions return false for a missing node or invalid settings and
leave an existing glide alone. Easing defaults to linear for the code API.
Both call startMove(node, action), the same core entry used by rule dispatch.
Serializable rule definitions are plain data:

~~~js
{ kind: 'moveBy', dx: 120, dy: 0, seconds: 2, easing: 'smooth' }
{ kind: 'moveTo', x: 240, y: 160, seconds: 2, easing: 'linear' }
~~~

Use state.addRule(node, { when, then }) to author these through the same API
as the inspector. copyMoveAction validates and detaches definitions. Runtime
endpoints and elapsed time live in a WeakMap, not on nodes or rules, and are
never serialized. Only the action definition is new project data; the existing
rule envelope and catalogs are unchanged, so this addition needs no schema bump.


## Rotation and scale over time

The timed transform actions now include **Rotate by**, **Rotate to**, and **Scale to** alongside Move by and Move to. Each rule acts on its owner, in local parent space. The visual rule inspector supplies Degrees or Scale X and Scale Y, Seconds, and the same Linear, Ease in, Ease out, and Smooth easing picker as movement.

Rotation action values are degrees. Stored transforms still use radians in rotation.z, without normalization. Rotate by adds its signed degrees to the angle when fired. Rotate to uses an absolute local angle, not the shortest arc. Negative angles and angles beyond a full turn are legal: rotate by 720 over two seconds makes a double spin. Neither action touches rotation.x or rotation.y. Scale to writes absolute local X and Y multipliers, preserving Z; zero and negative scales are valid.

Position, rotation and scale glides are independent. A node can move, spin and resize at once. A new glide replaces only its own property channel from the current interpolated values, with no queue. Zero seconds replaces that channel instantly. All channels use the play clock: Pause holds their current values, Resume continues without counting paused wall time, and the Stop control discards the disposable play world. A Stop rule cancels every active channel at its current value.

A scale glide owns scale while it runs. Pulse pauses both its scale writes and its phase while that channel is active, including the landing pass. On the next movement pass after landing or cancellation, pulse resumes its saved phase around its original captured base scale, so it can move away from the glide endpoint. If pulse has never run before, its first resumed pass captures the then-current scale as its base. Position glides still suppress positional behaviors only; a rotation glide suppresses neither position behaviors nor pulse.

Only the action definitions are saved in rules. Elapsed time, captured endpoints and ownership live in a WeakMap keyed by disposable play nodes, never in project JSON. The existing generic action envelope is unchanged; no project schema change is needed. This build follows the existing canon, so DESIGN.md and ROADMAP.md receive no append.

### The shared code door

Import the APIs from src/systems/movement.js. Both rules and these functions call startMove and advance in the same movement pass, before collision, rules and render. Easing defaults to linear in code; definitions stored in rules include an explicit easing.

```js
import { rotateBy, rotateTo, scaleTo } from './src/systems/movement.js';

rotateBy(playRoot, nodeId, { degrees: 720, seconds: 2, easing: 'smooth' });
rotateTo(playRoot, nodeId, { degrees: -90, seconds: 1, easing: 'ease-out' });
scaleTo(playRoot, nodeId, { x: 2, y: 0.5, seconds: 2, easing: 'ease-in' });
```

Each returns whether a matching owner accepted valid settings. Invalid settings leave current glides untouched. A rule action uses the same settings plus kind: rotateBy, rotateTo, or scaleTo.

Open ground: multiplicative scale by, targeting other nodes from a rule, and queued glides. None is implemented here.


## Play camera catch-up and player zoom

Play camera settings belong to the project, not the editor preferences. The
Inspector has a Play camera group even without a selected shape. Catch-up seconds
and Starting play zoom go through the same state API as code, including Undo and
autosave. The editor's own zoom, pan and snap remain separate.

Catch-up defaults to zero. Zero means the exact previous hard lock. A missing
field also reads as zero, so old projects do not gain an unexpected camera feel.
Positive catch-up is a time constant measured in unpaused play seconds. Higher
values feel lazier. Starting from the world origin, the camera closes a fraction
of the remaining distance to the sampled target on each play step. For a fixed
target, the remaining distance after time t is its starting distance multiplied
by exp(-t / catchUp). After one catch-up interval about 37 percent remains.
This exponential rule uses elapsed seconds, never a fixed per-frame fraction.
Different frame schedules land at the same position for a stationary target,
within floating-point rounding. Moving targets are sampled after movement and
rules, so sampling a curved path at different times can change the trajectory.
The pure math lives in src/play-camera.js and is exercised by headless CI tests.
Camera integration is a render adapter pass, not a movement or rules system.

During Play, wheel over the viewport to zoom, or use + (also =) and - on the
keyboard. Each input step multiplies zoom by 1.25 or 0.8. Zoom is clamped to 0.25
through 4 inclusive. Wheel magnitude does not change the step size. Zoom pivots
on the followed node's current on-screen position, including during catch-up;
without a target it pivots on screen center. Clearing the target immediately
restores the fixed view, with only the session zoom around screen center.

The project starting zoom defaults to 1. Each Play starts a new disposable
camera with that zoom. Wheel and key input change only the session value, never
the project default. Pause freezes catch-up, drawing, movement and player zoom
input. Resume continues without counting paused wall time. Stop discards the
preview, including its position and zoom. Both in-place and separate-tab play
use the same input adapter and renderer camera path.

The project schema advances from 6 to 7. The codec follows the earlier sound
migration pattern: validate and return a new envelope rather than mutating the
imported object. Older envelopes gain playSettings with cameraSmoothing 0 and
defaultPlayZoom 1, while retaining their existing sound and asset migrations.
Exports, browser workspace storage, history and new-tab snapshots all use that
same codec. Schema identifiers are file-format metadata, not a product release.

The code path for creator settings is:

```js
import { setCameraSmoothing, setDefaultPlayZoom, setPlayZoom,
  readPlaySettings } from './src/play-camera.js';
import { setCameraTarget, clearCameraTarget } from './src/transform.js';

setCameraTarget(root, node.id);
setCameraSmoothing(root, 1.5); // Project catch-up seconds, or active preview feel.
setDefaultPlayZoom(root, 1.25); // Saved starting zoom for the next Play.
readPlaySettings(root); // Detached normalized defaults and current creator data.
clearCameraTarget(root);

// Use the disposable play root, not the editable project, for player input.
setPlayZoom(playRoot, 2); // Shared clamped session setter used by wheel and keys.
```

An editor state offers setCameraSmoothing(seconds) and setDefaultPlayZoom(zoom),
just as it offers setCameraTarget(id) and clearCameraTarget(id). Its visual fields
call those exact methods. Low-level hosts call renderer.updatePlay(playRoot, dt)
after movement and rules on each unpaused update, then renderer.drawPlay(playRoot).
Drawing alone never advances catch-up. No dependency or new canon ruling was
needed for this build.


## Game logic: numbers, conditions, text and play-clock events

The Variables group in Inspector is project-wide and remains available with no
selection. Add a name and starting number, edit a name to rename it, change its
Starting value, or Remove variable. A new definition starts at zero unless given
a different finite number. The core and visual form reject duplicate names and
nonfinite numbers rather than coercing them.

Names are case-sensitive strings, like the existing human-readable node labels,
not JavaScript identifiers. Spaces inside a name are legal. Names must be
nonempty, have no leading or trailing whitespace, and contain no braces or line
breaks. Node names have no identifier grammar to reuse, and rule identity uses
stable IDs rather than a name grammar. Braces are reserved for text tokens.
Rename preserves matching action, condition and template references, including
captured spawn templates. Remove leaves references visible: a missing-variable
action does nothing, a condition on a missing variable is false, and a missing
text token stays literal. Recreating that name reconnects those references.

Definitions are project data: an ordered variables array of name and start
records. Runtime numbers are not. Each Play resets a disposable world's number
map to the starting values; set and change write only that WeakMap session.
Export, autosave, history and new-tab snapshots retain starting values, never the
score reached during Play. Editing controls are locked while playing.

### Actions and optional conditions

In a node's Rules inspector, Set variable chooses a definition and writes the
Number. Change variable adds the Number, including negatives for subtraction.
Like other rule actions, the rule belongs to a node; the variable catalog itself
is shared across the whole play world. A number must remain finite.

Add AND condition adds an optional test to that rule: a chosen variable is
exactly, is at least, or is at most a chosen number. Exactly means numeric equality,
not approximate equality. Every condition must pass. Removing all conditions or
loading a rule without a conditions field means always true, as before. The
condition is checked at each firing in the rules pass before that firing's
action. If it fails, nothing happens. It does not wait for the number to change;
a new event must fire. Missing-variable conditions fail closed.

The frame order is still movement, collision, rules, render. Rules visit the
world in parent-before-child tree order, then each node's rule array order.
A later rule sees earlier writes in the same pass. If multiple taps or timer
boundaries are queued in one frame, all firings of one rule run before the next
rule. Conditions are checked again for each firing, so even that rule can see
its own earlier writes. This is ordered execution, not a simultaneous snapshot
of variable values. Existing touch-pair and key snapshots are unchanged.

### Text is attached appearance on a full node

Text in Palette creates a normal named node with a transform, children, rules
and behaviors, just like Rectangle. It can be dragged, selected, parented,
rotated, scaled, copied and exported. Its appearance is shape data with kind
text, template, fontSize and color. Inspector exposes Text template, Font size
and Color. Canvas draws a centered single line in the browser's sans-serif font.
Text selection uses browser-measured width and a font-size line box. Text does
not acquire a collision body from this addition.

A template such as Score: {score} replaces each exact matching name in braces
with its current number on every render. Repeated tokens work. Unknown names
render plainly with braces, such as {unknown}, and never crash rendering. Empty
braces stay as written. Numbers use JavaScript's normal String conversion.
Editing shows starting-value interpolation; Play shows session values. The
DOM-free interpolateText function computes the exact same string passed to
Canvas. The renderer never rewrites a template to store its displayed result.

### Timers use only unpaused play seconds

When offers Every N seconds and Once after N seconds. Interval seconds must be
finite and greater than zero. The first event is after the whole interval, not
at Play start. Repeating events stay on absolute interval boundaries rather
than adding frame delays. A long play step delivers each elapsed boundary in
the same rules dispatch. A once event fires exactly once. Failed conditions
consume the event, including a once event; repeating timers try at their next
scheduled boundary. A newly spawned node starts its timers when it joins the
next rules pass, with time measured from its birth boundary.

Pause freezes the shared play clock. Resume rebases the animation clock so
paused wall time never catches up. Stop on the play surface discards all timer
and number state; a fresh Play starts over. The Stop rule action still stops
movement channels and velocity, not the world's clock. Both in-place and
separate-tab play already call the same rules core. No extra timer scheduler
or wall-clock timeout was added.

### Project format and the shared code API

The project schema advances from 7 to 8. Older schemas migrate through the same
copy-and-validate path used for camera settings and sounds, gaining an empty
variables catalog. Existing node data and absent conditions stay unchanged.
Text appearance, timer event parameters, variable action fields and condition
lists roundtrip through that codec. Schema identifiers are format metadata,
not product release numbers.

The visual controls call createEditorState methods, not a second logic engine:

~~~js
import { createEditorState } from './editor/js/editor-state.js';
import { variableAction, getVariable, setVariable, changeVariable,
  resetVariableValues, interpolateText } from './src/variables.js';
import { runRules } from './src/systems/rules.js';

const state = createEditorState();
state.createVariable('score');
state.listVariables(); // Detached [{ name: 'score', start: 0 }].
state.setVariableStart('score', 10);
state.renameVariable('score', 'points');
state.renameVariable('points', 'score');
const label = state.addNode('text', { x: 240, y: 120 });
state.setTextTemplate(label, 'Score: {score}');
state.setShapeProperty(label, 'fontSize', 36);
state.setShapeProperty(label, 'color', '#ffffff');
state.addRule(label, {
  when: { kind: 'key', code: 'KeyS', label: 's', mode: 'tapped' },
  then: variableAction('changeVariable', 'score', 1),
});
state.addRule(label, {
  when: { kind: 'every', seconds: 2 },
  conditions: [{ kind: 'atLeast', variable: 'score', value: 3 }],
  then: { kind: 'changeColor', color: '#00ff00' },
});
// Other definitions:
// when: { kind: 'after', seconds: 5 }
// then: variableAction('setVariable', 'score', 0)
// conditions: [{ kind: 'exactly', variable: 'score', value: 3 },
//              { kind: 'atMost', variable: 'score', value: 10 }]
// state.removeVariable('score') removes a project definition.

// A host runs these on a disposable playRoot decoded from the project.
// The normal editor play loop owns reset and calls runRules with firstFrame true.
// A custom host may initialize values before reading them:
// resetVariableValues(playRoot);
// setVariable(playRoot, 'score', 5);
// changeVariable(playRoot, 'score', -1);
// getVariable(playRoot, 'score');
// interpolateText('Score: {score}', playRoot);
// runRules(playRoot, touchPairs, firstFrame, keySnapshot, dtSeconds, soundSink);
~~~

The variable module also exports listVariables(root), createVariable(root, name,
start), renameVariable(root, name, replacement), removeVariable(root, name) and
setVariableStart(root, name, start), the very operations wrapped by editor state.
State exposes getVariable, setVariable and changeVariable too. Runtime hosts use
the disposable play root; writing a value on the editing root does not redirect
the editor's separate preview. The first rules pass with firstFrame true always
resets values and timers before firing world-start rules. copyConditions and
variableAction validate detached rule data; state.addRule validates and copies
all supported fields and preserves a supplied rule ID for edits. Timer events
need no separate scheduling API. The normal host must pass only unpaused dt.

Open ground: strings and other variable types, OR conditions, multiline text
layout, and collision events. Collision events are the named next slice, not
part of this build. Existing collision implementation is untouched. Text is
appearance attached to the existing node, and conditions extend existing rule
data, so no new engine-law ruling was needed. DESIGN.md and ROADMAP.md remain
unchanged and append-only.

## Collision edges and runtime destruction

Overlap begins and Overlap ends are edge events in the Rules inspector. Set
Other node name to an exact node name, or leave it blank to match any node.
Duplicate names match every live node bearing that name. A missing name matches
nothing. These filters use names, unlike the older Touches event's stable ID.
Each matching pair contributes one firing. Staying overlapped never repeats a
begins event; separation fires ends once, and re-touch fires begins again.

Collision uses the existing collectTouches detector unchanged: rect and circle
appearances have inclusive axis-aligned bounds, including edge contact. Circle
bounds are boxes, not radial circle tests. Local signed scale becomes absolute
extents, ancestor offsets use translation only, and rotation is ignored. Nodes
without these appearances, including text and shapeless containers, do not
collide. There is no additional body flag or second detector in this feature.

The collision pass compares its current pairs with its previous snapshot and
queues begins and ends. The rules pass consumes that queue in parent-before-child
tree order, then rule-array order. Movement, collision, rules, render stays the
frame order. A later rule sees earlier variable writes. Each firing checks its
AND conditions anew. A failed condition consumes that touch edge: changing the
number while contact lingers does not retry it. Separate and re-touch to produce
another begins event. Pause runs neither collision nor rules and Resume does
not invent contacts or catch up paused wall time.

Overlap memory belongs to a WeakMap keyed by the disposable play root, never to
project data or exported JSON. Stop discards that preview. Fresh Play decodes the
full project and starts with no overlap history, so initially touching shapes
produce begins on their first collision pass. Custom hosts reusing a play root
can call resetOverlaps(root) before their first collision pass.

Destroy is the existing shared action, now with immediate rule retirement. It
removes the owner and its entire subtree from the disposable world. All their
remaining queued events and later rules in that frame are suppressed, without
skipping surviving siblings. The scene root remains the protected container.
The project tree is never edited by runtime destruction; Stop restores the
original scene, and fresh Play includes every original coin again. Put sound
and score rules before a destroy rule when building a pickup.

A destroyed camera target follows the existing missing-target resolver: follow
falls back to the fixed view, without changing the project's target choice.
Name filters matching nothing do nothing. Destroy frees overlap pairs involving
the removed subtree without generating synthetic exits. Surviving nodes can
produce later real edges. Spawned nodes join collision next frame, with fresh
node identities and no stale history, even when they reuse a destroyed name.

### Shared code door

The visual controls use state.addRule and the same runRules core as code. No
separate listener system is needed. The generic rule envelope needs no format
change. The following actions can be added to the same coin in this order:

~~~js
state.addRule(coin, {
  when: { kind: 'overlapBegins', name: 'Player' },
  then: { kind: 'playSound', soundId: pickupSoundId },
});
state.addRule(coin, {
  when: { kind: 'overlapBegins', name: 'Player' },
  then: { kind: 'changeVariable', variable: 'score', value: 1 },
});
state.addRule(coin, {
  when: { kind: 'overlapBegins', name: 'Player' },
  then: { kind: 'destroy' },
});
// Exit event: when: { kind: 'overlapEnds', name: '' }
// Custom hosts use a disposable root and unpaused elapsed seconds:
// move(playRoot, dt, bounds);
// const pairs = collectTouches(playRoot);
// runRules(playRoot, pairs, firstFrame, keys, dt, scheduleSound);
// render(playRoot);
~~~

collectTouches returns its existing pairs array with a non-enumerable edges
queue. overlapEdges(previous, current) exposes the pure identity comparison for
headless tests. forgetOverlaps(root, removedNodes) retires dead pairs; the rules
core calls it on destroy. These functions live in src/systems/collision.js.
Ordinary hosts pass the collision result directly to runRules, without cloning
away its queue or collecting twice in one frame. The existing repeating Touches
event remains available and unchanged.

Open ground: an is touching condition, tag or group filters, and collision
response beyond events. No new canon ruling emerged. DESIGN.md and ROADMAP.md
remain unchanged. This section supersedes the earlier next-slice note above.


## Conditions and node labels

Rules can now choose one conditionMode for their whole conditions list:
ALL requires every condition, while ANY requires at least one. A single condition
has identical meaning in either mode. Missing or empty conditions always allow
the event, including in ANY mode. Missing conditionMode means ALL, preserving
existing projects and rules. Conditions are rechecked for every individual
firing in parent-before-child tree order, then rule-array order. Earlier writes
in the same pass remain visible. A failed condition still consumes that event.

The inspector offers Add variable condition and Add is touching condition, with
a Condition mode selector. Is touching is a state checked whenever a rule fires,
not an event of its own. It remains true throughout contact and becomes false
after separation. It reads the collision pass snapshot, never a second detector.
Text and shapeless nodes are never touching anything. Frame order stays movement,
collision, rules, render; inclusive axis-aligned rectangle and circle bounds,
translation-only ancestors and ignored rotation are unchanged.

Nodes carry a plain tags list. The Tags inspector adds and removes labels through
the same code API used below. Labels are case-sensitive and nonempty, with no
outer whitespace, braces or line breaks. Internal spaces are legal. Tags have no
behavior and their ordering has no meaning. Duplicate additions are rejected.
Tag edits participate in browser autosave and undo like other node edits.

Overlap begins and Overlap ends now offer Any node, Exact node name, or Tag
filters. The same selectors apply to is touching conditions. Exact names retain
their existing case-sensitive meaning. Missing or blank name filters still mean
any node; blank tag filters also mean any node. A nonblank tag matches only nodes
carrying that exact label. The older Touches event retains its stable-ID filter.

Project schema changes from 8 to 9. Tags serialize with every node, including
captured spawn templates; imports from older schemas acquire empty tag lists.
Import normalization is detached and leaves the source object untouched. Existing
conditions default to ALL without rewriting their meaning. Conditions and mode
are plain rule data. Pair history, current contacts, edge queues, timer progress
and variable play values remain session-only and never serialize.

### Shared code API for conditions and tags

~~~js
import { createEditorState } from './editor/js/editor-state.js';
import { addTag, removeTag, validTag, copyTags } from './src/node.js';
import { copyConditions, conditionMode, copyOverlapFilter,
  conditionsPass } from './src/variables.js';
import { isTouching } from './src/systems/collision.js';

const state = createEditorState();
state.createVariable('score');
state.createVariable('danger');
const player = state.addNode('rect', { x: 0, y: 0 });
const hazard = state.addNode('circle', { x: 0, y: 0 });
const pickup = state.addNode('circle', { x: 200, y: 0 });
state.addTag(hazard, 'hazard');
state.addTag(pickup, 'pickup');
state.addRule(player, {
  when: { kind: 'every', seconds: 1 },
  conditionMode: 'ANY',
  conditions: [
    { kind: 'atLeast', variable: 'danger', value: 1 },
    { kind: 'isTouching', filter: 'tag', tag: 'hazard' },
  ],
  then: { kind: 'changeVariable', variable: 'score', value: 1 },
});
state.addRule(player, {
  when: { kind: 'overlapBegins', filter: 'tag', tag: 'pickup' },
  then: { kind: 'changeVariable', variable: 'score', value: 10 },
});
// Other selectors: { filter: 'any' }, { name: 'Exact node name' }.
// state.removeTag(hazard, 'hazard') removes a label through editor transactions.
// addTag and removeTag are the headless node operations underneath those methods.
// copyTags validates and detaches a list; validTag checks one label.
// copyConditions and copyOverlapFilter validate detached rule data.
// conditionMode() returns ALL; conditionMode('ANY') validates the other mode.
// conditionsPass(playRoot, conditions, 'ANY', playerInPlay) checks one firing.
// isTouching(playRoot, playerInPlay, { filter: 'tag', tag: 'hazard' }) reads state.
// The normal host still collects collisions once and passes pairs to runRules.
~~~

Mixed AND/OR groups inside a rule, tag colors or grouping UI, and an is not
touching condition remain open ground. This section supersedes the older open
ground notes for OR conditions, touching state and tag filters. No genuine new
canon ruling emerged; DESIGN.md and ROADMAP.md remain unchanged and append-only.


## Typed variables and literal text

Variables hold either numbers or strings. In the Variables panel, choose a type
when adding a name and starting value. A number defaults to 0. A string defaults
to empty text. Existing definitions show their type as read-only. Renaming keeps
rule references and brace tokens connected, including references inside captured
spawn templates. Type changing is not offered: making an existing definition a
different type could silently invalidate its rules.

Starting values and types are project data. Play uses disposable session values,
resets them from the starting definitions on each new Play, and never serializes
runtime values, even when serializing a running tree. Stop does not edit the
workspace. The project schema advances from 9 to 10. Imports follow the existing
migration path; missing types mean number, and older number projects retain their
starting values, actions and behavior. Schema output includes each definition's
explicit type. Invalid typed imports are rejected instead of being coerced.

Set variable accepts a matching literal for either type. String fields are text
inputs, so 007 stays the text "007" and an empty field means empty text. Number
fields are numeric inputs that require finite numbers. Selecting a different rule
target resets that rule's literal to the new target type's default. Change variable
adds a signed number and only offers number targets. Without a number target the
visual edit is plainly rejected with an error, leaving the previous rule intact.

String conditions offer **is exactly**, a case-sensitive text comparison. Guest
and guest differ. Number conditions retain exactly, at least and at most; those
comparisons are unavailable for string variables. Switching a condition's target
resets its comparison and literal to the matching type. String conditions work in
both ALL and ANY lists, alongside number and touching conditions. Empty lists
remain unconditional. A firing rechecks conditions, later rules see earlier
writes in tree and rule-array order, and a failed condition still consumes its
event. The movement, collision, rules and render pass order is unchanged.

Text templates interpolate strings through the same existing brace mechanism:
Hello {playerName}, score {score} displays the current text and number together.
Unknown names keep their braces. Substitution is literal and single-pass, not
recursive: braces inside a string value are not evaluated as another template.
No renderer internals or text drawing behavior changed for typed variables.

### Typed variable code API

Import variable helpers from src/variables.js. The editor state exposes the same
creation, rename, removal, starting-value and runtime operations with the root
argument already bound. Types are the literal strings 'number' and 'string'.

~~~js
createVariable(root, 'score');
createVariable(root, 'playerName', 'Guest', 'string');
createVariable(root, 'emptyText', undefined, 'string');
setVariableStart(root, 'playerName', 'Ada');
resetVariableValues(root);
setVariable(root, 'playerName', 'Lin');
changeVariable(root, 'score', 1);
getVariable(root, 'playerName');
listVariables(root);
renameVariable(root, 'playerName', 'heroName');
removeVariable(root, 'emptyText');

// Detached rule data uses an explicit type for string set literals.
const then = variableAction('setVariable', 'heroName', 'Ada', 'string');
const conditions = copyConditions([
  { kind: 'isExactly', variable: 'heroName', value: 'Ada' },
  { kind: 'atLeast', variable: 'score', value: 1 }
]);
state.addRule(node, {
  when: { kind: 'worldStart' }, then, conditions, conditionMode: 'ALL'
});
~~~

createVariable(root, name, start, type) returns false for duplicate or illegal names,
unsupported types or invalid starting literals. An omitted type preserves the
three-argument number API. There is no type-changing operation. setVariable and
setVariableStart throw a clear TypeError for a known variable's primitive-type
mismatch. Nonfinite number writes return false. changeVariable throws TypeError
for string targets. variableAction(kind, name, literal, type) defaults to number,
returns null for an invalid literal or action, and throws TypeError if asked for
a string change action. Number-shaped text is never silently parsed as a number.

copyConditions validates detached condition shapes. validateVariableRule(root,
then, conditions) throws TypeError for operations incompatible with known project
definitions. state.addRule returns false for those invalid edits; the visual editor
also explains rejection and restores the accepted controls. Import validation
rejects mismatched actions and comparisons. Missing or removed names remain
visible dangling references: writes do nothing, conditions fail closed, and text
keeps the unknown token. Runtime values remain outside project definitions.

Open ground: changing an existing type, appending strings, is not exactly,
concatenation, ordering, searching, formatting and other string operations. None
of those operations is implied by this slice. No new founding ruling emerged;
DESIGN.md and ROADMAP.md are unchanged.


## Actions on other nodes

Move by, move to, rotate by, rotate to, scale to, and destroy accept an optional
target field. In the visual rule editor, choose Target matching and enter a
Target. Blank means this node: clearing the text removes the selector entirely.
Actions without a target retain their previous owner-only behavior. Other actions,
including spawn, play sound, set variable and change variable, stay untargeted.

The saved shape is { kind: 'name', value: 'Door' } or
{ kind: 'tag', value: 'spinner' }. Names and tags match exactly and are
case-sensitive. No trimming or type coercion occurs. Duplicate names are allowed:
every matching live node receives one execution, in parent-before-child tree
order. Tag matching includes every node carrying that tag and excludes untagged
bystanders. An explicit empty selector, typo, missing tag, or selector whose
matches have all been destroyed does nothing without an error or console output.
The visual blank field differs from an explicit empty selector supplied in code:
the visual field removes the selector, so it addresses the owner.

Each recipient uses the existing transform channel machinery. Position, rotation
and scale remain independent; no second target animation system exists. A new
glide replaces that recipient's same-channel glide from its current interpolated
values, including when different rule owners started the two glides. Pause freezes
all recipients with the play clock. Stop discards the preview and its runtime
channels, restoring the unchanged editing workspace. Coordinates remain local to
the recipient's parent. Rotation inputs are degrees; internal radians remain
unwrapped. Duration zero writes immediately, while a timed action starts a glide
that movement advances on later passes.

Targeted destroy follows the same retirement and sweep as owner destroy. It
immediately retires the recipient and descendants from further rule dispatch and
target resolution, cancels their glide channels, forgets their overlap memory,
and detaches them after ordered dispatch. Destroying a followed node causes the
existing fixed-view camera fallback. The world root cannot be destroyed. Stop
restores destroyed authoring nodes along with their rules and camera choice.

Conditions always evaluate on the rule owner, never on recipients. Variables
still belong to the shared world, and an is touching condition reads the owner's
collision state. One condition check gates the action's complete recipient list;
each queued event rechecks those conditions. Failed conditions consume the event.

Rules still run in parent-before-child tree order, then rule-array order. Each
action resolves its recipients fresh. A later rule can observe an earlier action's
immediate writes, including a targeted move of its own node, and a later glide
captures the latest current transform. Timed movement does not jump to its final
value when started. A node destroyed earlier in the pass is not a later match;
its own remaining rules and its descendants' rules do not fire. The frame order
remains movement, collision, rules, render. Touch and overlap conditions/events
use that collision pass's snapshot, not a new collision computation after each
rule move. Spawn births still join systems on the next frame.

### Targeted action code API

Rule definitions go through state.addRule and the same authoring codec as the
visual controls. The optional target is plain data in the existing action envelope;
no project schema change is needed. Copying, exporting and importing retain it
without saving transient glide state. Omitted targets stay omitted in old projects.

~~~js
state.addRule(button, {
  when: { kind: 'key', code: 'KeyO', label: 'o', mode: 'tapped' },
  then: { kind: 'moveTo', x: 240, y: 100, seconds: 2, easing: 'smooth',
    target: { kind: 'name', value: 'Door' } }
});
state.addRule(button, {
  when: { kind: 'every', seconds: 3 },
  then: { kind: 'rotateBy', degrees: 90, seconds: 0, easing: 'linear',
    target: { kind: 'tag', value: 'spinner' } }
});
state.addRule(button, {
  when: { kind: 'overlapBegins', name: 'Contact' },
  then: { kind: 'destroy', target: { kind: 'name', value: 'Prize' } }
});
~~~

For direct execution on a disposable play tree, import executeNodeAction from
src/systems/rules.js. It accepts (world, ownerNode, action) for all six targeted
actions and returns the number of accepted live recipients. No match returns
zero. It does not evaluate a rule's event or conditions; use state.addRule and
runRules when those gates are wanted. Both entry points share recipient resolution,
startMove channels and destroy retirement, not separate implementations.

~~~js
import { executeNodeAction } from './src/systems/rules.js';
import { moveBy, moveTo, rotateBy, rotateTo, scaleTo } from './src/systems/movement.js';

executeNodeAction(playWorld, button, {
  kind: 'destroy', target: { kind: 'name', value: 'Prize' }
});
// Existing transform helpers take the owner's stable ID and optional target.
// They return true if at least one recipient accepted the action, else false.
moveBy(playWorld, button.id, { dx: 50, dy: 0, seconds: 1,
  target: { kind: 'name', value: 'Door' } });
moveTo(playWorld, button.id, { x: 240, y: 100, seconds: 2, easing: 'smooth',
  target: { kind: 'name', value: 'Door' } });
rotateBy(playWorld, button.id, { degrees: 90, seconds: 1,
  target: { kind: 'tag', value: 'spinner' } });
rotateTo(playWorld, button.id, { degrees: 180, seconds: 1,
  target: { kind: 'name', value: 'Door' } });
scaleTo(playWorld, button.id, { x: 2, y: 2, seconds: 1,
  target: { kind: 'tag', value: 'spinner' } });
~~~

Open ground: spawning as a child of a target, targeting by rule reference, and
filters combining name and tag are not implemented or ruled here.


## Rotation-aware contact shapes

Collision now tests the shapes that the renderer draws, at the same world-space
positions. Rectangles use their oriented edges, not an axis-aligned envelope.
The separating axis theorem (SAT) asks whether a separating line exists along
any of the two boxes' four face normals. If any projected intervals have a gap,
they do not touch. Otherwise they overlap. Edges and corners count as contact.
For unrotated rectangles with the same world transforms, results are exactly the
old inclusive axis-aligned detector, proved against its formula over a fixed
position and mirrored or collapsed scale matrix in CI.

**Behavior change for circles:** circles now use true center distance and summed
radii, or the closest point on an oriented rectangle, rather than square bounds.
A circle can slip past a rectangle corner that its old box would catch. Why:
what you see is what collides. Exact circle tangency counts as contact too.
Small floating-point roundoff at rotated analytic boundaries is treated as
contact, not as a visible gap. Axis-aligned rectangle comparisons remain exact.

### Shared world transform law

The renderer already inherits every ancestor's translation, rotation and scale,
including the scene root, using Canvas local scale, then rotation, then
translation. Collision previously inherited translation only. Both now call
`composeWorldTransform(parent, transform, context?)` from `src/transform.js`.
It returns a fresh Canvas affine matrix and, when given a rendering context,
emits the same local Canvas operations. The renderer passes that composed world
matrix down its tree, and collision uses the same composed matrix for geometry.
Camera pan and zoom remain view transforms, outside collision world space.

Parent rotation therefore moves and rotates a child's collision shape exactly
where rendering already placed it. Parent scale also now participates in
collision. This intentionally corrects the old translation-only ancestor bug;
rotation-zero equivalence does not mean preserving that bug when ancestors
carry nonidentity scale. Existing project data is unchanged. No serialization
or schema change is needed, and overlap history remains play-session only.

Nonuniform scale can turn a rendered circle into an ellipse, or a rectangle
under a rotated ancestor into a parallelogram. Collision retains those affine
images instead of substituting a circle or orthogonal box. Rectangles still use
SAT face normals. When analytic circle formulas no longer apply, an affine
support-point distance test (GJK) tests the actual curved image without a
polygon approximation. This deterministic fallback has a fixed iteration cap
and relative spatial tolerance of one ten-billionth of the largest shape basis
length, with a minimum reference length of one world unit. Collapsed transforms
remain points or segments; mirrored scale remains collidable. No dependencies
were added. Imported artwork still uses its node primitive as the collision
shape, not per-pixel alpha or the contained image's outline.

### Code API and downstream state

The normal public path remains `collectTouches(world)` from
`src/systems/collision.js`. It returns ordered live node-reference pairs with
non-enumerable `edges.begins` and `edges.ends` queues. `isTouching(world, owner,
filter)` reads only the most recent snapshot; `matchesOverlap(other, filter)`,
`overlapEdges(previous, current)`, `forgetOverlaps(world, removed)` and
`resetOverlaps(world)` retain their contracts. Exact-name, tag and any filters,
overlap begins and ends, and is touching conditions all consume this same
geometry pass. Text and shapeless nodes stay excluded, but their descendants
are still visited. Rule ordering, condition rechecks, event consumption, frame
order (movement, collision, rules, render), and rule retirement are unchanged.

For pure geometry inspection, `collisionShape(node, worldMatrix)` returns an
ephemeral primitive with center and two transformed half-size basis vectors;
`shapesTouch(a, b)` tests two such primitives without touching session history.
Both are exported from `src/systems/collision.js`. Authoring stays ordinary
node data: `node.shape = { kind: 'rect', w: 100, h: 10, color: '#ffffff' }` or
`{ kind: 'circle', r: 8, color: '#ffffff' }`, with local rotation in
`node.transform.rotation.z` in radians. Rule actions still use degrees.
Changing the same shape and transform fields through editor controls uses the
same code path; no separate editor detector exists for play contacts.

### Proof and open ground

`tests/collision-shapes.test.js` runs in the ordinary CI test glob. It covers
legacy rectangle equivalence including inclusive edges and corners, rotated
SAT boundaries, true-circle distance and tangency, oriented circle face and
corner contact, the old-box corner false positive, actual renderer operation
composition as a reference for ancestor transforms, mirrored and collapsed
rectangles, nonuniform circles, downstream filters and edges, text exclusions,
determinism, unchanged project roundtrips, and pure geometry API parity.

Other authored collision shapes, compound shapes, continuous collision for fast
movers, and physics response remain open ground. These are discrete contact
snapshots, not blocking walls, swept tests, collision resolution or a physics
engine. Fast objects can tunnel between frames.


## Land things squarely in the editor

Project-owned snapping is now on by default. The existing toolbar Snap button
controls placement and gestural rotation together. The adjacent Grid size in
pixels input defaults to 10 and accepts any finite positive number, including
fractional pixels. The Rotation snap step in degrees input defaults to 15.
A step of 0 disables only rotation snapping; otherwise use a finite positive
step. Invalid values are rejected and the controls return to the saved choice.
These controls use the existing compact toolbar style rather than a new panel.
They are locked during Play. Changing settings never moves existing nodes.

### Editing paths and exact values

- Palette pointer drops snap the created Rectangle, Circle or Text node.
- Keyboard activation of a palette item creates at the viewport center, snapped.
- The headless editor addNode API also snaps, including creation under a parent.
- Move tool pointer samples snap while dragging, not only on release. Each
  outermost selected node lands on its parent-local grid intersection. For a
  group this can adjust relative offsets to bring every selected root onto grid.
- Copy and paste, cut and paste, and Duplicate snap each new subtree root after
  applying the existing paste offset. Captured child coordinates stay intact.
- Rotate tool pointer gestures snap each affected node's absolute local angle
  to a step multiple. Scale does not snap; a rotation's orbit around the shared
  pivot is not a grid-placement operation.
- Typed inspector rotation remains exact, both for one node and shared
  multi-selection fields. Typing 23 degrees stores that angle, not 30 degrees.
  Typed X and Y and one-pixel keyboard nudges also remain exact.
- Alt-Move reparenting preserves its existing transform semantics without
  snapping. Import, autosave restoration and undo or redo never re-snap a world.
- The editor has no separate spawn-now command. Its Spawn rule control captures
  a template for runtime spawning; runtime spawn positions and offsets do not snap.
  Image import and the painter add catalog assets, not scene nodes.

Positions are local to each parent and stored as ordinary project numbers.
The shared quantizer rounds to the nearest step using Math.round, including its
positive-side tie convention for negative halfway values. Z is left alone.
With Snap off, creation, paste and gestures use their free values. Rotation
step 0 preserves free rotation even while placement snapping remains on.
Settings and completed placements use the same autosave and history transaction
boundaries as other edits. A drag is one undo step; undo restores the prior
position exactly, including an off-grid position. Redo restores the saved result.
The clipboard remains transient, as before.

### Project migration and runtime boundary

The project schema moves from 10 to 11. The envelope adds editorSettings with
snapEnabled true, gridSize 10 and rotationStep 15 by default. Earlier projects
migrate through the existing validating codec, just as the prior tag and typed
variable migrations did. Missing settings gain these defaults without changing
saved transforms, behaviors, rules, variables, tags, assets, sounds or camera
choices. Opening an old project changes its editing feel: newly placed things
now land on the grid. Its runtime behavior and saved data semantics are untouched.
Existing off-grid nodes stay off-grid until an applicable edit places them.

No runtime system imports these editing settings. Play still uses a detached,
disposable world. A node saved at a snapped position is simply a node at that
position: movement, glides, pause, Stop, rules, spawning, collision and rendering
keep their existing semantics and frame order. Settings are workspace data, not
runtime constraints. No dependencies or new canon ruling are introduced.

### Code API

The visual controls and code share the same headless functions in
editor/js/workspace-tools.js:

~~~js
readEditorSettings(root); // detached { snapEnabled, gridSize, rotationStep }
setEditorSettings(root, { gridSize: 5, rotationStep: 7.5 }); // atomic boolean result
snapPosition(root, { x: 13, y: -27 }); // detached local XY, never mutates its input
snapRotation(root, 23); // local degrees, no wrapping; step 0 is free
snapCoordinate(13, 10); // underlying coordinate and angle quantizer
~~~

The root may be an editable scene root or a project envelope. The editor-state
API exposes readEditorSettings() and setEditorSettings(patch) against its root.
addNode(kind, point, parent) and pasteSelection(offset) use snapPosition directly;
duplicateSelection(offset) delegates to pasteSelection. moveNode(node, point,
true) opts into gestural placement snapping; its omitted third argument leaves
numeric edits exact. rotateNode(node, degrees, true) opts into rotation snapping;
its omitted third argument and applyInspectorProperty(ids, 'rotation', degrees)
remain exact. transformGroup accepts placement and rotationGesture flags for
those same paths. These flags belong to authoring only, never runtime actions.
The older snapMove utility remains available for callers needing a quantized
shared delta; the Move tool now snaps each resulting local origin instead.

serializeScene, deserializeScene, validateProject, exportFile, saveWorkspace and
loadWorkspace carry the settings through the same complete project codec.
Direct code callers can use createHistory to record whole before and after
snapshots, like the mounted editor's autosave and undo adapter does.

Deterministic CI coverage in tests/editor-snapping.test.js executes the actual
palette, Move, Rotate, inspector and clipboard handlers through small DOM and
affine boundary adapters. It also checks settings validation and roundtrips,
legacy migration, fractional and signed placement, history, API parity, and
identical real-system play results with different editing settings.

### Open ground

Snap toggle shortcuts, snapping to other nodes and edge alignment, isometric
grids, and per-layer grids remain open. No shortcut, edge magnet or alternate
grid is implied by this build.

## Group inspector: edit a crowd as one

The inspector becomes a group tool when several nodes are selected. The existing
selection model is unchanged: Shift-click hierarchy rows or shapes, or marquee
select in the viewport. Previously, Move gestures already edited outer selected
roots, and shared visual fields already edited rotation, scale, compatible
dimensions and color. This build adds relative position fields and behavior and
rule multi-edit. Single-node controls keep their existing absolute fields and
immediate editing behavior.

### Relative positions, not one shared point

Move group X by and Move group Y by start at zero, apply on completed field
change, then return to zero. A negative or decimal entry shifts every outer
selected root by that exact parent-local amount from its own position. These
are deliberately relative move fields: displaying the last node's absolute XY
as group coordinates would imply that the crowd shares one location. The
arrangement is never collapsed onto that location. Selecting both an ancestor
and descendant still moves only the outer root, exactly as Move already did.

Typed deltas never snap. Move gestures keep the existing project-owned snapping
policy: each resulting parent-local origin snaps to the chosen grid while snap
is enabled. Consequently a snapped gesture can change the spacing between
previously off-grid nodes, just as before. Rotated or scaled parents do not turn
a typed local delta into a world-space delta. Z is preserved.

### Union logic, honest samples, independent copies

The group logic panels show a union, not an intersection. A behavior is matched
by its library kind. A rule is matched by its array slot, labelled Rule slot in
the group panel, not by its per-node ID or a guessed semantic identity. This
lets a creator see and remove an item even when some selected nodes lack it.
Rule order remains per-node array order. No group identity is saved.

The introductory notice says that logic fields show the first available copy
in selection order. They are samples, not a claim that all copies have equal
settings. Editing a field patches only the changed settings across existing
copies; other differing sibling settings stay per-node. Changing a trigger or
action kind replaces that subrecord using the existing defaults and validators.
Condition lists and other array-valued settings are replaced as complete lists.
If a node lacks the behavior or the addressed rule slot, edit and remove skip
it without adding a replacement. A rule slot can contain different trigger or
action kinds across nodes, so inspect those nodes individually when matching
semantically different rule lists. The group view does not infer equivalence.

Attach Drift to all and the other group library buttons attach an independent
copy of that behavior's defaults to every selected node, replacing its settings
if already attached. The familiar behavior settings below edit existing copies;
Remove removes that kind from every selected node that has it. Add rule appends
one independently identified rule to every selected node. Each copy fires for
its own owner through the unchanged runtime, never through a shared rule object.
Remove rule removes the addressed slot from all nodes that have it.

Logic edits include all explicitly selected nodes, including a selected child.
The outer-roots convention applies to movement, not to which nodes own logic.
Names are not offered in the group inspector and remain untouched. Tags, node
appearance assignment and text template fields remain single-node tools;
existing rule target, tag filter and variable controls remain editable inside
the group rule settings. No new targeting, tag or variable semantics are added.

### History, persistence and code API

One completed group field change, attach, add or remove is one complete workspace
history step. Undo restores every prior node record together and redo reapplies
them together. The ordinary autosave boundary runs once per accepted group edit.
Invalid batches roll back completely; no-op edits create no history entry.
Group representations are transient editor data. Existing per-node behaviors,
rules and project serialization are unchanged, with no schema change, new data
kind, dependency or runtime change. No new canon ruling was needed.

The headless API on createEditorState() is the same operation used by the panels:

~~~js
state.selectNodes([first, second]);
state.shiftSelection({ x: -2.5, y: 3.125 }); // exact local delta on outer roots
state.shiftSelection({ x: 7, y: 0 }, true); // opt into existing Move snapping
const ids = state.selectionNodes.map(node => node.id);
const sample = state.readInspectorGroup(ids); // detached union, no mutation
state.editInspectorGroup(ids, 'addBehavior', null, { kind: 'drift', vx: 80, vy: 45 });
state.editInspectorGroup(ids, 'editBehavior', 'drift',
  { ...sample.behaviors.drift, vx: -12.5 }, sample.behaviors.drift);
state.editInspectorGroup(ids, 'removeBehavior', 'drift');
state.editInspectorGroup(ids, 'addRule', null, {
  when: { kind: 'worldStart' }, then: { kind: 'changeColor', color: '#abcdef' }
});
const before = state.readInspectorGroup(ids).rules[0];
state.editInspectorGroup(ids, 'editRule', 0,
  { ...before, then: { ...before.then, color: '#123456' } }, before);
state.editInspectorGroup(ids, 'removeRule', 0);
~~~

Logic operations address attached IDs independently of selection and return
whether a valid batch changed data. Rule keys are zero-based slots, while the
UI labels them starting at one. The before argument supplies the representative
used to calculate an edit patch; read a fresh sample before each code edit.
Add operations copy input records and assign rule IDs independently. Existing
single-node validators remain the authority. The mounted editor wraps each
group method once for autosave and history; direct headless callers can record
whole before and after serializeScene snapshots through createHistory.

Deterministic tests execute production inspector handlers and real movement
and rule systems. Coverage includes selection presentation, negative and
fractional deltas, outer roots, project snapping, union edits and missing copies,
independent owner logic, atomic rejection, complete undo and redo snapshots,
single-node parity and project roundtrips.

### Open ground

Multi-edit of node names, tag painting across selections, group alignment and
distribution tools, and copying rules between nodes remain open. No linked
behavior or rule instance, inferred semantic rule matching, or group runtime
object is introduced.

## Repaint saved drawings in place

The painter opens from Draw image in the assets panel. Choose a square canvas,
paint with the brush, eraser or shape tools, and enter an Asset name. Save as asset
encodes a PNG into the project's ordinary image catalog. A node holds an assetId,
not a frozen copy of its pixels. Assign the image through the existing appearance
controls or drag it into the world.

Previously, Open in painter loaded a supported square PNG as a detached canvas,
cleared the painter undo stack, locked the native size and suggested an edit
suffix. Save as asset always imported another record. It did not write back to
the original. That draft loader and its default code API remain unchanged.
Unsaved new drawings still stay in the open session when closed and reopened
through Draw image. They are not project assets until explicitly saved.

Opening a saved project PNG with Open in painter now keeps its existing name
and identity in the mounted painter session. Save drawing writes pixels and any
edited name back to that same record. Every node referring to it reads the new
pixels naturally through the existing renderer. No duplicate is created. After
a first Save as asset, later Save drawing clicks also update that saved record.

Save as copy is available beside Save drawing for a saved session. It imports a
new identity named from the entered name plus edit, with a numeric suffix if
needed to distinguish existing names. The original stays byte-identical. The
new copy becomes the current saved drawing, so a subsequent Save drawing updates
the copy rather than silently returning to the original. Reopen the original
from the project to edit it again. A removed source cannot silently become a
new asset: an in-place save reports the missing identity.

Close drawing and Escape discard unsaved edits to a reopened saved image. All
painting happens on a detached canvas; no save means no change to project data,
including name changes. Opening another saved image starts from its saved pixels.
The prior unsaved new-drawing session behavior is retained.

### History and persistence

The existing workspace history already serializes the asset catalog. Each
explicit painter save uses its ordinary changed callback once, creating one
whole-project history step and running the existing autosave. Undo restores the
prior pixels and name together; redo restores the repaint. Saving identical
data does not add a history step. Cancel and close create no project history.
The painter retains its separate bounded Undo drawing bitmap stack for local
strokes and shapes. Opening a saved image clears that local stack as before.
There is no new history system, schema, dependency, runtime, collision or rule
change. Existing projects need no migration. No new canon ruling was needed,
so DESIGN.md and ROADMAP.md are untouched.

### Shared code API

~~~js
import { replaceAsset } from './src/assets.js';
import { savePainterDraft, openPainterDraft } from './editor/js/editor-ui.js';

// Raw embedded data follows the same atomic validation as the painter.
const saved = replaceAsset(root, assetId, pngDataURL); // preserves name
replaceAsset(root, assetId, pngDataURL, 'Renamed drawing');

// Canvas callers use the exact operation used by the mounted controls.
savePainterDraft(root, canvas, 'New drawing'); // imports, as before
savePainterDraft(root, canvas, 'Renamed drawing', assetId); // updates in place
const copy = savePainterDraft(root, canvas, 'Renamed drawing', assetId, true);
// Future edits can target copy.id. The original is untouched.
~~~

replaceAsset returns a detached record and throws before mutation for an absent
identity, invalid data or blank name. savePainterDraft uses that operation for
an explicit identity, otherwise the existing import API. Its copy flag always
imports under the unique edit-suffixed name. openPainterDraft continues to load
a detached native-size PNG, reset local history and return size and an edit name;
the mounted saved-image workflow owns source identity and the original name.
Headless callers own their transaction boundary: record before and after
serializeScene snapshots with createHistory, and call saveWorkspace as needed.
The mounted editor already does both through its changed callback.

Deterministic CI tests cover stable identity and actual renderer source reads,
copy isolation and names, detached cancel/close semantics, in-place rename,
unchanged draft defaults, history undo/redo, export and autosave roundtrips,
legacy projects, API parity and invalid edits. Browser controls and native image
decoding are a separate live check, not simulated by those headless fixtures.

### Open ground

Non-destructive layer editing, extended brush history inside the painter,
painting directly onto the scene canvas and versioning assets remain open.
The current bounded bitmap undo is not layers, asset versions or an unlimited
brush history. Repainting affects every use of the image; Save as copy is the
explicit way to preserve the original.

Assignment clarification: the current image catalog is not a draggable palette.
For a painted image, create or select a scene node, then choose the saved image
in its Appearance control. The earlier drag wording in this section describes
the general shape palette, not an image-catalog capability.

## Opt-in move choreography (December 9, 2026)

REPLACE NOT QUEUE remains the default. A move action without `queued` still
replaces its running position glide from the current interpolated position.
An explicit `queued: true` on Move by or Move to opts into FIFO choreography.
In the rule editor, check **Wait for the current move to finish**. Unchecking
removes the flag rather than adding data to older actions.

A queued move starts immediately on an idle channel. Otherwise it waits behind
the running move and earlier queued entries on that target node. Each segment
keeps its own seconds and easing. Move by captures its relative origin when it
starts, not when it joins the queue. Move to keeps its authored local endpoint.
Frame overshoot is carried into following segments, so there is no extra frame
between moves. Zero-second queued segments land at their turn, including at an
exact boundary, before the following segment starts.

Queues belong to each target node's position channel, not to a rule owner.
Target selectors resolve when the action fires. Two targets can start the same
queued action at different times because their channels have different work.
Rotation and scale remain independent replacement-only channels. A direct,
unmarked position move cancels both the running move and its entire waiting
queue. Replacement is the boss: a direct order breaks the plan.

Pause advances neither the current segment nor the queue because both share the
play clock. Resume continues from that same point without paused wall time.
A Stop rule cancels all of its node's transform channels and empties the position
queue. The editor's Stop discards the disposable play world, including all its
runtime work. Destroy retires every node in the removed subtree and its queue.
Waiting entries whose owner is destroyed are silently skipped on dispatch,
without delaying surviving entries. Destroyed targets never dispatch again.
All endpoints, elapsed time, owners and waiting lists are session-only state in
the existing per-node WeakMap, not a second movement system or saved project data.

### Code door

The visual editor and code use the same validation and channel machinery:

~~~js
import { moveBy, moveTo } from './src/systems/movement.js';
moveBy(world, 'actor', { dx: 120, dy: 0, seconds: 2 });
moveBy(world, 'actor', { dx: 0, dy: 80, seconds: 1, easing: 'ease-in', queued: true });
moveTo(world, 'actor', { x: 0, y: 80, seconds: 1, easing: 'smooth', queued: true });
// Targeted calls queue independently on each matched play node.
moveBy(world, 'director', { dx: 40, dy: 0, seconds: 1, queued: true,
  target: { kind: 'tag', value: 'cast' } });
// A normal call cancels that target's running position move and waiting plan.
moveTo(world, 'actor', { x: 0, y: 0, seconds: 1 });
~~~

Rule definitions accept the same boolean flag in `then`. Code that calls
`startMove(node, action, owner)` directly may provide the play owner for waiting
entry retirement; omitting it uses the moving node. `executeNodeAction` and the
by-ID helpers pass the resolved owner automatically. Omit `queued` or use false
for replacement. The flag is rejected on rotation and scale actions.

### Project compatibility and proof

The project schema advances from 11 to 12. Like the previous migration, it adds
nothing to existing action data: absence still means replacement, and the input
project is never mutated. The codec roundtrips authored boolean queue flags,
but never saves live queues. Existing projects retain their movement behavior.
The headless glide suite exercises FIFO boundaries, duration and easing, idle
start, large frame overshoot, zero-time segments, replacement, pause, Stop,
destroyed targets and owners, per-target dispatch, old-data migration,
serialization, deterministic frame partitions and code/rule API parity.
The existing replace, rotation and scale matrices remain active in CI.

### Open ground

Queueing rotation and scale channels, named sequences, looping a queue,
cancelling one queued item without clearing the rest, and queue depth limits
remain open. This is explicit move choreography only, not a general scheduler.


## Multiplicative scale glides

Scale by sits beside Scale to in the visual action editor. Scale to still chooses
an absolute local scale. Scale by captures the recipient's current local scale
when the action starts, multiplies it by the requested factors, and glides from
that captured start to the product over Seconds. It uses the same linear,
ease-in, ease-out and smooth easings and exact endpoint assignment as Scale to.
Repeated completed actions compound: starting at one, a factor of 1.5 reaches
1.5, another 1.5 reaches 2.25, and a factor of 0.5 then reaches 1.125.

The transform model has separate X and Y scale axes. Action data therefore uses
x and y factors, in the same shape as Scale to, and never changes Z. The editor
defaults to a shared Factor field that writes both axes. Select Separate factors
to expose Factor X and Factor Y, or turn it off to copy X to Y and return to one
field. Duration and easing stay visible in either shape.

Both factors must be finite positive numbers. One is a legal no-op glide, even
with a positive duration. Zero, negative, string and non-finite factors are
rejected without changing the node or replacing its current glide. The error
identifies the bad axis and value. There is no silent numeric coercion or clamp:
zero would collapse a node and a negative factor would introduce mirroring, not
ordinary multiplicative growth. Existing signed or zero local scales and the
older absolute Scale to action keep their prior meaning; positive multiplication
does not introduce a new sign inversion.

Scale by is replacement-only on the scale channel. Starting either Scale by or
Scale to replaces that channel from its current interpolated value, not from the
previous start or destination. There is no scale queue flag. Move queues remain
independent, and neither rotation nor position is cancelled by a scale action.
Factor one still owns the scale channel for its duration, including pulse
suppression. Pulse phase and scale writes pause during any scale glide and
resume on the movement pass after it lands, exactly as before.

The optional target is the same selector used by the other node-scoped actions.
Leave the visual target blank, or omit target in code, to affect the owner.
Exact-name and tag selectors affect every matching live node in tree order,
parent before children. Matching is case-sensitive. Each recipient captures its
own current scale. An explicit empty selector or a missing match affects nobody.
Conditions still belong to the rule owner, not to the recipients.

Pause freezes the play clock and therefore the glide; resuming does not count
paused wall time. A Stop rule cancels pending transform channels at their current
values. Editor Stop discards the disposable preview world, so neither its scale
nor its unfinished work can leak into the editing workspace.

### Scale by from code

Both visual rules and code use the same movement core, validation, easing and
target resolution. The by-ID helper returns whether any recipient accepted the
action. Invalid factors throw a RangeError with the shared factor diagnostic;
the lower-level copyMoveAction keeps its existing null-on-invalid contract and
startMove returns false without mutation. Invalid visual edits restore the last
accepted data and show the same diagnostic.

```js
import { scaleBy } from './src/systems/movement.js';

// Uniform growth over one play second.
scaleBy(playWorld, nodeId, { x: 1.5, y: 1.5, seconds: 1 });
// Independent factors on every node with the exact tag.
scaleBy(playWorld, nodeId, { x: 2, y: 0.5, seconds: 1, easing: 'smooth',
  target: { kind: 'tag', value: 'actors' } });
// Equivalent rule data for the shared authoring API.
state.addRule(node, { when: { kind: 'worldStart' }, then: {
  kind: 'scaleBy', x: 1.5, y: 1.5, seconds: 1, easing: 'linear'
} });
```

Only action definitions serialize. Captured endpoints, elapsed time and channel
ownership remain disposable runtime state. No schema bump or migration is
needed: like Scale to, Scale by adds a supported kind within the existing rule
envelope, not a new project field. Existing projects, actions and absent flags
remain unchanged. Export, import, copy and the code authoring path preserve the
same factors, duration, easing and optional target.

The headless CI suite exercises all easing samples against the play clock,
compounding, no-op factors, atomic invalid input, separate axes, replacements,
target order, pause, Stop, pulse, unchanged old data, serialization, determinism,
code parity and the actual visual factor controls. This extends existing canon;
DESIGN.md and ROADMAP.md need no append for an engineering addition within those
rulings. Open ground remains scale-by queueing if ever wanted, snapping scale
factors, and minimum or maximum scale clamps. None is silently supplied today.

## Mixed condition units and string append

December 9, 2026.

This dated addition extends the earlier flat ALL/ANY condition ruling rather
than replacing it. A rule still combines its ordered condition list using its
own ALL or ANY mode. An entry may now be a contiguous condition group with its
own ALL or ANY mode. The group's boolean result is one entry in the outer list.
Thus ANY with an ALL group containing A and B followed by C means (A and B) or C.
ALL with the same entries means (A and B) and C. Single-member groups are legal
and transparent. Evaluation follows list order and short-circuits using the
selected mode. No condition has write side effects.

Groups cannot contain groups. One level covers the common mixed expression
without making the visual list hard to read. Empty groups are rejected by the
shared authoring and import boundaries, not silently treated as true. The
visual Add condition group button starts with one real is-touching condition.
The group header has its own mode control. Members have the same comparison,
filter and Remove condition controls as lone entries. Move into group buttons
append a lone condition to the chosen group; Move out of group places it just
after that group. Removing or moving the final member removes the empty group.
Group drag reordering and deeper nesting remain open ground.

### Is not touching and edge frames

Is not touching is the exact negation of is touching on the latest collision
snapshot. It uses the same owner, any-node blank selector, exact case-sensitive
node name, or exact tag selector. It uses true rotation-aware rectangle and
circle geometry, not bounding boxes. Inclusive edge contact counts as touching,
so is not touching is false at contact, including exact tangency. A clear owner
or no matching partner makes it true. A node without a collision primitive has
no contacts and therefore passes the negative condition.

Frame order stays movement, collision, rules, render. On the frame contact
begins, overlapBegins edges and current contacts come from the same collision
pass: is not touching is false for that partner. On the separation frame,
overlapEnds is queued and the current contact is absent, so is not touching is
true unless another matching partner still touches. Destroyed nodes are retired
without synthesized exit events as before. Conditions read the collision
snapshot, not a fresh detection pass: transform writes during rules are seen by
collision next frame, while explicit destruction forgets retired contacts in
the same pass. With multiple partners, an end edge does not imply all are clear.

Groups and negative contact do not generate events. They gate an existing
firing. A failed group consumes an event just as a failed lone condition does,
including once-after, overlap edges and scheduled timer boundaries. Each queued
firing rechecks its conditions. Tree order stays parent before child, followed
by rule-array order, so later rules see earlier variable writes in the same pass.

### Append to string

Append to string adds text to the current string value. It never coerces a
number destination. Known number targets and nonstring append input are
rejected before a write, without changing either runtime values or definitions.
The visual destination list contains strings only. Missing destinations remain
dangling fail-closed references and do nothing at runtime.

The appended text is a brace template, resolved once when that action fires
through the exact interpolation function used by text nodes. Number variables
can appear inside the template. Earlier writes in the same pass are visible;
unknown tokens stay literal. Self references read the value before this append.
Inserted values are not recursively expanded. Text rendering after rules sees
the appended value immediately. Append changes disposable play values only,
never a project's stored starting value. Stop and a new Play reset as before.

### Plain serializable code API

~~~js
import { conditionsPass, copyConditions, variableAction, appendVariable }
  from './src/variables.js';

const conditions = copyConditions([
  { kind: 'group', mode: 'ALL', conditions: [
    { kind: 'isNotTouching', name: 'Hazard' },
    { kind: 'atLeast', variable: 'score', value: 1 }
  ] },
  { kind: 'isExactly', variable: 'word', value: 'ready' }
]);
state.addRule(owner, {
  when: { kind: 'key', code: 'KeyA', label: 'a', mode: 'tapped' },
  conditionMode: 'ANY', conditions,
  then: variableAction('appendVariable', 'word', '{score}!', 'string')
});
// The exact same core without a rule or visual panel:
const allowed = conditionsPass(world, conditions, 'ANY', owner);
if (allowed) appendVariable(world, 'word', '{score}!');
// The editor state wrapper is also available to code:
state.appendVariable('word', '{score}!');
~~~

Use the same play world and owner for direct condition queries. The caller
advances collision with collectTouches before queries, just as the play loop
does. Groups are plain data, not DOM objects or hidden executable closures.
variableAction accepts appendVariable with a string type; known definitions are
also checked at state.addRule and project import. Direct append throws TypeError
on a number target; state.addRule rejects incompatible rule edits with false.
Both paths leave values unchanged on rejection. Variable rename reaches group
members, append destinations and brace references in appended templates.

### Compatibility and proof

No schema change is needed. The existing generic rule envelope already stores
optional condition data and extensible action kinds. Absent groups mean the same
flat list with the same ALL default, and an absent or empty top-level condition
list stays unconditional in either mode. Migration injects no groups, modes or
append actions into older data. Existing snapshots retain their rule data shape.
An older build cannot understand new condition kinds, so use the current editor
for projects that actually contain these additions.

Deterministic CI tests exercise negative contact filters and edge frames, true
rotated primitives, mixed truth tables in both outer modes, group toggles and
single-member units, consumed failures, same-pass append templates, atomic type
rejection, roundtrips, legacy flat behavior, replay determinism, rename and the
actual mounted inspector controls. No dependencies or separate execution model
were added.

### Open ground

Deeper group nesting, group drag reordering, negated string comparisons such as
is not exactly, and appending to number destinations if ever wanted remain
unimplemented. String comparison still offers only is exactly. Number append
would need a new explicit ruling rather than quiet coercion.


## Spawn as a child

The existing Spawn action can now attach its copied subtree to a chosen parent.
This is the same spawn flow, not a second constructor. A spawn snapshot copies
its node, descendants, name, tags, transform data, shape or image reference,
behaviors and rules exactly as before. Internal behavior and touch IDs are
remapped to fresh runtime IDs. The displayed names stay the snapshot names.
Births live only in the disposable Play tree; Stop leaves the workspace intact.
They render at the end of the firing pass and join movement, collision and rules
on the next frame. Existing cooldowns and the cumulative birth cap still apply.

### Landing honestly without changing old projects

Spawn already takes **offsets**, not absolute world coordinates. It anchors on
the rule owner, or on the touched node for a touch event. That existing meaning
is kept. When a parent selector is present, Spawn takes the anchor's composed
world origin plus the X and Y offsets, then converts that requested world point
through the inverse of the parent's composed transform into local X and Y.
This conversion is why a rotated or scaled parent cannot displace the copy at
birth. From the next frame onward, the copy rides the parent's translation,
rotation and scale through the same world-transform routine as every child.
Its copied local rotation and scale still compose with its new ancestors; this
is world-origin preservation, not a promise to preserve world orientation.
The current world-space contract is two-dimensional; other stored axes retain
the existing snapshot behavior.

A blank Parent control omits the optional field entirely. Such actions use the
old root-level additive landing path unchanged, including its existing handling
of transformed ancestors. Older projects gain no parent field during loading.
The generic rule envelope already carries the optional selector, so neither a
schema change nor a migration is needed.

### Choosing a parent visually or in code

The Spawn action editor now has **Parent matching** with **Exact node name** and
**Node tag**, and **Parent (blank means scene root)** in the same style as other
actions' target controls. Matching is exact and case-sensitive. Clearing the
text restores root spawning. Changing the Spawn source keeps these options.
The code door uses the same action factory and dispatcher:

```js
import { spawnAction, runRules } from './src/systems/rules.js';
import { snapshotNode } from './editor/js/project.js';

const then = spawnAction(snapshotNode(source), {
  x: 24,
  y: -12,
  parent: { kind: 'name', value: 'Carrier' }
});
state.addRule(creator, { when: { kind: 'worldStart' }, then });

// The visual editor's source capture is equivalent:
const tagged = state.makeSpawnAction(source, {
  parent: { kind: 'tag', value: 'fleet' }
});
// Both code-authored and visually authored rules execute through runRules.
```

Every matching parent receives one independent copy, in parent-before-child tree
order. A tag can therefore produce several copies from a single firing.
Cooldown is per rule firing, not per recipient. The existing cumulative cap
counts every copied descendant and may stop a multi-parent firing partway.
No matching parent means no birth and no error. An explicit empty selector in
code matches nothing, consistent with action targets; the blank visual control
instead removes the field. A collapsed parent transform cannot represent the
requested point, so it is skipped, just as existing reparenting rejects it.

Destroying a parent retires its spawned children and their descendants through
the existing subtree retirement path. A later destroy in the firing pass also
suppresses births queued for that parent. Root protection is unchanged.
A spawned child can itself spawn children through ordinary later events. New
births do not receive a second world-start event. Parent matching snapshots the
live recipients before queuing births, so one tag firing cannot recursively
select the copies it is creating. Existing reparenting behavior is unchanged.

The headless tests cover legacy root spawning across event kinds, composed
world landing and transform inheritance, tag order, missing parents, descendant
retirement, a child spawning a child, snapshot detachment and ID remapping,
older data, serialization, deterministic replay, malformed selectors, collapsed
parents, touch anchors, same-pass transforms and editor/code parity.

### Open ground

Spawn at the owner's position as a distinct explicit choice; spawn with an
initial velocity; choosing local versus world landing per action; per-parent
spawn counts; spawning into a chosen depth of a tree. These remain open, not
claims about controls or APIs that exist today.


## Transform choreography queues, named runs and loops

Move by, move to, rotate by, rotate to, scale by and scale to now share the same
optional queue controls. The earlier move-queue open ground for rotation queues,
scale queues, named queued sequences with cancel, and looping is closed here.
This section supersedes those earlier open-ground entries without rewriting them.

Each disposable play node has three independent channels: position, rotation and
scale. Queued segments run FIFO within their own channel and start immediately
when that channel is idle. Rotation never waits for movement or scaling. Each
segment retains its own duration in play seconds and easing. Relative move and
rotate offsets and multiplicative scale factors capture the current base when
that segment starts, not when it is authored or added to a queue. Replacement
cancels the running segment and clears waiting entries on that channel only.
It does not touch either of the other channel plans. Pause holds active segments
and waiting entries with the play clock. Stop empties all channels. Destroy
retires the node and skips waiting entries owned by it on other targets.
Targeted actions enqueue independently for every recipient in tree order.

A queued action may have a nonblank string label, such as patrol or entrance.
Labels are exact, case-sensitive plain serializable data. Unlabeled queued work
is still legal. A label on an action without queued enabled is rejected, not
silently ignored. Loop also requires queued enabled and a boolean flag. Invalid
metadata is rejected before mutation: the copier returns null, editor authoring
returns false with inspector feedback, and runtime transform helpers throw a
plain TypeError. Old actions without these optional fields keep their behavior;
no fields are added to old project records and no schema bump is needed.

Cancel queued by label removes only waiting entries with that label across all
three channels of each resolved target. It leaves the active segment untouched,
including its final landing, and preserves unlabeled and differently labeled
entries. A missing label match is a silent no-op. The action has the same target
controls as transforms: blank means its owner, otherwise every exact node-name
or tag match is visited parent before child in tree order.

With loop enabled, a completed segment rejoins the back of its channel queue
with its same duration, easing and label. It does not jump ahead of other waiting
entries. A whole named run can loop by labeling and looping each of its segments.
There is no separate sequence object or loop registry. Re-entry is an ordinary
waiting entry. Cancel the label while its looping entry waits behind another
segment to stop that loop. Because cancellation is waiting-only, an active loop
is not removed and may re-enter on completion; use Stop or channel replacement
to end an active turn without waiting for another segment. Zero-duration loops
are bounded to a finite number of instantaneous turns per movement pass, so they
cannot freeze the editor; use a positive duration for time-based choreography.

### Inspector controls

Each of the six transform actions has a Wait for the current move, rotation or
scale to finish checkbox. Enabling it reveals Queue label (optional) and Loop at
the back of this channel queue. Disabling queueing removes label and loop data
rather than retaining invisible settings. Choose Cancel queued by label from
Then to expose Queue label to cancel and the usual target controls. These
controls use the same validation, project codec and dispatch as code.

### Code API

The public helpers in src/systems/movement.js accept queued, label and loop on
moveBy, moveTo, rotateBy, rotateTo, scaleBy and scaleTo. Durations are seconds,
rotation arguments are degrees and scaleBy factors are finite positive X and Y
multipliers. Easing is linear by default and also accepts ease-in, ease-out and
smooth. The shared rule action shape uses kind with the corresponding helper
name. All helpers accept an optional target selector.

```js
import { rotateBy, scaleBy, cancelQueuedByLabel } from './src/systems/movement.js';

rotateBy(world, ownerId, {
  degrees: 90, seconds: 1, easing: 'smooth', queued: true,
  label: 'dance', loop: true,
});
rotateBy(world, ownerId, {
  degrees: -90, seconds: 1, queued: true, label: 'dance', loop: true,
});
scaleBy(world, ownerId, {
  x: 2, y: 0.5, seconds: 1, queued: true, label: 'pulse',
  target: { kind: 'tag', value: 'dancers' },
});
cancelQueuedByLabel(world, ownerId, { label: 'dance' });
// Equivalent rule action, with an optional exact-name or tag target:
const then = { kind: 'cancelQueuedByLabel', label: 'dance' };
```

The deterministic headless choreography tests execute in the existing CI test
job. They cover play-clock FIFO timing and easing, idle dispatch, channel
independence, replacement, pause, Stop, retirement, multi-target dispatch,
waiting-only cancellation, loop fairness and shutdown, invalid metadata,
serialization, visual/code parity, legacy absence and frame partitioning.

### New open ground

- Queue depth limits.
- Cancelling the running segment only.
- Sequences that span multiple nodes.
- A visual queue inspector showing what is waiting.
- Sequence presets reusable across nodes.


### Owner ruling: cancel a named run after its active turn

This ruling supersedes the waiting-only active-loop limitation described in the
Transform choreography queues, named runs and loops section above. Cancel
queued by label still removes only matching waiting entries, but it also turns
off future re-entry for a currently running matching loop. The active segment
finishes at its original duration, easing and endpoint. Its current play-clock
progress is preserved. Only the existing loop flag is disabled; there is no
separate cancellation registry or hidden plan. Other labels and unlabeled work
remain unchanged, and Stop and replacement retain their existing powers.

This makes a single looping segment and a whole named looping run stoppable by
label without cutting their current turn short. The visual Cancel queued by
label action and the cancelQueuedByLabel code helper follow the same ruling.
The additional CI proofs cancel during every transform channel and easing,
check the unchanged intermediate samples and landing, advance far beyond that
landing to prove no re-entry, and verify named-run visual/code parity.

## Physics: solids that push back

December 9, 2026. Physics is opt-in response, not a full dynamics engine. Select
any shape and choose **Attach Physics** in Behaviors. The familiar numeric fields
are **Physics mass** (positive, default 1), **Physics bounce** (0 to 1, default 0)
and **Physics friction** (0 to 1, default 0). Group selection offers the same
settings and Attach Physics to all. Removing Physics returns a shape to its old
detection-only role. Adding Physics does not add Drift.

A solid resolves against every rectangle or circle collision shape. A partner
without Physics is an immovable wall, even if rotated or scaled. Two solids
both move, in inverse-mass shares: mass 3 moves one quarter of a penetration
while mass 1 moves three quarters. No behavior means no response and no changes
to old project data. The existing serializable behavior envelope absorbs this
new kind, so the project schema is unchanged and migrations add nothing.

### One printed flow

The frame still runs movement, collision, rules, render. Movement advances Drift
and scripted transform channels first. Collision now separates solids before
collecting the inclusive settled contact snapshot and its begin/separation
edges. Rules see those corrected positions and that snapshot, not a stale
pre-response pair list. Parent-before-child and rule-array order, same-pass
writes, rechecked conditions and consumed failed events remain unchanged.

Separation is the full minimum translation, not a soft percentage. Rectangles
use their world face normals and circles use true center/corner distances.
Inherited nonuniform scale and shear use the same affine support shapes as
detection; ellipse translation uses deterministic numerical angular refinement.
Corrections and Drift projections go through the complete inverse parent
transform. A singular parent cannot represent an arbitrary world displacement,
so a solid under that parent is fixed until the parent becomes invertible.
Pair traversal is stable tree order. Later pairs can disturb earlier contacts,
so the solver revisits them, up to 32 full-correction sweeps. A scale-relative
roundoff threshold of one ten-billionth avoids chasing microscopic overlap.
Impossible packed configurations can remain constrained at that bound; this is
not a promise of a globally optimal packing solver.

### Bounce and friction are deliberately simple

Only Drift velocity responds. The incoming world-space normal component becomes
its negative times that node's bounce. Bounce 0 stops the incoming component;
bounce 1 reflects it fully. The tangent is unchanged by bounce. Outgoing normal
velocity is never reflected back into a wall. Both solids use their own settings
against the shared normal. This is not momentum exchange: a resting partner
does not acquire Drift or receive the other node's velocity.

While touching, friction multiplies the tangent by exp(-friction * playSeconds),
once per contacting pair per frame. Friction 0 changes nothing. Friction 1 is a
rate leaving exp(-seconds) of the tangent, not an instant sticky switch. This
choice composes over elapsed contact time rather than counting frames. Multiple
walls can each damp a contact. Drift stores parent-local vx and vy; response
projects them into world space and back, so rotated/scaled parents stay honest.
Scripted glides keep their captured endpoints, easing and queue progress. They
can keep driving into separation; that conflict is the creator's choice.

Pause holds the entire play clock, including response and friction. Resume
rebases the clock without charging paused wall time. Stop discards the preview
copy and restores the untouched workspace. Destroy removes the whole subtree
from subsequent collision passes without synthetic separation events for dead
nodes. Spawned children copy Physics data and resolve in their new parent's
space on the next collision pass, like any other solid.

### The same code door

Use the same shared authoring API as the inspector:

```js
state.attachBehavior(ball, { kind: 'physics', mass: 1, bounce: 0.8, friction: 0 });
state.attachBehavior(ball, { kind: 'drift', vx: 120, vy: 75 });
state.detachBehavior(ball, 'physics');
```

Headless callers can validate/detach records with copyBehavior from
src/systems/movement.js, store them in node.behaviors keyed by kind, and run:

```js
movePreview(world, dt);
const pairs = collectTouches(world, dt);
runRules(world, pairs, firstFrame, keys, dt);
```

collectTouches is exported by src/systems/collision.js. Omitting dt preserves
the old detection-only API; zero, negative or nonfinite deltas do not respond.
resolvePhysics(world, dt) and contactTranslation(a, b) are also exported for
headless use. The latter consumes collisionShape geometry and returns a unit
normal from a toward b plus nonnegative depth; a moves opposite that normal.
Do not call resolvePhysics separately and then collectTouches with dt in the
same frame, since that would apply friction twice.

### Proof and open ground

The headless physics test file runs in the regular CI test glob beside every
old-project regression. It covers geometry, inverse mass, walls, several bounce
values, tangent preservation, continuous-time friction, repeated ordinary-speed
contacts, affine parents, no-behavior invariance, pause, destruction, spawned
children, serialization and shared code/visual authoring. Contact damping and
static correction compose across frame partitions. Discrete impact positions
and impact times can vary with frame partition: this is not continuous collision,
and fast objects can tunnel through thin walls between samples.

Open ground: gravity as a Drift preset or a later behavior; momentum exchange
between drifting nodes; rotation from off-center hits; compound shapes;
continuous collision; per-pair response rules such as one-way platforms. There
is no gravity, no joints and no rotation dynamics in this response build.


## Crowd authoring workflow

The inspector shares one authoring API with code. Select a crowd in the tree or
viewport, then edit it without repeating operations node by node. The existing
single-node Name field keeps its exact literal behavior. Names are not required
to be unique; exact name selectors may intentionally address a crowd.

### Copy and append rules

In Rules, **Copy rules** captures the focused node's entire ordered rule list.
With a multi-selection, focus means the last selected node. **Paste rules**
appends that list to every selected node, including selected descendants. Paste
never replaces existing rules. Copy is a deep snapshot: later source edits and
later pasted edits cannot change the clipboard or another target's rules.

Each paste allocates fresh rule identities and remaps internal record identities
and identity references when present. Conditions, groups and actions currently
have no stored identity fields, so no new fields are invented for them. Names
and tag selector text copy verbatim by design: references are meaningful plain
text, not requests to rename other nodes. The clipboard lives only in the editor
session, survives workspace undo/remount, and never enters autosave or export.
Reloading the page clears it. An empty list disables Paste rules.

Code uses state.copyRules(node = state.selection) and
state.pasteRules(ids = selectedIds). Copy accepts an attached source, including
one with no rules. Paste returns whether it appended data. Target IDs are stable
scene node IDs; omitted target lists use all explicit selected nodes.

### Numbered crowd names

For multiple nodes, **Selection base name** commits on field change. Entering
Crowd produces Crowd, Crowd 2, Crowd 3 in parent-before-child tree order, not
selection click order, even across different parents. Other nodes stay untouched.
This is honest crowd naming, not a new unique-name restriction.
Code uses state.renameSelection(base, ids = selectedIds). One target receives
the base literally; the existing state.renameNode(node, name) is unchanged.

### Tag painting

**Tag selection** works for one or many nodes. Enter **Tag name**, then choose
**Add to selection** or **Remove from selection**. Existing adds and absent
removals are silent no-ops. Other labels keep their stored order. Tags remain
case-sensitive, nonempty labels without outer spaces, braces or line breaks.
Code uses state.paintTag(tag, remove = false, ids = selectedIds).
This is additive or subtractive painting, never replacement of the whole list.

### World-space layout

**Align** offers left, center X, right, top, middle Y and bottom. Each node's
world-space axis-aligned box uses its composed translation, rotation and scale.
Edges align to the selection's outer edge; center lines align to the midpoint
of the combined selection bounds. Circles use transformed ellipse extents.
Text uses the same measured layout rectangle as viewport selection.

**Distribute horizontally** and **Distribute vertically** sort current world
centers on that axis, keep the two extremes fixed, and space centers evenly.
Equal centers break ties in tree order. This is even centers, not even gaps.
Alignment needs at least two nodes; distribution needs at least three. Controls
disable below those thresholds and the code API rejects the same edits.

Code uses state.alignSelection(mode, ids = selectedIds, textBounds = new Map()).
Modes are left, centerX, right, top, middleY, bottom, horizontal and vertical.
A text selection requires a Map from text nodes to measured {w, h} rectangles;
the visual control supplies viewport measurements. Code can supply those same
measurements without depending on DOM. Missing text metrics reject safely instead
of guessing font geometry.

Positions write back through the inverse composed parent transform, so rotated,
scaled and mirrored parents work. If both ancestor and descendant are selected,
each receives its own frozen world goal in tree order. Singular parent matrices
reject the whole edit before writing. Layout bypasses snapping intentionally,
so a correct world alignment is not disturbed by local grid rounding. These are
authoring edits only; runtime evaluation and frame ordering are unchanged.

### Undo, persistence and boundaries

Paste, crowd rename, tag paint and layout each use the normal whole-workspace
undo/redo and autosave transaction. Copy changes no project data and therefore
creates no history entry. The existing codec carries every authored edit with
no schema change and no dependencies. Headless tests exercise real inspector
handlers alongside public code paths, including transformed parents and
codec-backed history. Existing projects acquire no new authoring fields.

Open ground: copying one selected rule instead of the whole list, paste with
replace, per-node tag editing in a tag manager, alignment to the scene or camera
instead of the selection, optional snapping during align, and distributing with
even gaps instead of even centers. Deeper condition groups and drag reordering
remain a separate build. No new canon ruling was needed for these workflow
surfaces, so DESIGN.md and ROADMAP.md remain untouched.

## Recursive rules language and positional authoring

December 10, 2026, continuing the December 9 build. This section supersedes the
earlier one-level-group and string-only-append boundaries without rewriting
those historical notes. The project envelope is unchanged. No dependency is
added. DESIGN.md records the corresponding ruling; ROADMAP.md is unchanged.

### Existing flow, extended rather than replaced

A rule is plain data with an id, when event, then action, optional conditions
and optional conditionMode. The outer condition mode combines entries in order.
Previously each group held leaves only, the sole string comparison was isExactly,
and append required a string destination and string input. The editor attached
validated detached rules through addRule, automatically created a group with a
real member and removed it when its final member left. The normal mutation
wrapper recorded the whole workspace for undo and autosave.

The same flow now accepts recursive groups and explicit negated strings. Play
still visits parents before children and rules in array order. Later rules see
earlier writes in the same pass. Each firing rechecks its conditions. A failed
leaf or nested group still consumes that firing, including a once event. The
frame still runs movement, collision, rules, render.

### Recursive groups

A group is { kind: 'group', mode: 'ALL' or 'ANY', conditions: [...] }.
Entries are conditions or more groups. ALL means every entry is true; ANY means
at least one is true. The parent's mode combines a nested group's result like
any other entry. Singletons are transparent. Empty groups are rejected at every
level, including imports. The outermost group counts as level one. Eight levels
are accepted; a ninth gets a plain error. This is a deliberate readable-authoring
boundary, not a different boolean law. The existing implementation gives no
reason to override the requested limit. Old flat and one-level data retain
their meaning and acquire no invented fields.

In the inspector, Add condition group starts a populated group. Each group has
its own Group mode, Add variable condition to group, touch-state buttons and
Add nested group while below the limit. Numbered paths, depth labels and
indentation expose the nesting. Removing or moving the final member removes
empty ancestors in the same edit. Move out of group and Move into group buttons
also apply to complete groups.

Code uses copyConditions(entries), conditionsPass(root, entries, mode, owner)
and state.addRule(node, rule). For example:

~~~js
const conditions = [{ kind: 'group', mode: 'ALL', conditions: [
  { kind: 'group', mode: 'ANY', conditions: [
    { kind: 'isExactly', variable: 'phase', value: 'ready' },
    { kind: 'exactly', variable: 'lives', value: 3 }
  ] },
  { kind: 'isNotExactly', variable: 'phase', value: 'blocked' }
] }];
state.addRule(node, { id: 'ready-rule', when: { kind: 'worldStart' },
  conditions, then: { kind: 'appendVariable', variable: 'score', value: 2 } });
~~~

### Exact string negation

The positive condition remains isExactly: case-sensitive exact string equality,
not contains, numeric conversion or substring matching. isNotExactly is exactly
its boolean opposite. Missing variables make isExactly false and therefore
isNotExactly true. Empty strings compare normally. Known numeric destinations
remain invalid for either string comparison. A failed negative consumes its
event just like a failed positive. Choose is not exactly in a string condition's
Comparison control, or author { kind: 'isNotExactly', variable, value } in code.
Explicit kinds keep saved data self-describing, as isNotTouching already does.

### Append means concatenate text or add a number

String destinations keep the earlier behavior exactly: input must be a string,
brace templates resolve once at append time, unknown tokens remain literal and
self references read the value before appending. A numeric input to a string
destination is rejected, not coerced. A numeric variable token inside a string
template still contributes its displayed text, as before.

For a number destination, a finite number is added and the result stays a number.
A nonblank text value is converted with Number after its one template resolution;
only finite values and finite sums are accepted. Blank text, unknown tokens,
nonnumeric text, booleans, arrays, objects, NaN and infinities are rejected.
Static invalid inputs reject at authoring/import. Templates are checked when
fired because prior rules may change their values. Direct appendVariable throws
TypeError for an invalid resolved numeric write; the rules pass skips only that
write and continues, without corrupting the value. Missing destinations still do
nothing. This is addition on append, not a general arithmetic suite. Subtract,
multiply, divide and friends stay open ground.

The inspector's Append to variable action offers both destination types and an
Append template field. Code uses appendVariable(root, name, value), the editor's
state.appendVariable(name, value), or variableAction('appendVariable', name,
value, destinationType). The action factory returns null for invalid static
inputs. Self append with score 4 and value '{score}' produces numeric 8.

### Dragging, ordered actions and code parity

Drag rule N onto a Drop rule gap to change firing order within that node.
Drag entry 1.2 onto an entry gap, a group's end, or the outer conditions end to
reorder leaves and complete groups, including moving in or out. Drag action N
onto an action gap to reorder actions within one rule. These are moves, not
copies. Rule IDs, selectors and other references travel with their records.
Cross-node drag and multi-selection drag are deliberately not offered.

The prior then record stored one action. Add action introduces the plain record
{ kind: 'sequence', actions: [...] } inside then. The list must be nonempty and
contains leaf actions only, not sequences. Existing singular then records stay
singular until another action is added. Each leaf uses the same Then editor and
Remove action can remove a leaf while retaining at least one. One condition gate
controls the firing, then leaves run in list order with current writes visible.
Destroying the owner stops remaining leaves. Spawn and sound cooldowns belong
to their leaf action, so reordering does not reset or merge their identity.

Shared helpers live in src/rule-authoring.js:

- actionEntries(then) reads legacy or sequence leaves.
- moveRecord(list, from, to) is the common identity-preserving list primitive.
- moveRule(node, from, to) reorders rules.
- moveAction(rule, from, to) reorders sequence leaves.
- moveCondition(rule, sourcePath, destinationGroupPath, to) moves conditions or groups.
- pruneEmptyGroups(entries) removes empty groups bottom-up after authoring edits.

The from index is zero-based. The to index is an insertion gap in the original
list, from zero through list.length. Moving index zero to gap two in [A, B, C]
produces [B, A, C]. A source path includes its entry index; a destination path
names a group, or [] for the outer list. Paths resolve before removal shifts
indices. Moving a group into itself or its descendant, exceeding eight levels,
invalid indices and no-op gaps return false without changing data.

The transactional editor facade exposes state.moveRule(node, from, to),
state.moveCondition(node, ruleId, sourcePath, destinationGroupPath, to),
state.moveAction(node, ruleId, from, to), and
state.setRuleActions(node, ruleId, actions). Visual drops call those same moves.
The normal workspace wrapper records each successful edit once for Undo/Redo
and autosave. A script using a bare createEditorState has model operations only;
the mounted editor supplies history, as with existing addRule edits. Serialization
retains ordered groups, explicit negatives and sequence actions without a schema
change. Pure reorder helpers retain exact object identity; the ordinary codec
still returns detached snapshots.

### Proof and open ground

Deterministic headless tests exercise nested truth tables in both modes, every
empty depth, the boundary at eight and nine, malformed data, consumed events,
old one-level data, exact string complements including missing/empty variables,
finite numeric addition and rejected mixed values, templates, record identity,
rule firing order, entry/group/action moves, history, roundtrips and repeated
replay. Mounted inspector tests invoke the real drag and edit handlers, not a
second model. GitHub Actions executes these with the existing test command.

Open ground: depth beyond eight if needed, reordering across nodes, drag-to-copy
with a modifier, negations of numeric comparisons, subtract/multiply and a fuller
arithmetic action family, and condition search or filter for long lists. Nothing
in this build silently chooses those policies.


## Creation tools: layers, brush history and scene painting

December 10, 2026. This extends the painter rather than adding a second asset
system. Snap-to-nodes, edge alignment, isometric grids and asset versioning are
not included in this build.

### What changed from the previous painter

The previous painter used a square browser canvas at a chosen size, color and
brush width. Brush and eraser motions and rectangle, ellipse and line gestures
changed bitmap pixels. Only eight prior bitmap snapshots were retained for
local undo, without redo. Save encoded a PNG and imported a named asset or
replaced the existing dataURL. The project stored an id, name and embedded image,
not the brush sizes, colors, points or dimensions as separate records. Opening
a supported PNG decoded its dimensions; closing did not edit the saved asset.
The asset list and nodes shared stable ids. Overwrite changed pixels and name
on the same id, leaving every node and template reference intact.

The current painter keeps those stable identities and PNG fallback images.
Newly saved drawings also retain drawing.width, drawing.height and drawing.layers.
Each layer contains name, visible and strokes. Strokes contain tool, color,
width and asset-pixel points. A bitmap field can retain a legacy PNG underneath
new strokes. There is no reconstruction of the original lost brush gestures.
Absent drawing data reads as one visible Layer 1 without changing any old asset
bytes. No project envelope change or migration rewrite is needed.

### Layer controls and rendering

Draw image starts an empty drawing. Choose Canvas size, Drawing tool, Color and
Brush size, then draw on Image drawing canvas. Supported tools remain Brush,
Eraser, Rectangle, Ellipse and Line. Fill background and Clear layer affect only
the selected layer and participate in brush history. Resizing an unsaved drawing
starts a fresh empty session; saved drawing dimensions are fixed.

Add layer creates the next named layer and selects it. Select chooses the layer
for new strokes. Edit its name field to rename it. Hide layer and Show layer
toggle visibility without deleting marks. Remove layer cannot remove the last
layer. Rows run bottom to top in composite order. Drag a row onto another row
to insert before it, or onto Drop layer at top to append it. The down and up
buttons are keyboard alternatives using exactly the same positional operation.
Moves use a gap in the original list, so moving forward subtracts one after
removal. Blank names and invalid positions reject without partial writes.

Visible layers composite in order on isolated surfaces. Eraser affects only
its own layer, never the content below it. Hidden layers keep all strokes and
can be edited while hidden, but will not appear until shown. The PNG fallback
is the same composite as the retained records, and drawing overwrites preserve
asset ids, node appearances and references. Save as copy creates a separate
asset and leaves existing references on the original.

### Brush history and whole-workspace history

Undo drawing and Redo drawing operate on individual completed strokes and on
layer add, remove, reorder, rename and visibility edits in chronological order.
One drag is one stroke, not one entry per pointer sample. Cancelled strokes
restore the prior composite and make no entry. Layer selection is navigation,
not an undo entry. No-op edits preserve the redo branch. New edits discard redo.
History is session-only, never exported or autosaved, and keeps at most 100
entries by dropping the oldest. Drawing-canvas Ctrl+Z and Ctrl+Y, or Ctrl+Shift+Z,
use brush history; text fields keep native editing shortcuts.

A panel draft stays detached until Save drawing or Save as copy. Each save is
one existing whole-workspace transaction, then begins a fresh brush session.
Close drawing discards unsaved panel edits. Reopening starts a new session.
The old drawingHistory bitmap helper remains a compatibility API for earlier
callers and tests; it no longer drives the visual painter.

In scene Paint mode, the original asset updates live. Workspace history holds
one existing gesture transaction open while brush history handles the strokes
and layer operations. Workspace undo is unavailable until that session ends.
End Paint, Close drawing or Save drawing commits the painting session once;
Save drawing exits scene painting. Export, import, New World and Play also end
painting before crossing their workspace boundary. Unrelated node editing
panels are inert during Paint mode. After exit, workspace Undo and Redo keep
their prior whole-workspace meaning and restore the complete before/after asset.
This reuses the existing workspace gesture seam instead of inventing a second
project-history store. In an unchanged session, identical snapshots make no
workspace history entry.

### Paint where the drawing sits

Select one node whose appearance is a saved drawing, then choose Paint in the
scene toolbar. Supported legacy square PNGs can also open as one bitmap layer.
The floating drawing controls and scene canvas now share the same session,
active layer, tools and brush history. Paint directly on the node, or draw in
its panel canvas, and both doors edit the same records. Every node referencing
that asset updates live, not just the selected instance. End Paint finishes.

The editor camera pans and zooms independently of project data. A scene sample
first converts CSS pixels to canvas backing pixels, reverses editor pan and
zoom, then uses the inverse composed world transform of root, parents and node.
The renderer's centered contain fit converts that node-local position into
asset pixels. Rotated, scaled, reflected and nested nodes use this same path.
Singular transforms and samples outside the fitted image are ignored. Color
and brush width are retained in asset space, so a scaled node scales its ink
naturally. Camera movement and edit zoom do not alter saved stroke coordinates.
The disposable play camera, its zoom and smoothing remain play-only; painting
is unavailable during Play. Painting without a selected drawing is not included.

### Code APIs behind the controls

~~~js
import { readDrawing, createBrushSession, renderDrawing, publishDrawing,
  drawingWorldMatrix, sceneDrawingPoint } from './src/drawing.js';
import { replaceDrawing, listAssets } from './src/assets.js';

const draft = readDrawing(asset, 128, 128); // Legacy read is detached.
const brush = createBrushSession(draft, drawing => repaint(drawing));
brush.addLayer();
brush.selectLayer(1);
brush.renameLayer(1, 'Highlights');
brush.setLayerVisible(1, false);
brush.moveLayer(1, 0); // Original-list destination gap.
brush.removeLayer(1); // Last-layer removal returns false.
brush.stroke({ tool: 'Brush', color: '#ffd080', width: 8,
  points: [{ x: 10, y: 12 }, { x: 30, y: 22 }] });
brush.undo();
brush.redo();
const records = renderDrawing(ctx, brush.drawing, makeCanvas, decodedBitmaps);
replaceDrawing(root, asset.id, brush.drawing, canvas.toDataURL('image/png'), name);
// Live scene publishing uses the actual catalog object, never listAssets copies.
publishDrawing(root.assets.find(a => a.id === asset.id), brush.drawing, canvas);
const matrix = drawingWorldMatrix(root, node);
const local = sceneDrawingPoint(view, matrix, node.shape, brush.drawing, backingPoint);
const finalDrawing = brush.end(); // Ends history and forbids further edits.
~~~

readDrawing defaults to a new empty drawing when no asset is supplied.
validateDrawing validates dimensions, nonempty layer stacks and stroke data.
createBrushSession exposes detached drawing, activeLayer, length, canUndo and
canRedo getters. All visual layer and stroke operations call this same API.
renderStroke is the shared replay primitive; renderDrawing returns deterministic
visible layer/stroke render records and uses isolated layer surfaces.
replaceDrawing validates all inputs before replacing one stable asset record.
listAssets and project serialization deep-copy optional drawing data.
publishDrawing updates retained records, the PNG fallback and a browser-only
composite surface; drawingSurface reads that live cache, never project data.

mountCreationPainter in editor/js/creation-painter.js connects those primitives
to actual controls. Its returned openAsset, beginScene, stop, save and session
API supports the same code door. Its paintTransaction helper wraps the existing
beginGesture/endGesture hooks and ends idempotently. inspectCreationSession in
editor/js/editor-main.js provides a detached project snapshot, current painter
records, camera and workspace flags for browser instrumentation, including live
unsaved scene strokes. It does not expose mutable workspace history.

### Proof and open ground

The deterministic headless creation-painter tests execute in the normal CI
node:test suite. They exercise legacy no-rewrite reads, all layer operations,
composite records, layer-local erasure, stable overwrite references, detached
records, brush undo/redo and its cap, session scope, camera/inverse transform
mapping including nested parents, live render surfaces, the single workspace
entry seam, serialization, rejected malformed data, API parity and determinism.
These record-level tests do not claim to decode or compare browser canvas pixels.

Open ground: layer opacity and blend modes; per-layer locking; more than 100
history entries; painting new drawings directly on the scene without a selected
node; painting across multiple nodes; pressure or tilt input. Snap-to-nodes,
edge alignment, isometric grids and asset versioning remain the next creation
tools half, not hidden partial implementations here.


### Mounted-editor inspection and pointer integration proof

The running editor also exposes gkilnCreation.inspect() on the browser global.
It returns the same detached evidence as inspectCreationSession, without
importing the editor entry point from an automation realm that might maintain
a separate module cache. Use that inspection door for live proofs. The mounted
controller tests additionally exercise real control callbacks, both panel and
scene pointer listeners sharing one history, panel draft isolation, save-time
history reset, scene save flushing once, and cancelled live previews.

## Magnetic placement, diamond grids and asset history

December 10, 2026. The next creation tools are now implemented. This section
supersedes the earlier open-ground listing of these three features without
rewriting that historical record. All controls use shared, dependency-free APIs.

### What changed from the previous flow

Previously, creation and Move quantized parent-local XY to the square grid,
and Rotate quantized its local gesture angle. Those project-owned settings
already traveled through autosave, export and import. The viewport did not
paint a lattice. Move samples already shared one workspace gesture transaction.
Catalog images already had stable identities, embedded pixels and optional
retained drawing layers; painter saves replaced that identity in place.
Those seams are extended rather than replaced here.

### Magnetic edges and centers

Keep Snap on and use Move. A dragged shape's world AABB minimum, center and
maximum anchors find the same anchors on other scene nodes, horizontally and
vertically. This includes edge-to-edge, edge-to-center and center-to-center.
The AABBs include every ancestor's translation, rotation and scale, including
nonuniform and negative scales. Ellipse extents use their transformed radii.
Cyan guide lines mark attracted world edges or centers while the Move gesture
is active. They are transient editor overlays, not saved scene geometry.

Node snap threshold in world units sits beside Grid type, Grid size in pixels
and Rotation snap step in degrees. The modest default is 6 world units; it is
not a zoom-dependent screen distance. Set it to 0 to disable node attraction.
Hold Control to suppress node attraction for the current pointer samples and
palette drop while preserving grid snapping. Alt is deliberately not reused:
Alt-drag already reparents a node. Releasing Control resumes node attraction.
The master Snap toggle disables position, node and rotation gesture snapping.

The nearest anchor pair wins independently per world axis, within an inclusive
threshold. Distance ties choose ascending code-unit node id, then target anchor
order and moving anchor order: minimum, center, maximum. Candidate order does
not depend on tree drawing order. The dragged node, its descendants, and all
other moving selected roots and their descendants are never stationary snap
targets. The scene root itself is not a target. Creation uses the same targets
and priority as Move. Paste and relative group-inspector shifts retain their
existing grid-only APIs; typed inspector edits, nudges, alignment and runtime
movement do not silently acquire attraction.

The resolver never writes undo history. Pointerdown opens the existing
workspace gesture and pointerup closes it once; all magnetic samples belong
to that one transaction, with no extra entries for guides or candidate changes.

### Isometric lattice

Grid type offers square and isometric. Square is the default, retains the
existing parent-local quantizer and keeps the previous uncluttered viewport.
Isometric paints a diamond lattice through the editor camera. Cell size uses
the existing Grid size in pixels field, expressed in world units before zoom.
Dense views may display a sampled subset of lines to bound rendering work;
this never coarsens the snap lattice.

For cell size s, the world basis is (s, s/2) and (-s, s/2). Convert world XY to
u = x/(2s) + y/s and v = y/s - x/(2s), round u and v, then convert back with
x = s(u-v), y = s(u+v)/2. Math.round ties go toward positive infinity, including
negative ties. This exact, deterministic coordinate-wise lattice rounding is
not an extra Euclidean-nearest-intersection search. Created and dragged nodes
with no active node attraction land at world diamond intersections even under
rotated or scaled parents.

Priority is explicit: measure node candidates from the raw proposed world
AABB; an attracted axis overrides the grid only on that axis. The other axis
keeps its grid result. Node alignment may therefore move a node off an iso
intersection. Set node threshold to 0 or hold Control when the lattice alone
must win. Rotation snap remains its independent local-angle quantizer; later
position snapping uses the resulting composed AABB. Nothing claims to satisfy
incompatible grid and node anchors simultaneously.

Grid type, size and threshold serialize with the existing editor settings.
An absent grid type means square and an absent threshold means 6. Old node
positions are not rewritten on load. There is no project-envelope change.

### Asset snapshots and non-destructive restore

Every created or imported catalog image has an initially empty history. A
successful in-place overwrite, including a retained layered drawing save,
appends the previous name, embedded pixels and optional drawing layers before
installing new content. Rename alone is not a content overwrite. Layer names,
visibility and stroke records survive in their full snapshot, not only the PNG.

Open an asset's History details in the asset panel to see oldest-to-newest
snapshots and Restore snapshot controls. The cap is 10 previous snapshots per
asset, excluding current content. The oldest drops when the cap is exceeded.
These are full snapshots, not diffs: large imported images and layered drawings
increase browser storage and exported project size. Existing autosave failure
reporting still advises exporting a copy if browser storage is exhausted.

Restore is non-destructive. It first clones the chosen content, appends the
pre-restore current content, then makes the chosen content current. The chosen
entry is not consumed, except when the ordinary oldest-drop cap removes it.
The catalog id and record identity do not change; all live nodes and captured
spawn templates keep their existing references. Restore is one ordinary
workspace edit and can be undone/redone there as well as recovered through
asset history. History controls are disabled while painting or playing.
Absent histories in older projects mean empty, without invented prior states.
Validation rejects malformed, over-cap or recursively nested history data.

### Code doors beside the controls

The same editor state API implements the visual settings and placements:

```js
import { createEditorState } from './editor/js/editor-state.js';
const state = createEditorState();
state.setEditorSettings({ gridType: 'isometric', gridSize: 32,
  nodeSnapThreshold: 6, rotationStep: 15, snapEnabled: true });
const shape = state.addNode('rect', { x: 123, y: 87 });
state.moveNode(shape, { x: 209, y: 141 }, true);
state.moveNode(shape, { x: 209, y: 141 }, { suppressed: true });
state.addNode('circle', { x: 127, y: 91 }, state.root, { suppressed: true });
state.rotateNode(shape, 23, true);
const settings = state.readEditorSettings();
const guides = state.snapGuides;
```

readEditorSettings and setEditorSettings in editor/js/workspace-tools.js also
operate directly on a root or project envelope. snapPosition is the existing
grid-only parent-local helper, while snapNodePlacement(root, node, point,
options) is the world-aware creation/Move resolver. Its options accept
suppressed, entries and excludedRoots. worldEntries uses the renderer's shared
composeWorldTransform; callers may provide exact text bounds through its bounds
callback. The visual Move handler supplies its measured text entries. The
headless default follows the editor alignment API's conservative text estimate.
nodeBounds and snapBounds expose AABB construction and nearest-pair selection.
worldToLattice, latticeToWorld and snapGridPoint expose the complete diamond
math and unchanged square quantizer. transformGroup accepts the same resolver
options as its placement field. These helpers return detached results and do
not create history entries themselves.

Catalog controls call the corresponding asset APIs:

```js
import { listAssets, replaceAsset, replaceDrawing,
  listAssetVersions, restoreAssetVersion } from './src/assets.js';
const asset = listAssets(state.root)[0];
// Supply complete embedded image bytes, never an external URL.
replaceAsset(state.root, asset.id, embeddedImage, 'Edited image');
replaceDrawing(state.root, asset.id, retainedLayers, embeddedComposite);
const snapshots = listAssetVersions(state.root, asset.id);
restoreAssetVersion(state.root, asset.id, 0);
```

History indexes are oldest-to-newest and can shift when the cap drops an old
entry. Read a fresh list before restoring. importAsset remains the common
new-image path for imports and newly created drawings. replaceDrawing retains
both its layer data and composite PNG; replaceAsset removes stale retained
drawing data when replacing it with plain imported pixels. listAssets and
listAssetVersions return detached histories. Serialization includes those
optional histories through the existing catalog seam.

The visual asset panel calls its existing changed hook once after restore.
Code integrations should similarly group asset edits inside their workspace
transaction, as the painter does. Drawing brush history remains separate from
workspace undo; an asset snapshot is captured for each successful live content
overwrite, including live scene-paint publication. It is not a replacement for
the painting session's brush undo/redo.

The mounted gkilnCreation.inspect() evidence now also includes snapping.active
and detached world guides. It observes the actual editor without starting a
second module instance. drawIsometricGrid is exported by editor-ui.js for the
same camera-aware overlay used by the controls.

### Proof and remaining open ground

The normal CI node:test suite exercises composed bounds, threshold math,
deterministic ties, descendant and group exclusions, modifier suppression,
actual creation and Move handlers, single-transaction drag undo, world diamond
mapping across several cell sizes, square compatibility, absent settings,
codec roundtrips, deterministic replay, snapshot caps, non-destructive restore,
stable node/template references and retained hidden drawing layers. Control
and render-call tests complement data tests; they do not pretend to compare
browser canvas pixels. Actual deployment observations are reported with the
build rather than hard-coded as timeless claims here.

Open ground: snap strength or falloff; snapping during alignment operations;
snapping to scene or camera bounds; hexagonal and custom grids; per-layer or
per-node snap exclusion; asset snapshot labels and diffs; exporting or archiving
old snapshots separately; larger snapshot caps. No hidden implementation of
those choices is implied by the controls delivered here.

### Initial drawings, completed publications and restore caches

December 10, 2026. The shared snapshot writer also covers completed scene
painting publications. Transient pointer previews are browser-surface-only:
they neither replace portable asset records nor append snapshots, and cancel
returns to the last committed drawing without a historical entry. Repeating
an identical committed publication does not append another snapshot. Explicit
catalog overwrite and Save drawing remain content writes. This clarifies what
"live content overwrite" means in the preceding section.

importDrawing(root, name, drawing, dataURL) in src/assets.js creates a layered
asset as one initial state with empty history, rather than importing a temporary
PNG-only asset and treating its layers as a later overwrite. It validates and
detaches all retained data. The visual painter uses this same code door for
new drawings and Save as copy. Existing images still use replaceDrawing.

publishDrawing(asset, drawing, canvas, { preview: true }) in src/drawing.js
updates only the transient composite. Its default committed publication uses
the shared leaf-module snapshot writer in src/asset-history.js. Both browser
surface invalidation on restore and replacement are handled automatically by
the catalog API. A stale live surface therefore cannot mask restored pixels.
History restore is inaccessible behind the panel's modal draft dialog, and
its controls are explicitly disabled during scene Paint and Play. Regression
tests cover these initial-state, preview, completion and render-cache seams.

## Observable choreography, shared presets and cross-node steps

December 10, 2026. Choreography now has a live inspection door, optional waiting
limits, shared project presets and targets on ordered action steps. These extend
the existing sequence record and transform channels, not a second scheduler.

### The flow, before and after these controls

Movement advances captured local transform segments, collision settles and
collects contacts, rules dispatch, and render draws. Rules visit parents before
children, then use rule-array order. Each firing rechecks its conditions. One
gate consumes that event before the ordered leaves; earlier writes are visible
to later rules and leaves. A failed gate consumes the event too.

Each node owns independent position, rotation and scale channels. All six timed
transform actions support opt-in queued FIFO entries. A replacement still
replaces, rather than accidentally queuing. Entries carry the action, duration,
easing, optional label and loop flag. Relative endpoints are captured when a
segment starts. Pause freezes the play clock; Stop discards the play plan.
Cancel by label removes matching waiting entries across channels and suppresses
a matching active loop's next turn, without aborting its current interpolation.

The new controls observe and feed that same machinery. Preset expansion happens
inside the firing after its one gate. Cross-node sequences dispatch each leaf
in order onto each resolved recipient's own channels. They do NOT wait for an
earlier segment to finish before a later leaf enqueues. Enqueue order is not
completion order. Different channels and different nodes can run concurrently.

### Live queue inspector

The Live queues panel sits beside the inspector without inheriting the editing
controls' play lock. Select an editor node or use Inspect node in the panel.
Play and Play in new tab both show the disposable live tree. For each channel,
the panel shows its running action, elapsed and remaining seconds, progress,
then the waiting list in FIFO order, including labels, durations, easing and
loop flags. Unset loop flags display as false. Its independent display refresh
continues during Pause without advancing simulation.

Enter an exact label in Cancel queue label and press Cancel by label. This is
the existing cancellation operation, including active-loop suppression. It
never replaces the running segment. Labels on other work and unlabeled work
are untouched. There is no live reorder, drag edit or duration editor here.
Stop in the disposable player empties its retained inspector view; Stop in the
editor returns inspection to the preserved editing tree.

The source of truth is readQueueState(node) in src/systems/movement.js. It returns
a detached snapshot with nodeId, limit (null means unlimited), rejections and
channels.position/rotation/scale. Each channel has running or null and queued.
Running includes segmentId, a copied action, elapsed, remaining and progress.
Queued contains copied actions with segmentId in dispatch order. An identity
survives promotion from waiting to running; a loop's new turn gets a new one.
Callers cannot edit live queues by mutating snapshots. Runtime identities,
clocks and latest rejection records are not portable project data.

mountQueueInspector in editor/js/editor-ui.js renders that API in either player.
Its getRoot/getSelectedId getters and optional requestFrame/cancelFrame seam
allow another host or deterministic tests. It returns refresh, inspect and
dispose. cancelInspectorQueue calls cancelQueuedOnNode without changing policy.
The mounted panel's data-snapshot attribute is the detached API value used for
rendering, useful when browser automation has an isolated script realm. Do not
import the editor entry module again merely to inspect an existing editor.

### Waiting-depth limits

Select one node and set Queue depth limit (blank means unlimited), near its rule
controls. Only nonnegative safe integers are accepted. The optional plain node
field is queueDepthLimit. The running segment does not count. The same limit is
applied independently to each channel, never pooled across them. At capacity,
a new waiting enqueue is rejected before it lands. Other channels remain free.
A zero cap permits an active segment but no waiting entries. Lowering a cap
keeps existing accepted entries and blocks further admission until space exists.
Replacement still clears its channel and starts immediately.

Automatic loop re-entry is also a tail enqueue. If its channel's waiting list
is full at that boundary, the current turn finishes and the next turn is
rejected. The inspector shows the latest rejection per channel, including these
automatic attempts and rule-driven attempts. It is bounded evidence, not an
unbounded event log. A cap never silently drops an existing waiting segment.

Code uses the same setter and admission core:

```js
import { setQueueDepthLimit, enqueueMove, readQueueState } from './src/systems/movement.js';
setQueueDepthLimit(node, 2);
const receipt = enqueueMove(node, { kind: 'moveBy', dx: 40, dy: 0,
  seconds: 1, easing: 'smooth', queued: true, label: 'intro', loop: false });
if (!receipt.accepted) console.log(receipt.reason);
console.log(readQueueState(node));
setQueueDepthLimit(node, undefined); // Unlimited again.
```

Boolean startMove and by-ID transform helpers retain their true/false contracts.
Use enqueueMove for an explicit accepted/reason receipt, or queueDepthError for
a preflight explanation. A later dispatch is still authoritative. Rules use the
same startMove core, so their rejections appear in readQueueState too.

### Project sequence presets

The Sequence presets fieldset lists the shared catalog. Select a node and a
Source rule on selected node. Its existing visual sequence controls are the
preset action editor: set up the ordered leaves there, enter Preset name, then
Create preset from source. Without a source, creation starts with one queued
no-op move ready to load and edit. Rename preset changes display text only.
Duplicate preset creates a new identity and detached actions. Delete preset
is blocked with a reason while any rule references it, including captured spawn
templates in the scene or in another preset. Unreferenced deletion succeeds.

To edit a definition, choose a source rule and Load preset into source for
editing. This explicitly makes that source inline, so its visual action fields
can be changed. Update preset from source replaces the shared definition.
Other Run preset references keep their identity and use the updated leaves at
the next firing. The editable source can itself be switched back to Run preset
after updating. Already enqueued segments keep their captured definitions.
Loading is an explicit editing copy, not a change to reference semantics.

Choose Then: Run preset in a rule or sequence leaf and pick Sequence preset.
Saved references are { kind: 'runPreset', presetId: 'identity' }. Definitions are
root.sequencePresets records with id, name and actions. They are plain portable
data. Presets accept every current leaf action except Run preset itself; nested
sequence wrappers are rejected as well. This makes nesting and cycles impossible
at authoring time. Invalid catalog edits report a reason before committing.
Missing referenced identities are rejected by project validation; a runtime
identity removed by external code resolves to no leaves rather than crashing.

The shared core in src/rule-authoring.js exposes listSequencePresets (detached),
putSequencePreset (create/update), deleteSequencePreset (deleted/reason),
sequencePresetReferences, and expandSequenceActions. Rename is put with the
same id; duplicate is put with a new id and a copied definition. The editor state
exposes listSequencePresets, putSequencePreset and deleteSequencePreset using
complete project action validation. Code can use that same state API, including
all current action-specific checks. Low-level core catalog checks do not replace
complete project validation for externally constructed action data.

### Targets on ordered leaves

Every action editor now offers Target matching (Exact node name or Node tag)
and Target (blank means this node). Selectors are case-sensitive plain data:
{ kind: 'name', value: 'Lamp' } or { kind: 'tag', value: 'cast' }. They use the
same shared resolver as existing addressed actions. Every matching recipient
is visited in tree order, including duplicate names. Missing matches silently
skip that step and do not block later leaves. An absent selector means the
actor and keeps old projects unchanged. A selector on Run preset supplies a
default only for leaves without their own target.

Transforms remain recipient-local. Addressing a rotated or parented node does
not change its parent, rotation, scale or coordinate system. Each target's cap
applies normally. Non-transform effects also resolve targets; project-wide
variable and sound effects run once per recipient when explicitly addressed.
An untargeted Spawn keeps its earlier touch-anchor behavior. Targets do not
introduce completion waits or a new timing language.

### Code examples and portable data

```js
import { createEditorState } from './editor/js/editor-state.js';
const state = createEditorState();
const actor = state.addNode('rect');
state.putSequencePreset({ id: 'intro', name: 'Introduction', actions: [
  { kind: 'moveBy', dx: 80, dy: 0, seconds: 1, easing: 'linear', queued: true },
  { kind: 'rotateBy', degrees: 90, seconds: 1, easing: 'smooth', queued: true,
    target: { kind: 'tag', value: 'cast' } },
] });
state.addRule(actor, { id: 'start', when: { kind: 'worldStart' },
  then: { kind: 'runPreset', presetId: 'intro' } });
state.setQueueDepthLimit(actor, 3);
// A sequence can mix identities and direct leaves without waiting for completion.
state.setRuleActions(actor, 'start', [
  { kind: 'runPreset', presetId: 'intro' },
  { kind: 'moveTo', x: 120, y: 40, seconds: 2, easing: 'linear', queued: true,
    target: { kind: 'name', value: 'Lamp' } },
]);
```

All these changes fit optional fields in the existing project envelope, with no
schema bump. Absent catalog means no presets, absent cap means unlimited, and
absent target retains the old actor behavior. serializeScene/deserializeScene
roundtrip definitions, references, caps and targets but not live work. The same
editor history/autosave boundary records preset and cap edits. A disposable
preview never writes its queue changes into the authoring world.

### Proof and open ground

The normal CI headless suite executes exact simulated frames, pause/resume,
stable segment identities, FIFO metadata and timing, snapshot detachment,
mounted inspector cancellation, cap boundaries on every transform kind,
replacement and channel independence, loop rejection, shared references and
edits, blocked deletion including captured templates, nesting rejection,
inline equivalence, target resolution, local parented transforms, serialization
and absent-data compatibility. Live browser observations are reported with the
build, not promised here as canvas pixel comparisons.

Open ground: editing and reordering live queues; distinct per-channel limits;
completion-ordered choreography and wait-for-finish steps; preset parameters or
arguments; preset folders; separate importing or exporting of presets; spanning
targets computed from rule-time expressions. None is implied by today's fields.


## Spawn at the actor, choose a space, and launch with Drift

December 10, 2026. Spawn actions now optionally choose the acting node's world
origin, one space for both their offset and initial velocity, and a one-time
Drift vector. This extends the existing captured-subtree action rather than
introducing a second spawning or physics system.

### Visual controls

Select a node, add or edit a rule, and choose Spawn in Then. Spawn source still
captures a detached subtree now, not when the rule later fires. Its names, tags,
shapes, assets, transforms, behaviors, rules and queue limits travel with it.

- Spawn origin: Legacy anchor keeps existing event behavior. Acting node world
  position sets atOwner and uses that node's composed origin through every
  ancestor, including rotated or scaled grandparents. On touch, this deliberately
  chooses the actor instead of the touched-node anchor.
- Spawn space: Legacy placement omits the field. World or Owner local explicitly
  chooses composed placement. There is one space per action, shared by Spawn X
  offset, Spawn Y offset and Initial velocity X/Y. Local vectors use the actor's
  complete linear transform, with X/Y scale, rotation, reflection and shear.
  World vectors do not rotate or scale with the actor. Translation applies to
  the origin, never to a velocity vector.
- Initial velocity: Template Drift unchanged omits the new vector. Set Drift at
  birth exposes finite X/Y components in units per play second. Supplying it
  replaces only the spawned root's captured Drift once. Descendant Drift stays
  captured. Choosing zero explicitly is different from omitting the vector.
- Parent (blank means scene root) and its name/tag selector remain independent
  of the vector space. A selected parent receives the world landing through its
  inverse composed transform. The spawned node follows that parent thereafter.
  A collapsed destination that cannot represent the result skips the birth
  before consuming numbered identities. Source and cooldown controls are unchanged.

The world origin includes the full scene transform, not just the owner's own
position or rotation. Local offset (3, 4) under a ninety-degree owner rotation
and X/Y scale (2, 3) contributes (-12, 6) in world space before any further
ancestor transforms. World offset (3, 4) contributes exactly (3, 4). The same
linear conversion applies to the initial velocity. Copied Z, rotation and scale
are untouched; this uses the existing two-dimensional Drift behavior, not new
Z motion, inherited rotation or an automatic facing direction.

### Compatibility is explicit rather than a silent reinterpretation

Today's old root landing sums ancestor translations, subtracts the scene root
translation, and adds X/Y offsets. That is not full world placement under
rotation and scale. With new placement fields absent, that exact path remains.
Legacy touch spawns remain anchored on the touched node. Existing selected-parent
spawns already used composed anchor origins plus world offsets, and retain that
behavior. The current child mechanism is a parent selector, not a boolean flag.

atOwner true opts into the composed actor origin. With atOwner and no space,
offsets and velocity default to world vectors. Explicit world or local space
also opts into composed placement. Initial velocity alone does not silently
change old position semantics. Omitting initial velocity creates no new Drift
and preserves a Drift already present in the template. None of these defaults
rewrites an old project or adds absent fields on an unchanged round trip.

### The same code door

~~~js
import { spawnAction } from './src/systems/rules.js';
import { snapshotNode } from './editor/js/project.js';

const options = {
  atOwner: true,
  space: 'local',
  x: 3,
  y: 4,
  initialVelocity: { x: 5, y: 6 },
};
const action = spawnAction(snapshotNode(source), options);
// Optional attachment uses the existing selector, without changing vector space.
const attached = spawnAction(snapshotNode(source), {
  ...options, parent: { kind: 'name', value: 'Carrier' },
});

// The editor captures and validates the same action through the shared API.
const visualAction = state.makeSpawnAction(source, options);
state.addRule(owner, {
  id: 'launch',
  when: { kind: 'worldStart' },
  then: visualAction,
});
~~~

spawnAction detaches the template and velocity vector and rejects malformed
atOwner, space or initialVelocity. The existing project validator checks the
same new options on import, including nested spawn templates and sequence
leaves. state.makeSpawnAction requires a source in the authored scene, exactly
as the source picker does. state.addRule uses the same action builder and
complete project validation before mutation. runRules dispatches both doors
through one implementation. Shared optional action fields fit the existing
project envelope, so no schema change or extra dependency is needed.

### Birth-time velocity belongs to existing physics afterward

World velocity is converted to the chosen birth parent's coordinates because
Drift is stored and integrated in parent space. Local velocity first passes
through the actor's full composed linear transform, then the birth-parent
inverse. This conversion is done once at the firing, never recomputed every
frame and never added repeatedly like an acceleration. Moving or rotating a
parent later affects its child in the existing parent-space way.

Births render after the rule pass and join movement, collision and rules on the
next frame. A template with Physics uses its own mass, bounce and friction:
inverse-mass separation, normal-only incoming Drift reflection, and exponential
play-time damping of the tangential Drift. A non-physics shape is an immovable
wall. Without Physics, Drift still moves but does not gain solid response.
This does not change the frame order: movement, collision, rules, render.

All previous protections remain: whole-subtree lifetime birth accounting,
collision-free numbered identities with copied display names, detached subtree
data, queue-depth limits on each root and descendant with the active segment
excluded, and destroy retirement of all pending movement. A later same-pass
destroy of the destination still suppresses its queued births.

### Proof and honest limits

The normal headless CI suite executes tests/spawn-extras.test.js. It checks
hand-derived chain positions and velocities to 1e-9, including a rotated
grandparent, nonuniform scale, reflection, shear and a transformed scene root.
It also exercises local/world divergence, inverse destination conversion,
touch and absent-field compatibility, one-time Drift assignment, wall bounce,
friction, mass ratios, tunneling, subtree caps, queue admission, destroy,
serialization, input rejection and editor/code action parity. Live observations
are reported with the build rather than implied by these headless proofs.

Physics remains discrete: fast objects can tunnel. There is no added gravity,
joint solver, continuous collision or rotation dynamics. Open ground remains:
per-axis velocity spaces, velocity inherited from the owner's own Drift,
spawn-time rotation inheritance, relative spawn to non-owner nodes, and spawn
facing direction. The existing action-target and parent selectors are not a
new arbitrary relative-origin expression.


## Compound collision bodies and continuous translation

December 10, 2026. Physics can now use several local offset rectangles as one
body, and moving bodies sweep their translation against their partners rather
than waiting for an end-frame overlap. This closes the fast-projectile crossing
a thin wall case. The visible artwork does not need to be the collision outline.

### Inspector and matching code door

Select one node. In **Collision sub-shapes**, use **Add collision part**. Each
part has X offset, Y offset, Width and Height. Offsets are relative to the node
origin, not the screen. Dimensions must be positive; all values must be finite.
**Remove part** removes that row. Removing the final row restores the original
visible-shape collision. Edits participate in undo and autosave. Parts apply
through every ancestor's scale, rotation, reflection and shear. They do not
change rendering. Physics settings remain in the existing behavior inspector.

```js
import { setCollisionParts, copyCollisionParts } from './src/collision-parts.js';

setCollisionParts(node, [
  { x: 0, y: 0, w: 100, h: 64 },
  { x: 70, y: 0, w: 40, h: 24 }
]);
// The mounted editor uses the same validation and records workspace history.
state.setCollisionParts(node, [{ x: 0, y: 0, w: 100, h: 64 }]);
// Invalid edits return false without changing the old list.
// The copy helper throws for invalid import data and detaches all part records.
const detached = copyCollisionParts(node.collisionParts);
setCollisionParts(node, []); // Restore the legacy visible primitive.
```

The optional plain field is collisionParts. Missing or empty means exactly the
old collision geometry. A single origin part matching a visible rectangle is
identical for isolated contacts. No project schema bump is needed. Export,
import, clipboard copies, duplicated nodes and spawned templates retain detached
part lists. The code door works on containers too; parts supply their collision
even without visible artwork. Circles remain supported as legacy primitives,
but the new sub-shape list accepts rectangles only.

### Contact and sweep semantics

All sub-shape pairs are considered. The pair with the smallest penetration wins;
equal depths preserve authored pair order. There is one separation per frame
per compound body pair, not a pile of pushes from every overlapping part. A
deeper overlap can remain in an interlocked compound by this deliberate rule.
Whole-node inverse mass shares that translation. A partner without Physics is
an immovable wall. Bounce reflects only incoming normal Drift velocity, while
friction multiplies tangent Drift by exp(-friction * playSeconds), once per
chosen contact. No per-part mass, momentum exchange or glide velocity rewrite
is introduced. Movement, collision, rules, render remains the frame order.

Movement captures the composed start and end geometry. Relative displacement
supports two moving bodies as well as a stationary wall. Rectangle sweep uses
continuous separating-axis intervals, true circles use their quadratic first
impact, and affine curved primitives use support-distance conservative
advancement, not a polygon approximation or a time-sampling loop. First impact
wins within a part list; node pairs are considered by impact time with stable
tree-order ties. Incoming edge contact stops at time zero. An already penetrating
start retains discrete recovery. No-hit translation is unchanged.

The residual relative displacement after impact is removed using inverse mass.
Against a stationary wall this puts the moving body at first contact. A moving
non-physics wall keeps its authored end position, so the solid's impact is in
that wall's relative frame. The remaining frame time is discarded rather than
integrating the reflected Drift again. That Drift moves away on the next frame.
The sweep measures actual applied movement, including ancestor motion and queue
segments. Existing ownership still holds: an active position glide suppresses
its own Drift, while parent Drift and child queued movement can combine. Queue
caps, running-loop cancellation, destroy retirement and spawn protections are
unchanged. Pause and Stop still own the disposable play clock and world.

### Honest limits and open ground

Straight translational tunneling through a thin wall is now swept, including
relative motion of two fast bodies. This is a bounded finite-precision solver,
not a claim of unlimited exact rigid-body dynamics. Smooth affine support
refinement has an iteration cap. Crowded simultaneous contacts and interlocked
compounds can remain constrained. A frame uses one straight endpoint segment;
it does not reconstruct intermediate corners when several queue segments turn
inside that frame. Rotation and scale are frozen at frame start during sweep;
end-frame discrete detection still sees their final geometry. Rotational sweep
is not modeled. No gravity, joints or rotational dynamics are added.

Open ground: circles and convex polygons as sub-shapes, per-part mass, rotational
sweep, joints, gravity, sensor-only shapes that overlap without resolving, and
residual-time integration for several ricochets in one frame.

### Executable proof

The ordinary CI test glob executes tests/compound-sweep.test.js with hand-derived
contact positions and velocities. It covers legacy origin-part equivalence,
smallest-pair resolution, whole-node mass, compound bounce and friction, walls,
relative fast sweeps, queued child motion plus parent Drift, deterministic
replays, codec compatibility, spawn and destroy protections, and the actual
mounted inspector's add, offset, edit and remove handlers. The former tunneling
limit test in tests/spawn-extras.test.js now requires the radius-one projectile
moving 100 units in one second to stop at x=3 against a width-two wall centered
at x=5, with Drift reflected to -100 rather than crossing to x=100.


## Collision events and project gravity

December 10, 2026. Falling objects can now react to a first collision without
polling a persistent touch condition. Gravity supplies acceleration, while the
existing physics solver still owns collision correction, sweep, bounce and
friction. These features share the same code and visual authoring doors.

### Controls and meaning

In a node's Rules panel, Add rule and choose When: Collides with or Separates
from. Overlap filter chooses Any node, Exact node name or Tag. Collision target
offers authored names or tags; the text field also accepts a future spawned
target. Names and tags are exact and case-sensitive. Blank means any eligible
body. A rectangle, circle or compound collider can be the other body without
Physics attached. Shapeless nodes are not collision targets unless they carry
collision parts. A compound node is one body, not one event per part pair.

Collides with fires once for each pair that did not touch at frame start and
does contact this frame. Separates from is the reverse edge. Frame-start
geometry is captured before any movement, including ancestor movement. The
current event snapshot includes resolved swept first impacts even if later
correction leaves a numerical gap. Starting a frame already touching never
synthesizes another begin. Continuous contact therefore does not refire; after
separation a later approach can fire again. Each partner can carry independent
rules. Events run in normal parent-before-child, then rule-array order, not
solver impact-time order. Each firing rechecks its conditions, and a failed
condition consumes that edge. Sequence actions remain ordered and share one
gate. Destroyed subtrees and retired partners cannot spend remaining events;
new births enter the simulation next frame. Existing birth and movement queue
caps are not bypassed. Destroying a node does not synthesize separation.

Legacy Overlap begins and Overlap ends still compare consecutive snapshots.
They are not renamed. isTouching and isNotTouching still query the same settled
geometry snapshot as before, not the transient collision event queue. This
separate event door preserves existing projects while adding frame-local impact
meaning. Non-physics shapes still detect endpoint contact only; continuous
resolution requires at least one physics body, as in the existing solver.

Project physics in the Inspector offers Gravity X and Gravity Y, in world units
per second squared. Positive Y follows the canvas downward. Both default to
zero and an absent project vector means off. Attach Physics to a body, then set
Physics gravityScale: default one, zero to float, larger magnitude to accelerate
more, or negative to accelerate oppositely. Mass still controls separation, not
the gravity multiplier. Non-physics nodes ignore gravity. There is no new
terminal velocity, sleep or joint system.

The fixed order is capture frame-start geometry, apply gravity to physics Drift,
movement, collision, rules, render. Gravity is integrated as velocity plus
acceleration times elapsed play seconds before position movement. World vectors
are converted through the full composed parent inverse into parent-local Drift.
A singular parent receives no impulse. Invalid vectors and scales are rejected
at authoring/import; a finite input whose resulting runtime velocity overflows
is skipped instead of poisoning the scene. This is an overflow guard, not a
speed cap. Zero gravity or zero scale creates no Drift record. Pause performs
no simulation steps and Stop discards the disposable play world as before.

### Code APIs beside the controls


Creators can author the same optional records directly, or use editor state methods:

"```js
import { setGravity, copyGravity, copyBehavior, update } from './src/systems/movement.js';
import { collectTouches } from './src/systems/collision.js';
import { runRules } from './src/systems/rules.js';

setGravity(world, { x: 0, y: 300 });
body.behaviors ??= {};
body.behaviors.physics = copyBehavior({
  kind: 'physics', mass: 1, bounce: 0.5, friction: 0.2, gravityScale: 1
});
body.rules = [{
  id: 'land',
  when: { kind: 'collidesWith', filter: 'name', name: 'Floor' },
  then: { kind: 'changeColor', color: '#00ff00' }
}, {
  id: 'leave',
  when: { kind: 'separatesFrom', filter: 'tag', tag: 'ground' },
  then: { kind: 'changeColor', color: '#ffffff' }
}];
// Any collider: { kind: 'collidesWith', filter: 'any' }.
// Existing frame callers retain their movement, collision, rules ordering.
update(world, dt);
const pairs = collectTouches(world, dt);
runRules(world, pairs, firstFrame, keys, dt);

// Editor-state methods validate and copy the same authored data.
state.setGravity({ x: 0, y: 300 });
state.attachBehavior(body, { kind: 'physics', gravityScale: 0 });
state.addRule(body, body.rules[0]);
setGravity(world, undefined); // Restore absent, off gravity.
```

copyGravity returns a detached vector or preserves undefined. copyBehavior
validates finite gravityScale and preserves its absence. serializeScene and
deserializeScene roundtrip optional project gravity, physics settings and both
collision selectors. No schema bump is needed: missing fields mean exactly the
previous behavior. No dependency is added. collectTouches attaches a transient,
non-enumerable collisionEdges object with begins and ends arrays. Consumers
should use it in that rules pass only, never serialize or replay it. Existing
pairs.edges remains the legacy overlap history API.

### Proof and open ground

The normal CI suite executes real movement, collision, rules, codec and mounted
editor-control tests. Coverage includes initial-contact suppression, lingering,
separation and reentry, swept first impact, compound pair deduplication, both
partners, selectors, failed-gate consumption, retirement, queue admission,
default-off preservation, scale zero, acceleration, bounce, friction, parent
transforms, deterministic replay and detached serialization. Mounted control
callbacks are compared with the shared code authoring APIs. Headless tests do
not claim browser canvas pixel comparison; live editor evidence is reported
separately for each build.

Open ground: sensor-only shapes that touch without resolving; per-part mass;
collision filtering by layer; impact-strength conditions; rotational sweep;
joints. The existing translation-only sweep and discarded residual impact time
are unchanged. There is no sleep, angular velocity or terminal velocity feature.


## Sensor-only shapes

December 10, 2026. Trigger regions can detect bodies without becoming obstacles.
Physics has an optional boolean sensor flag; each collisionParts rectangle can
also have its own sensor flag. A body sensor overrides every part. A contact
involving either sensor is detection-only: no push, bounce, friction, wall
behavior or collision-induced velocity change. Gravity and Drift keep running.
Two sensors detect each other. A non-physics node's sensor part is never a wall.
Mixed compounds resolve only solid-solid part pairs, keeping existing shallowest
contact, authored tie order and one correction per compound pair.

### Visual and code doors

Select a node, Attach Physics, then check Physics sensor in the inspector.
Under Collision parts, Add collision part exposes a Sensor part checkbox on
each local rectangle. Leave some unchecked for a compound with solid feet and
an overlapping trigger region. The same validated data is available in code:


~~~js
import { copyBehavior } from './src/systems/movement.js';
import { setCollisionParts } from './src/collision-parts.js';
body.behaviors ??= {};
body.behaviors.physics = copyBehavior({kind:'physics', sensor:true});
// The inspector uses these same editor-state APIs.
state.attachBehavior(body, {kind:'physics', sensor:false, gravityScale:1});
state.setCollisionParts(body, [
  {x:0, y:0, w:20, h:20},
  {x:0, y:30, w:60, h:20, sensor:true}
]);
// Core-only callers can use setCollisionParts(body, parts) directly.
state.addRule(body, {
  id:'region', when:{kind:'collidesWith', filter:'name', name:'Sensor floor'},
  then:{kind:'changeColor', color:'#00ff00'}
});
~~~

isTouching reads inclusive final overlap, including sensors. collidesWith and
separatesFrom retain body-pair frame-start edge semantics, exact name/tag/any
selectors, independent rules on both partners, and failed-condition consumption.
Sensor sweeps use realized start-to-final translation after solid first-impact
resolution. Crossing a sensor never stops travel. A sensor before a wall fires;
one beyond a blocking wall does not. A complete transient crossing fires begin
without latching isTouching or manufacturing an exit on the next frame. Leaving
an overlap present at frame start fires separatesFrom normally. The path remains
a straight endpoint segment with frozen start orientation and scale, not a
rotational sweep or reconstructed path through queued turns.

Absent and false sensor flags preserve previous numerical behavior. Absence
stays absent through copying and export. Boolean flags roundtrip through the
existing optional-data envelope, so no schema bump or dependency is needed.
Queue caps, destroy-retire protection and spawn admission remain unchanged.
The normal CI suite exercises movement, events, gravity, mixed compounds,
transient crossings, serialization, determinism and actual mounted inspector
handlers, including each checkbox's shared-API parity.

Open ground: per-part mass, layer filtering, impact-strength conditions,
rotational sweep, joints and one-way platforms. This section extends rather
than rewrites the earlier feature history.


## Collision layers and impact gates

December 10, 2026. Layers let makers build intentional relationships: an actor
can pass a decorative wall but bounce off a gameplay wall, while a sensor sees
only eligible partners. Impact gates let a landing react to a hard fall without
reacting to every soft touch. Both doors edit the same optional project data.

### Visual controls

The inspector's Collision layers panel is available even without a selected
shape. Add a named layer, rename it in place, or remove it. Default is permanent.
Renaming updates body and permission references, including captured spawn
recipes. Removal reassigns members to Default and retargets permission entries
to Default, removing duplicates. Unknown imported names warn instead of being
silently rewritten.

Select a rectangle or circle, including a nonphysics wall, and use Body collision
filter. Choose one Collision layer and use Collides with layers as a multiselect.
Control-click or Command-click toggles entries in the browser's native list;
clearing the selection means all layers. A physics body or sensor uses these
same controls. Parts inherit the whole body's layer and permissions.

In a rule, choose Collides with and edit Minimum impact speed. Blank means any
begin. A number is a finite nonnegative minimum in world units per play second.
The filter by name, tag or any body still applies independently. Exits have no
strength field. A weak begin is spent, just like a failed condition; lowering a
threshold later does not refire an already touching pair.

### Code door

The public layer helpers are in src/collision-layers.js. The editor state wraps
the same helpers, with autosave and history at the visual mutation boundary:


    state.addCollisionLayer('Actor');
    state.addCollisionLayer('Wall');
    state.setCollisionFilter(actor, {
      collisionLayer: 'Actor', collidesWithLayers: ['Wall']
    });
    state.setCollisionFilter(wall, {
      collisionLayer: 'Wall', collidesWithLayers: ['Actor']
    });
    state.renameCollisionLayer('Wall', 'Terrain');
    state.removeCollisionLayer('Terrain');


Standalone scripts may import addCollisionLayer(root,name),
renameCollisionLayer(root,from,to), removeCollisionLayer(root,name) and
setCollisionFilter(node,filter) directly. All return acceptance booleans and
validate before mutation. copyCollisionLayers, copyCollisionFilter and
collisionLayerWarnings provide detached reads and diagnostics.

A rule uses the existing shared authoring API:


    state.addRule(actor, {
      id: 'hard-landing',
      when: { kind: 'collidesWith', filter: 'tag', tag: 'floor', minImpactSpeed: 80 },
      then: { kind: 'changeColor', color: '#00ff00' }
    });


The optional project field is collisionLayers. The optional node fields are
collisionLayer and collidesWithLayers. Unspecified membership means Default;
absent or empty permissions allow all known layers. Permission is mutual, not
one-way: A allowing B is insufficient if B denies A. Unknown membership or any
unknown permission name makes that body interact with nothing until repaired.
Unknown names survive import and export. Filtered pairs have no response,
sweeps, sensor detection, contact queries, legacy overlap edges or collision
edges. A changed filter does not invent a separation event.

### Strength and event semantics

collectTouches(root,seconds).collisionEdges.begins contains body-pair arrays
with optional non-enumerable impactSpeed metadata. Each pair remains two nodes;
both partners read the same scalar. Solid strength is relative incoming world
velocity projected on the chosen response normal, clamped to zero, captured
before separation and bounce. Velocity is measured frame translation divided by
play seconds, including ancestor motion, scripted translation and gravity-fed
Drift. This is the existing translation model, not new sub-frame acceleration.

Sensors never bounce or truncate travel. A crossing's strength uses realized
relative translation divided by play seconds on its first crossing normal.
A sensor beyond a blocking wall still cannot fire. Static or unmeasured overlap
begins have no strength and cannot pass an explicit threshold, even zero;
omitting the threshold preserves every old begin. A mixed compound prefers its
solid impact strength; sensor-only compounds choose the first authored crossing
part pair. Separates from is an exit and carries no strength.

This build provides the trigger gate and event metadata, not a new general
condition operand. A readable impact value everywhere remains open ground.
Parent-before-child, rule-array order, per-firing condition rechecks, consumed
failed events and movement, collision, rules, render ordering are unchanged.
Existing queue admission, birth caps and destroy retirement remain in force.
Optional fields preserve legacy snapshots and numerical behavior, so the schema
is unchanged and no dependencies are introduced.

Open ground: per-part mass, per-part layers, impact strength as a readable value
everywhere, rotational sweep, joints and one-way platforms.

## One-way platforms

December 10, 2026. A creator can make a surface that supports a landing from
above while a jumping body passes through from below. One-way is not a sensor:
admitted top contacts retain ordinary separation, bounce, friction and mass
sharing. Its sides and underside are open so side entry does not become an
unexpected wall. This is useful for layered platformer spaces without weakening
ordinary solid geometry.

### Inspector and code doors

Select a shape and Attach Physics to expose **One-way physics body**. In
**Collision sub-shapes**, Add collision part and use **One-way part** on each
rectangle. The help beside these controls gives the same code API. Body one-way
is the default for its parts; an explicitly unchecked part overrides it to
false so solid siblings remain solid. A body sensor still overrides response
for every part. A part sensor always remains detection-only.

	state.attachBehavior(body, {kind:'physics', mass:1, bounce:0, friction:0, oneWay:true});
	state.setCollisionParts(platform, [{x:0,y:0,w:240,h:20,oneWay:true}]);
	state.setCollisionParts(mixed, [
	  {x:0,y:0,w:100,h:20,oneWay:false},
	  {x:120,y:0,w:100,h:20,oneWay:true}
	]);
	state.setGravity({x:0,y:600});

In the examples, state is the createEditorState result used by the editor. The underlying shared functions are copyBehavior in
src/systems/movement.js and copyCollisionParts/setCollisionParts in
src/collision-parts.js. Both validators reject nonboolean flags. A nonphysics
platform part is an immovable wall on its allowed face; attaching Physics makes
it dynamic with ordinary inverse-mass sharing. Gravity scale zero disables its
gravity, not its collision mass. For a fixed platform, use the part control on
a shape without Physics. Give the jumper Physics and Drift, set project Gravity
Y positive, and set an upward negative Drift Y to test jumping from below.

### Direction, contacts and compatibility

Local up is negative local Y through the full composed transform, including
ancestor rotation, reflection and scale. Only the outward local-up supporting
face responds. The other shape must start wholly on or above that support plane
and approach it or rest against it. Side and below overlaps are never corrected
out. Small numerical tolerance preserves a resting top contact across frames.
Downward sweeps land at first admitted impact; upward sweeps continue. Mixed
compounds choose among admitted solid pairs, never let an open one-way overlap
suppress a solid sibling, and retain authored-order ties. Walking beyond the
footprint has no extra latch. The existing solver still discards whole residual
travel at first impact, including tangent travel; this is not a new sliding or
residual-time integration solver.

Passed-through geometry remains detectable. isTouching uses inclusive final
geometry. collidesWith and separatesFrom compare frame-start contacts against
final contacts and realized-path crossings, as sensors do. A full transient
crossing begins without latching isTouching or creating a synthetic later end.
A real start overlap that ends fires separation. Crossing impact strength uses
realized relative travel, and a blocking solid still truncates that path.
Layer filtering happens first: a filtered pair remains invisible regardless of
one-way or sensor flags. Sensors remain pure detection in every direction.

Absent and false flags retain ordinary response and old numeric results.
Absent data stays absent on export; no schema change or dependency is needed.
The production CI suite exercises rising, falling, resting, sides, rotations,
sweeps, mixed parts, layers, sensors, edges, codecs, determinism, queue caps,
spawn detachment, destroy retirement and both inspector checkboxes.

Open ground: per-part mass, per-part layers, rotational sweep, joints,
residual-time multi-impact integration, readable impact strength everywhere and
an explicit drop-through command. Down plus jump is intentionally not wired:
it needs a rules-language request hook rather than a hidden input exception.


## Distance joints: first joints shelf

December 10, 2026. Connect two physics bodies, or a body and a fixed anchor,
to make a rope-like rigid link or an elastic spring. This is a translation
constraint, not angular dynamics. A body without Physics is an immovable anchor.
Use this for pendulums, suspended props and elastic connections without writing
a custom constraint loop. Hinges, sliders and motors are not implied.

### Visual controls

Create bodies with the real Palette and attach Physics in the Inspector. Set
project Gravity X/Y for gravity. The **Distance joints** panel in the details
column has **Add distance joint** and **Selected joint**. An addition initially
uses the first two nodes, or the sole node and a world point above it. Pick the
actual endpoints afterward: each endpoint offers a node or **Fixed world point**
and X/Y coordinates. Coordinates on nodes are local attachment offsets through
the full composed transform; coordinates without a node are fixed world points.
At least one endpoint must name a node.

Choose **Joint kind** RIGID or SPRING. Edit **Target distance**, or press
**Set target to current separation**. Changing an endpoint does not silently
change the target. Springs expose **Spring stiffness** and **Spring damping**.
Defaults are 30 and 6. The panel shows the exact code record, a warning for
same-body endpoints, and **Remove selected joint**. A selected joint draws a
cyan line and attachment dots in the editing viewport, not in the game.
Edits share ordinary autosave and whole-workspace Undo/Redo. Play uses only a
disposable copy; Stop retains the authored joint unchanged.

For a pendulum, pick a node for one endpoint and a fixed point above it for the
other, choose RIGID, set the target to current separation and give the body
Physics and project downward gravity. Start it displaced to one side. For an
elastic pair, choose two Physics nodes, SPRING and a target shorter than their
initial separation. Damping should produce oscillation that decays.

### Same code door

    import { addJoint, setJoints, jointPoints, jointWarning } from './src/joints.js';
    addJoint(world, {
      name: 'Suspension', kind: 'RIGID',
      a: {nodeId: bob.id, x: 0, y: -8},
      b: {x: 300, y: 80}
    });
    addJoint(world, {
      name: 'Elastic pair', kind: 'SPRING',
      a: {nodeId: left.id, x: 4, y: 0},
      b: {nodeId: right.id, x: -4, y: 0},
      distance: 100, stiffness: 30, damping: 6
    });
    const points = jointPoints(world, world.joints[0]);
    const warning = jointWarning(world.joints[0]);
    setJoints(world, world.joints.filter(j => j.name !== 'Suspension'));
    setJoints(world, undefined); // Remove the optional project list.

The mounted panel calls state.addJoint(definition) and state.setJoints(list),
which delegate to exactly these core functions. addJoint returns the accepted
record and captures current separation only when distance is omitted. setJoints
validates a complete list atomically; saved records require explicit targets.
copyJoints provides a detached validated copy. Unique nonblank names, live node
references, finite endpoint coordinates and finite nonnegative targets,
stiffness and damping are required. The maximum is 64 joints. Beyond that,
admission throws without changing the accepted list.

### Solver order and honest limits

The old model is parent-local Drift and scripted movement, world gravity
converted into Drift, then swept/discrete collision with whole-node inverse
mass, incoming-normal bounce and tangent friction, followed by rules and render.
The extension samples spring forces from incoming Drift before the gravity
kick. Both impulses use ordinary movement integration. Rigid constraints then
run their own pass before collision. Collision has the last word, so jointed
partners still collide normally with one another and with walls unless the
creator filters their layers. A spring pressing into a wall cannot bypass it.
Conflicting contacts can leave joint error. Sweeps observe the net straight
frame-start to post-joint segment, not a reconstructed curved pendulum arc.

RIGID runs eight deterministic iterations in authored order, correcting 80
percent of each current distance error per visit. Lighter bodies move more.
Relative radial Drift is removed; tangent motion survives. This is not exact
zero error, and interacting constraints or wall separation can cause drift.
Anchor pendulums lose energy numerically and settle; this is not modeled air
friction, torque or rotational dynamics. Off-center attachments do not spin
the body. Same-body endpoints are accepted but warned and do nothing.

SPRING uses F = k*(length-target) + c*(relative radial velocity), with opposite
forces divided by whole-node mass and integrated into Drift. Damping acts only
along the connection, not on free tangential motion. Springs may oscillate and
settle, with gravity extending their equilibrium length. At a chosen fixed step
h, keep h*sqrt(k*(1/ma+1/mb)) well below 2 and h*c*(1/ma+1/mb) below 2. These
are guidance, not a guarantee for arbitrary coupled worlds. Tiny masses, very
stiff springs and large steps can destabilize explicit force integration.

The actual browser loop remains variable delta, not a fixed-step clock. Headless
regressions use identical fixed inputs, normally 1/60 second. The solver reads
no wall clock or randomness and never adapts its iteration count. A long browser
stall is not a supported stiff-spring stability case. Nonfinite resulting
impulses are rejected rather than poisoning subsequent frames. Singular parent
transforms cannot accept arbitrary world movement and are treated as fixed.

Destroyed subtree endpoints retire joints immediately with the existing destroy
sweep. Detached endpoints retire on the next positive simulation step, and a
new object with a reused identity cannot revive an already bound joint. Editor
deletion prunes references too. Queue caps, birth caps and spawn validation
retain their existing protections. Spawn recipes do not yet carry cross-instance
joints: code may call addJoint after a birth once concrete live identities exist.

The project-level joints list is optional. Absent data creates no joint work or
new fields, old snapshots remain unchanged, and the schema is not bumped. Zero
dependencies remain the rule. CI executes real headless joint, mass, pendulum,
spring, collision, retirement, cap, nonfinite, codec, determinism and editor/code
parity contracts alongside the complete prior regression suite.

Open ground: hinges, sliders, motors, angular dynamics, per-part mass, per-part
layers, rotational sweep, a rules-language drop-through command, spawn-recipe
cross-instance joints, residual-time multi-impact integration and readable
impact strength everywhere.


## Deliberately drop through one-way platforms

December 10, 2026. A one-way platform lets a body jump up through its underside.
The companion dropThroughOneWay command supplies the deliberate down-to-drop
mechanic without turning platforms into sensors or disabling solid walls.

In the editor, select the falling body, attach Physics and enable project gravity
(or provide downward Drift). Add a rule, choose the existing key trigger, record
ArrowDown and choose its pressed/tapped mode rather than held. In Then choose
Drop through one-way platforms. Leave Target blank for this node, or choose
exact-name or tag matching and enter the target. The same action is available
inside sequences and reusable presets. A held trigger deliberately refreshes the
window every firing; a pressed key normally requests one bounded drop.

The request runs in the rules pass after collision and affects the next collision
pass. It supplies no downward impulse and changes no position or velocity. While
active, the recipient cannot land on any admitted one-way face: no correction,
bounce or friction comes from those faces. Normal solid siblings, floors and
walls still block it. Sensors, inclusive touching and collision edges continue
to detect on the realized path. Layer-filtered pairs stay invisible.

One weakly held runtime countdown lasts at most thirty collision passes, not
thirty seconds. It ends earlier after a pass leaves every recipient part fully
clear of every admitted partner one-way part. Inclusive edge contact counts as
not yet clear. Refresh replaces the countdown with thirty; it never stacks.
No shape means clear. Destroy and fresh play reset discard state. Saved projects
contain the action definition but never the pass countdown, before, during or
after play. No schema change or dependency is required.

After expiry the original frame-start support-plane rule applies again. A body
still on the top is supported on the next pass. A body below the plane is not
snapped upward or corrected out at timeout. Falling below, rising through and
then descending onto the same platform works normally once the state ends.

Code uses the same validated dispatch core as the action picker:

```js

import { dropThroughOneWay } from './src/systems/movement.js';
import { executeNodeAction } from './src/systems/rules.js';

// Immediate self request on a disposable play tree, addressed by stable ID.
dropThroughOneWay(world, player.id);
// Name and tag selectors use the existing exact, case-sensitive contract.
dropThroughOneWay(world, controller.id, {target:{kind:'tag',value:'players'}});
executeNodeAction(world, player, {kind:'dropThroughOneWay'});
// Plain rule data for the existing key pressed machinery.
player.rules.push({id:'drop',
  when:{kind:'key',code:'ArrowDown',label:'ArrowDown',mode:'tapped'},
  then:{kind:'dropThroughOneWay'}});
```

Immediate requests do not cancel an active position glide. Optional queued:true
waits behind position work, consumes an ordinary FIFO waiting slot and respects
the recipient's queue-depth limit. An optional label allows cancellation before
dispatch. Destroyed owners cannot dispatch waiting requests. The visual Wait for
the current move to finish and Queue label controls author these same options.
Drop commands are instantaneous when dispatched and cannot loop; refresh through
an explicit trigger instead. Following queued actions remain intact. Sequence
length caps, rule order, condition rechecks and consumed failed events are
unchanged.

The ordinary headless CI suite executes rest-to-drop-to-solid-floor motion,
solid and compound response during passage, clear and timeout expiry, same-top
relanding, refresh, sensor events, layer filtering, selectors, consumed gates,
queue caps and retirement, runtime-only codec roundtrips, deterministic replay,
and the mounted production action picker. Open ground is hinges, sliders,
motors, angular dynamics, per-part mass, per-part layers, rotational sweep and
spawn-recipe cross-instance joints.


## Slider joints: doors on rails

December 10, 2026. A slider lets an attachment travel freely along one rail
while resisting perpendicular drift. Use it for sliding doors, lifts and a
body sliding down an inclined guide. It constrains a point, not the orientation
of a tray. Offsets follow composed transforms but never generate torque.

### Visual controls and the matching code door

Drag a circle or rectangle from Palette into the viewport. Select it in the
hierarchy and attach Physics in the inspector. In Joints choose Add slider
joint. The default is a fixed world A anchor at that body's current center,
B attached to the body, RIGID mode and an unbounded +X rail. Endpoint node picks
and XY offsets use the same controls as distance joints. Choose SLIDER in Joint
kind to convert an existing link; distance RIGID and distance SPRING stay there.

Axis X and Axis Y are endpoint A local components, composed through all its
ancestors each solve. With a fixed world A they are world components. Default
local +X rotates with a node anchor, rather than secretly staying world X.
The selected gizmo shows the composed rail and stop ticks, with a dashed line
between attachments. Rotation, reflection, scale and shear transform direction;
normalization keeps travel distances in world units, not scaled local units.

Minimum travel and Maximum travel are independent signed B-minus-A distances
along the normalized axis from A. Leave either text field blank for that side
to be unbounded. Negative values are legal. Minimum cannot exceed maximum.
For an inclined gravity demonstration use world A, axis (1,1), a positive
maximum, and enable project gravity Y in the inspector. Play the disposable
preview to slide down to the stop. Stops clamp, not drive, and do not bounce.

Slider mode chooses RIGID or SPRING. Spring stiffness and damping appear for
SPRING. To see transverse oscillation, move the body off the rail by changing
its inspector position while leaving A fixed, then Play. A transverse spring
restores it to the rail, without damping its free axial travel. Selected code
is printed beside controls; editing and code share the same validated APIs:

```js
import { addJoint, setJoints, jointAxis, jointPoints, jointWarning }
  from './src/joints.js';

addJoint(world, {name:'Inclined rail', kind:'SLIDER', mode:'RIGID',
  a:{x:100,y:100}, b:{nodeId:body.id,x:0,y:0},
  axis:{x:1,y:1}, minTravel:0, maxTravel:160});
addJoint(world, {name:'Soft guide', kind:'SLIDER', mode:'SPRING',
  a:{nodeId:anchor.id,x:0,y:0}, b:{nodeId:otherBody.id,x:0,y:0},
  axis:{x:1,y:0}, stiffness:30, damping:6});
const direction = jointAxis(world, world.joints[0]);
const attachments = jointPoints(world, world.joints[0]);
const warning = jointWarning(world.joints[0], world);
// state.addJoint and state.setJoints are the same authoring door in the editor.
// Replace atomically; undefined removes the optional list entirely.
setJoints(world, world.joints);
```

### Solver semantics and honest limits

SLIDER plus mode separates geometry from response without changing historical
RIGID and SPRING distance definitions. All share the same optional project
list, 64-entry cap, unique names, endpoint validation and destroy retirement.
Both endpoints may be nodes or one may be a fixed world point. A nonphysics
node is immovable. Same-body endpoints are legal, visibly warned and inert.
Endpoint identities never rebind a retired joint to a replacement body.

Rigid transverse projection visits authored order eight times, correcting 80
percent of current error each visit. Inverse-mass shares move the lighter node
farther. Perpendicular relative Drift is removed; axial travel stays free.
This deliberately partial numerical solver leaves residual drift, especially
with crowded constraints, ancestor coupling and contacts. No exact-zero claim.

Spring force is k times signed perpendicular offset plus c times relative
perpendicular Drift. Equal opposite mass-scaled kicks enter ordinary Drift
before gravity and movement. Defaults are stiffness 30 and damping 6. No global
or axial drag is added. Large timesteps, tiny masses or stiff springs can be
unstable. Keep dt*sqrt(k*(1/ma+1/mb)) well below 2 and dt*c*(1/ma+1/mb) below 2
as guidelines, not a guarantee. The production loop remains variable delta.

Both flavors clamp signed axial position in the same fixed-count projection
pass after movement, removing only outward axial Drift at a stop. They do not
apply motors, restitution or perpendicular rigid correction to spring mode.
The solver uses no wall-clock, randomness or adaptive iteration count. The
same timestep sequence produces the same history.

Collision follows projection and keeps final authority. Rails do not disable
partner collision or bypass sensors, one-way admission or layers. A wall can
leave rail or stop error rather than permit penetration. Frame-start to final
translation sweeps remain the collision path, not an arc reconstructed from
constraint visits. There is no offset torque, angular velocity coupling,
per-part mass or orientation lock.

Nonfinite axis, limits, stiffness and damping reject before mutation. Axis
components must be numeric with finite nonzero length; stiffness and damping
must be nonnegative. If a later composed transform collapses or overflows the
axis, the selected panel warns and solving that joint is suspended until it is
representable. An arbitrary fallback direction would not be the authored rail.

Axes, optional stops and spring parameters roundtrip through the existing
codec. Absent joints remain absent and follow the old numerical path unchanged.
The schema is unchanged and the implementation adds no dependencies. Ordinary
CI runs deterministic headless regressions for transverse and free motion,
mass sharing, diagonal gravity settling, spring oscillation and convergence,
both stops, rotating anchors, walls and partner collision, cap and retirement,
invalid input, codec, repeated histories and editor/code parity. Existing
queue-depth, spawn and destroy-retire regressions still execute.

Open ground: hinges, motors, angular dynamics, per-part mass, per-part layers,
rotational sweep, limit bounce, spawn-recipe cross-instance joints, residual-time
multi-impact integration and readable impact strength everywhere.


## Per-part collision layers

December 10, 2026. A compound can now carry different collision teams. A tank
can put its shield on Armor while its hull inherits the body team; a platform
can admit a deck separately from its rails. In the inspector, add collision
parts under Collision sub-shapes and choose each Part layer. Inherit body layer
is the default. An explicit Default is a real choice, not inheritance.

The body still owns collidesWithLayers. Each part pair uses both effective
memberships and both bodies' permission lists. Both sides must admit the other
team; empty or absent lists allow every known team. An override fully replaces
body membership for that part. It does not change mass, torque, joints, sensor
or one-way meaning. Without parts, the base rectangle or circle still uses the
body layer. Filtered pairs contribute no response, contacts, sensor crossings,
collision or overlap events, touches, impact strength or one-way clearance.
Collision events remain one edge per body pair, not one per rectangle.

The visual controls and code share one atomic setter:

	authoringState.addCollisionLayer('Armor');
	authoringState.setCollisionFilter(tank, {
	  collisionLayer:'Default', collidesWithLayers:['Default','Armor']
	});
	authoringState.setCollisionParts(tank, [
	  {x:0,y:0,w:100,h:64},
	  {x:60,y:0,w:20,h:80,layer:'Armor'}
	]);

Here authoringState is the state returned by createEditorState. The standalone
setCollisionParts(node, parts) in src/collision-parts.js is the same validator.
Omit layer to inherit; remove an existing layer property to restore inheritance.
Other part flags such as sensor and oneWay can be authored beside layer.

Unknown names are retained on save and load, fail closed and warn visibly in
the inspector's Collision layers panel with the part number. The selector keeps
an unknown current choice so it can be repaired. A known explicit override can
still work when the body's membership is unknown; unknown body permission names
still invalidate its parts. addCollisionLayer validates and can restore a
missing name. renameCollisionLayer rewrites explicit part references along
with body members and permission lists, including captured spawn templates.
removeCollisionLayer keeps explicit part references unknown and failed closed.
Historical body removal behavior stays intact: body members and permission
references retarget to Default, deduplicating lists. Default is permanent.

Optional part layers roundtrip through snapshots, project export/import and
captured spawn data. No schema bump or dependency is required: omitted overrides
preserve the old data and numerical path. Deterministic ordinary CI exercises
mutual admission, override and inheritance, strength gates, filtered siblings,
sensors, one-way response, unknown-name warnings, rename/remove, codec, replay
and the real mounted inspector. Existing queue, spawn, retirement and joints
contracts continue to run in the same suite.

Open ground: hinges, motors, angular dynamics, per-part mass, rotational sweep,
limit bounce and spawn-recipe joints. Per-part layers do not claim any of those.


## Per-part mass

December 10, 2026. Compound collision rectangles can optionally override body
mass so a shield contact resists a movable partner more than an antenna contact.
In Inspector, add collision parts and enter Part mass for each rectangle.
Leave the field blank to inherit whole-node mass; clearing it restores that
inheritance. Inputs must be positive finite numbers. Invalid edits leave the
last valid data untouched. Code uses the same validated authoring API:

```js
state.setCollisionParts(node, [
  {x:-50,y:0,w:20,h:40,mass:9},
  {x:50,y:0,w:20,h:40,mass:1},
  {x:0,y:0,w:40,h:40} // Inherit the body's mass.
]);
```

The selected shallowest overlap or earliest swept contact supplies each body's
effective mass. Normalized inverse masses share penetration correction and
removed residual travel. Against a unit-mass movable partner, a mass-nine part
takes one tenth of the correction and a mass-one part takes half. Against an
immovable wall the movable body still takes the entire correction. Parts are
not independent bodies: the entire node translates once per body pair.

This is per-contact weighting, not a center of mass. It does not shift the
balance point, tip a body, or generate rotation or torque from off-center hits.
Gravity accelerates all masses equally: a heavy part does not fall faster.
Springs and joints still use whole-node mass, not the contacted part. Bounce
continues reflecting each node's own incoming Drift and friction damps its own
tangent exponentially; neither shared inverse mass before this feature, and no
momentum-transfer law is added. Sensors, layers, one-way gates and impact speed
measurements are unchanged.

Absent mass preserves the old numerical path and old project data. Base shapes
without parts keep body mass. Snapshots, captured spawn templates and project
serialization preserve optional part mass. No schema bump or dependency is
needed. Deterministic CI exercises correction shares, sweeps, inheritance,
validation, codec, snapshots, spawn, gravity, joints and mounted inspector parity.
The existing queue, retirement and spawn safeguards remain in the CI suite.

Open ground: hinges, motors, angular dynamics, rotational sweep, limit bounce,
spawn-recipe joints and per-part mass flowing into joints.


## Angular dynamics: spin and impact torque

December 10, 2026. Angular response is deliberately opt-in so old projects do
not suddenly tumble. Select a shape, Attach Physics, enable Angular response,
and set Spin (rad/s). Zero is still. Positive spin is clockwise on the canvas.
An off-center solid impact can then turn the body; a centered normal strike
has no lever arm. Friction at an offset also produces spin, enabling rolling
responses without pretending this slice is a full rigid-body solver.

The same validated code API is available without the inspector:

```js
state.attachBehavior(node, {
  kind:'physics', mass:2, bounce:0.5, friction:0.4,
  angularResponse:true, spin:1
});
// Preserve other settings when editing only one field:
state.attachBehavior(node, {...node.behaviors.physics, spin:-0.5});
```

copyBehavior validates the shared record. spin must be finite and the optional
angularResponse must be boolean. Omitted spin means zero. Missing or false
angularResponse does no physics rotation, even with a stored dormant spin.
Optional fields stay absent on old records. Projects, snapshots, captured spawn
templates and spawned instances carry detached behavior data. No schema bump
or dependency is needed.

Stored rotation and spin use radians and radians per second. Inspector rotation
and rotate actions still accept degrees and convert at their boundary. Movement
captures frame-start geometry, applies joint forces then gravity, and visits
parents before children. Each node integrates linear behaviors, then
rotation.z += spin*dt, then transform glides. A running rotation glide therefore
has final movement authority over its channel. Collision changes spin for the
next movement pass, never orientation inside collision.

Inertia is about the node origin, NOT a center of mass. There is no balance
point and no center-of-mass shift. The base contributes even if parts replace
its collider: a box is m*(w*w+h*h)/12 and a circle is m*r*r/2. Each part adds
mp*((w*w+h*h)/12+x*x+y*y), with explicit part mass mp or body mass when absent.
All authored parts contribute, including sensors. In composed world geometry,
box half-axis vectors u,v contribute m*(dot(u,u)+dot(v,v))/3; a transformed
circle contributes m*(dot(u,u)+dot(v,v))/4. Add mp*dot(offset,offset) for the
composed part center offset. momentOfInertia(node,parentMatrix) in collision.js
exposes this same computation. Zero or nonfinite inertia applies no torque
and warns once per live body.

Contact uses a deterministic patch midpoint from intersected tangent support
intervals and normal support planes. Translation sweeps sample it at first
impact; rotational sweep is not implemented. r is patch minus world node origin.
Correction impulse is effective contact mass times actual correction divided
by dt, using the chosen part's mass or body mass. Bounce, normal stopping and
friction impulse use body mass times actual world Drift velocity change.
Sum cross(r,J)/inertia across correction and velocity responses for that pair,
then clamp the per-contact spin change to [-20,20] rad/s. Parent reflection
reverses local spin sign. Nonfinite updates are discarded. This cap limits
single-impact kicks, not accumulated or creator-authored spin.

Each angular body takes its own impulse and inertia. No torque flows to an
angular-off or nonphysics partner. Existing linear semantics are unchanged:
a nonphysics partner is an immovable wall, but an angular-off physics partner
still shares linear correction by inverse mass. Drift bounce and friction
remain node-owned, without momentum sharing. Gravity acts at the origin and
adds no torque. Joints remain whole-node translation-only forces/projections,
with composed attachment offsets but no offset torque and no per-part mass.
Collision retains final authority over position.

Sensors remain pure detection, layers still require mutual admission, one-way
planes use composed geometry, and impact gates and events keep their existing
order and semantics. Spin now advances those composed shapes, not a swept
rotational volume. No new events are added.

Open ground: hinges, motors, limit bounce, rotational sweep, spawn-recipe
joints, per-part mass flowing into joints, center of mass, joint torque and
residual-time multi-impact integration. Hinges and motors are not in this build.


## Hinged doors and torque-carrying pins

December 10, 2026. A HINGE holds two composed attachment points together while
allowing them to turn. This is the first torque-carrying joint: distance and
slider joints stay torque-free. The purpose is a door that actually swings,
not a rotation animation disguised as a physical joint.

In the Palette, create a door and a static wall or pin. In the door Inspector,
add Physics and enable Angular response. Spin is radians per second. Leave the
wall without Physics for an immovable endpoint. In Joints, choose Add hinge
joint or HINGE in Joint kind. Select each endpoint's node (or one fixed world
point) and edit its local X/Y anchor offsets. Offsets follow all parent
transforms, not just translation. Put the moving origin at or near the hinge
point for the most faithful door pattern. With no center-of-mass model, a far
offset origin can wobble as projection and rotation interact.

Minimum angle degrees and Maximum angle degrees are independently blankable.
Blank means unbounded; both blank means free swing. Limits measure B relative
to A from the authored initial pose, so the door as built starts at zero.
Positive rotation is clockwise on Canvas. Equal minimum and maximum deliberately
lock the hinge. Minimum greater than maximum rejects instead of swapping.
The selected gizmo shows both anchors and an allowed-swing arc wedge when a
bound exists. Stops clamp outward angle and outward relative spin, never bounce
or drive. Inward rotation is always allowed. Both angular bodies share a stop
by inverse origin inertia; nonphysics and angular-off endpoints do not rotate.

Code uses the same validated state API as the panel:

~~~js
import { addJoint, setJoints, jointPoints, hingeAngles } from './src/joints.js';

// addJoint, including state.addJoint, accepts authored angle limits in degrees.
const pin = addJoint(world, {
  name: 'Door pin', kind: 'HINGE',
  a: { nodeId: wall.id, x: 0, y: 0 },
  b: { nodeId: door.id, x: 0, y: 0 },
  minAngle: 0, maxAngle: 90
});
// An editor state exposes state.addJoint(definition) and state.setJoints(list).
// Accepted records and setJoints use radians, like stored node rotations.
setJoints(world, world.joints.map(j => j.name === pin.name
  ? { ...j, maxAngle: Math.PI / 3 } : j));
const anchors = jointPoints(world, world.joints[0]);
const turn = hingeAngles(world, world.joints[0]); // angle and base, in radians
~~~

The accepted record stores referenceAngle in radians, capturing the authored
initial B-minus-A pose. Keep it when editing a saved hinge so changing its stops
does not silently re-zero it. Omitting it on a newly accepted record captures
the current authored pose. Turns are unwrapped signed rotation coordinates;
ancestor reflections reverse descendant turns. This is not affine shear's
polar-decomposed orientation. Project serialization, snapshots of the affected
nodes and captured node templates retain angular data. Project-level hinges
roundtrip through the same codec; spawn recipes do not carry cross-instance
joint links. Add a hinge after spawning when concrete live node identities exist.

HINGE is RIGID only. Eight fixed authored-order visits correct 80 percent of
anchor separation per visit, with whole-node inverse-mass sharing. Correction
impulse is body mass times actual world displacement divided by the step.
Its cross product with anchor minus world origin goes through the same origin
inertia and reflected-parent angular response as collision. Contributions are
summed across those visits and the hinge endpoint's spin change is clamped to
twenty radians per second once per step. Angular-off endpoints translate only.
A free hinge applies no angular stop or damping. Correction torque can still
change spin when the anchor is away from the origin. Gravity adds no torque.

All joints share the same 64-entry cap, unique names, atomic validation,
destroy retirement and identity-reuse guard. Same-body and both-immovable
hinges are warned no-ops. A nonphysics endpoint is an immovable anchor. Joint
translation still uses whole-node mass; per-part collision mass does not select
a joint's mass. Inertia continues to use the existing origin formula. Rigid
projection is partial and residual error is honest. Collision runs after
projection and retains final positional authority. Joints do not suppress
contacts, layer gates, sensors or one-way platforms. Existing projects without
hinges remain unchanged; no schema bump or dependency is introduced.

Open ground: motors, SPRING hinge, limit bounce, rotational sweep, spawn-recipe
joints, per-part mass in joint translation, center of mass, joint torque beyond
hinges and residual-time multi-impact integration.


## Hinge speed motors

December 10, 2026. A powered hinge makes a door swing itself. The motor is an
optional speed servo on HINGE, not a new joint kind and not a target-angle
controller. It approaches a signed B-minus-A relative spin at a bounded rate.
This keeps the same pin, authored zero pose, limit controls and shared validated
API instead of making a second kind of door. Old projects with no motor fields
keep their exact free or limited hinge path and do not gain serialized defaults.

### Author a powered door

Create a rectangle with the real palette. In its inspector attach Physics and
enable Angular response. Keep the moving node origin at or near the hinge pin;
place the rectangle artwork around that origin as appropriate. Set gravity
scale to zero for an isolated tabletop demonstration, or leave gravity enabled
when its torque-free linear effect is desired. In Joints choose Add hinge joint,
check A is the intended fixed point and B is the door, and author both anchors.
Limits are degrees relative to the captured initial pose, not absolute rotation.
For example, minimum 0 and maximum 90 permit a quarter-turn from a closed pose.

Set Hinge motor to On, speed to 90 degrees per second and leave strength blank
for the default 360 degrees per second squared. The door accelerates for one
quarter second before reaching its target, then stops cleanly at its maximum.
Positive and negative speeds drive opposite directions; reversing the speed
allows inward motion away from a stop. Equal bounds lock. Blank limits allow
free rotation. The selected hinge shows an allowed-swing wedge when limited
and a tangent drive arrow for either sign of nonzero powered motion. Off
preserves the authored settings but disables the servo. Play uses a disposable
preview; Stop returns to authoring. The code example beside these controls uses
the same degree boundary and validated state API.

### Code and stored units

```js
import { addJoint, setJoints } from './src/joints.js';
addJoint(world, {
  name: 'Powered door', kind: 'HINGE',
  a: {x: 200, y: 180}, b: {nodeId: door.id, x: 0, y: 0},
  minAngle: 0, maxAngle: 90,
  motorEnabled: true, motorSpeed: 90, motorStrength: 360
});
// Live code edits use stored radians, just like serialized joint records.
setJoints(world, world.joints.map(j => j.name === 'Powered door'
  ? {...j, motorSpeed: -Math.PI / 2} : j));
```

motorEnabled is optional boolean, only true drives. motorSpeed is optional
finite signed degrees per second in addJoint and the panel, radians per second
in setJoints and project data; missing speed targets zero. motorStrength is an
optional positive finite relative acceleration cap, degrees per second squared
at authoring and radians per second squared in records. Blank or absent strength
uses 360 degrees per second squared, not unlimited torque. Strings, nonfinite
speeds and zero, negative or nonfinite strengths reject at the validated API.
Each positive finite step approaches the target by at most strength times dt,
without overshooting it. Two angular endpoints share that spin change by
normalized inverse origin inertia, using the same world-turn and reflected
parent convention as limits. A nonphysics or angular-off endpoint does not
rotate, so the angular endpoint takes the whole relative change.

### Stops, collisions and honest boundaries

The drive runs once before gravity and movement, not once per anchor projection.
Limits outrank the motor: outward spin is cancelled before integration and after
hinge projection. A motor can stay pressed at a stop without repeated angle
jitter; inward motion remains allowed. Anchor coincidence still uses eight
partial corrections and origin-based torque. Collision runs afterward and keeps
final authority, including when a contact and a joint cannot both be satisfied.
Motor impulses touch spin only, never translation. Rotation is about the node
origin, with no center of mass; gravity remains torque-free. A moving origin far
from the anchor inherits hinge wobble and residual projection error.

A motorized wheel will not roll along the ground from spin alone. Surface
friction does not couple spin into Drift. Node-owned bounce, friction, sensors,
one-way admission, layers, queue and spawn protections retain their contracts.
All kinds still share the joint cap and destroyed endpoints retire immediately.
Projects and complete workspace snapshots roundtrip optional motor records.
Captured node templates roundtrip angular state but do not carry project-owned
joint endpoint identities; spawn-recipe joints remain open ground.

Open ground: position servos, slider motors, a separate MOTOR kind, a rules
language action to set motor speed, SPRING hinge, limit bounce, rotational sweep,
spawn-recipe joints, per-part mass in joints, center of mass and rolling from
spin. Code can change the speed today through setJoints. No new dependency or
schema change is introduced.


## Key rules for hinge motor speed

December 10, 2026. A door can now answer a key without handwritten runtime code. Choose **Set joint motor speed** in the selected node's Rules panel. The action is `setJointMotorSpeed`, using the existing when-then rule and key-pressed trigger. The rule belongs to the acting node. Every live HINGE attached to that node at either endpoint receives the speed, including multiple hinges. It does not select joints by name, follow node selectors, or drive distance or slider joints.

### Controls and meaning

- **Motor speed (degrees/s)** is required, finite and signed. Positive means B forward relative to A, in the same turn convention as hinge limits. The panel and `jointMotorSpeedAction` code helper accept degrees per second; serialized action `speed` is radians per second.
- **Motor on** has three states: Leave unchanged omits `on`, On stores true, Off stores false. This explicit three-state toggle preserves absence. An existing motor keeps its enabled state and strength unless the rule explicitly changes enabled state.
- First use on a plain hinge creates enabled true, the supplied speed and default strength, 360 degrees per second squared stored in radians. Explicit Off overrides that initial enabled state. Speed remains required even when Off, and is saved for later.
- **Zero with the motor on is a brake.** It approaches zero relative spin at the motor's acceleration cap and holds zero. It does not snap to an angle or hold a world position. Two moving endpoints can retain common spin while their relative spin is zero. Off is not braking; it removes drive without erasing existing spin.
- No attached live hinge gives one console warning per firing and otherwise does nothing. Existing impossible movement targets silently return false; this new action's explicit warning does not change their convention. Same-body or immovable hinges keep their existing inert solver behavior.

### A door through the panels

Create a rectangle from Palette, put its origin near the intended pin, attach Physics and enable Angular response in Inspector. Add a hinge in Joints from a fixed world point to the rectangle's local origin. Enable the hinge motor, initially at zero, and leave strength blank for the default cap. Keep gravity zero for a pure spin demonstration. Bounds are optional; outward drive never overrides a stop.

On that rectangle add a rule: When Key pressed, record O, Then Set joint motor speed, speed 90, Motor on On. Add a second key-pressed rule for B with speed 0 and Motor on On. Play and press O to accelerate the door to 90 degrees per second relative to its anchor. Press B to brake, not disable. A negative speed can close or reverse instead. Both keys use the existing physical-press reducer, so browser repeat does not invent taps.

### The same code API

The code shown beside the controls uses the same helper and validated editor state:

```js
import { jointMotorSpeedAction } from './src/joints.js';

state.addRule(door, {
  when: { kind: 'key', code: 'KeyO', label: 'o', mode: 'tapped' },
  then: jointMotorSpeedAction(90, { on: true })
});
state.addRule(door, {
  when: { kind: 'key', code: 'KeyB', label: 'b', mode: 'tapped' },
  then: jointMotorSpeedAction(0, { on: true })
});
// Omit the flag to preserve an existing enabled state.
const keepEnabledState = jointMotorSpeedAction(-45);
// Canonical records use radians and are validated without unit conversion.
// {kind:'setJointMotorSpeed', speed:Math.PI/2, on:true}
```

`copyJointMotorAction` validates canonical records. Speed must be a finite number, not a numeric string; optional on must be boolean. The editor-state API rejects invalid edits atomically and the codec rejects invalid imports. Node targets are not accepted on this leaf. In a shared preset the motor leaf always uses the firing actor, even when the preset invocation has a node target for its other leaves.

### Timing, preservation and limits

Movement, collision, rules, render remains the frame order. A rule stores motor data during the rules pass; the motor changes spin on the next movement pass before gravity, never in the middle of the current solve. Conditions recheck for each firing. A failed condition consumes that press. Parent-before-child and rule-array order remain, and later actions can see earlier writes. Sequences and presets share these semantics.

The servo retains inverse origin inertia sharing, acceleration strength, signed B-minus-A speed and spin-only response. Hinge stops outrank outward drive; collision retains final authority after joints. This is not a center-of-mass solver or rolling model. Project serialization, snapshots and captured node templates roundtrip the action without changing units. Joints remain project-owned, so a spawned recipe does not acquire cross-instance joints. Retired endpoints cannot be revived by reusing their IDs. Old projects gain no motor defaults just because support exists.

Deterministic ordinary CI tests exercise key firing, plain-hinge creation, disable and reenable, relative zero-speed braking and holding, all attached hinges and either endpoint, explicit warned no-op, finite validation, consumed failed conditions, codec and templates, shared presets, replay, collision priority, queue and spawn protections. Mounted production rules controls exercise the actual degree field and all three enabled states against the shared code helper.

Open ground: joint name selectors, position servos, slider motors, a separate MOTOR kind, SPRING hinge, limit bounce, rotational sweep, spawn-recipe joints, per-part mass in joints, center of mass, rolling from spin and residual-time multi-impact integration. No dependency or schema change is introduced.


## Rolling contact traction

December 10, 2026. A motorized wheel can now roll instead of only spinning in
place, and a wheel shoved sideways can start turning. Traction is optional on
each physics node. Old projects and contacts without an opted-in endpoint keep
the old behavior and arithmetic. Nothing adds a dependency or changes the schema.

### Controls and code

Select a shape, Attach Physics, enable Angular response, then enable the adjacent
Traction checkbox. Set Friction above zero. Spin is radians per second. The
inspector uses the same validated state.attachBehavior call as script:

```js
state.attachBehavior(wheel, {
  kind: 'physics', mass: 1, bounce: 0, friction: 1,
  angularResponse: true, traction: true, spin: 2
});
```

Turn traction off with the same call and traction:false, retaining other physics
settings by spreading wheel.behaviors.physics before that field. Only booleans
are accepted. Missing flags remain absent. Projects, snapshots, captured node
templates and spawned instances preserve the flag through the existing codec.
A template still does not invent project-owned joint endpoints.

For a driven wheel, add a hinge in the Joints panel between a movable chassis
and the wheel, enable its motor and choose a signed speed in degrees per second.
A fixed world pin holds the wheel in place; it is not a traveling axle. A tiny
sensor physics chassis can avoid self-collision with a concentric wheel while
still acting as a movable hinge endpoint. A solid axle overlapping its wheel
will separate like every other solid pair. Motor strength still caps angular
acceleration, limits outrank outward drive, and collision remains final.

### Exact meaning and friction budget

At the chosen resolved contact, point velocity is v + omega cross r. The arm r
is from the node origin to the chosen contact patch, not a center of mass.
Along unit tangent t, no-slip is:

```text
dot(vA - vB, t) + omegaA * cross(rA, t) - omegaB * cross(rB, t) = 0
```

On a stationary horizontal floor a centered circular wheel with lower arm
(0,R) approaches vx = omega*R in screen coordinates. Reverse spin reverses
travel. Off-origin, compound and scaled shapes use their actual patch arms.
Spin-driven wheels gain Drift; shoved wheels exchange Drift for matching spin.
This is contact traction, not a position servo or a separate motor joint kind.

One traction-enabled angular physics endpoint activates the pair. Both angular
physics endpoints can receive equal opposite impulses, shared by inverse
whole-body mass and inverse origin inertia. Angular-off and nonphysics partners
take no rolling reaction. Their measured translation still supplies relative
surface motion. The pair replaces legacy absolute tangent damping with contact
slip damping. It uses the larger endpoint friction coefficient mu, retaining
exp(-mu*dt) of slip. Friction is a rate in inverse seconds, not a Coulomb normal
load coefficient. Zero supplies no coupling. Low friction leaves slip longer.
The impulse never exceeds either this budget or the exact no-slip impulse.

For hand editing, let K be the sum of 1/m + cross(r,t)^2/I over movable angular
endpoints. The scalar impulse is -slip*(1-exp(-mu*dt))/K. Apply equal opposite
linear impulses and their cross(r,J)/I spin changes together. Chosen-part mass
still weights separation; rolling translation uses node mass. Origin inertia
includes the visible base plus parts, with explicit part mass or body fallback.
The old twenty-radians-per-second impact torque clamp is untouched. Rolling is
a Drift response with its own coupled slip cap, not impact torque routed through
that clamp. This preserves the exact linear/angular exchange instead of clipping
only half of it.

### Ordering, platforms and honest boundaries

Movement still captures frame-start geometry, runs joint forces and gravity,
then parent-before-child linear behaviors, spin and glides. Joint projections
precede collision. Rolling runs in collision after separation and normal
bounce/impact response, before rules. Collision retains final authority over
joints and limits. Rules see the resulting state; a motor-speed rule changes the
next movement pass. Distance and slider joints remain torque-free. Gravity
never adds torque. Sensors, bypassed one-way passes and layer-filtered contacts
never produce rolling impulses. Spawn protections and queue caps stay intact.

Moving platforms contribute measured frame translation, including ancestor and
scripted motion, to relative slip. This is more specific than the old absolute
Drift damping. Rolling writes only Drift, never the platform's scripted glide.
An angular-off surface does not supply inferred rotational surface motion.
No center of mass is modeled. Arms and rotation remain origin-based, so an
origin far from the shape retains the documented wobble. Slopes work only as
the chosen contact normals and arms allow. There is no rest, sleep or rolling
resistance. Without friction spin cannot propel a wheel and motion does not
stop by itself; even with friction, pure no-slip rolling can continue forever.
There is no rotational sweep or residual-time multi-impact integration here.

The ordinary headless CI test glob executes signed motor travel, shove-to-spin,
low and zero friction, legacy parity, sensor and one-way bypasses, part inertia,
layer gates, partner sharing, moving platforms, joint authority, locked limits,
codecs, template spawning, replay and the actual mounted inspector listener.

Updated open ground: position servo, slider motors, a separate MOTOR kind,
joint name selectors, limit bounce, rotational sweep, spawn-recipe joints,
per-part mass in joints, center of mass, rest and sleep. SPRING hinges and
residual-time multi-impact integration also remain open. These are not implied
by the traction checkbox.


## Spawn assemblies with their joints

December 10, 2026. A captured car can now arrive with its wheels attached rather
than spawning loose parts. Captured node templates optionally contain a
jointRecipes array. The existing Spawn source picker captures a selected source
subtree, so use a container to capture a group. Only joints whose two node
endpoints are inside that subtree are included. One-endpoint external links
and fixed world anchors are deliberately excluded to prevent dangling wires.

The capture freezes every canonical authored joint field: kind, local anchors,
distance targets, spring settings, slider mode and axis, travel stops, hinge
reference pose, angle limits and motor fields. It is a detached recipe, not a
live reference to the original project joints. Editing the source afterwards
does not update an existing capture. Select the source again to recapture it.
The existing Spawn rule section displays Captured joints with its saved count.

### The same capture and birth APIs for code

With an editor state and an attached source container:

```js
const action = state.makeSpawnAction(source, {x: 200, y: 0});
state.addRule(launcher, {when: {kind: 'worldStart'}, then: action});
```

The lower-level detached capture boundary uses the same data and dispatcher:

```js
import { captureJointRecipes } from './src/joints.js';
import { snapshotNode } from './editor/js/project.js';
import { spawnAction } from './src/systems/rules.js';
const template = captureJointRecipes(world, snapshotNode(source));
const action = spawnAction(template, {x: 200, y: 0});
// Put action in a rule or sequence through the existing rule authoring API.
```

Recipes use canonical joint storage units, including radians for stored hinge
angles, motor speed and strength. Do not reapply addJoint's degree conversion.
copyJointRecipes validates a detached template. Births resolve captured endpoint
keys only through their own fresh allocation map, never through original nodes
or matching raw live IDs. Every birth gets fresh uniquely named joint records
in authored order. The shared setJoints validation path installs the complete
list while retaining existing records and their live identity retirement guards.
New records bind immediately to the newborn objects. Repeated births cannot
cross-wire, even if the original nodes are still present.

### Admission, persistence and honest boundaries

The shared joint pool still allows at most 64 records, including reservations
for births pending in the current rules pass. Admission is whole-subtree and
whole-recipe in rule order. Overflow skips that birth before allocating IDs or
consuming lifetime birth budget, and does not advance its spawn cooldown. It is
not an automatic retry job; a later eligible rule firing may retry. The existing
lifetime subtree birth cap and movement queue admission settings remain intact.
A later same-pass destruction of the destination parent cancels its queued
birth and joints together. New nodes begin simulation on the next frame.

A missing captured endpoint key logs console.error with
"Spawn rejected: Joint recipe endpoint mapping missing." and spawns nothing.
Other invalid recipe fields reject likewise with their validation message.
The final installation rolls back the whole attached subtree if validation
fails, rather than leaving a half-wired assembly. Project imports reject invalid
recipes at the existing validation boundary. Same-body and both-immovable
warnings and no-op behavior remain the current joint semantics. Destroyed or
replaced endpoint objects retire their recipe joints without resurrection.
Distance and slider constraints remain torque-free. Hinge motors, limits and
collision priority are unchanged; collision retains final authority.

Recipes live inside serialized spawn templates and survive rule copies,
snapshots, presets and project save/load. No schema change or dependency is
needed. Templates without recipes gain no optional field and retain their old
bytes and spawning behavior. The ordinary deterministic headless CI test glob
executes capture, hinge motor and limit fields, every joint kind, nested
hierarchies, one-endpoint exclusions, fresh-ID isolation, cap reservations,
loud atomic mapping failure, validation, destroy and replacement retirement,
queue and birth limits, codecs, legacy absence, code/editor parity and replay.

Updated open ground: position servo, slider motors, a separate MOTOR kind,
joint name selectors, limit bounce, rotational sweep, per-part mass in joints,
center of mass, rest and sleep, and one-endpoint capture if ever wanted. SPRING
hinges and residual-time multi-impact integration also remain open. Captured
recipes do not imply any of these additional physics features.


## Position servo: move to a world mark and hold

December 10, 2026. An elevator platform, sliding door or camera anchor can now
wear physics.positionServo. This is a bounded linear drive, not a spring and
not a teleport constraint. The creator chooses a world mark, maximum approach
speed and acceleration strength. No damping or spring constant is required.

In Behaviors, attach Physics, enable Position servo, then enter Servo target X
world, Servo target Y world, Servo speed and Servo strength. The selected enabled
node shows a cyan world-target crosshair. It is display-only, matching the hinge
wedge and motor gizmos; edit its coordinates in the panel or through code.

### Same data through code

The inspector uses this same validated editor API. Read the fields directly;
replace them atomically through attachBehavior when authoring from code:


```js
import { createEditorState } from './editor/js/editor-state.js';
const state = createEditorState();
const platform = state.addNode('rect', {x:100,y:200});
state.attachBehavior(platform, {
  kind:'physics',
  positionServo:{enabled:true,target:{x:400,y:200},speed:120,strength:360}
});
const current = platform.behaviors.physics.positionServo;
state.attachBehavior(platform, {
  ...platform.behaviors.physics,
  positionServo:{...current,target:{x:400,y:300}}
});
// Disable to release immediately, retaining current Drift.
state.attachBehavior(platform, {
  ...platform.behaviors.physics,
  positionServo:{...platform.behaviors.physics.positionServo,enabled:false}
});
```

copyBehavior and exported copyPositionServo in src/systems/movement.js validate
and detach these plain settings. Invalid behavior attachment returns false;
project imports use their existing rejection voice. Nonfinite coordinates,
nonpositive or nonfinite speed/strength, and nonboolean enabled reject. Enabled
defaults false. Speed defaults 120 world units per second and strength defaults
360 world units per second squared. A supplied record requires target X and Y,
even when disabled. Missing records stay absent, preserving old project bytes.

Targets use transform world units, not degrees or parent-local coordinates.
There is no conversion factor for position. Existing angle authoring still
converts degrees to stored radians. A moving parent carries its child first;
the child's servo fights that relocation to approach the fixed world mark.
Composed rotated and scaled parents convert Drift correctly. A singular parent
is immovable under the existing joint convention: enabled servo warns once per
live body and does nothing. No separate static-body flag is introduced.

### Order, holding and honest limits

Frame order remains movement, collision, rules, render. Inside movement: joint
forces and hinge motors, gravity, then parent-before-child visits. Each servo
steers incoming Drift immediately before its node's linear behavior loop. The
braking envelope slows approach and a reachable final step lands exactly.
Servo world-velocity changes have vector magnitude at most strength times the
step. Approach speed is capped by speed. Spin follows linear behaviors and
transform glides follow spin. The servo writes no spin and applies no torque,
even with angularResponse: it pushes the origin, not a center of mass.

Drift is integrated once, after steering. Existing other linear behaviors keep
their insertion-order, additive motion and can displace the node too; there is
no promise to cancel arbitrary other authored motion. A position glide owns
its channel, suspending both the servo and linear position behaviors through
its landing pass. Servo steering resumes on the next pass. Joint projection
then outranks movement, and collision retains final authority over everything.
A wall between node and mark stops the node at the wall, not at the mark.

At the target the servo removes residual Drift and holds. Gravity within its
strength budget is canceled with zero equilibrium offset. A push greater than
that budget causes the node to yield and then brake and return after release.
External impulses can exceed the approach speed cap and can carry the node past
the mark before bounded braking can stop it. This is not an infinite-strength
lock or a universal no-overshoot promise under arbitrary external forces.
Turning enabled off releases the drive immediately, keeping existing velocity.

Snapshots, project roundtrips, capture and spawn recipes retain servo fields.
Generic nested-data copying isolates each target from the source, saved data
and other births. Joint endpoint remapping is unchanged; world targets are not
remapped or made relative on birth. No servo-specific recipe path is needed.

The normal CI suite measures actual approach speed and vector acceleration,
landing without overshoot from rest, hold and excessive-push return, affordable
gravity, torque-free spin, hinge coexistence, collision authority, singular-parent
warning, invalid settings, absent/disabled parity, immediate release, capture and
recipes, moving and transformed parents, glide priority and deterministic replay.

### Updated open ground

This leg ships the servo field only, not a rules action. Remaining ground:
setServoTarget rules action, slider motors, separate MOTOR kind, joint name
selectors, limit bounce, rotational sweep, per-part mass in joints, center of
mass, rest and sleep, rolling resistance and local-space servo targets. Existing
unfinished physics work is not implied by this drive. Zero dependencies added.


### Landing precision under the actual preview clock

December 10, 2026. The earlier exact-final-step description is superseded by a
more conservative braking envelope. It reserves this step's travel plus the
continuous stopping distance, without relying on the next step's duration.
Arrival and zero Drift converge to floating-point tolerance with no position
snap or unbounded velocity reset. There is no intentional holding offset.
The normal CI suite also exercises abruptly varying deterministic step lengths;
fixed-step landing alone is not treated as proof for the actual preview clock.


## Slider speed motors

December 10, 2026. Elevators, drawers and sliding gates can now drive a node
along a rail without hiding a Drift script behind the panel. An optional motor
lives on the SLIDER joint, just as a hinge motor lives on its hinge. The same
controls and validated data are available to code.

### Authoring and meaning

Select a slider in Joints. Slider motor toggles drive; Motor speed units per
second is signed B minus A along the rail; Motor strength units per second
squared is the acceleration cap, positive finite and default 360 when blank.
Speed is finite and defaults to zero. Enabled is false when absent. Position
and slider travel already use world units, so slider motor authoring and
storage use world units directly without conversion. Hinge authoring still
uses degrees and stores radians.

The rail axis is A-local, transformed by A's composed linear transform and
normalized. Travel is the current signed projection of B anchor minus A
anchor, not distance from a captured pose. Stops are optional signed world
distances. Positive motor speed increases that travel coordinate; negative
speed decreases it. The yellow signed drive arrow is display-only, like the
hinge arrow. Edit speed in the panel or code, not by dragging the arrow.

The motor approaches relative axial Drift by at most strength times play
seconds per movement pass. It shares the change by the projection's normalized
inverse whole-node masses: A receives the negative change times its fraction,
B the positive change times its fraction. An immovable endpoint has zero
share, so the movable endpoint takes the full change. Stops outrank outward
drive, including before integration: a pressed motor holds without repeated
motor-induced jitter or creep, and reversing inward releases it. Equal stops
lock travel. Zero speed brakes relative axial translation to zero within the
cap; it does not remember a position to return to.

Motor writes are axial translation only, never perpendicular velocity or
torque. RIGID rails keep their existing transverse projection; SPRING rails
keep soft perpendicular response. Missing or disabled motors leave the old
numerical path bit-identical. Gravity follows joint forces; ordinary Drift and
a position servo can oppose the motor through their own caps with no special
case. The rail constrains the fight after movement, glides still own their
channels, and collision remains final even when a wall conflicts with a rail
or stop. Contact traction may turn driven translation into rolling spin, but
that is contact response, not slider torque.

### Code and rules

```js
import { addJoint, jointMotorSpeedAction } from './src/joints.js';

addJoint(world, {
  name: 'Lift rail', kind: 'SLIDER', mode: 'RIGID',
  a: {nodeId: anchor.id}, b: {nodeId: platform.id},
  axis: {x: 0, y: 1}, minTravel: 20, maxTravel: 200,
  motorEnabled: true, motorSpeed: 60, motorStrength: 360
});

state.addRule(platform, {
  id: 'lift-brake',
  when: {kind: 'key', code: 'KeyB', label: 'b', mode: 'tapped'},
  then: jointMotorSpeedAction(0, {jointKind: 'SLIDER', on: true})
});
```

The existing setJointMotorSpeed action now accepts optional jointKind HINGE
or SLIDER. Omission preserves old HINGE addressing and radians storage. The
helper accepts degrees/s for HINGE and world units/s for SLIDER, so the kinds
never share an ambiguous numeric speed. The Rules panel exposes that choice
and the corresponding units through the same helper.

Every live matching joint attached to either endpoint of the exact acting
node receives the speed, in joint order. A plain joint creates an enabled
motor with default strength on first use. on:true enables, on:false disables
but stores the required speed, and absent on preserves an existing enabled
state. First-use on:false creates the default strength but remains disabled.
The write is in place, preserving stops, strength, endpoint bindings and order.
Rules run after movement, so drive changes begin next movement pass. A firing
with no matching live joint warns once and otherwise does nothing. Destroyed
endpoint identities stay retired. No node selector or joint name selector
redirects this action.

Captured internal joint recipes preserve motor fields as plain detached data.
Spawn remaps both endpoint identities to the new assembly, without converting
linear units or sharing live motor records. Cross-instance links are not
invented. Project imports, snapshots, panel edits and code use the same joint
and action validation. No dependency or project migration is added.

### Proof and open ground

Ordinary headless CI runs fixed and varying-step slider motor tests for signed
speed, acceleration caps, both stops and exact hold, braking, inverse mass,
immovable partners, axis-only torque-free writes, disabled parity, gravity,
servo competition, traction, collision authority, rule lifetimes and timing,
recipes, mounted production panel parity and deterministic snapshot replay.

Still open: a separate MOTOR kind, joint name selectors, limit bounce,
rotational sweep, per-part mass in joints, center of mass, rest and sleep,
rolling resistance, setServoTarget rules action and local-space servo targets.


## Rules can call a position servo to a mark

December 10, 2026. A lift can answer a floor button, a gate can open to a mark,
and a trigger can choose the next patrol point. Set servo target changes this
node own world target without replacing its authored speed or strength.

In the Rules panel, add a rule, choose a tapped key such as T, then choose
Set servo target. Enter Servo target X world and Servo target Y world, and
choose Servo on: Leave unchanged, On or Off. The same action is available in
code through the shared builder:

```js
import { setServoTargetAction } from './src/servo-actions.js';
state.addRule(node, {
  when: {kind:'key',code:'KeyT',label:'t',mode:'tapped'},
  then: setServoTargetAction({x:700,y:300})
});
// Explicit enable or release, retaining the required world target:
setServoTargetAction({x:700,y:300},{on:true});
setServoTargetAction({x:700,y:300},{on:false});
```

Both coordinates are required finite numbers in world transform units. The
stored leaf is {kind:'setServoTarget',target:{x,y},on?}. This target is a world
mark, not a node name or tag selector. Like the motor action, the exact firing
actor owns the write. Other nodes remain untouched, including through presets.

Absent on preserves an existing servo enabled state. True enables and false
disables. First use on an existing Physics body creates enabled true, speed 120
world units per second and strength 360 world units per second squared when on
is absent or true. Explicit false without a servo is a harmless silent no-op,
following Stop without a mover. With no Physics body, an enabling firing explains
the impossible action once per firing using the motor warning precedent, rather
than inventing physics. Singular-parent immovability remains the servo own
once-per-live-body warning; this action never adds a duplicate warning.

Existing records are mutated in place: only target and explicit enabled change.
Speed, strength, other authored fields and object property order are preserved.
Off releases immediately with Drift retained, exactly like the Physics toggle.
No velocity reset or glide cancellation is implied. Rules still run after
movement and collision, so steering reads the new target on the next movement
pass. Glides outrank the servo and collision keeps final authority. The servo
remains torque-free and uses its own speed and acceleration caps.

Capture and spawn recipes carry these rules as detached plain data. The normal
headless CI tests execute fixed and varying steps, caps and arrival, three-state
enable, default creation, release, in-place order, next-pass timing, node scope,
warning lifetime, finite validation, recipes, deterministic replay and legacy
inertness. A mounted Rules test compares panel-built and code-built actions and
their firing. No dependency or project migration is introduced.

Open ground: servo speed and strength actions if wanted, a separate MOTOR kind,
joint name selectors, limit bounce, rotational sweep, per-part mass in joints,
center of mass, rest and sleep, rolling resistance and local-space servo targets.


## Drive one named joint from a rule

December 10, 2026. A body with two hinged doors or a hinge and a slider no
longer needs to drive every attached motor together. Joint records already had
unique names and the Joints panel already had a Joint name field. This feature
reuses that field and adds Motor joint name to the Rules motor action.

Choose a joint in Joints and enter its name. Nonblank names are unique within
the scene, exact and case-sensitive, following the existing joint naming
validator. No second joint id is introduced. Missing, empty or whitespace-only
names are legal but cannot be selected by name. The panel lists unnamed joints
separately so each can still be edited. Duplicate nonblank names reject the
whole change. Renaming a joint does not rewrite existing rule selectors; a
missing reference stays visible in the Rules dropdown and warns when fired.

Add a rule on the body, choose Set joint motor speed, choose Hinge or Slider,
and select Motor joint name. The list contains nonblank names in the project.
The named joint must actually be live and attached to this acting body at
either endpoint. It must also match the selected kind: hinges use degrees per
second in authoring and sliders world units per second. A name cannot turn
angular speed into linear speed. All attached of selected kind leaves the
selector absent and keeps the exact legacy all-matching behavior.

The same construction is available from code:


```js
import { jointMotorSpeedAction } from './src/joints.js';
state.addJoint({name:'Left door hinge',kind:'HINGE',
  a:{nodeId:body.id},b:{nodeId:leftDoor.id}});
state.addRule(body,{
  when:{kind:'key',code:'KeyO',label:'o',mode:'tapped'},
  then:jointMotorSpeedAction(90,{jointName:'Left door hinge',on:true})
});
// Linear motor, with the same exact-name and attachment checks:
jointMotorSpeedAction(-24,{jointKind:'SLIDER',jointName:'Light rail'});
// Legacy: every attached hinge, with no selector property:
jointMotorSpeedAction(90);
```

The stored leaf adds optional jointName to setJointMotorSpeed. Hinge speed is
stored in radians per second; slider speed is stored in world units per second.
An explicit selector must be a nonblank string. A missing, detached, retired or
wrong-kind name writes nothing and warns once per firing, following the motor
action's deliberate exception. A supplied on retains its three states: absent
preserves existing enabled, true enables and false disables while storing speed.
First use on a plain joint supplies the existing enabled/default-strength
behavior. Only motor fields change in place; strength, limits, endpoint binding,
record identity and order survive. Rules write after movement, so the motor
reads the new command next movement pass. Zero with on brakes relative velocity,
not position. The shared cap and retirement guards remain unchanged.

setServoTargetAction is untouched: it targets the acting node's own position
servo, not a joint. Glides still outrank servo steering and collision retains
final authority. There is no alternate force solver or new dependency.

Names and named leaves ride capture as detached plain recipe data. Spawn uses
the established joint namespace exactly: newborn root id, colon, recipe index,
colon, original name, appending colons until unique against live and pending
names. It namespaces every named recipe even when the original name is free.
Unnamed recipes remain unnamed. Internal motor selectors in captured rules and
sequences follow that name remap, so a newborn drives its own joint rather than
the original assembly. Nested spawn templates keep their own later namespace;
project presets remain shared project records, not per-birth copies.

Ordinary headless CI executes optional naming and duplicate rejection,
named-only writes, legacy absent-selector byte equivalence, unmatched warnings,
retirement and destroy, kind checks, capture and collision remapping, actual
mounted Rules and Joints controls, fixed and varying steps, deterministic
replay, resumed snapshots and old-project inertness. Panels and code use the
same validated action builder and data, with no project migration.

Open ground: a separate MOTOR kind, limit bounce, rotational sweep, per-part
mass in joints, center of mass, rest and sleep, rolling resistance, servo speed
and strength actions and local-space servo targets.


## Let angular physics turn about the mass center

December 10, 2026. An off-origin heavy panel should balance around its mass,
not around an arbitrary transform handle. Center of mass is an explicit Physics
opt-in beside Angular response. Existing projects keep their origin-based
numerical path when it is absent or false. Merely adding a part mass does not
silently change a shipped project's pivot.

In the inspector, attach Physics, enable Angular response and Center of mass,
and author collision sub-shapes with local X,Y, dimensions and optional Part
mass. Blank mass inherits body mass. The computed local X,Y and distribution
mass are read-only in the part and physics panels. A cyan selected-body
crosshair marks the computed point through the full parent transform and editor
camera. It is display-only, like the servo target and hinge swing wedge, not a
drag handle or a separately authored coordinate.

Code has the same power through the same validated APIs:

```js
import { centerOfMass, centerMoment } from './src/mass-properties.js';
state.attachBehavior(door, {
  kind:'physics', mass:1, angularResponse:true, centerOfMass:true, spin:0
});
state.setCollisionParts(door, [
  {x:50,y:0,w:20,h:80,mass:1},
  {x:70,y:0,w:20,h:80,mass:3}
]);
const center = centerOfMass(door); // {x:52,y:0,mass:5} with a visible base
const inertia = centerMoment(door); // identity-parent diagnostic
state.addJoint({name:'Door pin',kind:'HINGE',
  a:{x:240,y:160},b:{nodeId:door.id,x:40,y:-40},
  motorEnabled:true,motorSpeed:90,motorStrength:360});
// A zero speed command with the motor on brakes relative spin, not angle.
```

### Exact distribution and inertia

The visible base contributes body mass at local zero even when collision parts
replace only its collider, following the established inertia model. Each
rectangular part contributes explicit positive finite mass, or body mass if
omitted, at its local center (x,y). Sensors contribute too. C = sum(mi*pi) /
sum(mi). There is no area weighting: equal/default masses average contribution
centers, not the polygon union's area centroid. With no supported base and no
parts the total is zero and C falls back to the origin. Authored zero masses
remain invalid. Nonfinite distribution arithmetic also fails safe to origin.

Inertia uses parallel axis per contribution: central moment plus mi times
squared composed distance from that contribution center to C. For a box the
central moment is mi*(|L(w,0)|^2+|L(0,h)|^2)/12; for an affine circle it is
mi*r^2*(|L(1,0)|^2+|L(0,1)|^2)/4. L includes the complete parent chain.
No large-total subtraction is needed. Whole-node mass still controls linear
response and joint translation, not the summed diagnostic distribution mass.

Hand-check: base mass2 rect2 by2 at zero and one mass2 rect2 by2 at X6 give
C=(3,0), total4 and COM inertia116/3, versus origin inertia224/3. Unequal
weights1 at0,1 at4,2 at10 give C=(6,0). These answers execute in CI.

### Motion, contacts and doors

Free spin preserves world COM and spin while the node origin orbits C. That
origin motion is necessary transform compensation, not phantom Drift. A moving
parent carries the local COM exactly like any other local point. Uniform
gravity translates the mass center without torque as a consequence of the pivot
choice. Linear behaviors, parent-before-child order and transform glides retain
their existing semantics. Rotation glides remain origin-authored, not physics
spin. Collision retains final authority after joint projection.

Impact and traction use the chosen contact patch minus active pivot. Traction
measures COM translation before adding omega cross r, avoiding double-counted
origin orbit. The existing impact spin-change clamp remains twenty radians per
second per summed contact. Traction still uses its coupled exponential slip
budget, not that impact clamp. Gravity and position servo steering never write
spin. The servo's target remains the world node origin; it translates the body
without torque, but an offset spinning origin need not remain fixed on the mark.

A hinge pin is still a world point composed from its endpoint. COM hinges use
coupled two-by-two anchor mobility so their linear and angular reactions agree;
eight fixed partial projections remain. Hinge velocity torque uses pin minus
COM and retains a summed twenty-radians-per-second endpoint kick bound. Limits
keep the authored zero and outward-stop contract. Motors keep relative speed,
angular units and acceleration caps, now using active-pivot inertia sharing.
Distance and slider joint forces remain translation-only and torque-free.

The old origin-near-pin recommendation is no longer required for opted-in mass
balance: the unequal-mass edge-pin regression swings toward its true COM under
gravity, and a motor kick followed by zero-speed braking settles. The legacy
comparison can also have tiny pin residual and settle under braking; this does
not claim every old door visibly jittered. Finite projection, contact conflicts,
large steps, ancestor coupling and affine-shear approximation remain boundaries.
There is no universal rest/sleep promise for a free undamped pendulum, no new
physical drag, and no general momentum-conserving rigid-body solver.

### Persistence and proof

COM and inertia are computed, never authored or cached into project records.
The optional boolean and existing part masses use the shared behavior and part
copiers, so snapshots, capture, spawn and project round trips need no new COM
recipe fields. Spawned instances recompute the same local center independently.
No project migration or dependency is introduced.

Ordinary headless CI executes analytic COM and parallel axis, zero fallback,
free-spin conservation, impact clamp, traction arm/effective mass, edge-pin
hinges, motor brake and limits, gravity, servo, parent carry, glides, collision
authority, capture/spawn, deterministic replay and resumed snapshots with fixed
and varying steps. Actual mounted inspector handlers and marker drawing are
also tested. Missing or false preserves legacy numerical results and missing
fields remain absent in saved old projects.

Open ground: a separate MOTOR kind, limit bounce, rotational sweep, per-part
mass in joint translation, rest and sleep, rolling resistance, servo speed and
strength actions, and local-space servo targets.


## Hold a servo mark in a moving parent frame

December 10, 2026. A ship, scrolling platform or crane can now carry a servo mark
without a creator retargeting it every frame. physics.positionServo.targetSpace
is optional: absent or 'world' keeps the old fixed world node-origin target,
bit-identical motion and absent saved fields; 'local' expresses target X and Y
in the node parent's coordinates. A parentless local target is simply world.
Only 'world' and 'local' are valid. The target is still the node origin, not COM.

Each movement pass resolves a local mark through the full current parent affine
transform, using composeWorldTransform in src/transform.js, the same composition
path used by COM. Translation, rotation, scale and every ancestor participate.
For example, parent position (10,20), quarter-turn rotation, scale (2,3), and local
mark (3,4) produce world (-2,26): scale to (6,12), rotate to (-12,6), then translate.

No new steering math or special fast-parent rule is introduced. Defaults remain
speed 120 world units per second and strength 360 world units per second squared,
both positive finite. These bound corrective Drift, not parent carry. A child
already at its local mark can ride a faster parent with zero corrective Drift.
When correction cannot beat imposed motion, it holds best-effort within caps.
The servo remains torque-free, yields then brakes and returns after excessive
pushes, and releases retained velocity immediately when disabled. Position glides
outrank it; collision has final authority. Singular immovable parents keep their
once-per-live-body warning. COM-relative servo targeting remains open ground.

### Matching panel and code doors

Physics has a World/Local target-space selector. Coordinate labels follow the
choice; switching space reinterprets the numbers, it does not convert them.
The cyan circle and crosshair are display-only and recomposed through the actual
parent tree every editor-overlay draw. This authoring overlay remains hidden
while playing, as before.


Code uses the same validators and storage as the panels:

```js
import { setServoTargetAction } from './src/servo-actions.js';
state.attachBehavior(child, {kind:'physics', positionServo:{
  enabled:true, target:{x:30,y:40}, targetSpace:'local', speed:120, strength:360
}});
state.addRule(child, {when:{kind:'worldStart'},
  then:setServoTargetAction({x:60,y:40},{targetSpace:'local',on:true})});
// Omitted targetSpace and on preserve existing choices, including field absence.
state.addRule(child, {when:{kind:'after',seconds:2},
  then:setServoTargetAction({x:80,y:40})});
```

The Rules space selector also offers Leave unchanged. setServoTargetAction
addresses only the acting node. Writes preserve speed, strength, existing object
identity and property order; explicit targetSpace changes only that setting.
First use retains the established enabled/default settings; Off without a servo
is still a harmless no-op. Rules affect steering on the next movement pass.

Snapshots, capture, spawn and project codecs carry detached nested servo data.
targetSpace is a frame choice, not a node ID, so remapping leaves it alone.
A newborn uses its actual new parent frame even when born elsewhere; nested
newborn children use their own newborn parent. No project migration is needed.

Ordinary CI runs deterministic fixed and varying-step analytic frame cases,
parentless and world parity, moving and rotating marks, speed/strength bounds,
fast carry, glides, final collision, disable, invalid spaces, rules, detached
births under new parents, replay and snapshot continuation. Real mounted Physics
and Rules listeners and composed marker drawing are tested alongside code.

Open ground: a separate MOTOR kind, limit bounce, rotational sweep, per-part
mass in joint translation, rest and sleep, rolling resistance, servo speed and
strength actions, and COM-relative servo targeting. Older entries above remain
historical rather than being rewritten.


## Rolling resistance: let a wheel coast to rest

December 10, 2026. Traction exchanges sliding slip, but does not spend energy
when spin and translation already match. Optional physics.rollingResistance
adds that missing coast-down without changing existing projects. Absent or
false is bit-identical to the prior path, including when traction is on.
It is a positive finite deceleration in world units per second squared, not
another sliding-friction coefficient. Zero, negatives, nonfinite and nonnumeric
values reject. The Physics toggle beside Traction first enables 12, a gentle
five-second coast from 60 units/second. Larger values stop faster. Code authors
set exactly the same plain field through the shared API:

```js
state.attachBehavior(wheel, {
  kind: 'physics', mass: 1, angularResponse: true,
  traction: true, friction: 1, rollingResistance: 12, spin: 2
});
// Optional COM mode uses the computed center and inertia without other changes.
state.attachBehavior(wheel, {...wheel.behaviors.physics, centerOfMass: true});
// Explicit off, or omit rollingResistance when authoring the entire record.
state.attachBehavior(wheel, {...wheel.behaviors.physics, rollingResistance: false});
```

The panel and code use copyBehavior validation. There is no new rules action.
Capture, snapshots, project round trips and independent spawned instances carry
the optional coefficient as detached plain physics data. They invent no rolling
speed, pivot, recipe identity or runtime fields. No dependency or migration.

### Exactly what slows

Only an admitted solid traction contact with positive friction can brake.
Without traction there is no rolling contact model and the coefficient does
nothing. Angular response is required as for traction. Sensors and bypassed
one-way faces never brake; admitted one-way top faces keep ordinary traction.
Free flight does not brake. The larger enabled endpoint coefficient supplies rho.

Use the actual active-pivot patch arms r and unit tangent t. Write c = cross(r,t),
u = dot(vA-vB,t), z = omegaA*cA-omegaB*cB, and slip = u+z. Match(u,z) is
sign(u)*min(abs(u),abs(z)) when u*z < 0, otherwise zero. Record the match before
traction. The existing friction stage still removes its full clipped
1-exp(-mu*dt) fraction of slip first, with mu the larger endpoint friction and
effective inverse mass sum(1/m+c*c/I). No part of that budget funds resistance.
Pure sliding with no matching spin gets no extra brake in that contact. As
traction creates matching motion, later contacts can resist its rolling part.

Recompute the match after traction. If it has the same nonzero sign, take
d = sign(after)*min(abs(before),abs(after),rho*dt). Set L = sum(1/m) and
H = sum(c*c/I) over traction's movable angular endpoints. Positive finite L and
H are required. P = -d/L, Q = d/H. A receives dv = t*P/mA and
domega = cA*Q/IA; B receives opposite signed impulses through its own inverse
mass and inertia. Reflected parents convert spin back to local coordinates.
Writes prepare atomically. Whole-node mass owns translation; the active origin
or COM supplies inertia, not the selected part's separation mass.

Linear impulse and rolling couple have intentionally opposite signs: an
ordinary traction impulse alone would introduce slip into a no-slip wheel.
Here du = -d, dz = d, so contact-point tangential slip does not increase at all;
it is unchanged by the brake. Normal velocity is unchanged. Each relative
kinetic mode loses energy. Dynamic endpoints share equal/opposite linear
momentum; rolling couples dissipate angular motion. A kinematic partner absorbs
reaction, and authored/ancestor motion and driven motors remain external energy
sources. This is not a new general rigid-body conservation guarantee.

The min clamp cannot overshoot zero or reverse rolling. At rest it adds nothing.
Gravity is unchanged and torque-free at the active pivot. Uphill motion decays
under gravity plus resistance; resistance never reverses it, but gravity may
then accelerate a stopped body downhill. There is no uphill lock, sleep or new
rest state. Motors can overcome the brake within their drive budget. Limits,
stops, position servos, parent carry and the impact spin clamp are unchanged.
Frame order is movement, collision, rules, render; collision stays final.

### Reproducible coast contract

The ordinary headless CI suite runs tests/rolling-resistance.test.js. A unit
circle, mass 1 and inertia 1/2, starts at vx = spin = 2 on a static floor.
With rho = 1/2 its speed is max(0,2-t/2): continuous stopping time 4 seconds
and distance 4 world units. Movement precedes collision braking, so fixed
h = .01 produces the explicit-Euler distance 4.01, then holds within floating
point tolerance. Varying-step tests enforce the same speed law. Additional
contracts check the exact single-contact answer, legacy absent/false parity,
traction-first slip budget, pure sliding, contact-slip and energy bounds,
near-zero clamp, faster coefficients, inverse mass/inertia sharing, COM arms,
driven wheels, gravity, sensors/one-way bypasses, validation, detached newborns
and deterministic replay/serialized continuation. Existing interaction tests
continue to exercise joint stops, impact bounds, servos and final collision.

Open ground: a separate MOTOR kind, limit bounce, rotational sweep, per-part
mass in joint translation, rest and sleep, servo speed and strength actions,
and COM-relative servo targeting. Earlier ledger entries remain historical.


### Numerical rest after a pushed coast

December 10, 2026. A push initially slides before traction builds matching spin.
Its last tiny slip must not remain an endless floating-point tail. After the
unchanged full traction stage, the pre-existing rolling-match gate still applies.
If both relative modes abs(u), abs(z) are at most 1e-8 world units per second
and rho*dt covers both, numerical settling uses P=-u/L and Q=-z/H to finish
both modes together. Residual contact slip decreases to zero in this band;
the earlier unchanged-slip identity applies outside it. Pure sliding without
prior matching spin remains exactly traction-only, even at a tiny speed.

For an isolated owned roll against a stationary zero-spin reaction sink, candidate
world Drift and spin-at-arm within that band finish at actual zero. The contact
map records the actual velocity delta. This may clear a numerical normal residue,
not appreciable normal motion, parent carry or surface drive. There is no
position snap, sleep flag, rest latch or gravity change. A later push or motor
can move the body normally. Fixed and varying-step CI tests now require exact
zero and unchanged held state, not just closeness to a small speed.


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


## Rest and sleep

December 10, 2026. Quiet bodies can stop integrating instead of paying the same
movement cost as falling bodies forever. Opt in per Physics body. Missing sleep
or false retains the old numerical path. The Physics panel exposes Sleep
enabled, Sleep linear threshold, Sleep angular threshold and Sleep rest seconds.
The same fields are available through code:

```js
state.attachBehavior(node, {
  ...node.behaviors.physics,
  sleep: {enabled:true,linearThreshold:0.01,angularThreshold:0.001,seconds:0.5}
});
// sleep:true is shorthand for those defaults; sleep:false disables the policy.
```

Speeds are world units/s and radians/s. All three numbers must be positive and
finite. Small positive defaults admit contact roundoff, while a half-second of
continuous rest filters transient stops. Actual simulation dt accumulates,
including varying steps. No wall clock or frame count determines sleep.
Gravity alone is not an active drive: post-collision remaining velocity and
relative pose travel decide whether a supported body rests. Active servo,
glides, pushing behaviors, motors and awake dynamic joint partners prevent
sleep. Enabled servo remains active at its mark until explicitly released.
Drift and Bounce can settle when collision has stopped their velocities.

Sleep is weakly held runtime state, never authored or serialized. Saved projects
and newborns begin awake and earn their own rest. Capture keeps the optional
ordinary Physics policy, not a special recipe field. Pause and continuation
retain the live rest window; save/load deliberately starts a new awake window.
Same project and same steps reproduce the same sleep schedule.

Sleeping skips its own gravity, behavior integration, spin, glides, servo and
joint force share. It does not disappear: collision geometry, overlap and impact
events, and all its own rules remain active. Color changes and timers still run.
A sleeping child rides a moving parent; a sleeping parent does not pause awake
children. A fresh moving contact wakes before response, including traction and
rolling resistance. Persistent moving contacts, moved/removed supports, awake
joint endpoints, motor forces, motion rule writes, spawn overlap, parenting and
servo retarget wake it. Push, Stop, Reverse, accepted move/rotate/scale actions
and drop-through wake immediately; direct transform/behavior/Physics edits are
detected next movement. Play panel editing remains disabled. Wake never clears
a supplied velocity or spin and never snaps position. Settling again earns sleep.

Code diagnostics are detached and cannot author an asleep flag:

```js
import { readSleepState, readSleepWork, wakeBody } from './src/sleep.js';
readSleepState(node); // {enabled, asleep, restSeconds, reason}
readSleepWork(world); // {integrated, skipped} in the last movement pass
wakeBody(node, 'code motion write'); // optional immediate wake, no motion reset
// In the actual mounted editor, inspect the actual disposable Play world:
gkilnRest.inspect(); // {playing, work, nodes}, including actual poses and motion
```

Play has a fixed-pixel cyan Rest readout listing sleeping names. Like diagnostic
COM and joint overlays it is display-only, with no drag handler or authored
state. The counters count actual movement visits, not elapsed CPU time. Scene
traversal, change stamps, pursuit indexing, collision geometry/pair tests, joints
and rules still cost work. Sleep is not a claim that the whole frame is free.
Dynamic joint partners propagate wake pairwise, with no island merge; mutually
awake dynamic endpoints cannot independently earn rest while attached.

The existing collision contract still owns the final pose. Exact first touch
can wake without any penetration correction. Normal response still does not
invent general momentum transfer. The retained time-zero ground sweep can
discard residual tangential travel, and the incline impact boundary documented
above remains separate open ground, not a reason to change sleep's wake path.

Ordinary headless CI executes fixed/varying rest schedules, threshold rejection,
actual integration-work reduction, held pose, contact/joint/rule wakes, active
logic, servo release, behavior drives, parent carry, spawn/capture, deterministic
replay, pause continuation, awake load and real Physics panel handlers. Old
projects and explicit-off controls exercise the unchanged numerical path.

Updated open ground: a separate MOTOR kind, limit bounce, rotational sweep,
per-part mass in joint translation, servo speed and strength actions,
COM-relative servo targeting, island-wide sleep grouping, sleep-aware broad
phase and the retained incline impact boundary. Zero dependencies.


## Tune the servo chase from rules

December 10, 2026. Rules can change a position servo's speed and strength, not
just its destination. In the Rules action picker choose **Set servo speed** or
**Set servo strength**. Each has a **Servo speed write** or **Servo strength
write** selector with **Leave unchanged** and **Set value**. Set value exposes
the matching numeric field. Speed is world units per second; strength is world
units per second squared. Help and a code sample sit beside the controls.
Panel and code use the same builders, admission and runtime handlers.

### Contract and persistence

- The leaves are {kind:'setServoSpeed',value?} and
  {kind:'setServoStrength',value?}. Omitted value means Leave unchanged, not zero.
- Explicit values must be positive finite numbers, the same validation class as
  the Physics panel. Zero, negative, nonnumeric and nonfinite inputs reject
  before mutation, preserving the previous state.
- The exact firing actor's existing positionServo is tuned in place, including
  when off. Tuning never enables it or invents a target. Without a servo an
  explicit write warns once per firing. Leave unchanged silently changes nothing.
- Target, targetSpace, enabled state, Drift, servo identity and property order
  survive. A faster cap closes a distant mark faster; weaker strength can yield
  to a sufficient load. Strength is acceleration, not a spring constant.
- Rules follow movement and collision. Tuning applies next movement pass, never
  by mid-pass re-steering. Later rules in the same pass see the earlier write.
- Parent carry is not capped. Local targets still use the full parent frame.
  Torque-free steering, glide ownership and collision final authority stay as is.
- Tuning alone never wakes a sleeping body, including on the following pass.
  Active servos still prevent sleep; retarget still wakes.
- Persistence exactly matches setServoTargetAction: Play runs a detached scene,
  so Stop discards preview changes and preserves authored tuning. Explicitly
  serializing a changed live scene retains its values for save/load and resumed
  simulation. Saved rules retain their plain detached leaves, including in
  existing sequences, presets and captures.
- No new authored physics fields, recipe fields, schema change or dependencies.
  Existing authored tuning remains the starting point. Unused support preserves
  old project behavior.

For distance d, strength a and step dt, k=a*dt and E=2*a*d. Desired approach speed
is min(speed,E/(sqrt(E+k*k)+k)), or zero at the mark. Corrective world Drift moves
toward that desired velocity vector by at most a*dt. Speed caps correction, not
parent motion. Strength is not a mass-scaled force or stiffness coefficient.
With a far target and sufficient strength, speed 10 then 40 gives 1 then 4 units
of travel per 0.1 seconds. Against opposing acceleration 100, strength 20 loses
8 units/s per 0.1 seconds from rest while strength 200 gains 10 units/s, until
the speed cap or braking envelope binds. Those load examples use speed cap 1000.
Existing Drift is retained when either dial changes.

### Shared code API: slow approach and soften on proximity

The example assumes an existing editor state and a lift with Physics and an
enabled position servo. Author a sensor region named Final inch around the
approach area to supply the proximity event. This uses an ordinary overlap rule,
not a new distance condition or recipe field.

```js
import {
  setServoSpeedAction, setServoStrengthAction,
} from './src/servo-actions.js';

// Slow the approach after two simulation seconds without changing the target.
state.addRule(lift, {
  id:'slow-approach', when:{kind:'after',seconds:2},
  then:setServoSpeedAction(20),
});
// Entering the authored sensor softens the final inch, retaining current Drift.
state.addRule(lift, {
  id:'soft-arrival', when:{kind:'overlapBegins',name:'Final inch'},
  then:{kind:'sequence',actions:[
    setServoSpeedAction(8), setServoStrengthAction(40),
  ]},
});
// These build deliberate Leave unchanged leaves for either dial.
const leaveSpeed = setServoSpeedAction();
const leaveStrength = setServoStrengthAction();
```

For direct runtime code, setNodeServoTuning(actor, action) from the same module
accepts either validated leaf and revalidates before writing. Like
setNodeServoTarget, it mutates the supplied live scene only; the caller chooses
which scene is live. Saved rule creation should use state.addRule as above.

### Proof and remaining ground

Ordinary headless CI exercises fixed and varying-step closure rates, both dials,
loads, Leave unchanged, invalid admission, off-then-enable, mid-chase target
retention, rule order, sleep, target wake, persistence, replay, resumption,
presets, capture and mounted production Rules controls. No timing or network
service is needed by those deterministic tests.

Open ground: a separate MOTOR kind, limit bounce, rotational sweep, per-part
mass in joint translation, COM-relative servo targeting and island-wide sleep
grouping. Earlier entries remain historical rather than being rewritten.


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

### Spinning platform example and all four choices

Origin/world is the old default. Origin/local aims the origin in the parent's
frame. COM/world holds the active mass center at a fixed world point. COM/local
holds it at the freshly composed parent-frame mark. All four are legal. A heavy
extension moves the mass center off the origin; choosing COM lets a spinning
platform hold that center while its origin orbits, without chase or torque.

In Physics, enable Angular response, Center of mass and Position servo. Choose
Center of mass beside World / Local. The code door sets exactly the same field:

```js
state.attachBehavior(node, {
  kind:'physics', mass:1, gravityScale:0,
  angularResponse:true, centerOfMass:true, spin:2,
  positionServo:{enabled:true,target:{x:300,y:200},
    targetSpace:'world',targetAnchor:'com',speed:120,strength:360},
});
// Local is the parent frame, independently of the chosen body point.
state.attachBehavior(node, {...node.behaviors.physics,
  positionServo:{...node.behaviors.physics.positionServo,targetSpace:'local'},
});
```

```js
import { setServoTargetAction } from './src/servo-actions.js';
state.addRule(node, {
  when:{kind:'worldStart'},
  then:setServoTargetAction({x:300,y:200},{targetAnchor:'com',targetSpace:'world'}),
});
// Leave both anchor and space unchanged, including their original absence.
const leave = setServoTargetAction({x:300,y:200});
// Anchor-only tuning uses the same mark and enabled state and does not wake.
const origin = setServoTargetAction({x:300,y:200},{targetAnchor:'origin'});
```


## Limit bounce for doors, trapdoors and piston kickback

December 11, 2026. Joint stops can now return momentum instead of always eating
it. Author limitBounce on a HINGE or SLIDER as a fraction from 0 through 1.
Use a little rebound for a swinging door slap, a trapdoor at its angular stop,
or a piston kicking back at its rail endpoint. Missing or zero is exactly the
old dead stop; distance joints and one-way platforms are not changed.

On arrival, projection clamps the angle or travel at the existing bound and
returns the constrained approach velocity away from it in the same movement
pass: vAfter=-e*vBefore. Only outward velocity reflects. Inward travel is free.
Equal minimum and maximum lock the coordinate, even with positive bounce.
Validation rejects negative, nonfinite, nonnumeric or above-one fractions
atomically, before installing joint data. There is no schema change and no new
dependency. Old project arithmetic and absent-field serialization are retained.

A free stop mode cannot gain energy: |vAfter|<=|vBefore| and
EAfter=e*e*EBefore<=EBefore. Repeated unforced impacts decay geometrically as
|v_n|=e^n*|v_0| for e<1. Approach magnitude at or below 1e-8 stops dead, in
radians/s for hinge spin or world units/s for slider Drift. Bounce 1 conserves
speed; it does not promise settling. A motor keeps its old pre-integration
stop gate: drive, hit, rebound, drive back, then hold when outward drive is
cancelled at the bound. Continuous motor input can supply energy, so rebound
alone does not guarantee decay under power. No hidden anti-chatter rule is added.

Movement still runs forces, gravity, parent-first servo steering, behaviors,
spin, glides and projection before collision. Collision keeps final authority,
so incompatible solid geometry can leave joint error. Limit bounce changes
neither COM pivots nor impact arms nor the existing collision or hinge-anchor
impact clamps. It is joint-side stop restitution, not a contact-material edit.
Sleep rules also stay intact: rebound is motion, settled world-anchored bodies
can sleep, and an awake joint partner wakes its sleeping neighbor. Motors and
awake dynamic partners retain their conservative no-sleep behavior.

In the Joints panel, hinges and sliders show Limit bounce fraction (blank dead
stop), with range, units, threshold, lock and motor help. Blank removes the
field. The generated code sample and real panel handler share setJoints
validation. Code authors use the same field, with no extra rule action:

```js
import { addJoint, setJoints } from './src/joints.js';

addJoint(world, {
  kind: 'HINGE', name: 'Door pin',
  a: {x:100,y:100}, b: {nodeId:door.id,x:0,y:0},
  minAngle: -60, maxAngle: 60, limitBounce: 0.35
});
addJoint(world, {
  kind: 'SLIDER', name: 'Piston rail',
  a: {x:200,y:100}, b: {nodeId:piston.id,x:0,y:0},
  axis: {x:1,y:0}, minTravel: 0, maxTravel: 120, limitBounce: 0.25
});
// addJoint and panel hinge angles are degrees. setJoints and saved angles are
// radians. The dimensionless bounce fraction is unchanged at every boundary.
setJoints(world, world.joints.map(j => ({...j,limitBounce:0.4})));
```

Captured internal joint recipes keep this field as plain detached data. Spawn
remaps endpoints only; no bounce remap or runtime impulse state is serialized.
Project save/load, deterministic replay and saved resumption use the same data.
Headless CI exercises fixed and varying steps, 8-to-minus-2 reflection at .25,
elastic speed equality, geometric decay and numerical rest, motor gates, sleep
and wake, COM, atomic validation, real mounted panel parity and recipe roundtrip.

Open ground: a separate MOTOR kind, rotational sweep, per-part mass in joint
translation and island-wide sleep grouping. Earlier entries are historical.


## Rotational sweep for fast spinners

December 11, 2026. A fast spinning part can cross a thin wall between endpoint
poses without either pose overlapping. Opt-in physics.rotationalSweep gives
collision sampled intermediate orientations in that movement pass. In the
Physics panel, enable Angular response, set Spin (rad/s), add collision parts
as needed, and check Rotational sweep. Off or absent keeps prior behavior.

```js
// Same validated authoring boundary used by the Physics checkbox.
state.attachBehavior(arm, {
  kind:'physics', mass:1, bounce:0, friction:0,
  angularResponse:true, spin:4*Math.PI, rotationalSweep:true,
});
state.setCollisionParts(arm, [{x:10,y:0,w:2,h:2}]);
// A 4 by 0.2 wall centered at (0,10) catches this offset part
// during one 0.25-second pass. With sweep false, both endpoints are clear.
```

The field must be boolean. It remains absent when absent in old projects.
Save/load, captured recipes and spawned bodies retain it as plain data without
identity remapping. No rule action, project schema migration or dependency.

### Sampling and collision authority

Movement still writes first; collision reads next, then rules and render. The
existing solver already sweeps straight-line translation at a fixed start
orientation and then resolves discrete overlaps. Rotational sweep adds an arc
test, not a replacement for those mechanics. Weak single-pass snapshots retain
unwrapped local angles across the complete ancestor path, so full turns do not
collapse to a shortest-angle guess. Every sample uses the same composed parent
transform as rendering, including reflected and nonuniformly scaled parents.

Intervals are at most two degrees before refinement by the smallest positive
collider half-axis relative to the farthest pivot extent. Count is deterministic
from summed absolute angle travel and that body's geometry, with a hard cap of
64 coarse intervals per pair. Two enabled bodies use the larger count. Sixteen
bisections refine the first sampled hitting interval. This is bounded sampled
coverage, not exact continuous arc intersection: the cap can miss arbitrarily
thin geometry or extreme multi-turn motion.

Samples hold the endpoint active pivot fixed. Origin is the default; enabling
centerOfMass with angularResponse preserves the computed world COM while the
origin orbits. Parent-path rotation may also be clamped when it drives a caught
body. Collision keeps final authority after joints. The earliest sampled solid
contact clamps the arc there and discards residual angular travel. Contact-pose
arms and inertia supply a normal restitution impulse through the existing
20 rad/s spin-change clamp, with existing Drift stop/bounce and friction paths.
A motor pressing inward from contact stays blocked on subsequent passes.

Ordinary collision events and contact wakes are retained. Sensors observe the
same realized arc without clamping; a sensor beyond a solid blocker is not
crossed. One-way admission, layers, joints and motor limits keep their policies.
Sleeping bodies have no own arc. A moving spinner can catch and wake a sleeping
partner. Authored spin, rotation glides and hinge motor rotation share sampling.
PositionServo itself remains torque-free and translational; it can coexist
with spin but is not a new angular servo.

### Translation boundary and open ground

Translation is NOT swept by this addition. Existing linear sweeps are unchanged.
This is not a guarantee for combined translation and rotation, and does not
close every translation-tunneling case. Generalized linear sweep and combined
motion remain separate open ground, alongside a separate MOTOR kind, per-part
mass in joint translation and island-wide sleep grouping. Earlier roadmap and
README entries remain historical.

Deterministic ordinary CI contracts exercise a 4*pi rad/s spinner, a 0.2-unit
wall, one-pass catches at fixed and varying steps, disabled tunneling, count
and cap, earliest contact, sensor paths, COM and parent composition, motor
barriers, glide rotation, servo coexistence, sleep wake, shared panel authoring,
validation, recipes, replay, resumption and unchanged old-project behavior.


## Professional editor shell: December 11, 2026

The editor is rebuilt as a working professional workspace, not a skin over the
old panel arrangement. Unity's quiet restraint is the visual base, Godot
informs the scene/project split, and Unreal informs useful tabbed density.
The house identity is gKILN, deep graphite and a disciplined kiln-fire amber.
The viewport remains central. There are no dependencies or engine changes.

### Layout and operation

- Top: gKILN wordmark, File/Edit/View/Play/Help menu bar and project name.
- Toolbar: Select, Move, Rotate, Scale, Paint, existing snapping settings and
  Play transport. Menu commands call the actual existing controls.
- Left: whole-project scene hierarchy with expand/collapse, shared viewport
  selection, inline rename and pointer drag reparenting. Drop on Scene root
  to detach. Reparenting keeps the existing world-preserving contract and
  cycle rejection. Scene root activation clears selection.
- Center: the original fixed-backing-coordinate viewport, contextual tool
  instructions and all existing authored and play diagnostics.
- Right: the selected-node inspector, divided into collapsible sections,
  plus project physics, collision layers, Play camera and project joints.
- Bottom: real Assets, Rules and Console tabs. Assets contains the create,
  import, drawing and sound workshops. Rules is the logic home, including
  selected-node rules, variables, shared sequences and live queue diagnostics.
  Console is a bounded session view of existing reports and clip errors.
- Bottom edge: selection, active tool, pointer world coordinates, save/error
  messages and editing/playing/paused state.

Drag the three separators to resize the scene, inspector or bottom dock.
A focused separator also accepts arrow keys. View hides and restores docks.
This pass ships resizable docks, NOT free-floating drag-and-redock panels.
On narrow screens the inspector stacks below the viewport/workshop instead
of requiring an unusably narrow central canvas.

The scene eye is editor-only visibility. It hides that node and descendants
from the edit render and hit testing, without writing hidden fields to the
project or changing Play/export. Expansion, visibility, tab choice and dock
sizes are session presentation state. None changes the workspace format.

### Menus and shortcuts

File offers New project, Open .gkiln, Save workspace, Export .gkiln, Import
.gkiln and Import image. Open and Import use the existing whole-project
replacement path, not merge. Save uses the existing browser autosave adapter;
Export makes the portable file. New keeps the existing replacement warning.
Audio import stays in the Assets sound workshop, with its native file picker.

Edit offers the already-existing Undo, Redo, Cut, Copy, Paste, Duplicate and
Select all operations. View offers anchored zoom in/out, Reset view, Toggle
snapping and dock visibility. Grid type and spacing, rotation step and node
attraction remain working toolbar controls. Existing overlays stay active
under their existing selection, gesture or Play conditions; there is no fake
menu entry promising an overlay mode that did not previously exist.

Play offers in-place Play, Pause/resume, Stop, detached preview, Fullscreen
and mute. Fullscreen retains browser availability and preview gating. Help
opens the guide; all original contextual field and code help stays beside
its original working controls.

| Input | Existing or shell operation |
| --- | --- |
| Drag Rectangle, Circle or Text from Assets | Create through the existing pointer placement path. Keyboard activation places at viewport center. |
| Click scene row or viewport shape | Select the same underlying node; both views synchronize. |
| Shift-click; Select drag in empty viewport | Toggle selection; enclosure marquee. |
| Move/Rotate/Scale then drag | Original single or selected-root group transform gestures. |
| Alt-drag with Move in viewport | Original world-preserving reparent; the tree drop uses the same API. |
| Double-click tree name; F2 | Inline rename through state.renameNode. Enter commits; Escape cancels. |
| Arrow keys outside text fields | Nudge the focused node by the original exact increment. |
| Delete | Original selection deletion. |
| Ctrl/Cmd A, X, C, V, D | Existing select all, cut, copy, paste and duplicate. |
| Ctrl/Cmd Z; Ctrl/Cmd Y or Shift Z | Existing workspace undo/redo outside text inputs. |
| Wheel; Shift-wheel; middle-button drag | Anchored edit zoom; edit pan; edit pan. Reset view is in View. |
| Control during placement/Move | Existing node-attraction suppression; project lattice settings still apply. |
| Space with viewport focused during Play | Pause/resume the disposable preview. |
| Wheel or +, =, - during Play | Existing play camera zoom; pause and focus rules remain. |
| Painter Ctrl/Cmd Z, Y or Shift Z; Escape | Existing drawing history and end scene-paint behavior. Text-input history remains native. |
| Arrow keys on a dock separator | Resize editor chrome without touching scene data. |
| Escape in menus | Close open command menus. |

### Complete old-to-new capability map

This is the preservation map for the front end read before the teardown.
Controls are the original builders and handlers unless a shell adapter is
explicitly named. Moving a control into a dock or disclosure does not create
a second authoring implementation. Detailed validation, warning text, units,
limits, generated code examples and error messages remain with those controls.
No existing capability is intentionally dropped.

| Preceding capability | New home and retained contract |
| --- | --- |
| Project-name field | Top-right project field, same change/autosave path. |
| New World | File > New project, same confirm and empty-world mount. |
| Project Import and hidden .gkiln picker | File > Open .gkiln and Import .gkiln, same validation-before-replacement and stale-import guard. |
| Document file drag/drop | Whole-editor .gkiln file-drop handler retained, including one-file checks and Play rejection. |
| Export and browser workspace | File > Export .gkiln and Save workspace; unchanged complete codec, browser key, autosave, save failure guidance and download naming. |
| Select/Move/Rotate/Scale | Real toolbar controls; original pointer capture, pan/zoom transforms, touch path, cancel/lost-capture cleanup and selected-root group behavior. |
| Palette Rectangle/Circle/Text | Assets > Create node. Pointer-drag placement and keyboard center placement retain snapping and focus. |
| Old hierarchy selection | Left Scene tree using the same state node references. Viewport clicks refresh tree selection and tree clicks refresh viewport/inspector selection. Shift toggle retained. |
| Parent editing | Original viewport Alt-drag remains. Tree pointer drop adds the same state.reparentSelection door, with existing world transform preservation, same-parent/cycle rejection and one transaction. |
| Node rename | Inspector Name remains; tree double-click/F2 calls the same state.renameNode method. Group base naming remains in its existing shared inspector context. |
| Existing undo/redo/reset buttons | Edit > Undo/Redo and View > Reset view dispatch the real original controls. Keyboard history and complete-project transaction snapshots remain. |
| Select all/Cut/Copy/Paste/Duplicate | Edit menu dispatches original selection command handlers. Clipboard identity/remapping, parent-relative offsets and snapping remain unchanged. |
| Delete/arrows/marquee/multi-selection | Original document/viewport handlers; selection context follows into inspector sections. No new batch-editing system. |
| Snap/grid size/rotation step/grid type/node threshold | Working toolbar settings with their original project persistence and validators. Square/isometric, attraction, Control suppression and exact typed-transform distinction retained. |
| Camera navigation | Existing viewport wheel zoom, Shift-wheel and middle pan; View menu zoom uses the same zoomAt seam. Reset returns the editor view only. |
| Selection/marquee/attraction/reparent overlays | Original viewport drawSelection paths and conditional guide colors retained, including the drag target marker. |
| Transform and appearance | Right inspector > Transform and appearance: Name, X/Y, rotation degrees, scale X/Y, supported width/height/radius/color, text template/font size and image Appearance picker. Group relative moves, mixed values and shared visual fields remain. |
| Tags, numbered names, align/distribute | Right inspector > Tag selection and Align, plus existing group base-name field. Case-sensitive tag validation, outer selected roots, text bounds and distribution prerequisites retained. |
| Camera follows selected node | Original checkbox in selected inspector context; still one target with a clear path. |
| Play camera project settings | Right inspector > Play camera: catch-up seconds and starting play zoom, existing bounds/help and Play lock. |
| Project gravity | Right inspector > Project physics: X/Y gravity through the same atomic public setter. |
| Collision-layer catalog | Right inspector > Collision layers: add, rename, remove, permanent Default, unknown-name warnings, mutual-permission and code help. |
| Body layer/filter | Right inspector > Body collision filter: body layer and multi-choice collides-with list, empty-means-all semantics unchanged. |
| Compound collision parts | Right inspector > Collision sub-shapes: part X/Y/width/height, mass inheritance, layer inheritance, sensor, one-way override, add/remove, computed mass readout and full code help. |
| Behavior library | Right inspector > Physics and behaviors: attach/remove Physics, Drift, Bounce, Wander, Seek, Follow and Pulse; original numeric fields and target pickers. Group attach/edit/remove retains the existing union/skip-missing semantics. |
| Physics body settings | Same Physics and behaviors controls: mass, bounce, friction, gravityScale, sensor, one-way, angular response, spin, traction, rolling resistance and deceleration. No physics defaults or units changed. |
| Sleep, COM and rotational sweep | Same inspector behavior section: sleep enable/thresholds/rest seconds, center-of-mass enable/readout, rotational sweep and all detailed caveats/code help. Play rest readout remains display-only. |
| Position servo authoring | Same inspector behavior section: enable, target X/Y, World/Local target space, Origin/COM anchor, speed and strength; selected target marker and existing torque-free contract remain. |
| Project joints | Right inspector > Joints: selected-joint picker; Add distance/slider/hinge; name/kind; node or fixed endpoints and local offsets; distance/current-separation command; rigid/spring modes, stiffness and damping; slider axis/travel; hinge degree limits; motor enable/speed/strength; limit bounce; warnings, code and remove. |
| Joint/servo/COM authored gizmos | Original drawing paths remain: pins/link, hinge stop wedge, motor direction arrow, slider axis/stop marks, servo target and COM crosshair. No fake manipulators. |
| Variables | Rules > Project variables: number/string definitions, fixed type, rename, starting literal, add/remove, exact validation and interpolation help. |
| Sequence presets | Rules > Sequence presets: picker/source rule/name, create, rename, duplicate, update, explicit load-for-editing, delete, reference/nesting protections and help. Existing data only, not a new template system. |
| When-then rules | Rules > selected-node rules: Add/remove, Copy/Paste, group slot editing and the original field builder. There is no working graph editor to move and no inert Graph tab. |
| Event and key fields | Rules: Collides with, Separates from, Overlap begins/ends, Touches, world start, key held/tapped capture/recapture/clear, Every/After timers, overlap name/tag/any filters, collision target picker and minimum impact speed. |
| Recursive conditions | Rules: outer and nested ALL/ANY, number comparisons, exact/not-exact strings, is-touching/is-not-touching filters, add/remove/group/nest, move into/out of group, drag reorder and pruning empty ancestors. |
| Ordered rule actions | Rules: original leaf editor, Add/remove action, rule/action drag handles and before/end drop targets. Existing recursive-condition drag paths retained too. |
| Color/destroy/stop/reverse/push actions | Rules > Then, with existing self/name/tag recipient selectors and numeric/color fields. |
| Move/rotate/scale actions | Rules > Then: By/To values, shared or separate Scale by factors, seconds/easing, wait/queue/label/loop and original validators. |
| Queue policy and diagnostics | Inspector > Queue policy for authored depth; Rules > Live queues for node picker, three-channel running/elapsed/remaining/progress, queued entries, rejection messages and label cancellation. Live diagnostics stay usable during Play. |
| Cancel queued by label and Run preset | Rules > Then, same core cancellation, label matching, sequence references and missing-preset feedback. |
| Variable/sound rule actions | Rules > Then: Set/Change/Append variable with matching literals/templates; Play sound picker/cooldown and retained missing-sound handling. |
| Spawn authoring | Rules > Then: captured source and joint recipes, explicit recapture, origin/space, initial Drift, parent name/tag, offsets and cooldown; original code/runtime semantics retained. |
| Servo rule actions | Rules > Then: Set servo target, speed or strength, leave-unchanged/on/off, independent target space/anchor and all units/examples. |
| Joint motor rule action | Rules > Then: joint kind, optional exact joint name, hinge-degree or slider-world-unit speed and three-state motor enable, with original generated code and warnings. |
| Image import/catalog | Assets > Project images: import picker, extension/decode checks, list/rename/remove, existing ID and appearance references, capped snapshots and Restore snapshot controls. |
| Draw image/open painter | Assets > Project images retains Draw image and per-PNG Open in painter. Existing square-size restrictions, draft load, overwrite/copy and decode failure guidance remain. |
| Layered image workshop | Original drawing dialog, restyled with theme tokens: asset name, canvas size, Brush/Eraser/Rectangle/Ellipse/Line, color/brush size, fill/clear, select/add/rename/show-hide/remove layer, move up/down, layer drag/drop, Undo/Redo drawing, Save drawing/Save as copy/Close. |
| Scene painting | Toolbar Paint, same retained asset-pixel brush and one workspace transaction. Switching transform tools/Escape/Play closes it; lock targets now follow separated tree, inspector, asset and logic docks. |
| Sound recipes and clips | Assets > Sound workshop: starter picker/Add starter/Create sound, native audio import, name/waveform/frequencies/nearest-note and note pickers/duration/volume/attack/release, Save recipe/clip, Preview and Remove sound. Existing audio-error event feedback retained. |
| Master mute | Toolbar and Play menu dispatch the same master gain toggle; no recipe mutation. |
| In-place Play/Stop | Toolbar and Play menu use the existing detached scene copy, frame passes, input cleanup and original workspace preservation. |
| Pause/resume and fullscreen | Existing clock gate and viewport Space. Fullscreen availability and browser errors remain real; stop-from-pause resumes authoring draws. |
| Detached preview | Play > Play in new tab or toolbar New tab: same origin/source-checked handshake, snapshot, popup timeout/error, audio-start gate, player Stop, fullscreen, zoom and live queues. |
| Play camera input | Existing wheel and +/=/- bindings, pause/focus guards and Stop restoration. Canvas listeners are rebound when workspace mounting replaces the surface. |
| Status and errors | Bottom status bar plus Console, fed by existing report and clip-error paths. Console is session-only and bounded, not an invented runtime logging subsystem. |
| Existing help and code examples | Original tool help below viewport, field/behavior/joint/rule help next to actual controls, plus Help > Editor guide and shortcuts. |

### Source seams, testing and deferred work

The shell code is in editor/js/editor-shell.js. It does not import or change
engine machinery. editor-main mounts it around the existing state and UI;
editor-ui supplies optional host/render hooks so existing embedders and DOM
fixtures retain the same contracts. Old panel controls are moved or wrapped,
not copied as nonfunctional chrome. The project codec and storage adapter are
unchanged. No new read-only engine hook was required.

The theme is adjustable in editor/editor.css. House tokens define graphite
surfaces, text/borders, amber accent, hover/selection, four spacing steps,
UI/monospace typography, radius and dock dimensions. Detailed control states
and dialogs consume the same theme. Painter artwork and authored diagnostic
colors remain content rather than being recolored as chrome.

The normal CI job discovers tests/editor-shell.test.js automatically. Its
mounted production-handler contracts cover actual menu dispatch, dock tabs,
bidirectional tree/viewport selection, pointer reparent parity and transaction,
collapse/rename/visibility, inspector controls and their new homes, resizing,
theme-token wiring, workspace byte roundtrip and unchanged save output,
console and disposal. Existing test files were not rewritten or weakened;
the optional legacy-host fallback keeps those original contracts executable.
Live Pages acceptance separately checks computed styles and the real mounted
workspace. A green headless test is not represented as proof of visible
canvas pixels in a browser.

Free-floating docking, expanded undo/redo, expanded multi-select batch powers,
new templates and a node-graph editing surface remain deferred. The baseline
already contained history, shared group fields and sequence presets. Those
capabilities are preserved rather than deleted or claimed as new work.

### Reparent contract precision

December 11, 2026. World transform preservation in the mapping above means
world position under the existing reparent API contract. Local rotation and
scale retain that API's existing values. This shell does not promise full
world-pose invariance and does not change the engine reparent operation.


## Sleep together, wake together

December 11, 2026. Sleep is still an optional setting on each Physics body.
There is no new switch, panel or field to learn. Bodies connected by live joints
or resting solid contact automatically form a sleep island. All dynamic members
must enable sleep and stay quiet for their own rest window before any member
sleeps. One moving, motor-driven or non-enabled member keeps the island awake.
A crate resting on static ground can still sleep by itself; static ground does
not connect all the crates standing on it into one island.

The defaults have not changed: motion below 0.01 world units per second and
0.001 radians per second, continuously for 0.5 simulation seconds. Membership
changes do not restart everyone's personal rest clock. A newly joined member
must still earn its own quiet window. An existing wake on any member wakes the
whole connected island immediately without clearing velocity or changing pose.
When it settles again, the island can sleep again. Splitting and rejoining are
allowed; there is no permanent awake latch.

Resting contact means solid contact at the final pose in consecutive collision
passes. A bouncing touch that leaves the surface, a swept impact event by
itself, and a sensor-only overlap are not resting support edges. Bouncing bodies
can join later when contact persists. Grouping only knows the contacts the
existing collision detector reports. It adds no new collision coverage.

Sleeping bodies remain obstacles. Overlap and impact events, rules and child
traversal continue; color rules and timers do not wake a body just because they
run. Sleeping children still ride their parents. Active servos, glides,
behaviors and motors keep their islands awake under the existing motion rules.
Projects save the sleep policy, never earned sleep time, asleep flags or island
membership. Loaded scenes start awake and earn rest again.

The saving is body integration, not all frame work. Island traversal follows
awake dynamic members and their reachable neighbors rather than decorative
scene size. Contact bookkeeping, collision detection, rules and the ordinary
scene traversal still cost work, including on sleeping supports. No dependencies
or editor shell changes are required.

## Make the camera follow your world

December 11, 2026. The camera is a project setting, not a special character or
game genre. The workshop view you pan and zoom while editing is separate from
the camera your players see. Stop always returns to the workshop view.

1. Create a node and give it motion, for example the existing Drift behavior.
2. Choose View > Camera. In Camera configuration, enable the runtime camera
   and choose your moving node under Follow target. The node inspector's
   Camera follows this in play checkbox is a shortcut to the same choice.
3. Press Play. Follow catch-up X and Y are seconds: 0 locks that axis directly
   onto the target; a larger value follows more lazily. Offsets move the camera
   center away from the node in world units. Try X 0.3 and Y 0.6 for a soft view.
4. Set Authored camera zoom for the starting magnification. Wheel or + and -
   during Play changes only that preview. Zoom stays centered on the camera,
   does not change physics, and is discarded with the preview on Stop.
5. Optional center bounds constrain each edge independently. Blank means no
   limit. They constrain the camera center, not the whole visible rectangle.
   A shake can temporarily show beyond a bound without moving that center.

To zoom from a rule, select the node that owns the rule, open Rules, add a key
trigger, and choose Camera zoom to. Set the multiplier, duration in seconds,
and easing. Zero duration is immediate. For a hit response, use the existing
Collides with event and choose Camera shake. Use the authored shake strength
and duration, or override them on that rule. Shake decays to zero, freezes
while paused and uses a repeatable seeded sequence. No random physics is added.

The other camera actions are Follow node, Stop following, Move to and Set
offset. Move to releases follow; Stop following holds the current center.
Successful follow, move, zoom and shake commands activate the preview camera.
A missing follow target consumes the event without a deferred retry. If a
followed node is deleted, the camera safely holds its last center. Sleeping
nodes still inherit parent transforms and can still be followed normally.

Code uses the same settings and commands as the panels:

```js
import { setCameraConfig, executeCameraAction } from './src/play-camera.js';

setCameraConfig(world, {
  enabled: true, followTarget: character.id,
  smoothingX: 0.3, smoothingY: 0.6, offsetX: 0, offsetY: -40,
  zoom: 1.25, bounds: { minX: 0, maxX: 2000 },
  shake: { strength: 8, duration: 0.3, seed: 42 }
});
// These commands belong on the disposable play world, not the workshop tree.
executeCameraAction(playWorld, { kind: 'cameraZoomTo', zoom: 2,
  duration: 0.5, easing: 'easeInOut' });
executeCameraAction(playWorld, { kind: 'cameraShake', strength: 10, duration: 0.4 });
executeCameraAction(playWorld, { kind: 'cameraFollow', nodeId: character.id });
executeCameraAction(playWorld, { kind: 'cameraStopFollowing' });
executeCameraAction(playWorld, { kind: 'cameraMoveTo', x: 500, y: 300, duration: 1 });
executeCameraAction(playWorld, { kind: 'cameraSetOffset', x: 20, y: -30 });
```

The editor state also exposes setCameraConfig and readCameraConfig. Config edits
are saved; active position, shake time, tweens and player zoom are not. Bounds
and shake objects are complete replacements when supplied to the setter.
Starting zoom accepts 0.25 through 4. Easing choices are linear, easeIn,
easeOut and easeInOut. Camera movement runs after movement, collisions and rules
on each fixed simulation step, never per render. In-place, new-tab and
fullscreen play all use that same path. There is one camera today, with no
new dependency and no change to the professional shell layout or theme.


## Put words in the world and build screen UI

December 11, 2026. gKILN now provides world text plus screen labels, panels and buttons. These are general-purpose building blocks, not a built-in dialog system, inventory or tutorial. Creators compose those; templates may later live on top. UI images, sliders, text input fields and scrolling are future ground. The familiar shell and its theme are unchanged.

### Put a sign beside a wall

Choose Text from the normal creation palette, or drag it from Assets into the viewport. It appears in the scene tree with the same transform and parenting as other nodes. Select it and edit Content, Font family, Font weight, Font size, Text color, Text alignment and Wrap width in the inspector. Zero wrap width keeps each authored line unwrapped. Screen size lock is off by default; enable it to keep glyph size steady as the camera zooms. Its origin still travels with the world and camera, and parent scale still applies. Empty content draws no letters but retains a small editor selection handle.

A text node is render-only: it has no Physics body or collision parts. Text layout never changes collision or movement. Rename, parent, move, rotate or scale it through the ordinary scene controls. The code door uses the same fields and validation:

```js
const sign = state.addNode('text', {x:220, y:160});
state.renameNode(sign, 'Wall sign');
state.setWorldText(sign, {
  template:'Welcome', fontFamily:'serif', fontSize:28, fontWeight:'bold',
  color:'#fff4e4', align:'left', wrapWidth:180, screenSizeLock:false,
});
```

The stored content field is called template so older text and variable tokens remain compatible. Native browser font stacks are sans, serif, monospace, verdana, tahoma and trebuchet. Missing installed fonts fall through the stack; no font is downloaded or bundled. Unknown stack identifiers reject rather than silently becoming a remote font. Wrapping uses Canvas measureText and manual word breaking. Browser loaded fonts can differ, so pixel-exact wrapping can differ across machines. These measurements stay in rendering and editor picking, never simulation.

### Keep a label on screen

Open the bottom UI tab. Add UI label, Add UI panel and Add UI button create the three supported kinds. Select an item in that list to edit it in the existing inspector. UI lives outside the scene tree. Choose an Anchor from the nine corners, edge midpoints and center positions, then Offset x/y and UI size w/h in canvas pixels. The matching edge or center of the element aligns with the anchor. A top-left label with offsets 16,32 stays there while the world camera moves. With the UI tab active, drag a visible UI rectangle in the viewport to adjust its offsets. Delete UI removes it.

Labels and buttons have the same typography as world text. Panels and buttons also have Fill, optional Border color and Border thickness. A blank border color draws none. Authored visibility is saved; runtime Show UI and Hide UI are disposable overrides. Buttons retain their full rectangular hit region even with empty label text. Screen UI renders above the world and ignores camera pan/zoom and physics.

```js
const counter = state.putUI({
  id:'counter', kind:'label', name:'Counter', anchor:'top-left',
  offset:{x:16,y:32}, size:{w:220,h:48}, visible:true,
  template:'Score: {score}', fontFamily:'sans', fontSize:24,
});
const button = state.putUI({
  id:'add-point', kind:'button', name:'Add point', anchor:'bottom-right',
  offset:{x:-16,y:-16}, size:{w:180,h:48}, template:'Add point',
  fill:'#302c35', borderColor:'#fff4e4', borderThickness:1,
});
// All fields are plain data. Replace through the validated shared setter.
state.putUI({...counter, anchor:'top-center', offset:{x:0,y:16}});
state.removeUI('add-point');
```

### Build a score counter with a string variable and a label

In Rules > Variables, create a number variable score starting at 0 and a string variable scoreText starting at Score: {score}. Types remain fixed. Select a node to own the rule, such as the sign or wall. Add a rule, choose When the world starts, Then Set text, Text layer Screen UI, the counter's Text or UI identity, Text source String variable, and scoreText. UI identities are stable and can be read from the project file or code API. For an in-world recipient choose World text and that node's identity.

The text action copies the string content. Existing tokens resolve on each draw, so Score: {score} displays the current number without converting a string variable into a number. In code:

```js
state.createVariable('score', 0, 'number');
state.createVariable('scoreText', 'Score: {score}', 'string');
state.addRule(sign, {
  when:{kind:'worldStart'},
  then:{kind:'setText',layer:'ui',id:'counter',variable:'scoreText'},
});
// A literal uses value instead of variable. Empty text is valid.
state.addRule(sign, {
  when:{kind:'key',code:'KeyH',label:'h',mode:'tapped'},
  then:{kind:'setText',layer:'world',id:sign.id,value:'Hello'},
});
```

For a string-only tally, start a string at I and Append variable with I on each click: I, II, III. Change variable remains number-only. This is deliberate type honesty, not an implicit numeric conversion. A rule that Set text copies from that tally after the append updates the label's actual content too.

### Make a button do something

Add a UI button and select a scene node to own its rule. In Rules choose UI button clicked and the button's name, then Change variable, score, 1. Press Play and click the button in the viewport. Its real input event enters the same fixed-step input snapshot as key taps. With an ordered sequence, later text actions see earlier variable writes. Literal text, text color, Show UI and Hide UI are also available in Then. Failed conditions or missing recipients consume that click; they do not wait and fire later. Paused or stopped buttons enqueue nothing.

```js
state.putUI(button);
state.addRule(sign, {
  when:{kind:'uiClick',id:button.id},
  then:{kind:'changeVariable',variable:'score',value:1},
});
state.addRule(sign, {
  when:{kind:'key',code:'KeyH',label:'h',mode:'tapped'},
  then:{kind:'hideUI',layer:'ui',id:'counter'},
});
```

Code can use copyTextAction and executeTextAction from src/text-ui.js for the same leaf actions, or showUI(root,id,boolean) for a runtime visibility override. putUI/removeUI and setWorldText are exported there as well as on editor state. Invalid edits reject atomically. Project import/export retains text nodes, the UI array and authored visibility; older projects receive an empty UI layer. Runtime visibility is never saved. In-place, new-tab and fullscreen play use the same implementation. Stop discards the play copy, including text writes and button-driven variables, and returns to the authored workshop.


## Author motion with animations

December 11, 2026. gKILN now gives creators animation primitives: ease one
property with a tween, author reusable clips, or cycle equal sprite cells.
These are not genre systems. The engine does not know what a walk or a cutscene
is. The Animations workshop tab fits beside Assets, Rules, Console and UI.

### Ease a node to a place

Select a node in the scene tree, open Animations and use Sync selection. In
Animation rule choose tween, enter a key code such as KeyB, choose y, target
value 200, seconds 1 and ease-in-out-quad. Add the animation key rule. Press Play
and B. The selected node eases its local y toward 200 over one simulation second.
The Rules tab retains the authored rule for inspection and deletion. For both
coordinates, use a reusable clip with x and y tracks.

The same operation in code is:

```js
import { tween } from './src/animation.js';
tween(node, 'y', 200, 1, 'ease-in-out-quad');
```

### Loop a sprite sheet

Import or paint an image in Assets, assign it to a node and select that node.
Open Animations, Sync selection and Add frame grid. Set columns and rows to the
equal-cell layout of the image, frame to the starting cell, and fps to the
rate desired. Enable loop and playing. Press Play. Cells count from zero, left
to right then top to bottom. A four-cell strip is columns 4, rows 1, frame 0.
Its frame player needs no clip. FPS zero holds the starting frame; disabling
loop holds the final cell. No built-in walk-cycle wizard is involved.

```js
import { setSprite } from './src/animation.js';
setSprite(imageNode, { columns:4, rows:1, frame:0, fps:8,
  loop:true, playing:true });
```

### Build a bounce clip

In Animations, Add clip and name it Bounce. Enable Loop clip. Choose y as the
new track property and Add track. Add three keys. Set their times to 0, 1 and 2
seconds and values to 200, 100 and 200. Set the easing after the first two keys
to ease-in-out-quad. The last key's easing has no following segment.
Select a render-only node, Sync selection and add a playAnimation key rule
using KeyB while Bounce is the selected clip. In Play, B starts the bounce.
Pressing B again replaces that node's current named clip and starts at zero.
A stopAnimation rule holds the current pose. Editor Stop instead discards the
whole preview and restores authored state.

```js
import { setClips, playAnimation, stopAnimation } from './src/animation.js';
setClips(world, [{name:'Bounce',loop:true,tracks:[{property:'y',keys:[
  {time:0,value:200,easing:'ease-in-out-quad'},
  {time:1,value:100,easing:'ease-in-out-quad'},
  {time:2,value:200,easing:'linear'}
]}]}]);
playAnimation(world, node, 'Bounce');
// Later, hold the current pose without returning to the first key.
stopAnimation(node);
```

### Timing and ownership to know

Keys use seconds, but the simulation samples at fixed 1/60 second boundaries.
A key between boundaries is not snapped: the next step evaluates the curve at
its own time. FPS uses the same step clock. No elapsed time is earned while
paused. Duration is the greatest last-key time. Short tracks hold to that end;
a loop then wraps to zero. Before a first key the first value holds. Empty
tracks do nothing and one-key tracks hold. Match endpoints for a seamless loop.

Available properties are x, y, rotation in radians, scaleX, scaleY, frame and
color. Color keys require six-digit RGB hex, such as #ff8844. Opacity is not
available. Frame indices are integers, with fractional interpolation floored.
Available easing names are linear, ease-in-quad, ease-out-quad,
ease-in-out-quad, ease-in-cubic, ease-out-cubic, ease-in-out-cubic and step.
The earlier key chooses the following segment's easing. Step holds until the
next key is reached. Invalid or duplicate key times reject the edit.

Each node has one named clip slot and one transient tween slot. A new named
clip replaces the named slot; a new tween replaces the tween slot. The simple
frame player writes first, then the named clip, then the tween. A concurrent
tween wins that property until its final write, after which a bound named
clip can write it again on the next step. Stop animation stops both slots.
Missing nodes, properties or clips fail without queuing a later retry.

Animation runs after physics and rules and before camera. Animating a dynamic
body's transform fights physics, so begin with render-only nodes, children or
a kinematic feel. The engine leaves this choice to the creator. Animation
does not explicitly wake sleeping islands; resulting contacts are observed
through the ordinary next collision pass. Fast authored motion is not swept
collision. All players use the same animation pass.

Catalogs, keys, grids and authored start settings are project data. Playback
clocks and bindings are disposable runtime state. Renaming or deleting a clip
does not rewrite rules using its former name: update those bindings explicitly.
There is no visual scrubbing timeline or draggable playhead yet.


## Creator guide: paint a reusable tile world

December 11, 2026. Tilemaps turn repeated image cells into an editable world.
They are primitives, not a platformer or RPG system. Start with any image whose
tiles lie in an equal-cell grid, or draw that image in the built-in painter.

### Paint a first level

1. In Assets, use Import image or Draw image. For a simple sheet, put two square
   tiles beside each other. They will be tile 0 and tile 1, counted from the
   upper left across each row. Image assets remain ordinary project images.
2. Use Scene > Add > Add Tilemap, or activate Tilemap in the Assets creation
   palette. Select the map in the scene tree. The inspector moves, rotates,
   scales and parents it like other nodes. Local cell 0,0 begins at the map's
   upper-left origin, not at the center of its full rectangular extent.
3. Open Tiles. Choose Tileset image. For two side-by-side frames, enter Tileset
   grid columns 2 and rows 1. Source frames divide the image equally. Tile width
   and Tile height set the destination cell size in local pixels; use 32 and 32
   for a 32-pixel grid. Map columns and rows set the finite painting area.
4. Choose Ground in Tile layer, select tile 0 in the palette, and choose brush.
   Drag across a row in the viewport to paint a floor. Fast drags interpolate
   integer cells instead of leaving skipped samples. A visible overlay follows
   the actual transformed map. Each complete drag is one Undo step.
5. Add tile layer, rename it Walls, choose tile 1, then rectangle. Press at one
   corner and release at the other to fill the inclusive rectangle. The first
   layer is drawn on the bottom. Layer up/down changes authored draw order.
6. Erase writes empty cells. Flood replaces a connected four-neighbor region of
   the same tile and stops at the map edges and unlike tiles. Eyedropper reads a
   tile without changing the map. Select disables painting so ordinary viewport
   selection is available. Painting is armed only while Tiles is visible and a
   tilemap is selected. Use the scene tree to select a different node.
7. Undo and Redo cover brush, erase, rectangle and flood through the normal
   workspace history. A rectangle or flood is one step. Resizing retains cells
   in the overlapping upper-left area and drops cells beyond the new bounds.
   Undo can restore the old size and cells. Save or Export keeps authored data.

Painting passes through the inverse camera and complete map transform, including
parents. Rotation, nonuniform scale and reflection therefore pick the correct
local cell. A collapsed transform has no unique inverse and cannot be painted;
restore a nonzero scale. A pointer outside the map also does not paint.

### Make tiles solid so a body can stand on them

Choose Ground and check Solid layer, then enter 0 in Solid tile indices to make
the floor tile solid. Choose Walls, check Solid layer and enter 1 for the wall
tile. Comma-separated indices allow several solid tile pictures in one layer.
A layer is not physical merely because its picture resembles a wall.

Add a rectangle or circle, put it above the floor, and Attach Physics in its
inspector. Expand Project physics and set Gravity Y to a positive value such
as 90. Give the body dimensions appropriate to the tile size. Play runs a
separate world: the body falls and resolves against the chosen solid cells.
The map needs no Physics behavior. Its generated boxes are ordinary static
geometry. Stop returns to the authored body position and unchanged tile data.

The cost is literal: each solid cell makes one static rectangle. There is no
merging or chunk system. Moving the map or any parent moves these boxes at the
next collision read, just like moving existing static geometry. This is not a
moving-platform system and does not sweep a fast animated wall or carry riders.
Animation writes after collision, so its new transform is observed next pass.
Resting/sleeping work can reduce dynamic response, but it does not remove the
body count or all pair checks. Prefer sparse solids for large maps.

### Change a tile from a rule

With the map selected, open Tiles and choose its layer. The Tile rule controls
can add setTile, fillTiles or readTile on world start or a tapped key. For a
removable floor cell, choose Ground, setTile, key, KeyT, x 0, y 10 and index -1,
then Add tile rule. During Play, T empties that cell and rebuilds map colliders
for the next physics read. The picture and solid support change together.
ReadTile writes an existing numeric project variable named in Tile read variable.
A rule can target a map by identity even when it belongs to another node in code.
The normal rules tree can compose these actions with other leaves in a sequence.
There are no tile-changed events in this leg.

Missing maps, layers and out-of-bounds cells fail once, consuming the event;
they do not wait to become valid. Both fill endpoints must be in bounds or the
whole rectangle fails without partial writes. A nonnegative index beyond the
source grid is kept as data but draws nothing and is not solid. Empty is -1;
other negative or fractional values reject. Fix mistakes explicitly rather than
expecting clamping. Renaming a layer does not rewrite old literal rule bindings.

### The same operations in code

The full config is plain data. Image import/creation supplies the asset identity.
One map references one image only. The grid uses the same equal-frame convention
as sprite animation; no new asset kind is required.

```js
import { createTilemap, copyTilemap, setTilemap, getTile, setTile,
  fillTiles, floodTiles, paintTiles } from './src/tilemap.js';
const map = createTilemap('Workshop floor');
map.id = 'workshop-floor';
world.addChild(map);
const config = copyTilemap(map.tilemap);
config.assetId = tilesetImage.id;
config.grid = {columns: 2, rows: 1};
config.tileWidth = 32;
config.tileHeight = 32;
// Every layer owns columns * rows cells, row-major, with empty = -1.
config.layers[0].name = 'Ground';
config.layers[0].solid = true;
config.layers[0].solidTiles = [0];
setTilemap(map, config);
fillTiles(map, 'Ground', 0, 10, 15, 10, 0);
setTile(map, 'Ground', 0, 10, -1);
const tile = getTile(map, 'Ground', 1, 10); // 0, or undefined for an invalid cell
floodTiles(map, 'Ground', 0, 0, 1);
paintTiles(map, 'Ground', 'erase', 1, 10, 0);
const picked = paintTiles(map, 'Ground', 'eyedropper', 2, 10, 0);
// setTilemap also authors layer insertion/removal/order, grid and dimensions.
// When changing dimensions, provide each layer's correctly sized flat array.
map.rules = [{id:'remove-support',
  when:{kind:'key',code:'KeyT',label:'T',mode:'tapped'},
  then:{kind:'setTile',map:map.id,layer:'Ground',x:1,y:10,index:-1}}];
```

The editor-state facade exposes setTilemap, paintTiles and getTile on attached
nodes and uses the same validators. Brush, erase, rectangle, flood and picker
are effects available to scripts, not tools locked behind panels. Direct raw
array mutation bypasses cache invalidation: use the mutation APIs, or replace
with setTilemap after preparing detached data.

### Boundaries and tested scale

Maps allow 1 to 256 columns and rows and 1 to 16 layers. Sparse 256 by 256 maps
with two layers were tested for flood, serialization and camera culling. A
separate 64-cell solid floor was tested for physics settlement and exact collider
count. These are practical tested cases, not a dense-maximum or frame-rate claim.
Large solid-heavy maps still make many bodies and can be slow.

Layers store flat arrays of indices, with -1 for empty. There is no run-length
encoding. Derived colliders are runtime cache data, not children saved in the
project. Any accepted map edit regenerates that map's bodies, so contact identity
can restart across edits. No multi-tileset maps, tile events, autotiling, chunks,
collider merging or genre-specific tile behaviors ship. Templates may add genre
meaning above the primitives later.

Play in place, New tab and Fullscreen share tile rendering and camera culling.
Culling affects drawing only, never simulation. Runtime tile changes are not
saved back by Stop. Authored config and empty cells roundtrip through project
export/import; old work migrates without invented maps. An older engine reader
cannot be promised to understand newly authored node kinds.


## Player save data: let a game remember

December 11, 2026. This leg gives creators save primitives, not a checkpoint or
inventory system. Save is variables, full stop. A slot contains every current
project variable by value: numbers, strings and booleans. It does not contain
node transforms, spawned nodes, runtime UI, animation or physics state. World
capture is future ground. Templates can compose genre systems above the engine
later; no genre system is built into these actions.

### Save a score and see it survive reload

1. Open Rules and create a numeric project variable named score, starting at 0.
2. Create a UI label or button whose text includes Score: {score}. Create three
   screen buttons for Add, Save and Load in the UI dock.
3. On an ordinary scene node, author a UI button clicked rule for Add. Its action
   is Change variable, score, 1. Author another clicked rule for Save with Then
   set to Save to slot, Slot name source Literal and Slot name main. The Load
   button's rule uses Load from slot with that same literal name.
4. Press Play, click Add a few times, then Save. Add more, then Load. The score
   returns to the saved number. The button inputs enter the existing fixed-step
   rules path, so writes happen in rule order, not in a separate UI simulation.
5. Stop and reload the page. Press Play, then Load. The saved score returns even
   though Play began again from authored starting values. Stop itself neither
   saves nor deletes anything. Loading does not change the authored start value.

A game only saves when its creator explicitly runs Save to slot. Autosaving the
editing workspace is a different operation. During Play, the Console explains a
missing slot, corrupt JSON, disabled storage or quota failure. A failed action
consumes that button event; it is not secretly retried later. Clear slot succeeds
even when there was nothing to delete. A project with no variables can save and
load a valid empty slot. Two writes to the same slot in one frame are last-write-wins.
There is no save-loaded trigger in this leg.

### Several files or per-player keys

Create a string variable named saveFile with starting text file-one. For Save,
Load and Clear slot, choose Slot name source String variable and select saveFile.
Change that variable to file-two before saving another file. The two slots are
independent. A creator can compose names from existing string operations, for
example a chosen player name or a file selector. There is no built-in player
account or save-file screen. The resolved text is captured at each action's
moment, not after later actions change the string. Slot names are case-sensitive;
even empty text is a valid literal name.

A slot captures all variables, including saveFile itself. Loading file-one can
therefore restore that selector variable to its saved value too. To choose a
specific file reliably, set the selector before the load or use a literal rule.
New project variables added since the save keep their current values when loaded.
Every saved runtime name is applied. A removed authored definition stays removed,
but its captured value remains readable with getVariable during that session.
A later save captures only currently declared project variables. Changing a
still-declared saved name's type makes the whole load fail without partial writes.

### Copy a place into variables, then save

A position is not automatically saved. Make two number variables, savedX and
savedY. On the chosen save event, use an ordered action sequence:

1. Copy position to variables. Choose the Position source node and the two
   distinct X destination variable and Y destination variable names.
2. Save to slot, using the desired literal or string-variable slot name.

The first action samples that node's local x and y at its firing moment. The
second saves ordinary numbers. A parent's transform is not folded into them.
Missing nodes, nonnumeric destinations or identical destinations fail without
writing either coordinate. This is a general-purpose data bridge, not a player
or checkpoint primitive. Loading the slot only restores the numbers; it does
not move or create a node. Apply those numbers explicitly in your own game logic.
For example, code can apply getVariable(world,'savedX') and getVariable(world,
'savedY') to a chosen node's local position after a successful load. Parent and
node identity must still be chosen by the creator. Whole-world restoration and
an automatic restore-position action are not promises of this leg.

### The same save doors in code

The editor uses these exact functions. A code-only project must provide a stable
world.id that it retains across launches. Do not generate a new identity every
time the player opens the game. The editor already supplies and retains one.

```js
import { preparePlayerData, saveToSlot, loadFromSlot, clearSlot,
  playerSlotCount, clearPlayerData } from './src/player-data.js';
import { getVariable, setVariable, copyPositionToVariables } from './src/variables.js';
import { createLoop } from './src/loop.js';

// world is this game's live play root with its retained project identity.
// Snapshot external storage before each simulation update, never inside rules.
const loop = createLoop({
  fixedStep: 1 / 60,
  beforeUpdate() { preparePlayerData(world, { report: message => console.error(message) }); },
  update(dt) { /* run this game's existing systems and rules in their fixed order */ },
  draw() { /* observational rendering */ },
});

// With prepared input, use these inside the appropriate deterministic action.
saveToSlot(world, 'main');
const loaded = loadFromSlot(world, 'main'); // false on missing/corrupt/incompatible input
clearSlot(world, 'main');                 // true even if already missing
saveToSlot(world, {variable:'saveFile'});  // resolves an existing string variable now

// An explicit data bridge, then the same variables-only save.
if (copyPositionToVariables(world, chosenNode.id, 'savedX', 'savedY')) {
  saveToSlot(world, 'place');
}
if (loadFromSlot(world, 'place')) {
  chosenNode.transform.position.x = getVariable(world, 'savedX');
  chosenNode.transform.position.y = getVariable(world, 'savedY');
}
```

For direct code calls outside a loop, call preparePlayerData(world) first. A load
only reads that prepared snapshot; storage is not read during its frame writes.
Successful same-frame saves and clears update the snapshot in action order.
Return values report success without throwing storage errors through the frame.
preparePlayerData accepts optional storage and report adapters for deterministic
tests and host diagnostics. The code doors copySaveAction and executeSaveAction
share rule recipe validation/dispatch. Recipes are plain data:

```js
{kind:'saveToSlot', slot:'main'}
{kind:'loadFromSlot', slotVariable:'saveFile'}
{kind:'clearSlot', slot:'main'}
{kind:'copyPositionToVariables', nodeId:'actor-id', xVariable:'savedX', yVariable:'savedY'}
```

copyPositionToVariables, like the visual rule, samples local coordinates only.
Scripts can use existing transforms for another frame of reference explicitly.
No hidden world snapshot or genre behavior is attached to any of these records.

### Where memory lives and how to clear it

Open the Play menu to see the current project's slot count. Clear player data
asks for confirmation and cannot be undone. It clears this project's player
slots only, not the editing workspace or undo history. Code can prepare input,
read playerSlotCount(world), and call clearPlayerData(world) after its own
appropriate confirmation. There is no new save browser dock.

Keys use gkiln.player. plus encodeURIComponent(world.id), a colon, then
encodeURIComponent(slotName). The existing scene root id is the project's
identity, not its display name. The editor assigns a UUID to new projects and
legacy roots lacking one, retains it through edits/export, and persists it before
Play writes slots. Renaming a project keeps its saves. File New gets a new id.
Copies with the same retained root id are the same project identity and share
that namespace on an origin; distinct identities cannot see each other's slots.

Saves are plain JSON in that browser profile, on that machine, for that origin.
There is no cloud, account, network or encrypted backup. Clearing browser data
clears saves. Exporting a .gkiln file carries no player slots, so opening it
elsewhere carries no saves. On the Pages site, Play in place, New tab and
Fullscreen share one origin and one save space. A different browser, profile,
device or origin has different memory. A second tab's storage changes become
external input at the next prepare boundary, not a new game event.

The authored project schema stays at 16. No save-data schema bump is needed:
slots are browser runtime state, never serialized into the project or export.
The existing root identity and rule recipes are authored data, not player saves.
The shell layout/theme, system pass order and zero-dependency law are unchanged.
Gamepad and touch are next in the ruled completion arc, then sharing.


## Play with a controller or a finger

December 11, 2026. gKILN now has two more input doors in the existing Rules
dock. These are building blocks, not a built-in player controller. No virtual
joystick or d-pad is placed on a phone. There is no synthesized tap gesture.

### A controller button can start a jump

Select the node your game moves. In Rules, add a rule and choose Gamepad button
under When. Choose 0 A in Gamepad button, then choose Push and set the velocity
your game needs, for example X 0 and Y -240. That recipe can be a jump in a
game with downward gravity. The engine does not know what a jump is; grounding
conditions and the meaning of that motion belong to your game. Gamepad release
is a separate trigger for a sampled down-to-up crossing. Holding the button
does not repeatedly fire the press recipe.

Connect a standard-mapping controller and interact with the page if the browser
has not exposed it yet. The lowest browser index among connected standard pads
is the one used. Buttons show friendly standard names but save their indices.
The Console dock displays the connected pad, buttons and axes during Play.
Disconnect is safe; reconnect resumes against a neutral sample. There is no
multi-pad support in this leg and browsers may reorder device indices.

### A stick threshold can start walking

Add Gamepad axis, choose 0 Left stick X, Positive and a threshold of 0.5. Choose
Push with the motion your game uses for walking right. A separate Negative
trigger on the same axis can start leftward motion. Axis events are crossings,
not held-motion updates: returning to center does not automatically stop a
previous Push. Compose stopping or continuous proportional movement in code
from raw sampled axes when that is the behavior your game needs. This keeps
the engine free of hidden walking semantics. The threshold is the dead zone.
There is no hysteresis, so a drifting stick that crosses back and forth fires
again on each outward crossing.

### Make a node touchable on a phone

Select a rectangle or circle, add Touch begin, and choose that node in Touch
target. Choose any ordinary action, such as Change color. Its hit area follows
the complete parent chain, rotation and scale. Text uses its measured editor
pick rectangle; a tilemap uses its grid rectangle. A node without geometry
has no hit area. Choose Screen instead when the whole play surface should
receive begin events. Touch end is separate. It belongs to the nodes hit at
begin even when a finger has drifted elsewhere before release. Cancel also
ends the touch. Multiple fingers have separate identities and fire separately.
There is no automatic tap or swipe interpretation.

### Copy a finger position into variables

Create two numeric variables, such as touchX and touchY. On Touch begin, choose
Copy touch position to variables. Choose World units or Canvas pixels and the
two destinations. Screen means canvas pixels after browser layout scaling,
not browser client coordinates. World means the position through the active
Play camera, not the selected node's parent-local coordinates. Both values
copy together. The simple action reads the most recent sampled touch. For
per-finger data use code. If the camera cannot produce a finite world position,
a world copy consumes that event and writes neither destination. A failed
condition or missing numeric destination likewise does not create a retry.

UI buttons already work on touch. Existing UI button clicked rules need no
changes: pointer down and up on the same visible button produce one event,
not an extra compatibility click. During Play the canvas prevents browser
scroll, zoom and selection; normal browser touch behavior stays on the editor
chrome. Stop restores authored state and the canvas's earlier styles. In-place,
New tab and Fullscreen Play share these input primitives.

### The same input doors in code

The module src/input.js contains the exact APIs used by the editor. A host
starts a disposable input session, attaches its play canvas and samples once
in the existing loop's beforeUpdate hook. Do not poll again inside individual
rules. All siblings should see the same input snapshot.

```js
import { startInput, bindTouchInput, sampleInput, readInput,
  inputTriggerEvents, copyTouchToVariables } from './src/input.js';

const stopInput = startInput(world);
const disarmTouch = bindTouchInput(canvas, world, () => playing);
// In the existing fixed-step loop: beforeUpdate() { sampleInput(world); }
// Then run the usual movement, collision and rules passes in their order.
const state = readInput(world);
const connected = state.gamepad.connected;
const leftX = state.gamepad.axes[0];
const buttonA = state.gamepad.buttons[0]; // pressed, touched, value when connected
const fingers = state.activeCount;
const perFinger = state.touches; // pointerId, screen, world, begin targets
const pressed = inputTriggerEvents(world, {kind:'gamepadButton', button:0});
const released = inputTriggerEvents(world, {kind:'gamepadRelease', button:0});
const axis = inputTriggerEvents(world,
  {kind:'gamepadAxis', axis:0, threshold:0.5, direction:1});
const began = inputTriggerEvents(world, {kind:'touchBegin', target:'screen'});
const ended = inputTriggerEvents(world, {kind:'touchEnd', target:'screen'});
copyTouchToVariables(world, 'world', 'touchX', 'touchY');
// On Stop: disarmTouch(); stopInput();
```

readInput returns detached sampled data, including recent touch and per-step
events. queueTouch, touchWorldPosition and hitTouchNodes expose the same
coordinate and hit-testing primitives to code hosts. Headless text hit tests
can inject textBounds metrics in startInput; browser binding uses Canvas font
metrics. copyInputTrigger and copyTouchAction validate the same authored data
as Rules. A recipe can use gamepadButton, gamepadRelease, gamepadAxis,
touchBegin or touchEnd and copyTouchToVariables without a visual-only feature.

Sampling is deterministic for identical snapshots and schedules. Keyboard taps
and pointer begin/end edges are buffered between updates. A Gamepad API poll
is only a snapshot: a physical press and release entirely between polls cannot
be recovered. Physical controller hardware and real touchscreen/browser gesture
behavior still deserve testing on the devices a creator intends to support.


## Send a finished game to a friend

December 11, 2026. Games can now leave the editor without sending a friend into
the authoring workspace. Choose **File > Share** for two simple doors.

### Send the file

Choose **Download game file**. This is the existing complete .gkiln export,
including the world's rules and embedded assets, not a reduced player copy.
Send that file and the [gKILN player](https://thefoundationsofgaming.github.io/gkiln/player/)
address. Your friend opens the player, chooses the file or drops it onto the
page, sees the game's name, and chooses **Start game**. The file needs the
player page; it is not a self-contained HTML download.

### Send the link

Choose **Copy play link**, then paste it into a message yourself. Nothing is
uploaded by gKILN. The link carries the whole exported project in its hash.
Your friend opens it, sees the same named start prompt and chooses **Start
game**. A start interaction is necessary for honest browser audio and input
access. The play surface has **Fullscreen** and **Return to start**, with no
editor chrome. Return discards the play copy and starts fresh next time.
Game menus, settings and credits remain yours to compose.

### When a game is too large for a link

Links accept up to 16384 bytes of complete exported JSON before compression.
At the next byte the dialog plainly offers the game file instead. No partial
or silently shortened link is produced. Unicode can use more than one byte
per character. Image and sound assets can make the file route the better fit.
Gzip uses the browser's native compression API; browsers without it create an
explicitly marked uncompressed link. A browser unable to unpack gzip explains
that a file or a current browser is needed. Long-link limits vary between
browsers and messaging tools even inside the supported project-size boundary.
If a pasted link fails, send the complete file rather than editing its hash.

The tested boundary export produced a gzip hash of 11484 characters including
# and an uncompressed hash of 21860 including #. Compressed size depends on the
project. These are real task-browser measurements, not a promise that every
messaging service will accept that length. A broken or incomplete link gives
a plain load message and never starts a half-loaded game.

### A shared game is an open book

A .gkiln file is readable project JSON. Anyone with the file can open it in the
editor and see and change everything. Anyone with a play link can extract that
same project. This is a feature of the format, not a leak. There is no
obfuscation, lock or DRM in this sharing door, and none is promised without a
new ruling. Never include private keys or other secrets in a shared game.
Player save slots are separate browser memory, not part of the file or link.
On the same Pages origin and browser profile, the same project root identity
shares saves between player and editor. **Clear player data** in the editor
clears those same slots; other devices and origins have their own saves.

The player is phone-usable in principle through the existing touch and UI
input. This build did not test a physical phone. State, rules, DOM, storage and
synthetic events were checked; canvas pixels appear black in the task browser
and were not visually verified. A real browser File containing the exact
export bytes exercised the actual player file input, but task tooling could
not retain the .gkiln download for an OS file-picker round trip. Fresh player
documents were tested without an opener, not in a separately isolated profile.

Sharing remains entirely static and serverless. No storefront, hosted gallery,
account, comments, analytics or hosting service is part of this leg. The
creator sends a file or a link; gKILN does not send a message on your behalf.

For code, editor/js/sharing.js exports readSharedProject, packProject,
unpackProject and makePlayLink. Those are the same primitives used by Share
and the player. The technical transport and runtime contracts are appended in
DESIGN.md; all three play surfaces call src/play-step.js.
