import { copyActionTarget, TARGETED_ACTIONS } from '../../src/systems/action-targets.js';
import { listVariables, createVariable, renameVariable, removeVariable, setVariableStart, getVariable, setVariable, changeVariable, copyConditions, variableAction, conditionMode, copyOverlapFilter, variableType, validateVariableRule } from '../../src/variables.js';
import { setCameraSmoothing, setDefaultPlayZoom } from '../../src/play-camera.js';
import { setCameraTarget, clearCameraTarget } from '../../src/transform.js';
import { copyRule, snapshotNode, serializeScene, validateProject } from './project.js';
import { playSoundAction, spawnAction } from '../../src/systems/rules.js';
import { copyMoveAction } from '../../src/systems/movement.js';
import { copyBehavior } from '../../src/systems/movement.js';
import { Node, reparentNode, copyTags, addTag, removeTag } from '../../src/node.js';

/**
 * Create a document and its selection without depending on a browser.
 * Positions are local to the parent, just as in the renderer. The scene
 * root is a container rather than an editable object.
 */
export function createEditorState() {
  const root = new Node('Scene');
  const selected = new Set();
  let clipboard = [];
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
    node.tags = copyTags(data.tags);
    node.id = crypto.randomUUID();
    for (const key of ['position', 'rotation', 'scale']) Object.assign(node.transform[key], data[key]);
    if (data.shape) node.shape = { ...data.shape };
    if (data.assetId !== undefined) node.assetId = data.assetId;
    if (data.behaviors.length) node.behaviors = Object.fromEntries(data.behaviors.map(b => [b.kind, { ...b }]));
    if (data.rules.length) node.rules = data.rules.map(rule => ({ ...copyRule(rule), id: crypto.randomUUID() }));
    for (const child of data.children) node.addChild(cloneNode(child));
    return node;
  }
  const defaults = {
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
    if (key === 'rotation') return node.transform.rotation.z * 180 / Math.PI;
    if (key === 'scaleX' || key === 'scaleY') return node.transform.scale[key === 'scaleX' ? 'x' : 'y'];
    if (['w', 'h', 'r', 'color'].includes(key)) return node.shape?.[key];
  }
  return {
    root,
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
      const mixed = supported && values.some(value => value !== values[0]);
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
          if (node.transform.rotation.z === radians) continue;
          node.transform.rotation.z = radians;
        } else if (inspectorProperty(node, key) === value) continue;
        else if (key === 'scaleX' || key === 'scaleY') node.transform.scale[key === 'scaleX' ? 'x' : 'y'] = value;
        else node.shape[key] = value;
        changed = true;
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
import { copyActionTarget, TARGETED_ACTIONS } from '../../src/systems/action-targets.js';
import { listVariables, createVariable, renameVariable, removeVariable, setVariableStart, getVariable, setVariable, changeVariable, copyConditions, variableAction, conditionMode, copyOverlapFilter, variableType, validateVariableRule } from '../../src/variables.js';
import { setCameraSmoothing, setDefaultPlayZoom } from '../../src/play-camera.js';
import { setCameraTarget, clearCameraTarget } from '../../src/transform.js';
import { copyRule, snapshotNode, serializeScene, validateProject } from './project.js';
import { playSoundAction, spawnAction } from '../../src/systems/rules.js';
import { copyMoveAction } from '../../src/systems/movement.js';
import { copyBehavior } from '../../src/systems/movement.js';
import { Node, reparentNode, copyTags, addTag, removeTag } from '../../src/node.js';

/**
 * Create a document and its selection without depending on a browser.
 * Positions are local to the parent, just as in the renderer. The scene
 * root is a container rather than an editable object.
 */
export function createEditorState() {
  const root = new Node('Scene');
  const selected = new Set();
  let clipboard = [];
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
    node.tags = copyTags(data.tags);
    node.id = crypto.randomUUID();
    for (const key of ['position', 'rotation', 'scale']) Object.assign(node.transform[key], data[key]);
    if (data.shape) node.shape = { ...data.shape };
    if (data.assetId !== undefined) node.assetId = data.assetId;
    if (data.behaviors.length) node.behaviors = Object.fromEntries(data.behaviors.map(b => [b.kind, { ...b }]));
    if (data.rules.length) node.rules = data.rules.map(rule => ({ ...copyRule(rule), id: crypto.randomUUID() }));
    for (const child of data.children) node.addChild(cloneNode(child));
    return node;
  }
  const defaults = {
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
    if (key === 'rotation') return node.transform.rotation.z * 180 / Math.PI;
    if (key === 'scaleX' || key === 'scaleY') return node.transform.scale[key === 'scaleX' ? 'x' : 'y'];
    if (['w', 'h', 'r', 'color'].includes(key)) return node.shape?.[key];
  }
  return {
    root,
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
      const mixed = supported && values.some(value => value !== values[0]);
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
          if (node.transform.rotation.z === radians) continue;
          node.transform.rotation.z = radians;
        } else if (inspectorProperty(node, key) === value) continue;
        else if (key === 'scaleX' || key === 'scaleY') node.transform.scale[key === 'scaleX' ? 'x' : 'y'] = value;
        else node.shape[key] = value;
        changed = true;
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
        node.transform.position.x += delta.x;
        node.transform.position.y += delta.y;
        // Snap only the pasted root; preserve the captured subtree geometry.
        Object.assign(node.transform.position, snapPosition(root, node.transform.position));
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
    shareClipboardFrom(previous) { clipboard = previous.readClipboard(); },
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
    /** Add a fresh shape at a local position under an existing parent. */
    addNode(kind, { x = 0, y = 0 } = {}, parent = root) {
      if (!Object.hasOwn(defaults, kind) || ![x, y].every(Number.isFinite)
          || (parent !== root && !contains(parent))) return null;
      const node = new Node(kind === 'rect' ? 'Rectangle' : kind === 'text' ? 'Text' : 'Circle');
      node.id = crypto.randomUUID();
      // Copy defaults so inspector edits cannot change future shapes.
      node.shape = { kind, ...defaults[kind] };
      Object.assign(node.transform.position, snapPosition(root, { x, y }));
      parent.addChild(node);
      return node;
    },
    /** Select an attached node by reference, or clear selection with null. */
    selectNode(node) {
      if (node !== null && !contains(node)) return false;
      this.selectNodes(node === null ? [] : [node]);
      return true;
    },
    /**
     * Set parent-local XY, preserving Z. Typed inspector and nudge values stay exact.
     * @param {Node} node Attached node.
     * @param {{x:number,y:number}} point Local position in pixels.
     * @param {boolean} gesture True only for Move samples, which use project snapping.
     * @returns {boolean} Whether the edit was accepted.
     */
    moveNode(node, { x, y }, gesture = false) {
      if (!contains(node) || ![x, y].every(Number.isFinite)) return false;
      Object.assign(node.transform.position, { x, y });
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
      node.transform.rotation.z = (gesture ? snapRotation(root, degrees) : degrees) * (Math.PI / 180);
      return true;
    },
    /**
     * Set local XY size multipliers without changing the shape or scale Z.
     * @param {Node} node Attached scene node.
     * @param {number} sx Signed horizontal multiplier.
     * @param {number} sy Signed vertical multiplier.
     * @returns {boolean} Whether the edit was accepted.
     */
    scaleNode(node, sx, sy) {
      if (!contains(node) || ![sx, sy].every(Number.isFinite)) return false;
      Object.assign(node.transform.scale, { x: sx, y: sy });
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
      if (!contains(node) || !behaviorData) return false;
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
      const { kind: event, target, code, label, mode } = rule.when;
      const { kind: action, color, vx, vy } = rule.then;
      // The existing rule shape grows by an event kind, not a schema change.
      const validKey = ['held', 'tapped'].includes(mode) && typeof code === 'string' && typeof label === 'string'
        && (code === '' ? label === '' : code !== 'Unidentified' && label.trim() !== '');
      if (['overlapBegins', 'overlapEnds'].includes(event) ? typeof (rule.when.name ?? '') !== 'string'
        : ['every', 'after'].includes(event) ? !Number.isFinite(rule.when.seconds) || rule.when.seconds <= 0
        : event === 'key' ? !validKey : event !== 'worldStart'
          && (event !== 'touch' || typeof target !== 'string' || !target)) return false;
      if (!['changeColor', 'destroy', 'stop', 'reverse', 'push', 'spawn', 'playSound', 'moveBy', 'moveTo', 'rotateBy', 'rotateTo', 'scaleTo', 'setVariable', 'changeVariable'].includes(action)) return false;
      if (action === 'changeColor' && (typeof color !== 'string' || !/^#[0-9a-f]{6}$/i.test(color))) return false;
      if (action === 'push' && ![vx, vy].every(Number.isFinite)) return false;
      let conditions;
      try { if (TARGETED_ACTIONS.includes(action)) copyActionTarget(rule.then.target);
        conditions = copyConditions(rule.conditions); conditionMode(rule.conditionMode);
        validateVariableRule(root, rule.then, conditions);
        if (['overlapBegins', 'overlapEnds'].includes(event)) copyOverlapFilter(rule.when); } catch { return false; }
      const id = rule.id ?? crypto.randomUUID();
      if (typeof id !== 'string' || !id) return false;
      // Copy only supported fields so inspector objects never become scene data.
      const when = event === 'key' ? { kind: event, code, label, mode }
        : ['overlapBegins', 'overlapEnds'].includes(event) ? { kind: event, ...copyOverlapFilter(rule.when) }
        : event === 'touch' ? { kind: event, target }
        : ['every', 'after'].includes(event) ? { kind: event, seconds: rule.when.seconds } : { kind: event };
      let then;
      if (['setVariable', 'changeVariable'].includes(action)) {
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
      } else if (['moveBy', 'moveTo', 'rotateBy', 'rotateTo', 'scaleTo'].includes(action)) {
        then = copyMoveAction(rule.then);
        if (!then) return false;
      } else if (action === 'playSound') {
        try { then = playSoundAction(rule.then.soundId, rule.then); } catch { return false; }
      } else then = action === 'push' ? { kind: action, vx, vy }
        : action === 'changeColor' ? { kind: action, color } : { kind: action };
      // Only the six addressed actions retain selectors; other actions stay unchanged.
      if (action === 'destroy' && rule.then.target !== undefined) then.target = copyActionTarget(rule.then.target);
      node.rules ??= [];
      const index = node.rules.findIndex(entry => entry.id === id);
      if (index < 0) node.rules.push({ id, when, then, ...(rule.conditionMode !== undefined && { conditionMode: rule.conditionMode }), ...(conditions !== undefined && { conditions }) });
      else node.rules[index] = { id, when, then, ...(rule.conditionMode !== undefined && { conditionMode: rule.conditionMode }), ...(conditions !== undefined && { conditions }) };
      return true;
    },
    /** Capture the selected source subtree now, not when the rule fires. */
    makeSpawnAction(source, options) {
      if (!contains(source)) return null;
      return spawnAction(snapshotNode(source), options);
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
    setCameraSmoothing(seconds) { return setCameraSmoothing(root, seconds); },
    /** Set project starting zoom through the shared camera API. */
    setDefaultPlayZoom(zoom) { return setDefaultPlayZoom(root, zoom); },
    /** Mark a live node as the sole play target by id. */
    setCameraTarget(id) { return setCameraTarget(root, id); },
    /** Clear the current play target, optionally matching a supplied id. */
    clearCameraTarget(id) { return clearCameraTarget(root, id); },
    /** Detach a subtree and clear selection if it was inside that subtree. */
    deleteNode(node) {
      const row = listNodes().find(entry => entry.node === node);
      if (!row) return false;
      row.parent.children.splice(row.parent.children.indexOf(node), 1);
      for (const item of selected) if (!contains(item)) selected.delete(item);
      return true;
    },
  };
}
      
