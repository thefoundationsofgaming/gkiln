/**
 * Frozen old-project admission for the one-time codec boundary.
 * Position-bearing records use the old XY copiers, never canonical runtime
 * validators. Noncoordinate catalogs retain their shared data validators.
 * No runtime imports this module. Admission detaches before normalization and
 * never creates a floor, changes basis, or advertises a new project schema.
 */
import { Z_ACTIONS, copyZAction, copyTouchAction, copyPositionReadAction,
  copyClips, copyAnimationAction, copyServoTargetAction, copyJoints,
  copyGravity, readPlaySettings, readCameraConfig, copyCameraAction,
  CAMERA_ACTIONS, copyMoveAction, scaleByError, copyBehavior } from './schema17-authored-codec.js';
import { INPUT_TRIGGERS, copyInputTrigger } from './input.js';
import { SAVE_ACTIONS, copySaveAction } from './player-data.js';
import { copyTilemap, TILE_ACTIONS, copyTileAction } from './tilemap.js';
import { copySprite, ANIMATION_ACTIONS } from './animation.js';
import { copyText, copyUI, copyTextAction, TEXT_ACTIONS } from './text-ui.js';
import { copyServoTuningAction } from './servo-actions.js';
import { copyJointMotorAction } from './joints.js';
import { copyCollisionLayers, copyCollisionFilter } from './collision-layers.js';
import { copyCollisionParts } from './collision-parts.js';
import { validateDrawing } from './drawing.js';
import { actionEntries, listSequencePresets } from './rule-authoring.js';
import { readEditorSettings } from '../editor/js/workspace-tools.js';
import { copyActionTarget, TARGETED_ACTIONS } from './systems/action-targets.js';
import { copyTags } from './node.js';
import { listVariables, createVariable, copyConditions, variableAction,
  conditionMode, copyOverlapFilter, validateVariableRule } from './variables.js';
import { isImageDataURL } from './assets.js';
import { defineSound, listSounds } from './sounds.js';

/** Admit old spawn options without invoking the native XYZ action constructor.
 * Old initial velocity requires XY only. An optional authored depth stays data.
 * Recipes are checked in the captured subtree's ID namespace, not the world.
 */
function admitSpawnEnvelope(template, {x,y,z,atOwner,space,initialVelocity,parent} = {}) {
  if (![x,y,z].every(n => n === undefined || Number.isFinite(n))) throw new TypeError('Invalid old spawn offset.');
  if (atOwner !== undefined && typeof atOwner !== 'boolean') throw new TypeError('Invalid spawn owner option');
  if (space !== undefined && !['local','world'].includes(space)) throw new TypeError('Invalid spawn space');
  if (initialVelocity !== undefined && (!initialVelocity || typeof initialVelocity !== 'object'
      || Array.isArray(initialVelocity) || ![initialVelocity.x,initialVelocity.y].every(Number.isFinite)
      || (initialVelocity.z !== undefined && !Number.isFinite(initialVelocity.z)))) {
    throw new TypeError('Spawn initial velocity requires finite X and Y');
  }
  copyActionTarget(parent);
  const recipes = copyJoints(template.jointRecipes);
  if (recipes === undefined) return;
  const ids = new Set();
  function visit(data) {
    if (data.id !== undefined) {
      if (ids.has(data.id)) throw new TypeError('Joint recipe has duplicate node keys.');
      ids.add(data.id);
    }
    for (const child of data.children) visit(child);
  }
  visit(template);
  for (const joint of recipes) for (const end of [joint.a,joint.b]) {
    if (!end.nodeId || !ids.has(end.nodeId)) throw new TypeError('Joint recipe endpoint mapping missing.');
  }
}

/** Admit the complete old graph, including unused presets and captured births.
 * The frozen shape and checks preserve the old acceptance path through every
 * historical schema. Signed zero survives because no JSON copy is involved.
 * @param {object} project Old project. @returns {object} Detached schema 17 data.
 */
export function validateSchema17Project(project) {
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
          if (then.kind === 'spawn') admitSpawnEnvelope(then.template, then);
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
