/**
 * Typed authored-payload transport for the pending Z core migration.
 *
 * These are building blocks, not a project migrator. They accept the old
 * authoring contract and return detached candidate Z-up payloads. Only the
 * future codec boundary may call them, once, after old-schema validation.
 * Do not pass their output back through old validators or call them twice.
 * No schema is advertised here and no runtime imports this module.
 *
 * World vectors rotate by (x,y,z) -> (x,z,-y). Nonnegative lengths, durations,
 * scale magnitudes, easing names, identities and screen pixels do not rotate.
 * Planar angles stay scalar: their positive axis moves from old +Z to new +Y.
 * Live glides, sleep observations, COM caches and solver state are not authored
 * payloads. They must be rebuilt by the matching runtime, not copied here.
 */
import { toZUpVector, toZUpScale, toZUpBounds } from './z-up-basis.js';
import { validateSchema17Project } from './schema17-project-codec.js';
import { Z_ACTIONS } from './schema17-authored-codec.js';
import { validVariableName } from './variables.js';
import { copyBehavior, copyGravity, copyMoveAction, copyServoTargetAction, copyJoints, copyClips, copyAnimationAction, readCameraConfig, copyCameraAction } from './schema17-authored-codec.js';

/** Transport an old gravity vector, keeping an absent world field absent.
 * @param {object|undefined} value Old authored gravity.
 * @returns {object|undefined} Detached Z-up acceleration.
 */
export function toZUpGravity(value) {
  const accepted = copyGravity(value);
  return accepted === undefined ? undefined : toZUpVector(accepted);
}

/** Transport one old transform without treating scale as a displacement.
 * @param {object} value Old position and optional rotation/scale records.
 * @returns {object} Detached transform with the same optional field presence.
 */
export function toZUpTransform(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new TypeError('Expected an authored transform.');
  }
  // Angular vectors identify the transported axes. The runtime still needs
  // the corresponding planar affine composition, not a new Euler solver.
  return { position:toZUpVector(value.position),
    ...(value.rotation !== undefined && {rotation:toZUpVector(value.rotation)}),
    ...(value.scale !== undefined && {scale:toZUpScale(value.scale)}) };
}

/** Transport one validated behavior. Scalar physics tuning stays scalar.
 * @param {object} value Old behavior record.
 * @returns {object} Detached candidate behavior or a validation error.
 */
export function toZUpBehavior(value) {
  const accepted = copyBehavior(value);
  if (!accepted) throw new TypeError('Invalid old behavior.');
  if (accepted.kind === 'drift' || accepted.kind === 'bounce') {
    // Independent authored depth is a real velocity, not an omitted axis.
    // Preserve it on canonical Y while planar old Y becomes negative Z.
    const v=toZUpVector({x:accepted.vx,y:accepted.vy,z:accepted.vz ?? 0});
    return {kind:accepted.kind,vx:v.x,vy:v.y,vz:v.z};
  }
  // Old depth stays independent native Y. A support plane is geometry data,
  // never a request to turn the old depth coordinate into native Z height.
  if (accepted.kind === 'physics' && accepted.groundHeight !== undefined) accepted.groundAxis = 'y';
  if (accepted.kind === 'physics' && accepted.positionServo !== undefined) {
    accepted.positionServo.target=toZUpVector(accepted.positionServo.target);
  }
  return accepted;
}

/** Transport a servo target without interpreting its coordinate as a selector.
 * @param {object} value Old setServoTarget leaf.
 * @returns {object} Detached candidate leaf, with optional tuning preserved.
 */
export function toZUpServoAction(value) {
  const accepted=copyServoTargetAction(value);
  return {...accepted,target:toZUpVector(accepted.target)};
}

/** Transport a transform-queue leaf. Metadata and target selectors are inert.
 * @param {object} value Old movement, rotation, scale or queue command.
 * @returns {object} Detached candidate leaf.
 */
export function toZUpMoveAction(value) {
  const accepted=copyMoveAction(value);
  if (!accepted) throw new TypeError('Invalid old transform action.');
  if (accepted.kind === 'moveBy') {
    const {dx,dy,...rest}=accepted, v=toZUpVector({x:dx,y:dy});
    return {...rest,dx:v.x,dz:v.z};
  }
  if (accepted.kind === 'moveTo') {
    const {x,y,...rest}=accepted;
    // An absolute planar command never resets the dormant depth axis.
    return {...rest,x,z:-y};
  }
  if (accepted.kind === 'scaleBy' || accepted.kind === 'scaleTo') {
    const {x,y,...rest}=accepted;
    // Relative scale factors and absolute scale both swap without reflection.
    return {...rest,x,z:y};
  }
  return accepted;
}

/** Transport ordered joint data, including local recipes and world endpoints.
 * @param {object[]|undefined} value Old authored joints or joint recipes.
 * @returns {object[]|undefined} Detached candidate list, retaining absence.
 */
export function toZUpJoints(value) {
  const accepted=copyJoints(value);
  // Transport the axis as well as endpoints. Slider travel and motor speed
  // remain signed distances along that axis, so their bounds do not reverse.
  return accepted?.map(j => ({...j,
    a:{...(j.a.nodeId !== undefined && {nodeId:j.a.nodeId}),...toZUpVector(j.a)},
    b:{...(j.b.nodeId !== undefined && {nodeId:j.b.nodeId}),...toZUpVector(j.b)},
    ...(j.axis !== undefined && {axis:toZUpVector(j.axis)})}));
}

/** Return the migrated channel/value pair. Rotation remains a planar scalar.
 * @param {string} property Old animation channel.
 * @param {number|string} value Old channel value.
 * @returns {object} Candidate channel/value pair.
 */
function channel(property,value) {
  return property === 'y' ? {property:'z',value:-value}
    : {property:property === 'scaleY' ? 'scaleZ' : property,value};
}

/** Transport every vertical key, keeping time, order and all eight easings.
 * @param {object[]|undefined} value Old animation catalog.
 * @returns {object[]} Detached candidate catalog. Input is never mutated.
 */
export function toZUpClips(value) {
  return copyClips(value).map(clip => ({...clip,tracks:clip.tracks.map(track => ({
    property:channel(track.property,0).property,
    keys:track.keys.map(key => ({...key,value:channel(track.property,key.value).value}))
  }))}));
}

/** Transport a tween endpoint. Clip names and stop commands do not rotate.
 * The rule walker must preserve a leaf's separately validated target selector.
 * @param {object} value Old animation leaf, without rule-envelope metadata.
 * @returns {object} Detached candidate leaf.
 */
export function toZUpAnimationAction(value) {
  const accepted=copyAnimationAction(value);
  return accepted.kind === 'tween' ? {...accepted,...channel(accepted.property,accepted.value)} : accepted;
}

/** Transport camera tuning, reversing world-height bounds but not time constants.
 * This does not compute a view or reinterpret screen-space touch/UI fields.
 * @param {object} value Old project or root containing camera/play settings.
 * @returns {object} Detached candidate configuration at zero pitch.
 */
export function toZUpCameraConfig(value) {
  const c=readCameraConfig(value);
  return {enabled:c.enabled,followTarget:c.followTarget,
    smoothingX:c.smoothingX,smoothingY:0,smoothingZ:c.smoothingY,
    offsetX:c.offsetX,offsetY:0,offsetZ:-c.offsetY,
    zoom:c.zoom,bounds:toZUpBounds(c.bounds),shake:{...c.shake},pitch:0};
}

/** Transport authored camera moves and offsets, not raw screen coordinates.
 * @param {object} value Old camera leaf without rule-envelope metadata.
 * @returns {object} Detached candidate leaf.
 */
export function toZUpCameraAction(value) {
  const accepted=copyCameraAction(value);
  if (accepted.kind === 'cameraMoveTo' || accepted.kind === 'cameraSetOffset') {
    const {x,y,...rest}=accepted;
    return {...rest,...toZUpVector({x,y})};
  }
  return accepted;
}

/** Validate the old explicit two-destination scalar-read contract.
 * A variable name is scalar data, not an axis to rename globally. Its old
 * numeric value must survive transport even though authored height changes sign.
 * @param {object} value Old read leaf. @returns {object} Detached destination pair.
 */
function oldReadDestinations(value) {
  if(!value || !validVariableName(value.xVariable) || !validVariableName(value.yVariable)
      || value.xVariable===value.yVariable)throw new TypeError('Old position reads require distinct X and Y destinations.');
  return {xVariable:value.xVariable,yVariable:value.yVariable};
}

/** Transport an old local position read while preserving arbitrary scalar uses.
 * Native height is negative old vertical. An ordinary authored unit multiplier
 * reverses that sign at the scalar destination, with no legacy engine branch.
 * @param {object} value Old position-copy leaf, without rule envelope metadata.
 * @returns {object} Native XZ read preserving both old scalar values exactly.
 */
export function toZUpPositionReadAction(value) {
  const pair=oldReadDestinations(value);
  if(value.kind!=='copyPositionToVariables' || typeof value.nodeId!=='string' || !value.nodeId)throw new TypeError('Invalid old position read.');
  return {kind:value.kind,nodeId:value.nodeId,xVariable:pair.xVariable,zVariable:pair.yVariable,multipliers:{z:-1}};
}

/** Transport world touch destinations but never rotate canvas pixel channels.
 * This is a one-time authored admission helper, not automatic codec migration.
 * @param {object} value Old explicit touch-copy leaf.
 * @returns {object} Native world read or unchanged screen-space destination pair.
 */
export function toZUpTouchReadAction(value) {
  const pair=oldReadDestinations(value);
  if(value.kind!=='copyTouchToVariables' || !['world','screen'].includes(value.space))throw new TypeError('Invalid old touch read.');
  return value.space==='screen' ? {kind:value.kind,space:value.space,...pair}
    : {kind:value.kind,space:value.space,xVariable:pair.xVariable,zVariable:pair.yVariable,multipliers:{z:-1}};
}

/** Transport an admitted action recursively, retaining its complete envelope.
 * Call only after old-schema validation. Targets, conditions and variable names
 * are data, not coordinate names. This walker never expands preset references.
 * @param {object} value Validated old action. @returns {object} Detached action.
 */
export function toZUpAuthoredAction(value) {
  const out = structuredClone(value);
  let leaf;
  if (Z_ACTIONS.includes(value.kind)) {
    // Scalar values and variable identities do not rotate. Select the native
    // image of old depth for all reads, writes and support-plane commands.
    out.axis = 'y';
  } else if (value.kind === 'sequence') {
    out.actions = value.actions.map(toZUpAuthoredAction);
  } else if (value.kind === 'spawn') {
    out.template = toZUpAuthoredTree(value.template);
    // Offset absence matters: omitted coordinates keep the birth anchor.
    delete out.y; delete out.z;
    if (value.z !== undefined) out.y = value.z;
    if (value.y !== undefined) out.z = -value.y;
    if (value.initialVelocity !== undefined) out.initialVelocity = toZUpVector(value.initialVelocity);
  } else if (value.kind === 'push') {
    const v = toZUpVector({x:value.vx,y:value.vy,z:value.vz ?? 0});
    out.vx = v.x; out.vy = v.y; out.vz = v.z;
  } else if (['moveBy','moveTo','rotateBy','rotateTo','scaleTo','scaleBy','cancelQueuedByLabel','dropThroughOneWay'].includes(value.kind)) {
    leaf = toZUpMoveAction(value);
    for (const key of ['x','y','dx','dy']) delete out[key];
  } else if (value.kind === 'setServoTarget') leaf = toZUpServoAction(value);
  else if (['playAnimation','stopAnimation','tween'].includes(value.kind)) leaf = toZUpAnimationAction(value);
  else if (['cameraFollow','cameraStopFollowing','cameraZoomTo','cameraMoveTo','cameraShake','cameraSetOffset'].includes(value.kind)) leaf = toZUpCameraAction(value);
  else if (value.kind === 'copyPositionToVariables' || value.kind === 'copyTouchToVariables') {
    leaf = value.kind === 'copyPositionToVariables' ? toZUpPositionReadAction(value) : toZUpTouchReadAction(value);
    delete out.yVariable;
  }
  // Typed copiers may narrow fields. The detached envelope retains queue and
  // selector metadata while typed coordinates replace only their own slots.
  return leaf ? {...out,...leaf} : out;
}

/** Conjugate every local transform in an admitted authored subtree once.
 * Parent and child records both rotate, so the inherited product telescopes
 * through the same basis. Never bake world poses or invert collapsed scales.
 * Drawing pixels, tile cells, COM recipes and arbitrary scalar data stay put.
 * This is not codec admission or whole-project migration acceptance.
 * @param {object} value Validated old serialized node. @returns {object} Tree.
 */
export function toZUpAuthoredTree(value) {
  const out = {...structuredClone(value),...toZUpTransform(value)};
  if (value.behaviors !== undefined) out.behaviors = value.behaviors.map(toZUpBehavior);
  if (value.rules !== undefined) out.rules = value.rules.map(rule => ({
    ...structuredClone(rule),then:toZUpAuthoredAction(rule.then)
  }));
  if (value.jointRecipes !== undefined) out.jointRecipes = toZUpJoints(value.jointRecipes);
  out.children = value.children.map(toZUpAuthoredTree);
  return out;
}

/** Transport all admitted preset definitions, including unreferenced births.
 * Catalog order, identity and reference identity are invariant. No expansion
 * means a shared definition is transported exactly once, not once per caller.
 * @param {object[]} value Validated old catalog. @returns {object[]} Catalog.
 */
export function toZUpAuthoredPresets(value) {
  return value.map(preset => ({...structuredClone(preset),
    actions:preset.actions.map(toZUpAuthoredAction)}));
}

/** Prepare an admitted whole-envelope candidate without publishing a schema.
 * This boundary coordinates catalogs and recursive authored trees exactly once.
 * The payload deliberately lacks schemaVersion: it is not a loadable project
 * and must never be saved as schema 17 after its basis has changed.
 * Old depth-floor and Z-state extensions need an independent axis contract;
 * fail closed instead of silently reinterpreting old depth as native height.
 * @param {object} project Old project. @returns {object} Source and payload.
 */
export function prepareZUpAuthoredProject(project) {
  const accepted = validateSchema17Project(project);
  /** Walk every dormant definition and captured birth before producing output. */
  function action(value, path) {
    if (Z_ACTIONS.includes(value.kind)) throw new TypeError('Unsettled old Z-state transport at '+path);
    if (value.kind === 'sequence') value.actions.forEach((leaf,i)=>action(leaf,path+'.actions['+i+']'));
    if (value.kind === 'spawn') tree(value.template,path+'.template');
  }
  function tree(value, path) {
    if (value.behaviors?.some(behavior => behavior.groundHeight !== undefined)) {
      throw new TypeError('Unsettled old ground-height transport at '+path);
    }
    value.rules?.forEach((rule,i)=>{
      if (rule.when.kind === 'landed') throw new TypeError('Unsettled old landing transport at '+path+'.rules['+i+']');
      action(rule.then,path+'.rules['+i+'].then');
    });
    value.children.forEach((child,i)=>tree(child,path+'.children['+i+']'));
  }
  tree(accepted.world,'world');
  accepted.sequencePresets?.forEach((preset,i)=>preset.actions.forEach((leaf,j)=>action(leaf,'sequencePresets['+i+'].actions['+j+']')));
  const {schemaVersion, cameraTargetId, ...payload} = accepted;
  payload.world = toZUpAuthoredTree(accepted.world);
  payload.camera = toZUpCameraConfig(accepted);
  payload.clips = toZUpClips(accepted.clips);
  if (accepted.gravity !== undefined) payload.gravity = toZUpGravity(accepted.gravity);
  if (accepted.joints !== undefined) payload.joints = toZUpJoints(accepted.joints);
  if (accepted.sequencePresets !== undefined) payload.sequencePresets = toZUpAuthoredPresets(accepted.sequencePresets);
  return {sourceSchemaVersion:project.schemaVersion,payload};
}
