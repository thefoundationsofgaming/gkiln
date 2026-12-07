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
