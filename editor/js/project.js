import { admitPersistenceCandidate, publishPersistenceCandidate, decodePersistenceCandidate } from '../../src/z-up-persistence-contract.js';
import { stringifyProjectData } from '../../src/project-json.js';
import { Z_ACTIONS, copyZAction } from '../../src/z-state-actions.js';
import { INPUT_TRIGGERS, copyInputTrigger, copyTouchAction } from '../../src/input.js';
import { SAVE_ACTIONS, copySaveAction } from '../../src/player-data.js';
import { copyTilemap, TILE_ACTIONS, copyTileAction } from '../../src/tilemap.js';
import { copyClips, copySprite, ANIMATION_ACTIONS, copyAnimationAction } from '../../src/animation.js';
import { copyText, copyUI, copyTextAction, TEXT_ACTIONS } from '../../src/text-ui.js';
import { copyServoTargetAction, copyServoTuningAction } from '../../src/servo-actions.js';
import { copyJoints, setJoints, copyJointMotorAction } from '../../src/joints.js';
import { copyCollisionLayers, copyCollisionFilter } from '../../src/collision-layers.js';
import { copyGravity } from '../../src/systems/movement.js';
import { copyCollisionParts } from '../../src/collision-parts.js';
import { spawnAction } from '../../src/systems/rules.js';
import { validateDrawing } from '../../src/drawing.js';
import { actionEntries, listSequencePresets } from '../../src/rule-authoring.js';
import { readEditorSettings } from './workspace-tools.js';
import { copyActionTarget, TARGETED_ACTIONS } from '../../src/systems/action-targets.js';
import { copyTags } from '../../src/node.js';
import { copyPositionReadAction, listVariables, createVariable, copyConditions, variableAction, conditionMode, copyOverlapFilter, validateVariableRule } from '../../src/variables.js';
import { readPlaySettings, readCameraConfig, copyCameraAction, CAMERA_ACTIONS } from '../../src/play-camera.js';
import { findCameraTarget, setCameraTarget } from '../../src/transform.js';
import { isImageDataURL, listAssets } from '../../src/assets.js';
import { defineSound, listSounds } from '../../src/sounds.js';
import { copyMoveAction, scaleByError } from '../../src/systems/movement.js';
import { copyBehavior } from '../../src/systems/movement.js';

/**
 * The project stores one named workspace and its complete ordered world.
 * This module does not construct engine objects or touch storage until asked.
 * Rotation and scale travel with position whenever the transform supplies them.
 * Typed definitions migrate absent types to numbers and retain only project starts.
 * Editing settings migrate independently and never quantize existing world data.
 * Condition groups and append use the existing extensible rule envelope.
 * Copying validates units recursively without injecting fields into legacy rules.
 */
export const WORKSPACE_KEY = 'gkiln.workspace';

/** Copy supported rule fields so saved snapshots cannot alias editor state. */
function copyRuleContents({ id, when, then, conditions, conditionMode: mode }) {
  return { id, ...(mode !== undefined && { conditionMode: conditionMode(mode) }), ...(conditions !== undefined && { conditions: copyConditions(conditions) }), when: INPUT_TRIGGERS.includes(when.kind) ? copyInputTrigger(when) : when.kind === 'uiClick' ? {kind:'uiClick',id:when.id} : when.kind === 'key' ? { kind: when.kind, code: when.code, label: when.label, mode: when.mode }
    : ['overlapBegins', 'overlapEnds', 'collidesWith', 'separatesFrom'].includes(when.kind) ? { kind: when.kind, ...copyOverlapFilter(when) }
    : when.kind === 'touch' ? { kind: when.kind, target: when.target }
    : ['every', 'after'].includes(when.kind) ? { kind: when.kind, seconds: when.seconds } : { kind: when.kind },
    then: then.kind === 'sequence' ? { kind: 'sequence', actions: actionEntries(then).map(action => copyRule({ id, when, then: action }).then) }
      : then.kind === 'copyTouchToVariables' ? copyTouchAction(then)
      : then.kind === 'copyPositionToVariables' ? copyPositionReadAction(then)
      : Z_ACTIONS.includes(then.kind) ? copyZAction(then)
      : SAVE_ACTIONS.includes(then.kind) ? copySaveAction(then)
      : TILE_ACTIONS.includes(then.kind) ? copyTileAction(then)
      : ANIMATION_ACTIONS.includes(then.kind) ? copyAnimationAction(then)
      : TEXT_ACTIONS.includes(then.kind) ? copyTextAction(then)
      : CAMERA_ACTIONS.includes(then.kind) ? copyCameraAction(then)
      : ['setServoSpeed','setServoStrength'].includes(then.kind) ? copyServoTuningAction(then)
      : then.kind === 'setServoTarget' ? copyServoTargetAction(then)
      : then.kind === 'setJointMotorSpeed' ? copyJointMotorAction(then)
      : ['moveBy', 'moveTo', 'rotateBy', 'rotateTo', 'scaleTo', 'scaleBy', 'cancelQueuedByLabel', 'dropThroughOneWay'].includes(then.kind) ? copyMoveAction(then)
      : ['setVariable', 'changeVariable', 'appendVariable'].includes(then.kind) ? variableAction(then.kind, then.variable, then.value, typeof then.value)
      : then.kind === 'runPreset' ? { kind: 'runPreset', presetId: then.presetId }
      : then.kind === 'spawn' ? structuredClone(then)
      : then.kind === 'playSound' ? { kind: then.kind, soundId: then.soundId, cooldown: then.cooldown }
      : then.kind === 'push' ? { kind: then.kind, vx: then.vx, vy: then.vy, ...(then.vz !== undefined && {vz:then.vz}) }
      : then.kind === 'changeColor' ? { kind: then.kind, color: then.color } : { kind: then.kind, ...(then.kind === 'destroy' && then.target !== undefined && { target: copyActionTarget(then.target) }) } };
}

/** Copy any action target without narrowing it to transform-only actions. */
export function copyRule(rule) {
  const copied = copyRuleContents(rule);
  if (rule.then.kind !== 'setServoTarget' && rule.then.target !== undefined) copied.then.target = copyActionTarget(rule.then.target);
  return copied;
}

/** Copy a live tree into a detached, JSON-ready project envelope. */
export function snapshotNode(node) {
    const { position, rotation, scale } = node.transform;
    return {
      name: node.name,
      ...(node.kind === 'text' && {kind:'text'}),
      ...(node.kind === 'tilemap' && {kind:'tilemap',tilemap:copyTilemap(node.tilemap)}),
      ...copyCollisionFilter(node),
      ...(node.collisionParts !== undefined && { collisionParts: copyCollisionParts(node.collisionParts) }),
      tags: copyTags(node.tags),
      ...(node.queueDepthLimit !== undefined && { queueDepthLimit: node.queueDepthLimit }),
      position: { ...position },
      ...(rotation && { rotation: { ...rotation } }),
      ...(scale && { scale: { ...scale } }),
      ...(node.shape != null && { shape: { ...node.shape } }),
      behaviors: Object.values(node.behaviors ?? {}).map(behavior => structuredClone(behavior)),
      ...(node.sprite !== undefined && {sprite:copySprite(node.sprite)}),
      ...(node.id !== undefined && { id: node.id }),
      ...(node.assetId !== undefined && { assetId: node.assetId }),
      rules: (node.rules ?? []).map(copyRule),
      children: node.children.map(snapshotNode),
    };
}

/** Serialize and validate the complete workspace. */
function serializeNativeScene(sceneRoot, name = 'untitled') {
  const project = { ...(sceneRoot.joints !== undefined && {joints:copyJoints(sceneRoot.joints)}), ...(sceneRoot.collisionLayers !== undefined && {collisionLayers:copyCollisionLayers(sceneRoot.collisionLayers)}), ...(sceneRoot.gravity !== undefined && { gravity:copyGravity(sceneRoot.gravity) }), kind: 'gkiln-project', schemaVersion: 17, clips: copyClips(sceneRoot.clips), ui: copyUI(sceneRoot.ui), variables: listVariables(sceneRoot), editorSettings: readEditorSettings(sceneRoot), playSettings: readPlaySettings(sceneRoot), camera: readCameraConfig(sceneRoot), sounds: listSounds(sceneRoot), assets: listAssets(sceneRoot), name, ...(sceneRoot.sequencePresets !== undefined && { sequencePresets: listSequencePresets(sceneRoot) }), world: snapshotNode(sceneRoot) };
  // A removed target is equivalent to no target in the saved workspace.
  if (findCameraTarget(sceneRoot, sceneRoot.cameraTargetId)) project.cameraTargetId = sceneRoot.cameraTargetId;
  return validateNativeProject(project);
}

/** Validate and detach the envelope before a caller can replace a world.
 * The accepted value owns every nested record, including captured births and
 * unreferenced catalogs. Clone data without JSON so invalid finite-number
 * inputs remain invalid and signed zero survives admission unchanged.
 */
function validateNativeProject(project) {
  // Validation may normalize a tree, but must never retain an import alias.
  project = structuredClone(project);
  const camera = readCameraConfig(project?.schemaVersion >= 13 ? project : { playSettings:project?.playSettings, cameraTargetId:project?.cameraTargetId });
  const joints = copyJoints(project?.joints);
  copyCollisionLayers(project?.collisionLayers);
  copyGravity(project?.gravity);
  if (project?.kind !== 'gkiln-project') throw new Error('Not a gKILN project.');
  const clips = copyClips(project.schemaVersion >= 15 ? project.clips : []);
  const legacy = project.schemaVersion === 1;
  const sequencePresets = listSequencePresets(project);
  const presetIds = new Set(sequencePresets.map(preset => preset.id));
  // Queueing is optional data. Migration preserves absent flags verbatim.
  const ui = copyUI(project?.schemaVersion >= 14 ? project.ui : []);
  const hasEditorSettings = project.schemaVersion === 17 || project.schemaVersion === 16 || project.schemaVersion === 15 || project.schemaVersion === 14 || project.schemaVersion === 13 || project.schemaVersion === 12 || project.schemaVersion === 11;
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
      if (asset.drawing !== undefined) validateDrawing(asset.drawing);
      // History is optional for older projects and contains only full content.
      if (asset.versions !== undefined) {
        if (!Array.isArray(asset.versions) || asset.versions.length > 10) throw new Error('Invalid asset history.');
        for (const snapshot of asset.versions) {
          if (!object(snapshot) || typeof snapshot.name !== 'string' || !snapshot.name.trim()
              || !isImageDataURL(snapshot.dataURL) || Object.keys(snapshot).some(key =>
                !['name', 'dataURL', 'drawing'].includes(key))) throw new Error('Invalid asset snapshot.');
          if (snapshot.drawing !== undefined) validateDrawing(snapshot.drawing);
        }
      }
      assetIds.add(asset.id);
    }
  }
  const nodeIds = new Set();
  function validNode(node, seen = nodeIds) {
    if (!object(node) || typeof node.name !== 'string' || !vector(node.position)
        || (node.rotation !== undefined && !vector(node.rotation))
        || (node.scale !== undefined && !vector(node.scale)) || !Array.isArray(node.children)) return false;
    if (node.kind === 'text' && (node.shape?.kind !== 'text' || node.behaviors?.length || node.collisionParts?.length || node.assetId)) return false;
    if (node.kind !== undefined && !['text','tilemap'].includes(node.kind)) return false;
    if (node.kind === 'tilemap') {
      if (project.schemaVersion < 16) return false;
      const map=copyTilemap(node.tilemap);
      if (map.assetId && !assetIds.has(map.assetId)) return false;
    }
    if (node.sprite !== undefined) { copySprite(node.sprite); if (!node.assetId) throw new TypeError('Frame grid needs an image.'); }
    if (node.shape?.kind === 'text') copyText(node.shape);
    try { if (hasTags && !Array.isArray(node.tags)) return false; copyTags(node.tags); } catch { return false; }
    if (node.queueDepthLimit !== undefined && (!Number.isSafeInteger(node.queueDepthLimit) || node.queueDepthLimit < 0)) return false;
    try { copyCollisionFilter(node); copyCollisionParts(node.collisionParts); } catch { return false; }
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
        const { when } = rule;
        // Validate recursive groups before action iteration to preserve clear depth errors.
        copyConditions(rule.conditions);
        for (const then of actionEntries(rule.then)) {
        if (!object(then)) return false;
        try { if (!['setServoTarget','setServoSpeed','setServoStrength'].includes(then.kind)) copyActionTarget(then.target);
          // Spawn parents share target validation without adding absent legacy fields.
          if (then.kind === 'spawn') spawnAction(then.template, then);
          copyConditions(rule.conditions); conditionMode(rule.conditionMode);
          validateVariableRule(variableRoot, then, rule.conditions);
          if (INPUT_TRIGGERS.includes(when.kind)) { if(project.schemaVersion<17)return false;copyInputTrigger(when); }
          if (['overlapBegins', 'overlapEnds', 'collidesWith', 'separatesFrom'].includes(when.kind)) copyOverlapFilter(when); } catch { return false; }
        if (['setVariable', 'changeVariable', 'appendVariable'].includes(then.kind) && !variableAction(then.kind, then.variable, then.value, typeof then.value)) return false;
        // The rule shape was built to grow. This adds an event kind, not a schema change.
        const { code, label, mode } = when;
        const validKey = ['held', 'tapped'].includes(mode) && typeof code === 'string' && typeof label === 'string'
          && (code === '' ? label === '' : code !== 'Unidentified' && label.trim() !== '');
        if (INPUT_TRIGGERS.includes(when.kind) ? false : ['overlapBegins', 'overlapEnds', 'collidesWith', 'separatesFrom'].includes(when.kind) ? typeof (when.name ?? '') !== 'string'
          : ['every', 'after'].includes(when.kind) ? !positive(when.seconds)
          : when.kind === 'uiClick' ? typeof when.id !== 'string' || !when.id
          : when.kind === 'key' ? !validKey : !['worldStart','landed'].includes(when.kind)
            && (when.kind !== 'touch' || typeof when.target !== 'string' || !when.target)) return false;
        if (then.kind === 'runPreset' && !presetIds.has(then.presetId)) return false;
        if (![...Z_ACTIONS, 'copyTouchToVariables','copyPositionToVariables', ...SAVE_ACTIONS, ...TILE_ACTIONS, ...ANIMATION_ACTIONS, ...TEXT_ACTIONS, ...CAMERA_ACTIONS, 'setServoSpeed', 'setServoStrength', 'setServoTarget', 'setJointMotorSpeed', 'runPreset', 'changeColor', 'destroy', 'stop', 'reverse', 'push', 'spawn', 'playSound', 'moveBy', 'moveTo', 'rotateBy', 'rotateTo', 'scaleTo', 'scaleBy', 'cancelQueuedByLabel', 'dropThroughOneWay', 'setVariable', 'changeVariable', 'appendVariable'].includes(then.kind)) return false;
        if (then.kind === 'changeColor' && (typeof then.color !== 'string' || !/^#[0-9a-f]{6}$/i.test(then.color))) return false;
        if (then.kind === 'spawn' && (!hasAssets || !validNode(then.template, new Set())
            || ![then.x, then.y, then.cooldown].every(n => n === undefined || Number.isFinite(n))
            || then.cooldown < 0)) return false;
        if (then.kind === 'playSound' && (!hasSounds || typeof then.soundId !== 'string'
            || !then.soundId.trim() || (then.cooldown !== undefined
            && (!Number.isFinite(then.cooldown) || then.cooldown < 0)))) return false;
        if (then.kind === 'copyTouchToVariables') { if(project.schemaVersion<17)return false;copyTouchAction(then); }
        if (then.kind === 'copyPositionToVariables') copyPositionReadAction(then);
        if (Z_ACTIONS.includes(then.kind)) copyZAction(then);
        if (SAVE_ACTIONS.includes(then.kind)) copySaveAction(then);
        if (TILE_ACTIONS.includes(then.kind)) copyTileAction(then);
        if (ANIMATION_ACTIONS.includes(then.kind)) copyAnimationAction(then);
        if (TEXT_ACTIONS.includes(then.kind)) copyTextAction(then);
        if (CAMERA_ACTIONS.includes(then.kind)) copyCameraAction(then);
        if (then.kind === 'setServoTarget') copyServoTargetAction(then);
        if (['setServoSpeed','setServoStrength'].includes(then.kind)) copyServoTuningAction(then);
        if (then.kind === 'setJointMotorSpeed') copyJointMotorAction(then);
        if (then.kind === 'scaleBy' && scaleByError(then)) throw new Error(scaleByError(then));
        if ((['moveBy', 'moveTo', 'rotateBy', 'rotateTo', 'scaleTo', 'scaleBy', 'cancelQueuedByLabel', 'dropThroughOneWay'].includes(then.kind)) && !copyMoveAction(then)) return false;
        if (then.kind === 'push' && (![then.vx, then.vy].every(Number.isFinite)
            || (then.vz !== undefined && !Number.isFinite(then.vz)))) return false;
        }
      }
    }
    return node.children.every(child => validNode(child, seen));
  }
  // Validate all definitions even when no rule references them yet.
  for (const preset of sequencePresets) {
    if (!validNode({ name: '', tags: [], position: { x: 0, y: 0, z: 0 },
      children: [], behaviors: [], rules: [{ id: 'preset-check', when: { kind: 'worldStart' },
        then: { kind: 'sequence', actions: preset.actions } }] }, new Set())) {
      throw new Error('Invalid sequence preset action data.');
    }
  }
  if (typeof project.name !== 'string' || !validNode(project.world)) {
    throw new Error('Invalid gKILN project name or world data.');
  }
  if (joints?.some(j => [j.a,j.b].some(e => e.nodeId && !nodeIds.has(e.nodeId)))) {
    throw new TypeError('Joint endpoint node not found.');
  }
  // Older projects never stored rules. Preserve existing movement without mutating the input.
  // Normalize a detached tree, including captured templates. Never mutate imports.
  /** Normalize captured subtrees inside every action, without editing imports. */
  function withActionTags(then) {
    if (then.kind === 'sequence') return { ...then, actions: actionEntries(then).map(withActionTags) };
    return then.kind === 'spawn' ? { ...then, template: withTags(then.template) } : then;
  }
  function withTags(node) {
    return { ...node, ...(node.kind === 'tilemap' && {tilemap:copyTilemap(node.tilemap)}), ...copyCollisionFilter(node), tags: copyTags(node.tags),
      ...(node.collisionParts !== undefined && { collisionParts: copyCollisionParts(node.collisionParts) }),
      rules: (node.rules ?? []).map(rule => ({ ...rule, then: withActionTags(rule.then) })),
      children: node.children.map(withTags) };
  }
  if (!hasRules) {
    const upgrade = ({ id, ...node }) => ({ ...node, behaviors: legacy ? [] : node.behaviors,
      rules: [], children: node.children.map(upgrade) });
    return { ...project, schemaVersion: 17, clips, ui, variables, editorSettings, playSettings, camera, sounds: [], assets: [], world: withTags(upgrade(project.world)) };
  }
  return { ...project, schemaVersion: 17, clips, ui, variables, editorSettings, playSettings, camera, sounds: listSounds(soundRoot), assets: hasAssets ? project.assets : [], world: withTags(project.world) };
}

/** Rebuild with a factory (name => Node), retaining engine prototypes. */
function deserializeNativeScene(json, nodeFactory) {
  const project = validateNativeProject(typeof json === 'string' ? JSON.parse(json) : json);
  function decode(data) {
    const node = nodeFactory(data.name);
    Object.assign(node,copyCollisionFilter(data));
    node.tags = copyTags(data.tags);
    if (data.sprite !== undefined) node.sprite = copySprite(data.sprite);
    if (data.queueDepthLimit !== undefined) node.queueDepthLimit = data.queueDepthLimit;
    for (const key of ['position', 'rotation', 'scale']) {
      if (data[key]) Object.assign(node.transform[key], data[key]);
    }
    if (data.id !== undefined) node.id = data.id;
    if (data.kind === 'text') node.kind = 'text';
    if (data.kind === 'tilemap') {node.kind='tilemap';node.tilemap=copyTilemap(data.tilemap);}
    if (data.rules.length) node.rules = data.rules.map(copyRule);
    if (data.assetId !== undefined) node.assetId = data.assetId;
    if (data.shape) node.shape = { ...data.shape };
    if (data.collisionParts !== undefined) node.collisionParts = copyCollisionParts(data.collisionParts);
    if (data.behaviors.length) {
      node.behaviors = Object.fromEntries(data.behaviors.map(behavior => [behavior.kind, structuredClone(behavior)]));
    }
    // Use the engine API so decoded and freshly made trees behave alike.
    for (const child of data.children) node.addChild(decode(child));
    return node;
  }
  const root = decode(project.world);
  if (project.clips.length) root.clips=copyClips(project.clips);
  if (project.ui.length) root.ui = copyUI(project.ui);
  if (project.joints !== undefined) setJoints(root,project.joints);
  if (project.collisionLayers !== undefined) root.collisionLayers = copyCollisionLayers(project.collisionLayers);
  if (project.gravity !== undefined) root.gravity = copyGravity(project.gravity);
  if (project.sequencePresets !== undefined) root.sequencePresets = listSequencePresets(project);
  // Defaults need no live-tree property; exports still carry all editing choices.
  const settings = project.editorSettings;
  if (!settings.snapEnabled || settings.gridSize !== 10 || settings.rotationStep !== 15
      || settings.gridType !== 'square' || settings.nodeSnapThreshold !== 6) {
    root.editorSettings = { ...settings };
  }
  if (project.variables.length) root.variables = listVariables(project);
  // Keep default-only worlds structurally identical to older live trees.
  if (project.playSettings.cameraSmoothing !== 0 || project.playSettings.defaultPlayZoom !== 1) {
    root.playSettings = { ...project.playSettings };
  }
  // Missing or stale ids leave older projects and deleted targets unfollowed.
  setCameraTarget(root, project.cameraTargetId);
  // Preserve default-only live trees while exporting one complete authored config.
  if (stringifyProjectData(project.camera) !== stringifyProjectData(readCameraConfig({}))
      || stringifyProjectData(project.camera) !== stringifyProjectData(readCameraConfig(root))) root.camera = readCameraConfig(project);
  if (project.assets.length) root.assets = listAssets(project);
  if (project.sounds.length) root.sounds = listSounds(project);
  return root;
}

/** Produce the whole file before handing it to a download or storage. */
export function exportFile(name, sceneRoot) {
  return stringifyProjectData(serializeScene(sceneRoot, name), 2) + '\n';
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

/** Native grammar and tree construction shared by coordinated persistence.
 * These primitives do not choose a persisted chart or transport authored data.
 * Keep chart admission outside them so canonical state is never rotated twice.
 */
export const nativeProjectCodec = Object.freeze({
  validate:validateNativeProject, serialize:serializeNativeScene, deserialize:deserializeNativeScene
});

/** Admit persisted authored charts once, with canonical saves bypassing transport.
 * @param {object} project Persisted envelope. @returns {object} Canonical data.
 */
export function validateProject(project) {
  return admitPersistenceCandidate(project);
}

/** Publish only the canonical chart. Native snapshots never rotate on save.
 * @param {object} root Live root. @param {string} name Workspace name.
 * @returns {object} Detached canonical envelope.
 */
export function serializeScene(root, name = 'untitled') {
  return publishPersistenceCandidate(root, name);
}

/** Construct only after coordinated chart admission, including dormant catalogs.
 * @param {object|string} source Persisted envelope. @param {Function} factory Node factory.
 * @returns {object} Native runtime root.
 */
export function deserializeScene(source, factory) {
  return decodePersistenceCandidate(source, factory);
}
