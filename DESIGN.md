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
