import { stringifyProjectData } from '../../src/project-json.js';
import { Z_ACTIONS } from '../../src/z-state-actions.js';
import { SAVE_ACTIONS } from '../../src/player-data.js';
import { createTilemap, copyTilemap, setTilemap, getTile, paintTiles, TILE_ACTIONS } from '../../src/tilemap.js';
import { setClips, listClips, setSprite, ANIMATION_ACTIONS } from '../../src/animation.js';
import { setWorldText, putUI, removeUI, TEXT_ACTIONS } from '../../src/text-ui.js';
import { copyServoTargetAction, copyServoTuningAction } from '../../src/servo-actions.js';
import { addJoint, setJoints, copyJointMotorAction, captureJointRecipes } from '../../src/joints.js';
import { addCollisionLayer, renameCollisionLayer, removeCollisionLayer, setCollisionFilter, copyCollisionFilter } from '../../src/collision-layers.js';
import { setGravity } from '../../src/systems/movement.js';
import { copyCollisionParts, setCollisionParts } from '../../src/collision-parts.js';
import { moveRule, moveCondition, moveAction, actionEntries, listSequencePresets, putSequencePreset, deleteSequencePreset } from '../../src/rule-authoring.js';
import { readEditorSettings, setEditorSettings, snapPosition, snapRotation, nodeBounds, snapNodePlacement } from './workspace-tools.js';
import { copyActionTarget, TARGETED_ACTIONS } from '../../src/systems/action-targets.js';
import { listVariables, createVariable, renameVariable, removeVariable, setVariableStart, getVariable, setVariable, changeVariable, appendVariable, copyConditions, variableAction, conditionMode, copyOverlapFilter, variableType, validateVariableRule } from '../../src/variables.js';
import { CAMERA_ACTIONS, setCameraConfig, readCameraConfig, setCameraSmoothing, setDefaultPlayZoom } from '../../src/play-camera.js';
import { composeWorldTransform, setCameraTarget, clearCameraTarget } from '../../src/transform.js';
import { copyRule, snapshotNode, serializeScene, validateProject } from './project.js';
import { playSoundAction, spawnAction } from '../../src/systems/rules.js';
import { copyMoveAction, setQueueDepthLimit } from '../../src/systems/movement.js';
import { copyBehavior } from '../../src/systems/movement.js';
import { Node, reparentNode, copyTags, addTag, removeTag, validTag } from '../../src/node.js';

/**
 * Create a document and its selection without depending on a browser.
 * Positions are local to the parent, just as in the renderer. The scene
 * root is a container rather than an editable object.
 */
export function createEditorState() {
  const root = new Node('Scene');
  const selected = new Set();
  let snapGuides = [];
  let clipboard = [];
  let ruleClipboard = null;
  // Keep only the outermost selected nodes so descendants are not edited twice.
  function selectedRoots() {
    const rows = listNodes();
    const parents = new Map(rows.map(row => [row.node, row.parent]));
    return rows.filter(({ node, parent }) => {
      if (!selected.has(node)) return false;
      for (let ancestor = parent; ancestor; ancestor = parents.get(ancestor)) {
        if (selected.has(ancestor)) return false;
      }
      return true;
    });
  }
  /** Rebuild a detached tree without rewriting references to existing data. */
  function cloneNode(data) {
    const node = new Node(data.name);
    Object.assign(node,copyCollisionFilter(data));
    node.tags = copyTags(data.tags);
    if (data.queueDepthLimit !== undefined) node.queueDepthLimit = data.queueDepthLimit;
    node.id = crypto.randomUUID();
    for (const key of ['position', 'rotation', 'scale']) Object.assign(node.transform[key], data[key]);
    if (data.shape) node.shape = { ...data.shape };
    if (data.kind === 'text') node.kind = 'text';
    if (data.kind === 'tilemap') {node.kind='tilemap';node.tilemap=copyTilemap(data.tilemap);}
    if (data.collisionParts !== undefined) node.collisionParts = copyCollisionParts(data.collisionParts);
    if (data.assetId !== undefined) node.assetId = data.assetId;
    if (data.behaviors.length) node.behaviors = Object.fromEntries(data.behaviors.map(b => [b.kind, { ...b }]));
    if (data.rules.length) node.rules = data.rules.map(rule => ({ ...copyRule(rule), id: crypto.randomUUID() }));
    for (const child of data.children) node.addChild(cloneNode(child));
    return node;
  }
  const defaults = {
    tilemap: {},
    rect: { w: 100, h: 64, color: '#ca8766' },
    circle: { r: 36, color: '#7fae9b' },
    text: { template: 'Score: {score}', fontSize: 32, color: '#fff4e4' },
  };
  /** Return editable nodes in draw order, with parent and depth for the tree. */
  function listNodes() {
    const rows = [];
    function visit(parent, depth) {
      for (const node of parent.children) {
        rows.push({ node, parent, depth });
        visit(node, depth + 1);
      }
    }
    visit(root, 0);
    return rows;
  }
  const contains = node => listNodes().some(row => row.node === node);
  // Resolve all targets before any write, including explicitly selected descendants.
  function inspectorTargets(ids) {
    const byId = new Map(listNodes().map(({ node }) => [node.id, node]));
    if (!Array.isArray(ids) || ids.some(id => typeof id !== 'string' || !id)) return [];
    const nodes = [...new Set(ids)].map(id => byId.get(id));
    return nodes.length && nodes.every(Boolean) ? nodes : [];
  }
  function inspectorProperty(node, key) {
    if (key === 'rotation') return node.transform.rotation.y * 180 / Math.PI;
    if (key === 'scaleX' || key === 'scaleY') return node.transform.scale[key === 'scaleX' ? 'x' : 'z'];
    if (['w', 'h', 'r', 'color'].includes(key)) return node.shape?.[key];
  }
  return {
    root,
    /** UI authoring and world text share the same validated code operations. */
    /** Animation authoring uses the exact same validators as scripts. */
    /** Replace every authorable tilemap field through the validated engine API. */
    setTilemap(node,data) { return contains(node) && setTilemap(node,data); },
    /** Shared effects include brush, erase, rectangle, flood and read-only picker.
     * Drag transaction grouping belongs to the existing workspace history layer.
     */
    paintTiles(node,layer,tool,x,y,index,x2=x,y2=y) {
      return contains(node) && paintTiles(node,layer,tool,x,y,index,x2,y2);
    },
    /** Observational cell read never records an undo transaction. */
    getTile(node,layer,x,y) { return contains(node) ? getTile(node,layer,x,y) : undefined; },
    setClips(data) { return setClips(root,data); },
    listClips() { return listClips(root); },
    setSprite(node,data) { return contains(node) && setSprite(node,data); },
    putUI(data) { return putUI(root,data); },
    removeUI(id) { return removeUI(root,id); },
    setWorldText(node,fields) { return contains(node) && setWorldText(node,fields); },
    /** Shared distance joint authoring API, also used by the visual panel. */
    addJoint(definition) { return addJoint(root,definition); },
    setJoints(definitions) { return setJoints(root,definitions); },
    /** Project layers and body filters use the same atomic API as scripts. */
    addCollisionLayer(name) { return addCollisionLayer(root,name); },
    renameCollisionLayer(from,to) { return renameCollisionLayer(root,from,to); },
    removeCollisionLayer(name) { return removeCollisionLayer(root,name); },
    setCollisionFilter(node,filter) { return contains(node) && setCollisionFilter(node,filter); },
    /** Set scene-wide world acceleration through the shared validated code API. */
    setGravity(vector) { return setGravity(root,vector); },
    /**
     * Replace the focused attached node's local collision rectangles atomically.
     * The inspector and scripts call this same validated core. Empty means the
     * visible legacy primitive. Clipboard copies detach every part record.
     * @param {Node} node Attached recipient. @param {Array|undefined} parts Boxes.
     * @returns {boolean} Whether the edit was accepted.
     */
    setCollisionParts(node, parts) { return contains(node) && node.kind !== 'text' && setCollisionParts(node, parts); },
    /** Detached active world guides; never serialized or put in workspace history. */
    get snapGuides() { return structuredClone(snapGuides); },
    /**
     * Snapshot all focused rules into a detached editor-session clipboard.
     * Copy is not a document edit. Names and tags remain literal references.
     * @param {Node} [node] Attached source, defaulting to inspector focus.
     * @returns {boolean} Whether a source was captured, including an empty list.
     */
    copyRules(node = this.selection) {
      if (!contains(node)) return false;
      ruleClipboard = structuredClone(node.rules ?? []);
      return true;
    },
    /** Read a detached clipboard for history remounts without exposing its storage. */
    readRulesClipboard() { return ruleClipboard === null ? null : structuredClone(ruleClipboard); },
    /** Whether Paste rules has a nonempty list to append. */
    get canPasteRules() { return !!ruleClipboard?.length; },
    /**
     * Append independent rules to every explicit selection target, never replace.
     * Allocate all identities before rewriting internal identity references. Plain
     * name and tag selectors are deliberately not rewritten. No codec fields grow.
     * @param {string[]} [ids] Attached target IDs, defaulting to current selection.
     * @returns {boolean} Whether rules were appended.
     */
    pasteRules(ids = this.selectionNodes.map(node => node.id)) {
      const nodes = inspectorTargets(ids);
      if (!nodes.length || !ruleClipboard?.length) return false;
      for (const node of nodes) {
        const rules = structuredClone(ruleClipboard), remap = new Map();
        function visit(value, action) {
          if (!value || typeof value !== 'object') return;
          action(value);
          for (const child of Object.values(value)) visit(child, action);
        }
        visit(rules, value => {
          if (typeof value.id === 'string') remap.set(value.id, crypto.randomUUID());
        });
        visit(rules, value => {
          if (remap.has(value.id)) value.id = remap.get(value.id);
          // Internal identity selectors follow cloned records, never human text.
          if (typeof value.target === 'string' && remap.has(value.target)) value.target = remap.get(value.target);
        });
        for (const rule of rules) rule.id ??= crypto.randomUUID();
        node.rules = [...(node.rules ?? []), ...rules];
      }
      return true;
    },
    /**
     * Rename a crowd in parent-before-child tree order, independent of click order.
     * Existing names are not unique in this engine. One target keeps exact naming.
     * @param {string} base Literal base name. @param {string[]} [ids] Target IDs.
     * @returns {boolean} Whether at least one name changed.
     */
    renameSelection(base, ids = this.selectionNodes.map(node => node.id)) {
      if (typeof base !== 'string') return false;
      const wanted = new Set(inspectorTargets(ids));
      let index = 0, changed = false;
      for (const { node } of listNodes()) if (wanted.has(node)) {
        const name = base + (index++ ? ' ' + index : '');
        if (node.name !== name) { node.name = name; changed = true; }
      }
      return changed;
    },
    /**
     * Paint one validated tag across explicit targets. Existing adds and absent
     * removals are silent no-ops, and other tags retain their stored order.
     * @param {string} tag Case-sensitive label. @param {boolean} [remove] Remove mode.
     * @param {string[]} [ids] Attached target IDs. @returns {boolean} Data changed.
     */
    paintTag(tag, remove = false, ids = this.selectionNodes.map(node => node.id)) {
      if (!validTag(tag)) return false;
      let changed = false;
      for (const node of inspectorTargets(ids)) if ((remove ? removeTag : addTag)(node, tag)) changed = true;
      return changed;
    },
    /**
     * Align world AABBs or distribute their centers without snapping or runtime work.
     * Snapshot every world matrix first, then write parent-before-child through
     * updated inverse parent matrices. Selected ancestors therefore move a child
     * once, not twice. Singular parents reject the entire transaction before writes.
     * @param {string} mode left, centerX, right, top, middleY, bottom, horizontal, vertical.
     * @param {string[]} [ids] Explicit targets, independent of focus order.
     * @param {Map<Node,{w:number,h:number}>} [textBounds] Measured text boxes, as in hit testing.
     * @returns {boolean} Whether positions changed. Missing text metrics reject safely.
     */
    alignSelection(mode, ids = this.selectionNodes.map(node => node.id), textBounds = new Map()) {
      const modes = ['left', 'centerX', 'right', 'top', 'middleY', 'bottom', 'horizontal', 'vertical'];
      const nodes = inspectorTargets(ids), distribute = ['horizontal', 'vertical'].includes(mode);
      if (!modes.includes(mode) || nodes.length < (distribute ? 3 : 2)) return false;
      const matrices = new Map(), rows = listNodes();
      matrices.set(root, composeWorldTransform([1,0,0,1,0,0], root.transform));
      for (const { node, parent } of rows) matrices.set(node, composeWorldTransform(matrices.get(parent), node.transform));
      const wanted = new Set(nodes), goals = new Map();
      const boxes = rows.filter(row => wanted.has(row.node)).map(({ node, parent }) => {
        const m = matrices.get(node), [a,b,c,d,e,f] = m;
        const bounds = textBounds.get(node);
        return { node, parent, m, ...nodeBounds({ node, bounds, matrix: { a,b,c,d,e,f } }), x: e, y: f };
      });
      if (boxes.some(({ node, parent }) => {
        const [a,b,c,d] = matrices.get(parent);
        return !Number.isFinite(a*d-b*c) || Math.abs(a*d-b*c) < 1e-12
          || (node.shape?.kind === 'text' && !textBounds.has(node));
      })) return false;
      const axis = ['left','centerX','right','horizontal'].includes(mode) ? 'x' : 'y';
      const low = axis === 'x' ? 'left' : 'top', high = axis === 'x' ? 'right' : 'bottom';
      const start = Math.min(...boxes.map(box => box[low])), end = Math.max(...boxes.map(box => box[high]));
      if (distribute) {
        // Stable tree-order tie breaking makes equal centers deterministic.
        boxes.sort((a,b) => a[axis]-b[axis]);
        const first = boxes[0][axis], last = boxes.at(-1)[axis];
        boxes.forEach((box,i) => goals.set(box.node, { x: box.x, y: box.y,
          [axis]: i === 0 || i === boxes.length-1 ? box[axis] : first+(last-first)*i/(boxes.length-1) }));
      } else {
        const target = mode === low ? start : mode === high ? end : (start+end)/2;
        for (const box of boxes) goals.set(box.node, { x: box.x, y: box.y,
          [axis]: box[axis]+target-(mode === low ? box[low] : mode === high ? box[high] : box[axis]) });
      }
      let changed = false;
      const updated = new Map([[root, matrices.get(root)]]);
      for (const { node, parent } of rows) {
        const p = updated.get(parent), goal = goals.get(node);
        if (goal) {
          const [a,b,c,d,e,f] = p, det = a*d-b*c, dx = goal.x-e, dy = goal.y-f;
          const x = (d*dx-c*dy)/det, y = (a*dy-b*dx)/det;
          if (Math.abs(node.transform.position.x-x) > 1e-10 || Math.abs(-node.transform.position.z-y) > 1e-10) {
            // Inverse height is a sign operation, including a signed zero.
            Object.assign(node.transform.position, { x, z: -y }); changed = true;
          }
        }
        updated.set(node, composeWorldTransform(p, node.transform));
      }
      return changed;
    },

    /** Read a detached copy of project-owned workspace snap choices. */
    readEditorSettings() { return readEditorSettings(root); },
    /** Validate a settings patch without moving existing nodes. */
    setEditorSettings(patch) { return setEditorSettings(root, patch); },
    /** Detached project definitions, shared with the variable panel. */
    listVariables() { return listVariables(root); },
    /** Create a fixed-type variable; omitted starts are zero or empty text. */
    createVariable(name, start, type = 'number') { return createVariable(root, name, start, type); },
    /** Rename updates rule references and text tokens throughout the tree. */
    renameVariable(name, replacement) { return renameVariable(root, name, replacement); },
    /** Remove a definition; dangling references remain visible to the creator. */
    removeVariable(name) { return removeVariable(root, name); },
    /** Edit the project start, never a running score. */
    setVariableStart(name, value) { return setVariableStart(root, name, value); },
    /** Read and write typed session literals through the same API as rule dispatch. */
    getVariable(name) { return getVariable(root, name); },
    setVariable(name, value) { return setVariable(root, name, value); },
    changeVariable(name, amount) { return changeVariable(root, name, amount); },
    /** Append a template through the same typed core used by rule dispatch. */
    appendVariable(name, text) { return appendVariable(root, name, text); },
    /** Edit a text template through the same appearance operation as the inspector. */
    setTextTemplate(node, template) { return this.setShapeProperty(node, 'template', template); },
    /** Assign stable IDs to legacy document nodes before inspector binding. */
    ensureInspectorIds() {
      for (const { node } of listNodes()) node.id ??= crypto.randomUUID();
    },
    /**
     * Read a shared inspector property without changing the scene.
     * @param {string[]} ids Attached scene node IDs.
     * @param {string} key Rotation, scale axis, or supported shape field.
     * @returns {{supported:boolean, mixed:boolean, value:*}} Mixed values have no shared value.
     */
    readInspectorProperty(ids, key) {
      const values = inspectorTargets(ids).map(node => inspectorProperty(node, key));
      const supported = values.length > 0 && values.every(value => value !== undefined);
      const mixed = supported && values.some(value => !Object.is(value, values[0]));
      return { supported, mixed, value: supported && !mixed ? values[0] : undefined };
    },
    /**
     * Apply one absolute inspector value to every listed node, or none on rejection.
     * @param {string[]} ids Attached scene node IDs, independent of selection.
     * @param {string} key rotation, scaleX, scaleY, w, h, r, or color.
     * @param {number|string} value Local degrees, signed scale, positive size, or hex color.
     * @returns {boolean} Whether scene data changed.
     */
    applyInspectorProperty(ids, key, value) {
      const nodes = inspectorTargets(ids);
      if (!nodes.length || nodes.some(node => inspectorProperty(node, key) === undefined)) return false;
      if (key === 'color' ? typeof value !== 'string' || !/^#[0-9a-f]{6}$/i.test(value)
        : !Number.isFinite(value) || (['w', 'h', 'r'].includes(key) && value <= 0)) return false;
      let changed = false;
      for (const node of nodes) {
        // Inspect the stored angle to avoid a false history step from degree rounding.
        if (key === 'rotation') {
          const radians = value * (Math.PI / 180);
          if (Object.is(node.transform.rotation.y, radians)) continue;
          node.transform.rotation.y = radians;
        } else if (Object.is(inspectorProperty(node, key), value)) continue;
        else if (key === 'scaleX' || key === 'scaleY') node.transform.scale[key === 'scaleX' ? 'x' : 'z'] = value;
        else node.shape[key] = value;
        changed = true;
      }
      return changed;
    },
    /**
     * Read a detached union for group logic editing, without allocating scene data.
     * Behaviors match by kind. Rules match by array slot, not by per-node IDs.
     * Fields show the first available copy; a group patch changes only edited leaves.
     * @param {string[]} ids Explicit selected nodes, including selected descendants.
     * @returns {object} Plain representative data for the inspector.
     */
    readInspectorGroup(ids) {
      const nodes = inspectorTargets(ids);
      const behaviors = {}, rules = [];
      for (const node of nodes) {
        for (const [kind, value] of Object.entries(node.behaviors ?? {})) {
          behaviors[kind] ??= structuredClone(value);
        }
        for (const [index, rule] of (node.rules ?? []).entries()) {
          rules[index] ??= { ...structuredClone(rule), id: 'slot:' + index };
        }
      }
      return { behaviors, rules };
    },
    /**
     * Shift outer selected roots in parent-local coordinates without collapsing them.
     * Typed deltas are exact. Move gesture samples retain project grid snapping.
     * @param {{x:number,y:number}} delta Finite relative movement.
     * @param {boolean} gesture Whether this is a snapped Move sample.
     * @returns {boolean} True only if at least one position changed.
     */
    shiftSelection({ x, y }, gesture = false) {
      if (![x, y].every(Number.isFinite)) return false;
      const moves = selectedRoots().map(({ node }) => {
        const point = { x: node.transform.position.x + x, y: -node.transform.position.z + y };
        return { node, point: gesture ? snapPosition(root, point) : point };
      });
      if (moves.some(({ point }) => ![point.x, point.y].every(Number.isFinite))) return false;
      let changed = false;
      for (const { node, point } of moves) {
        changed ||= node.transform.position.x !== point.x || -node.transform.position.z !== point.y;
        Object.assign(node.transform.position, { x: point.x, z: -point.y });
      }
      return changed;
    },
    /**
     * Atomically multi-edit plain logic records through the single-node validators.
     * Missing records are skipped on edit/remove; add writes to every listed node.
     * Rule identity is a captured array slot; each node retains its own rule ID.
     * @param {string[]} ids Attached node IDs, independent of current selection.
     * @param {'addBehavior'|'editBehavior'|'removeBehavior'|'addRule'|'editRule'|'removeRule'} operation Operation.
     * @param {string|number|null} key Behavior kind or zero-based rule slot.
     * @param {object} [value] Complete representative settings from the editor.
     * @param {object} [before] Representative before editing, for leaf-wise patches.
     * @returns {boolean} Whether the whole valid edit changed data.
     */
    editInspectorGroup(ids, operation, key, value, before) {
      const nodes = inspectorTargets(ids);
      const allowed = ['addBehavior', 'editBehavior', 'removeBehavior', 'addRule', 'editRule', 'removeRule'];
      if (!nodes.length || !allowed.includes(operation)) return false;
      if (operation.endsWith('Rule') && operation !== 'addRule' && (!Number.isInteger(key) || key < 0)) return false;
      // Replace a changed discriminator as a unit. Otherwise retain each node's
      // untouched sibling settings, including its own selectors and conditions.
      // Signed zero is a native authored edit, including inside inherited trees.
      // Compare exact JSON tokens before deciding whether a batch is unchanged.
      function patch(current, old, next) {
        if (stringifyProjectData(old) === stringifyProjectData(next)) return structuredClone(current);
        if (!old || !next || typeof old !== 'object' || typeof next !== 'object'
          || Array.isArray(old) || Array.isArray(next) || old.kind !== next.kind) return structuredClone(next);
        const result = structuredClone(current ?? {});
        for (const name of new Set([...Object.keys(old), ...Object.keys(next)])) {
          if (name === 'id') continue;
          if (!Object.hasOwn(next, name)) delete result[name];
          else if (stringifyProjectData(old[name]) !== stringifyProjectData(next[name])) result[name] = patch(result[name], old[name], next[name]);
        }
        return result;
      }
      const saved = nodes.map(node => ({ node, behaviors: node.behaviors, rules: node.rules }));
      // Work on fresh copies so even a rejected batch preserves original references.
      for (const { node } of saved) {
        if (node.behaviors) node.behaviors = structuredClone(node.behaviors);
        if (node.rules) node.rules = structuredClone(node.rules);
      }
      let accepted = true;
      for (const node of nodes) {
        if (operation === 'addBehavior') accepted = this.attachBehavior(node, value);
        if (operation === 'editBehavior' && node.behaviors?.[key]) accepted = this.attachBehavior(node, patch(node.behaviors[key], before, value));
        if (operation === 'removeBehavior') this.detachBehavior(node, key);
        if (operation === 'addRule') accepted = this.addRule(node, { ...structuredClone(value), id: crypto.randomUUID() });
        if (operation === 'editRule' && node.rules?.[key]) {
          const rule = node.rules[key];
          accepted = this.addRule(node, { ...patch(rule, before, value), id: rule.id });
        }
        if (operation === 'removeRule' && node.rules?.[key]) this.removeRule(node, node.rules[key].id);
        if (!accepted) break;
      }
      const changed = accepted && saved.some(({ node, behaviors, rules }) =>
        stringifyProjectData(behaviors) !== stringifyProjectData(node.behaviors) || stringifyProjectData(rules) !== stringifyProjectData(node.rules));
      if (!changed) for (const { node, behaviors, rules } of saved) {
        if (behaviors === undefined) delete node.behaviors; else node.behaviors = behaviors;
        if (rules === undefined) delete node.rules; else node.rules = rules;
      }
      return changed;
    },
    get selection() { return [...selected].at(-1) ?? null; },
    get selectionNodes() { return [...selected]; },
    selectedRoots,
    /** Replace the selection with attached nodes in inspector focus order. */
    selectNodes(nodes) {
      selected.clear();
      for (const node of nodes) if (contains(node)) selected.add(node);
    },
    /** Toggle one attached node without dropping existing selections. */
    toggleNode(node) {
      if (!contains(node)) return false;
      if (!selected.delete(node)) selected.add(node);
      return true;
    },
    /** Select all editable objects, excluding the scene container. */
    selectAll() { this.selectNodes(listNodes().map(row => row.node)); },
    /** Remove the selected forest, including unselected descendants. */
    deleteSelection() {
      for (const { node } of selectedRoots()) this.deleteNode(node);
    },
    /** Capture detached JSON-ready records without sharing mutable data. */
    copySelection() {
      const rows = selectedRoots();
      if (!rows.length) return false;
      clipboard = rows.map(({ node, parent }) => ({ data: snapshotNode(node), parent }));
      return true;
    },
    /** Cut only after a snapshot has been captured. */
    cutSelection() {
      if (this.copySelection()) this.deleteSelection();
    },
    /** Paste into the source parent if available, otherwise into the scene.
     * The offset is expressed in parent coordinates by the supplied adapter.
     * @param {Function} [offset] Convert a world delta to parent coordinates.
     * @returns {Node[]} New roots in tree order.
     */
    pasteSelection(offset = () => ({ x: 20, y: 20 })) {
      const nodes = clipboard.map(({ data, parent: source }) => {
        const parent = source === root || contains(source) ? source : root;
        const node = cloneNode(data);
        const delta = offset(parent);
        const point = { x: node.transform.position.x + delta.x,
          y: -node.transform.position.z + delta.y };
        // Quantize projected placement only. Captured native depth and the
        // complete subtree stay unchanged by this root-only screen offset.
        const snapped = snapPosition(root, point);
        Object.assign(node.transform.position, { x: snapped.x, z: -snapped.y });
        parent.addChild(node);
        return node;
      });
      if (nodes.length) this.selectNodes(nodes);
      return nodes;
    },
    /** Duplicate through the same serialized path as copy and paste. */
    duplicateSelection(offset) {
      return this.copySelection() ? this.pasteSelection(offset) : [];
    },
    /** Preserve the transient clipboard across history restores and imports. */
    shareClipboardFrom(previous) { clipboard = previous.readClipboard(); ruleClipboard = previous.readRulesClipboard(); },
    /** Return a reader for the session clipboard rather than project data. */
    readClipboard() { return clipboard; },
    listNodes,
    /**
     * Reparent by stable scene IDs using the headless engine operation.
     * @param {string} nodeId ID of the attached child.
     * @param {string|null} parentId ID of the destination, or null for root.
     * @returns {{changed:boolean,reason:string}} The engine result.
     */
    reparent(nodeId, parentId) { return reparentNode(root, nodeId, parentId); },
    /**
     * Adapt viewport references to IDs, including imported nodes without IDs.
     * @param {Node} node Dragged node.
     * @param {Node|null} target Drop target, or null for root.
     * @returns {{changed:boolean,reason:string}} The same result as reparent.
     */
    reparentSelection(node, target) {
      if (!contains(node) || (target !== null && !contains(target))) {
        return { changed: false, reason: 'Node or parent not found.' };
      }
      const assigned = [];
      for (const item of [node, target]) {
        if (item && item.id === undefined) {
          item.id = crypto.randomUUID();
          assigned.push(item);
        }
      }
      const result = this.reparent(node.id, target === null ? null : target.id);
      // A rejected drop must not even persist newly allocated IDs.
      if (!result.changed) for (const item of assigned) delete item.id;
      return result;
    },
    /**
     * Add at a parent-local proposed origin, resolving the same grid and world
     * anchor targets as Move. Options accept suppressed, entries and excludedRoots.
     * @param {string} kind Shape kind. @param {object} point Proposed projected local XY.
     * @param {Node} parent Existing parent. @param {object} options Snap resolver options.
     * @returns {Node|null} Attached stable node, or null for invalid input.
     */
    addNode(kind, { x = 0, y = 0 } = {}, parent = root, options = {}) {
      if (!Object.hasOwn(defaults, kind) || ![x, y].every(Number.isFinite)
          || (parent !== root && !contains(parent))) return null;
      const node = kind === 'tilemap' ? createTilemap() : new Node(kind === 'rect' ? 'Rectangle' : kind === 'text' ? 'Text' : 'Circle');
      node.id = crypto.randomUUID();
      // Copy defaults so inspector edits cannot change future shapes.
      if (kind !== 'tilemap') node.shape = { kind, ...defaults[kind] };
      if (kind === 'text') setWorldText(node,{template:defaults.text.template});
      // Viewport XY is projected local placement, never native depth.
      Object.assign(node.transform.position, { x, z: -y });
      parent.addChild(node);
      const placement = snapNodePlacement(root, node, { x, y }, options);
      // Preserve independent native Y while writing inverse projected height.
      Object.assign(node.transform.position, { x: placement.position.x, z: -placement.position.y });
      snapGuides = placement.guides;
      return node;
    },
    /** Set independent native depth without moving the projected origin.
     * @param {Node} node Attached node. @param {number} y Native depth.
     * @returns {boolean} Whether the finite edit was accepted.
     */
    setNodeDepth(node, y) {
      if (!contains(node) || !Number.isFinite(y)) return false;
      node.transform.position.y = y;
      return true;
    },
    /** Select an attached node by reference, or clear selection with null. */
    selectNode(node) {
      if (node !== null && !contains(node)) return false;
      this.selectNodes(node === null ? [] : [node]);
      return true;
    },
    /**
     * Set projected parent-local XY, preserving native Y depth. Typed values stay exact.
     * @param {Node} node Attached node.
     * @param {{x:number,y:number}} point Local position in pixels.
     * @param {boolean|object} gesture True or resolver options for a snapped Move sample.
     * @returns {boolean} Whether the edit was accepted.
     */
    moveNode(node, { x, y }, gesture = false) {
      if (!contains(node) || ![x, y].every(Number.isFinite)) return false;
      const placement = gesture ? snapNodePlacement(root, node, { x, y }, typeof gesture === 'object' ? gesture : {})
        : { position: { x, y }, guides: [] };
      // Preserve independent native Y while writing inverse projected height.
      Object.assign(node.transform.position, { x: placement.position.x, z: -placement.position.y });
      snapGuides = placement.guides;
      return true;
    },
    /** Change the human-readable label without changing identity. */
    /** Add a validated filter label to an attached node. */
    addTag(node, label) { return contains(node) && addTag(node, label); },
    /** Remove a label, leaving all behaviors and rules untouched. */
    removeTag(node, label) { return contains(node) && removeTag(node, label); },
    renameNode(node, name) {
      if (!contains(node) || typeof name !== 'string') return false;
      node.name = name;
      return true;
    },
    /**
     * Set the local 2D angle without modifying the other rotation axes.
     * @param {Node} node Attached scene node.
     * @param {number} degrees Clockwise canvas angle in degrees.
     * @param {boolean} gesture True for Rotate samples; exact numeric calls default false.
     * @returns {boolean} Whether the edit was accepted.
     */
    rotateNode(node, degrees, gesture = false) {
      if (!contains(node) || !Number.isFinite(degrees)) return false;
      // The inspector uses degrees, but the engine and project use radians.
      node.transform.rotation.y = (gesture ? snapRotation(root, degrees) : degrees) * (Math.PI / 180);
      return true;
    },
    /**
     * Set projected XZ size multipliers without changing native depth scale.
     * @param {Node} node Attached scene node.
     * @param {number} sx Signed horizontal multiplier.
     * @param {number} sy Signed vertical multiplier.
     * @returns {boolean} Whether the edit was accepted.
     */
    scaleNode(node, sx, sy) {
      if (!contains(node) || ![sx, sy].every(Number.isFinite)) return false;
      Object.assign(node.transform.scale, { x: sx, z: sy });
      return true;
    },
    /** Update a size or color field that belongs to this shape. */
    setShapeProperty(node, key, value) {
      if (!contains(node) || !node.shape || key === 'kind' || !Object.hasOwn(node.shape, key)) return false;
      if (key === 'template' ? typeof value !== 'string'
        : key === 'color' ? !/^#[0-9a-f]{6}$/i.test(value) : !Number.isFinite(value) || value <= 0) return false;
      node.shape[key] = value;
      return true;
    },
    /**
     * Attach or replace a behavior using the same API as the inspector.
     * @param {Node} node Editable node in this scene.
     * @param {object} behaviorData Plain library settings, copied on attach.
     * @returns {boolean} Whether the record was accepted.
     */
    attachBehavior(node, behaviorData) {
      if (!contains(node) || !behaviorData || node.kind === 'text') return false;
      const behavior = copyBehavior(behaviorData);
      if (!behavior) return false;
      // Like shape, this is an own property with plain data, not an engine object.
      node.behaviors ??= {};
      node.behaviors[behavior.kind] = behavior;
      return true;
    },
    /** Remove only the requested behavior, without changing the shape. */
    detachBehavior(node, kind) {
      if (!contains(node) || !node.behaviors || !Object.hasOwn(node.behaviors, kind)) return false;
      delete node.behaviors[kind];
      if (!Object.keys(node.behaviors).length) delete node.behaviors;
      return true;
    },
    /**
     * Attach a detached rule snapshot or replace a rule with the same ID.
     * @param {Node} node Attached scene node.
     * @param {object} rule Plain when and then data, with an optional ID.
     * @returns {boolean} Whether the edit was accepted.
     */
    addRule(node, rule) {
      if (!contains(node) || !rule?.when || !rule.then) return false;
      if (rule.when.kind === 'landed' || Z_ACTIONS.includes(rule.then.kind) || rule.then.kind === 'push' || ['gamepadButton','gamepadRelease','gamepadAxis','touchBegin','touchEnd'].includes(rule.when.kind) || rule.then.kind === 'copyTouchToVariables' || rule.then.kind === 'copyPositionToVariables' || SAVE_ACTIONS.includes(rule.then.kind) || TILE_ACTIONS.includes(rule.then.kind) || ANIMATION_ACTIONS.includes(rule.then.kind) || rule.when.kind === 'uiClick' || TEXT_ACTIONS.includes(rule.then.kind) || CAMERA_ACTIONS.includes(rule.then.kind) || rule.then.kind === 'sequence' || rule.then.kind === 'runPreset' || rule.then.target !== undefined) {
        if (rule.id !== undefined && (typeof rule.id !== 'string' || !rule.id)) return false;
        try {
          // Reuse complete import validation, including captured spawn templates.
          const project = serializeScene(root);
          project.world.rules.push({ ...rule, id: crypto.randomUUID() });
          validateProject(project);
          const detached = copyRule({ ...rule, id: rule.id ?? crypto.randomUUID() });
          // A freshly created node has no rules array until its first attachment.
          node.rules ??= [];
          const index = node.rules.findIndex(entry => entry.id === detached.id);
          if (index < 0) node.rules.push(detached); else node.rules[index] = detached;
          return true;
        } catch { return false; }
      }
      const { kind: event, target, code, label, mode } = rule.when;
      const { kind: action, color, vx, vy } = rule.then;
      // The existing rule shape grows by an event kind, not a schema change.
      const validKey = ['held', 'tapped'].includes(mode) && typeof code === 'string' && typeof label === 'string'
        && (code === '' ? label === '' : code !== 'Unidentified' && label.trim() !== '');
      if (['overlapBegins', 'overlapEnds', 'collidesWith', 'separatesFrom'].includes(event) ? typeof (rule.when.name ?? '') !== 'string'
        : ['every', 'after'].includes(event) ? !Number.isFinite(rule.when.seconds) || rule.when.seconds <= 0
        : event === 'key' ? !validKey : event !== 'worldStart'
          && (event !== 'touch' || typeof target !== 'string' || !target)) return false;
      if (!['setServoSpeed', 'setServoStrength', 'setServoTarget', 'changeColor', 'destroy', 'stop', 'reverse', 'push', 'spawn', 'playSound', 'moveBy', 'moveTo', 'rotateBy', 'rotateTo', 'scaleTo', 'scaleBy', 'cancelQueuedByLabel', 'dropThroughOneWay', 'setJointMotorSpeed', 'setVariable', 'changeVariable', 'appendVariable'].includes(action)) return false;
      if (action === 'changeColor' && (typeof color !== 'string' || !/^#[0-9a-f]{6}$/i.test(color))) return false;
      if (action === 'push' && ![vx, vy].every(Number.isFinite)) return false;
      let conditions;
      try { if (TARGETED_ACTIONS.includes(action)) copyActionTarget(rule.then.target);
        conditions = copyConditions(rule.conditions); conditionMode(rule.conditionMode);
        validateVariableRule(root, rule.then, conditions);
        if (['overlapBegins', 'overlapEnds', 'collidesWith', 'separatesFrom'].includes(event)) copyOverlapFilter(rule.when); } catch { return false; }
      const id = rule.id ?? crypto.randomUUID();
      if (typeof id !== 'string' || !id) return false;
      // Copy only supported fields so inspector objects never become scene data.
      const when = event === 'key' ? { kind: event, code, label, mode }
        : ['overlapBegins', 'overlapEnds', 'collidesWith', 'separatesFrom'].includes(event) ? { kind: event, ...copyOverlapFilter(rule.when) }
        : event === 'touch' ? { kind: event, target }
        : ['every', 'after'].includes(event) ? { kind: event, seconds: rule.when.seconds } : { kind: event };
      let then;
      if (['setServoSpeed','setServoStrength'].includes(action)) {
        try { then = copyServoTuningAction(rule.then); } catch { return false; }
      } else if (action === 'setServoTarget') {
        try { then = copyServoTargetAction(rule.then); } catch { return false; }
      } else if (action === 'setJointMotorSpeed') {
        try { then = copyJointMotorAction(rule.then); } catch { return false; }
      } else if (['setVariable', 'changeVariable', 'appendVariable'].includes(action)) {
        then = variableAction(action, rule.then.variable, rule.then.value, variableType(root, rule.then.variable) ?? typeof rule.then.value);
        if (!then) return false;
      } else if (action === 'spawn') {
        try {
          then = spawnAction(rule.then.template, rule.then);
          // Validate in the workspace catalog without mutating the attached rules.
          const project = serializeScene(root);
          project.world.rules.push({ id: crypto.randomUUID(), when, then });
          validateProject(project);
        } catch { return false; }
      } else if (['moveBy', 'moveTo', 'rotateBy', 'rotateTo', 'scaleTo', 'scaleBy', 'cancelQueuedByLabel', 'dropThroughOneWay'].includes(action)) {
        then = copyMoveAction(rule.then);
        if (!then) return false;
      } else if (action === 'playSound') {
        try { then = playSoundAction(rule.then.soundId, rule.then); } catch { return false; }
      } else then = action === 'push' ? { kind: action, vx, vy }
        : action === 'changeColor' ? { kind: action, color } : { kind: action };
      // Only addressed actions retain selectors; other actions stay unchanged.
      if (action === 'destroy' && rule.then.target !== undefined) then.target = copyActionTarget(rule.then.target);
      node.rules ??= [];
      const index = node.rules.findIndex(entry => entry.id === id);
      if (index < 0) node.rules.push({ id, when, then, ...(rule.conditionMode !== undefined && { conditionMode: rule.conditionMode }), ...(conditions !== undefined && { conditions }) });
      else node.rules[index] = { id, when, then, ...(rule.conditionMode !== undefined && { conditionMode: rule.conditionMode }), ...(conditions !== undefined && { conditions }) };
      return true;
    },
    /**
     * Capture the selected subtree and its internal joints now, not on firing.
     * A container selects a whole assembly. External and world links stay out.
     * Panel and code callers share this detached, validated recipe boundary.
     * @param {object} source Attached source node. @param {object} [options] Birth options.
     * @returns {object|null} Spawn action, or null for an unavailable source.
     */
    makeSpawnAction(source, options) {
      if (!contains(source)) return null;
      return spawnAction(captureJointRecipes(root, snapshotNode(source)), options);
    },
    /** Reorder attached rules using original-list gaps; IDs move with records. */
    moveRule(node, from, to) { return contains(node) && moveRule(node, from, to); },

    /** Move an entry by source path and destination group path in one rule. */
    moveCondition(node, ruleId, from, parent, to) {
      const rule = contains(node) && node.rules.find(entry => entry.id === ruleId);
      return !!rule && moveCondition(rule, from, parent, to);
    },

    /** Reorder a sequence's leaf actions using the same move as visual dragging. */
    moveAction(node, ruleId, from, to) {
      const rule = contains(node) && node.rules.find(entry => entry.id === ruleId);
      return !!rule && moveAction(rule, from, to);
    },

    /** Replace an ordered action list; old single-action rules remain unchanged. */
    setRuleActions(node, ruleId, actions) {
      const rule = contains(node) && node.rules.find(entry => entry.id === ruleId);
      if (!rule) return false;
      try { actionEntries({ kind: 'sequence', actions }); } catch { return false; }
      return this.addRule(node, { ...rule, then: { kind: 'sequence', actions } });
    },

    /** Remove only the identified rule from an attached node. */
    removeRule(node, ruleId) {
      if (!contains(node)) return false;
      const index = node.rules?.findIndex(rule => rule.id === ruleId) ?? -1;
      if (index < 0) return false;
      node.rules.splice(index, 1);
      if (!node.rules.length) delete node.rules;
      return true;
    },
    /** Set project catch-up seconds through the shared camera API. */
    setCameraConfig(patch) { return setCameraConfig(root,patch); },
    readCameraConfig() { return readCameraConfig(root); },
    setCameraSmoothing(seconds) { return setCameraSmoothing(root,seconds); },
    /** Set the selected node cap with the same validation as runtime code. */
    setQueueDepthLimit(node, limit) {
      if (!contains(node)) return false;
      return setQueueDepthLimit(node, limit);
    },
    /** Read shared definitions without exposing mutable catalog aliases. */
    listSequencePresets() { return listSequencePresets(root); },
    /** Validate the complete candidate project before replacing shared data. */
    putSequencePreset(preset) {
      const candidate = { sequencePresets: listSequencePresets(root) };
      putSequencePreset(candidate, preset);
      validateProject({ ...serializeScene(root), sequencePresets: candidate.sequencePresets });
      root.sequencePresets = candidate.sequencePresets;
      return true;
    },
    /** Delete only unreferenced definitions, returning the explicit reason. */
    deleteSequencePreset(id) { return deleteSequencePreset(root, id); },

    /** Set project starting zoom through the shared camera API. */
    setDefaultPlayZoom(zoom) { return setDefaultPlayZoom(root, zoom); },
    /** Mark a live node as the sole play target by id. */
    setCameraTarget(id) {
      const changed=setCameraTarget(root,id);
      if(root.cameraTargetId===id) return setCameraConfig(root,{enabled:true,followTarget:id}) || changed;
      return changed;
    },
    /** Clear the current play target, optionally matching a supplied id. */
    clearCameraTarget(id) {
      const changed=clearCameraTarget(root,id);
      if(root.camera && (id===undefined || root.camera.followTarget===id)) return setCameraConfig(root,{followTarget:null}) || changed;
      return changed;
    },
    /** Detach a subtree and clear selection if it was inside that subtree. */
    deleteNode(node) {
      const row = listNodes().find(entry => entry.node === node);
      if (!row) return false;
      row.parent.children.splice(row.parent.children.indexOf(node), 1);
      for (const item of selected) if (!contains(item)) selected.delete(item);
      // Editing deletion must keep exports valid, just as play retires dead endpoints.
      if (root.joints) {
        const ids = new Set(listNodes().map(row => row.node.id));
        root.joints = root.joints.filter(j => [j.a,j.b].every(e => !e.nodeId || ids.has(e.nodeId)));
      }
      return true;
    },
  };
}
