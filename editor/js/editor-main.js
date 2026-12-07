/**
 * Start the editor with the same renderer and clock as the walking skeleton.
 * Editing happens through the state API, not through gameplay updates.
 */
import { createRenderer2D } from '../../src/renderer2d.js';
import { createLoop } from '../../src/loop.js';
import { createEditorState } from './editor-state.js';
import { createEditorUI } from './editor-ui.js';

const state = createEditorState();
const canvas = document.querySelector('#viewport');
const renderer = createRenderer2D(canvas);
const ctx = canvas.getContext('2d');
const ui = createEditorUI(document, state);

createLoop({
  update() {},
  draw() {
    // Draw the overlay last so selection is legible above every shape.
    renderer.draw(state.root);
    ui.drawSelection(ctx);
  },
}).start();
