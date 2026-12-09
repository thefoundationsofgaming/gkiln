import { copyActionTarget, TARGETED_ACTIONS } from '../../src/systems/action-targets.js';
import { copyTags } from '../../src/node.js';
import { listVariables, createVariable, copyConditions, variableAction, conditionMode, copyOverlapFilter, validateVariableRule } from '../../src/variables.js';
import { readPlaySettings } from '../../src/play-camera.js';
import { findCameraTarget, setCameraTarget } from '../../src/transform.js';
import { isImageDataURL, listAssets } from '../../src/assets.js';
import { defineSound, listSounds } from '../../src/sounds.js';
import { copyMoveAction } from '../../src/systems/movement.js';
import { copyBehavior } from '../../src/systems/movement.js';

/**
 * The project stores one named workspace and its complete ordered world.
 * This module does not construct engine objects or touch storage until asked.
 * Rotation and scale travel with position whenever the transform supplies them.
 * Typed definitions migrate absent types to numbers and retain only project starts.
 */
export const WORKSPACE_KEY = 'gkiln.workspace';

/** Copy supported rule fields so saved snapshots cannot alias editor state. */
export function copyRule({ id, when, then, conditions, conditionMode: mode }) {
  return { id, ...(mode !== undefined && { conditionMode: conditionMode(mode) }), ...(conditions !== undefined && { conditions: copyConditions(conditions) }), when: when.kind === 'key' ? { kind: when.kind, code: when.code, label: when.label, mode: when.mode }
    : ['overlapBegins', 'overlapEnds'].includes(when.kind) ? { kind: when.kind, ...copyOverlapFilter(when) }
    : when.kind === 'touch' ? { kind: when.kind, target: when.target }
    : ['every', 'after'].includes(when.kind) ? { kind: when.kind, seconds: when.seconds } : { kind: when.kind },
    then: ['moveBy', 'moveTo', 'rotateBy', 'rotateTo', 'scaleTo'].includes(then.kind) ? copyMoveAction(then)
      : ['setVariable', 'changeVariable'].includes(then.kind) ? variableAction(then.kind, then.variable, then.value, typeof then.value)
      : then.kind === 'spawn' ? JSON.parse(JSON.stringify(then))
      : then.kind === 'playSound' ? { kind: then.kind, soundId: then.soundId, cooldown: then.cooldown }
      : then.kind === 'push' ? { kind: then.kind, vx: then.vx, vy: then.vy }
      : then.kind === 'changeColor' ? { kind: then.kind, color: then.color } : { kind: then.kind, ...(then.kind === 'destroy' && then.target !== undefined && { target: copyActionTarget(then.target) }) } };
}

/** Copy a live tree into a detached, JSON-ready project envelope. */
export function snapshotNode(node) {
    const { position, rotation, scale } = node.transform;
    return {
      name: node.name,
      tags: copyTags(node.tags),
      position: { ...position },
      ...(rotation && { rotation: { ...rotation } }),
      ...(scale && { scale: { ...scale } }),
      ...(node.shape != null && { shape: { ...node.shape } }),
      behaviors: Object.values(node.behaviors ?? {}).map(behavior => ({ ...behavior })),
      ...(node.id !== undefined && { id: node.id }),
      ...(node.assetId !== undefined && { assetId: node.assetId }),
      rules: (node.rules ?? []).map(copyRule),
      children: node.children.map(snapshotNode),
    };
}

/** Serialize and validate the complete workspace. */
export function serializeScene(sceneRoot, name = 'untitled') {
  const project = { kind: 'gkiln-project', schemaVersion: 10, variables: listVariables(sceneRoot), playSettings: readPlaySettings(sceneRoot), sounds: listSounds(sceneRoot), assets: listAssets(sceneRoot), name, world: snapshotNode(sceneRoot) };
  // A removed target is equivalent to no target in the saved workspace.
  if (findCameraTarget(sceneRoot, sceneRoot.cameraTargetId)) project.cameraTargetId = sceneRoot.cameraTargetId;
  return validateProject(project);
}

/** Validate the envelope and all nodes before a caller can replace a world. */
export function validateProject(project) {
  if (project?.kind !== 'gkiln-project') throw new Error('Not a gKILN project.');
  const legacy = project.schemaVersion === 1;
  const hasTypedVariables = project.schemaVersion === 10;
  const hasTags = hasTypedVariables || project.schemaVersion === 9;
  const hasLogic = hasTags || project.schemaVersion === 8;
  const variableRoot = {};
  if (hasLogic) {
    if (!Array.isArray(project.variables)) throw new Error('Invalid variable definitions.');
    for (const entry of project.variables) {
      if (!entry || !createVariable(variableRoot, entry.name, entry.start, hasTypedVariables ? entry.type ?? 'number' : 'number')) throw new Error('Invalid variable definition.');
    }
  }
  const variables = listVariables(variableRoot);
  const hasPlaySettings = hasLogic || project.schemaVersion === 7;
  const playSettings = readPlaySettings(hasPlaySettings ? project : {});
  const hasClips = hasPlaySettings || project.schemaVersion === 6;
  const hasSounds = hasClips || project.schemaVersion === 5;
import { copyActionTarget, TARGETED_ACTIONS } from '../../src/systems/action-targets.js';
import { copyTags } from '../../src/node.js';
import { listVariables, createVariable, copyConditions, variableAction, conditionMode, copyOverlapFilter, validateVariableRule } from '../../src/variables.js';
import { readPlaySettings } from '../../src/play-camera.js';
import { findCameraTarget, setCameraTarget } from '../../src/transform.js';
import { isImageDataURL, listAssets } from '../../src/assets.js';
import { defineSound, listSounds } from '../../src/sounds.js';
import { copyMoveAction } from '../../src/systems/movement.js';
import { copyBehavior } from '../../src/systems/movement.js';

/**
 * The project stores one named workspace and its complete ordered world.
 * This module does not construct engine objects or touch storage until asked.
 * Rotation and scale travel with position whenever the transform supplies them.
 * Typed definitions migrate absent types to numbers and retain only project starts.
 * Editing settings migrate independently and never quantize existing world data.
 */
export const WORKSPACE_KEY = 'gkiln.workspace';

/** Copy supported rule fields so saved snapshots cannot alias editor state. */
export function copyRule({ id, when, then, conditions, conditionMode: mode }) {
  return { id, ...(mode !== undefined && { conditionMode: conditionMode(mode) }), ...(conditions !== undefined && { conditions: copyConditions(conditions) }), when: when.kind === 'key' ? { kind: when.kind, code: when.code, label: when.label, mode: when.mode }
    : ['overlapBegins', 'overlapEnds'].includes(when.kind) ? { kind: when.kind, ...copyOverlapFilter(when) }
    : when.kind === 'touch' ? { kind: when.kind, target: when.target }
    : ['every', 'after'].includes(when.kind) ? { kind: when.kind, seconds: when.seconds } : { kind: when.kind },
    then: ['moveBy', 'moveTo', 'rotateBy', 'rotateTo', 'scaleTo'].includes(then.kind) ? copyMoveAction(then)
      : ['setVariable', 'changeVariable'].includes(then.kind) ? variableAction(then.kind, then.variable, then.value, typeof then.value)
      : then.kind === 'spawn' ? JSON.parse(JSON.stringify(then))
      : then.kind === 'playSound' ? { kind: then.kind, soundId: then.soundId, cooldown: then.cooldown }
      : then.kind === 'push' ? { kind: then.kind, vx: then.vx, vy: then.vy }
      : then.kind === 'changeColor' ? { kind: then.kind, color: then.color } : { kind: then.kind, ...(then.kind === 'destroy' && then.target !== undefined && { target: copyActionTarget(then.target) }) } };
}

/** Copy a live tree into a detached, JSON-ready project envelope. */
export function snapshotNode(node) {
    const { position, rotation, scale } = node.transform;
    return {
      name: node.name,
      tags: copyTags(node.tags),
      position: { ...position },
      ...(rotation && { rotation: { ...rotation } }),
      ...(scale && { scale: { ...scale } }),
      ...(node.shape != null && { shape: { ...node.shape } }),
      behaviors: Object.values(node.behaviors ?? {}).map(behavior => ({ ...behavior })),
      ...(node.id !== undefined && { id: node.id }),
      ...(node.assetId !== undefined && { assetId: node.assetId }),
      rules: (node.rules ?? []).map(copyRule),
      children: node.children.map(snapshotNode),
    };
}

/** Serialize and validate the complete workspace. */
export function serializeScene(sceneRoot, name = 'untitled') {
  const project = { kind: 'gkiln-project', schemaVersion: 11, variables: listVariables(sceneRoot), editorSettings: readEditorSettings(sceneRoot), playSettings: readPlaySettings(sceneRoot), sounds: listSounds(sceneRoot), assets: listAssets(sceneRoot), name, world: snapshotNode(sceneRoot) };
  // A removed target is equivalent to no target in the saved workspace.
  if (findCameraTarget(sceneRoot, sceneRoot.cameraTargetId)) project.cameraTargetId = sceneRoot.cameraTargetId;
  return validateProject(project);
}

/** Validate the envelope and all nodes before a caller can replace a world. */
export function validateProject(project) {
  if (project?.kind !== 'gkiln-project') throw new Error('Not a gKILN project.');
  const legacy = project.schemaVersion === 1;
  const hasEditorSettings = project.schemaVersion === 11;
  const editorSettings = readEditorSettings(hasEditorSettings ? project : {});
  const hasTypedVariables = hasEditorSettings || project.schemaVersion === 10;
  const hasTags = hasTypedVariables || project.schemaVersion === 9;
  const hasLogic = hasTags || project.schemaVersion === 8;
  const variableRoot = {};
  if (hasLogic) {
    if (!Array.isArray(project.variables)) throw new Error('Invalid variable definitions.');
    for (const entry of project.variables) {
      if (!entry || !createVariable(variableRoot, entry.name, entry.start, hasTypedVariables ? entry.type ?? 'number' : 'number')) throw new Error('Invalid variable definition.');
    }
  }
  const variables = listVariables(variableRoot);
  const hasPlaySettings = hasLogic || project.schemaVersion === 7;
  const playSettings = readPlaySettings(hasPlaySettings ? project : {});
  const hasClips = hasPlaySettings || project.schemaVersion === 6;
  const hasSounds = hasClips || project.schemaVersion === 5;
  const hasAssets = hasSounds || project.schemaVersion === 4;
  // Validate sound records independently of world traversal.
  if (hasSounds && !Array.isArray(project.sounds)) throw new Error('Invalid sound catalog.');
  const soundRoot = {};
  if (hasSounds) for (const sound of project.sounds) {
    // Older projects contain recipes only. Clip data URLs are retained verbatim.
    if (hasClips && sound?.kind !== 'recipe' && sound?.kind !== 'clip') {
      throw new Error('Invalid sound kind.');
    }
    defineSound(soundRoot, hasClips ? sound : { ...sound, kind: 'recipe' });
  }
  const hasRules = hasAssets || project.schemaVersion === 3;
  if (!legacy && project.schemaVersion !== 2 && !hasRules) {
    throw new Error('Unsupported gKILN project schema version.');
  }
  const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const vector = value => object(value) && ['x', 'y', 'z'].every(key => Number.isFinite(value[key]));
  const positive = n => Number.isFinite(n) && n > 0;
  // Check the catalog before traversing references in the world.
  const assetIds = new Set();
  if (hasAssets) {
    if (!Array.isArray(project.assets)) throw new Error('Invalid image asset catalog.');
    for (const asset of project.assets) {
      if (!object(asset) || typeof asset.id !== 'string' || !asset.id.trim()
          || assetIds.has(asset.id) || typeof asset.name !== 'string' || !asset.name.trim()
          || !isImageDataURL(asset.dataURL)) throw new Error('Invalid image asset record.');
      assetIds.add(asset.id);
    }
  }
  const nodeIds = new Set();
  function validNode(node, seen = nodeIds) {
    if (!object(node) || typeof node.name !== 'string' || !vector(node.position)
        || (node.rotation !== undefined && !vector(node.rotation))
        || (node.scale !== undefined && !vector(node.scale)) || !Array.isArray(node.children)) return false;
    try { if (hasTags && !Array.isArray(node.tags)) return false; copyTags(node.tags); } catch { return false; }
    if (node.assetId !== undefined && !assetIds.has(node.assetId)) return false;
    if (node.shape !== undefined) {
      const shape = node.shape;
      if (!object(shape) || typeof shape.color !== 'string' || !/^#[0-9a-f]{6}$/i.test(shape.color)
          || !(shape.kind === 'rect' ? positive(shape.w) && positive(shape.h)
            : shape.kind === 'text' ? hasLogic && typeof shape.template === 'string' && positive(shape.fontSize)
            : shape.kind === 'circle' && positive(shape.r))) return false;
    }
    if (!legacy) {
      if (!Array.isArray(node.behaviors)) return false;
      const kinds = new Set();
      for (const behavior of node.behaviors) {
        if (!object(behavior) || !copyBehavior(behavior)
            || kinds.has(behavior.kind)) return false;
        kinds.add(behavior.kind);
      }
    }
    if (hasRules) {
      if (node.id !== undefined) {
        if (typeof node.id !== 'string' || !node.id || node.id === 'anything' || seen.has(node.id)) return false;
        seen.add(node.id);
      }
      if (!Array.isArray(node.rules)) return false;
      const ids = new Set();
      for (const rule of node.rules) {
        if (!object(rule) || typeof rule.id !== 'string' || !rule.id || ids.has(rule.id)
            || !object(rule.when) || !object(rule.then)) return false;
        ids.add(rule.id);
        const { when, then } = rule;
        try { if (TARGETED_ACTIONS.includes(then.kind)) copyActionTarget(then.target);
          copyConditions(rule.conditions); conditionMode(rule.conditionMode);
          validateVariableRule(variableRoot, then, rule.conditions);
          if (['overlapBegins', 'overlapEnds'].includes(when.kind)) copyOverlapFilter(when); } catch { return false; }
        if (['setVariable', 'changeVariable'].includes(then.kind) && !variableAction(then.kind, then.variable, then.value, typeof then.value)) return false;
        // The rule shape was built to grow. This adds an event kind, not a schema change.
        const { code, label, mode } = when;
        const validKey = ['held', 'tapped'].includes(mode) && typeof code === 'string' && typeof label === 'string'
          && (code === '' ? label === '' : code !== 'Unidentified' && label.trim() !== '');
        if (['overlapBegins', 'overlapEnds'].includes(when.kind) ? typeof (when.name ?? '') !== 'string'
          : ['every', 'after'].includes(when.kind) ? !positive(when.seconds)
          : when.kind === 'key' ? !validKey : when.kind !== 'worldStart'
            && (when.kind !== 'touch' || typeof when.target !== 'string' || !when.target)) return false;
        if (!['changeColor', 'destroy', 'stop', 'reverse', 'push', 'spawn', 'playSound', 'moveBy', 'moveTo', 'rotateBy', 'rotateTo', 'scaleTo', 'setVariable', 'changeVariable'].includes(then.kind)) return false;
        if (then.kind === 'changeColor' && (typeof then.color !== 'string' || !/^#[0-9a-f]{6}$/i.test(then.color))) return false;
        if (then.kind === 'spawn' && (!hasAssets || !validNode(then.template, new Set())
            || ![then.x, then.y, then.cooldown].every(n => n === undefined || Number.isFinite(n))
            || then.cooldown < 0)) return false;
        if (then.kind === 'playSound' && (!hasSounds || typeof then.soundId !== 'string'
            || !then.soundId.trim() || (then.cooldown !== undefined
            && (!Number.isFinite(then.cooldown) || then.cooldown < 0)))) return false;
        if ((['moveBy', 'moveTo', 'rotateBy', 'rotateTo', 'scaleTo'].includes(then.kind)) && !copyMoveAction(then)) return false;
        if (then.kind === 'push' && ![then.vx, then.vy].every(Number.isFinite)) return false;
      }
    }
    return node.children.every(child => validNode(child, seen));
  }
  if (typeof project.name !== 'string' || !validNode(project.world)) {
    throw new Error('Invalid gKILN project name or world data.');
  }
  // Older projects never stored rules. Preserve existing movement without mutating the input.
  // Normalize a detached tree, including captured templates. Never mutate imports.
  function withTags(node) {
    return { ...node, tags: copyTags(node.tags),
      rules: (node.rules ?? []).map(rule => ({ ...rule,
        ...(rule.then.kind === 'spawn' && { then: { ...rule.then, template: withTags(rule.then.template) } }) })),
      children: node.children.map(withTags) };
  }
  if (!hasRules) {
    const upgrade = ({ id, ...node }) => ({ ...node, behaviors: legacy ? [] : node.behaviors,
      rules: [], children: node.children.map(upgrade) });
    return { ...project, schemaVersion: 11, variables, editorSettings, playSettings, sounds: [], assets: [], world: withTags(upgrade(project.world)) };
  }
  return { ...project, schemaVersion: 11, variables, editorSettings, playSettings, sounds: listSounds(soundRoot), assets: hasAssets ? project.assets : [], world: withTags(project.world) };
}

/** Rebuild with a factory (name => Node), retaining engine prototypes. */
export function deserializeScene(json, nodeFactory) {
  const project = validateProject(typeof json === 'string' ? JSON.parse(json) : json);
  function decode(data) {
    const node = nodeFactory(data.name);
    node.tags = copyTags(data.tags);
    for (const key of ['position', 'rotation', 'scale']) {
      if (data[key]) Object.assign(node.transform[key], data[key]);
    }
    if (data.id !== undefined) node.id = data.id;
    if (data.rules.length) node.rules = data.rules.map(copyRule);
    if (data.assetId !== undefined) node.assetId = data.assetId;
    if (data.shape) node.shape = { ...data.shape };
    if (data.behaviors.length) {
      node.behaviors = Object.fromEntries(data.behaviors.map(behavior => [behavior.kind, { ...behavior }]));
    }
    // Use the engine API so decoded and freshly made trees behave alike.
    for (const child of data.children) node.addChild(decode(child));
    return node;
  }
  const root = decode(project.world);
  // Defaults need no live-tree property; exports still carry all editing choices.
  const settings = project.editorSettings;
  if (!settings.snapEnabled || settings.gridSize !== 10 || settings.rotationStep !== 15) {
    root.editorSettings = { ...settings };
  }
  if (project.variables.length) root.variables = listVariables(project);
  // Keep default-only worlds structurally identical to older live trees.
  if (project.playSettings.cameraSmoothing !== 0 || project.playSettings.defaultPlayZoom !== 1) {
    root.playSettings = { ...project.playSettings };
  }
  // Missing or stale ids leave older projects and deleted targets unfollowed.
  setCameraTarget(root, project.cameraTargetId);
  if (project.assets.length) root.assets = listAssets(project);
  if (project.sounds.length) root.sounds = listSounds(project);
  return root;
}

/** Produce the whole file before handing it to a download or storage. */
export function exportFile(name, sceneRoot) {
  return JSON.stringify(serializeScene(sceneRoot, name), null, 2) + '\n';
}

/** Replace one storage entry atomically; tests can inject a storage double. */
export function saveWorkspace(name, sceneRoot, storage = globalThis.localStorage) {
  storage.setItem(WORKSPACE_KEY, exportFile(name, sceneRoot));
}

/** Return validated project data, or null if no workspace is stored. */
export function loadWorkspace(storage = globalThis.localStorage) {
  const raw = storage.getItem(WORKSPACE_KEY);
  return raw === null ? null : validateProject(JSON.parse(raw));
}
  
