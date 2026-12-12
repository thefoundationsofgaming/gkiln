import { actionEntries } from './rule-authoring.js';
import { isTouching } from './systems/collision.js';
import { validTag } from './node.js';

/**
 * Named typed values and text templates shared by code, rules and the editor.
 * Definitions belong to the project root. Values belong only to a play root's
 * WeakMap entry, so exporting a running world cannot leak score into its start.
 * Names are case-sensitive nonempty strings without braces or outer whitespace.
 * Node labels already accept strings; braces are reserved for interpolation.
 */
const sessions = new WeakMap();

/** Missing type means number for legacy in-memory definitions as well as imports. */
export function variableType(root, name) {
  const entry = root.variables?.find(v => v.name === name);
  return entry ? entry.type ?? 'number' : undefined;
}

/** Accept finite numbers, literal strings and booleans without coercion. */
function validValue(type, value) {
  return type === 'string' || type === 'boolean' ? typeof value === type : type === 'number' && Number.isFinite(value);
}

/** Known names reject shape mismatches clearly; missing names still fail closed. */
function requireType(root, name, value, operation) {
  const type = variableType(root, name);
  if (type && typeof value !== type) throw new TypeError(operation + ': variable "' + name + '" requires ' + type + '.');
  return type;
}

/** @param {string} name Human-readable variable name. @returns {boolean} */
export function validVariableName(name) {
  return typeof name === 'string' && name.length > 0 && name.trim() === name && !/[{}\r\n]/.test(name);
}

/** Return detached definitions, never the mutable runtime values. */
export function listVariables(root) {
  return (root.variables ?? []).map(entry => ({ ...entry }));
}

/**
 * Create a typed project definition. Omitted types preserve number behavior.
 * Type is fixed at creation; strings default to empty text, booleans to false, numbers to zero.
 * @param {object} root Project root. @param {string} name Unique legal name.
 * @param {number|string|boolean} [start] Literal starting value, never coerced.
 * @param {string} [type='number'] Number, string or boolean. @returns {boolean} Accepted.
 */
export function createVariable(root, name, start, type = 'number') {
  if (start === undefined) start = type === 'string' ? '' : type === 'boolean' ? false : 0;
  if (!validVariableName(name) || !validValue(type, start) || root.variables?.some(v => v.name === name)) return false;
  (root.variables ??= []).push({ name, type, start });
  return true;
}

/** Change the starting value only; a running score is not a project edit. */
export function setVariableStart(root, name, start) {
  const entry = root.variables?.find(v => v.name === name);
  if (!entry || !validValue(requireType(root, name, start, 'Starting value'), start)) return false;
  entry.start = start;
  return true;
}

/** Walk nested entries in their authored order for reference maintenance. */
function conditionLeaves(entries) {
  return entries.flatMap(entry => entry.kind === 'group' ? conditionLeaves(entry.conditions) : [entry]);
}

/** Visit attached data and captured spawn templates when a name changes. */
function references(node, oldName, newName) {
  if (node.shape?.kind === 'text') {
    node.shape.template = node.shape.template.replace(/\{([^{}]+)\}/g,
      (whole, name) => name === oldName ? '{' + newName + '}' : whole);
  }
  for (const rule of node.rules ?? []) {
    for (const field of [...actionEntries(rule.then), ...conditionLeaves(rule.conditions ?? [])]) {
      if (field.variable === oldName) field.variable = newName;
      if (field.slotVariable === oldName) field.slotVariable = newName;
      if (field.xVariable === oldName) field.xVariable = newName;
      if (field.yVariable === oldName) field.yVariable = newName;
      if (field.zVariable === oldName) field.zVariable = newName;
      if (field.kind === 'appendVariable' && typeof field.value === 'string') field.value = field.value.replace(/\{([^{}]+)\}/g,
        (whole, name) => name === oldName ? '{' + newName + '}' : whole);
    }
    for (const action of actionEntries(rule.then)) if (action.kind === 'spawn') references(action.template, oldName, newName);
  }
  for (const child of node.children ?? []) references(child, oldName, newName);
}

/** Rename and preserve references, without serializing session state. */
export function renameVariable(root, name, replacement) {
  const entry = root.variables?.find(v => v.name === name);
  if (!entry || !validVariableName(replacement) || (replacement !== name && root.variables.some(v => v.name === replacement))) return false;
  entry.name = replacement;
  references(root, name, replacement);
  const values = sessions.get(root);
  if (values?.has(name)) { const value = values.get(name); values.delete(name); values.set(replacement, value); }
  return true;
}

/** Remove a definition. Dangling actions do nothing and conditions fail closed. */
export function removeVariable(root, name) {
  const index = root.variables?.findIndex(v => v.name === name) ?? -1;
  if (index < 0) return false;
  root.variables.splice(index, 1);
  sessions.get(root)?.delete(name);
  return true;
}

/** Begin a disposable play session, always from the stored starting values. */
export function resetVariableValues(root) {
  sessions.set(root, new Map(listVariables(root).map(v => [v.name, v.start])));
}

/** Read a play value, or a starting value when drawing the editing workspace. */
export function getVariable(root, name) {
  const values = sessions.get(root);
  return values ? values.get(name) : root.variables?.find(v => v.name === name)?.start;
}

/** Write a matching typed literal to session state, never to definitions. */
export function setVariable(root, name, value) {
  if (!validValue(requireType(root, name, value, 'Set variable'), value)) return false;
  if (!sessions.has(root)) resetVariableValues(root);
  sessions.get(root).set(name, value);
  return true;
}

/** Add a signed number through the same guarded write used by set. */
export function changeVariable(root, name, amount) {
  if (variableType(root, name) === 'string') throw new TypeError('Change variable requires a number variable: ' + name);
  return Number.isFinite(amount) && setVariable(root, name, getVariable(root, name) + amount);
}

/**
 * Append once against current session values. Strings concatenate without coercion;
 * numbers add a finite literal or a template resolving to nonblank numeric text.
 * Self references read the old value. Rejection never writes a partial result.
 * @param {object} root Play root. @param {string} name Destination variable.
 * @param {number|string} value Literal or brace template. @returns {boolean} Written.
 */
export function appendVariable(root, name, value) {
  const type = variableType(root, name);
  if (!type) return false;
  if (type === 'string' && typeof value !== 'string') throw new TypeError('Append requires text for a string variable.');
  const resolved = typeof value === 'string' ? interpolateText(value, root) : value;
  if (type === 'string') return setVariable(root, name, getVariable(root, name) + resolved);
  const amount = typeof resolved === 'number' ? resolved
    : typeof resolved === 'string' && resolved.trim() !== '' ? Number(resolved) : NaN;
  const result = getVariable(root, name) + amount;
  if (!Number.isFinite(amount) || !Number.isFinite(result)) throw new TypeError('Append requires a finite number and finite sum.');
  return setVariable(root, name, result);
}

/**
 * Check append input before template resolution. Tokens are deferred until firing;
 * static invalid text is rejected immediately. No string destination coerces numbers.
 * @param {string} type Destination type. @param {number|string} value Input.
 * @returns {boolean} Whether authoring can retain this input.
 */
export function validAppendValue(type, value) {
  if (type === 'string') return typeof value === 'string';
  return type === 'number' && (Number.isFinite(value) || typeof value === 'string'
    && ( /\{[^{}]+\}/.test(value) || value.trim() !== '' && Number.isFinite(Number(value)) ));
}

/**
 * Detached action data shared by both authoring paths. Append is addition for a
 * number destination, not a general arithmetic suite; strings keep literal text.
 * @param {string} kind Action kind. @param {string} variable Destination name.
 * @param {number|string} value Input. @param {string} [type='number'] Destination type.
 * @returns {object|null} Detached data, or null for invalid input.
 */
export function variableAction(kind, variable, value, type = 'number') {
  if (kind === 'changeVariable' && type === 'string') throw new TypeError('Change variable requires a number variable: ' + variable);
  if (!['setVariable', 'changeVariable', 'appendVariable'].includes(kind) || !validVariableName(variable)
      || !(kind === 'appendVariable' ? validAppendValue(type, value) : validValue(type, value))) return null;
  return { kind, variable, value };
}

/**
 * Normalize one whole-list mode. Empty lists remain unconditional in either mode.
 * @param {string} mode ALL or ANY. @returns {string} Validated mode.
 */
export function conditionMode(mode = 'ALL') {
  if (!['ALL', 'ANY'].includes(mode)) throw new TypeError('Invalid condition mode.');
  return mode;
}

/**
 * Copy an overlap selector shared by events and state conditions.
 * Legacy selectors without a filter field are exact names, blank meaning any.
 * @param {object} selection Input selector. @returns {object} Detached selector.
 */
export function copyOverlapFilter(selection = {}) {
  // Thresholds belong only to collision begins, never exits or contact queries.
  const strength = {};
  if (selection.kind === 'collidesWith' && selection.minImpactSpeed !== undefined) {
    if (!Number.isFinite(selection.minImpactSpeed) || selection.minImpactSpeed < 0) {
      throw new TypeError('Minimum impact speed must be finite and nonnegative.');
    }
    strength.minImpactSpeed = selection.minImpactSpeed;
  }
  const { filter = 'name', name = '', tag = '' } = selection;
  if (!['any', 'name', 'tag'].includes(filter)) throw new TypeError('Invalid overlap filter.');
  if (filter === 'tag') {
    if (tag !== '' && !validTag(tag)) throw new TypeError('Invalid tag filter.');
    return { filter, tag, ...strength };
  }
  if (filter === 'any') return { filter, name: '', ...strength };
  if (typeof name !== 'string') throw new TypeError('Invalid name filter.');
  return { name, ...strength };
}

/**
 * Copy recursive ALL/ANY entries, counting the outermost group as depth one.
 * Groups use {kind: 'group', mode, conditions}; empty groups and depth above eight throw.
 * Legacy flat lists preserve their data shape and order without added fields.
 * @param {object[]} conditions Optional list. @param {number} [depth=0] Internal ancestor group count.
 * @returns {object[]|undefined} Detached validated data.
 */
export function copyConditions(conditions, depth = 0) {
  if (conditions === undefined) return undefined;
  if (!Array.isArray(conditions)) throw new TypeError('Expected a condition list.');
  return conditions.map(condition => {
    if (!condition || typeof condition !== 'object' || Array.isArray(condition)) throw new TypeError('Invalid condition record.');
    const { kind, variable, value } = condition;
    if (kind === 'group') {
      // Bound recursion for imported data as well as visual authoring.
      if (depth >= 8) throw new TypeError('Condition groups may nest at most 8 levels.');
      if (!Array.isArray(condition.conditions) || !condition.conditions.length) throw new TypeError('Groups require at least one entry.');
      return { kind, mode: conditionMode(condition.mode), conditions: copyConditions(condition.conditions, depth + 1) };
    }
    if (['isTouching', 'isNotTouching'].includes(kind)) return { kind, ...copyOverlapFilter(condition) };
    if (!(['isExactly', 'isNotExactly'].includes(kind) ? typeof value === 'string' : ['exactly', 'atLeast', 'atMost'].includes(kind) && Number.isFinite(value)) || !validVariableName(variable)) {
      throw new TypeError('Invalid variable condition.');
    }
    return { kind, variable, value };
  });
}

/**
 * Validate known variable references at authoring and import boundaries.
 * Missing definitions remain legal dangling references with fail-closed runtime behavior.
 * @param {object} root Project definitions. @param {object} then Action.
 * @param {object[]} [conditions=[]] Conditions. @returns {void}
 * @throws {TypeError} A known variable has an incompatible operation or literal.
 */
export function validateVariableRule(root, then, conditions = []) {
  copyConditions(conditions);
  if (then.kind === 'appendVariable') {
    const type = variableType(root, then.variable);
    if (!validAppendValue(type ?? typeof then.value, then.value)) throw new TypeError('Append requires matching text or a finite numeric value or template.');
  }
  if (['setVariable', 'changeVariable'].includes(then.kind)) {
    const type = variableType(root, then.variable);
    if (type === 'string' && then.kind === 'changeVariable') throw new TypeError('Change variable requires a number variable: ' + then.variable);
    if (type) requireType(root, then.variable, then.value, 'Set variable');
  }
  for (const condition of conditions) {
    if (condition.kind === 'group') { validateVariableRule(root, { kind: 'none' }, condition.conditions); continue; }
    if (['isTouching', 'isNotTouching'].includes(condition.kind)) continue;
    const type = variableType(root, condition.variable);
    if (type && (['isExactly', 'isNotExactly'].includes(condition.kind) ? type !== 'string' : type !== 'number')) {
      throw new TypeError('Comparison does not support ' + type + ' variable: ' + condition.variable);
    }
  }
}

/**
 * Recheck at each firing so earlier writes and destroyed partners are visible.
 * Touching is state, not an event: a failed test still consumes the firing.
 * @param {object} root Play root. @param {object[]} conditions Whole list.
 * @param {string} mode ALL or ANY. @param {object} owner Rule owner.
 * @returns {boolean} Whether this firing may execute its action.
 */
export function conditionsPass(root, conditions = [], mode = 'ALL', owner) {
  try { copyConditions(conditions); } catch { return false; }
  conditionMode(mode);
  if (!conditions.length) return true;
  const test = condition => {
    const { kind, variable, value } = condition;
    if (kind === 'group') {
      // Validation above rejects malformed or overdeep direct data before evaluation.
      return conditionsPass(root, condition.conditions, condition.mode, owner);
    }
    if (kind === 'isTouching') return isTouching(root, owner, condition);
    if (kind === 'isNotTouching') return !isTouching(root, owner, condition);
    const actual = getVariable(root, variable);
    const sameText = typeof actual === 'string' && actual === value;
    if (kind === 'isExactly') return sameText;
    if (kind === 'isNotExactly') return !sameText;
    if (!Number.isFinite(actual) || !Number.isFinite(value)) return false;
    return kind === 'exactly' ? actual === value : kind === 'atLeast' ? actual >= value : kind === 'atMost' && actual <= value;
  };
  return mode === 'ANY' ? conditions.some(test) : conditions.every(test);
}

/** Compute display data without a canvas or DOM. Unknown tokens remain literal. */
export function interpolateText(template, root) {
  return template.replace(/\{([^{}]+)\}/g, (whole, name) => {
    const value = getVariable(root, name);
    return value === undefined ? whole : String(value);
  });
}

/**
 * Apply a validated saved variable set to runtime values, never definitions.
 * Saved names removed from the authored catalog remain readable through getVariable
 * for this session. Newer names keep their current values. Validation is complete
 * before this function is called, so no partial load can be observed by rules.
 * @param {object} root Play root. @param {object[]} entries Detached saved values.
 */
export function restoreCapturedVariables(root, entries) {
  if (!sessions.has(root)) resetVariableValues(root);
  for (const entry of entries) sessions.get(root).set(entry.name,entry.value);
}

/**
 * Copy a named node's local XYZ into existing numeric variables. This is an
 * explicit general-purpose rules bridge, not world persistence. Parent transforms
 * are not baked into these numbers; creators decide which frame they want to save.
 * Every selected destination and source must be valid before any value changes.
 * @param {object} root Play root. @param {string} nodeId Exact node identity.
 * @param {string} [xVariable] Optional numeric X destination.
 * @param {string} [yVariable] Optional distinct numeric depth destination.
 * @param {string} [zVariable] Optional distinct numeric height destination.
 * @returns {boolean} Whether every selected value was copied.
 */
export function copyPositionToVariables(root,nodeId,xVariable,yVariable,zVariable,multipliers) {
  let found;
  function visit(node){if(node.id===nodeId)found=node;for(const child of node.children??[])visit(child);}
  visit(root);
  const point=found?.transform?.position;
  const channels=[['x',xVariable],['y',yVariable],['z',zVariable]].filter(([,name])=>name!==undefined);
  return copyPointToVariables(root,point,channels,multipliers);
}

/** Validate the explicit position-copy leaf shared by both authoring doors. */
export function copyPositionReadAction(action) {
  if (action?.kind!=='copyPositionToVariables' || typeof action.nodeId!=='string' || !action.nodeId) {
    throw new TypeError('Copy position needs a node.');
  }
  const out={kind:action.kind,nodeId:action.nodeId},names=[];
  for(const axis of ['x','y','z']) {
    const key=axis+'Variable',name=action[key];
    if(name===undefined) continue;
    if(!validVariableName(name) || names.includes(name)) throw new TypeError('Choose distinct numeric position destinations.');
    names.push(name);out[key]=name;
  }
  if(!names.length) throw new TypeError('Choose at least one position destination.');
  const multipliers=copyReadMultipliers(action.multipliers,['x','y','z'].filter(axis=>out[axis+'Variable']!==undefined));
  return {...out,...(multipliers===undefined?{}:{multipliers})};
}

/** Detach optional read-unit multipliers for selected native data channels.
 * This is ordinary authored numeric mapping, never a schema or legacy switch.
 * @param {object|undefined} value Per-axis finite multipliers.
 * @param {string[]} axes Selected source axes.
 * @returns {object|undefined} Detached validated mapping, preserving signed zero.
 */
export function copyReadMultipliers(value,axes) {
  if(value===undefined)return undefined;
  if(!value || typeof value!=='object' || Array.isArray(value))throw new TypeError('Read multipliers must be an object.');
  const out={};
  for(const axis of Object.keys(value)) {
    if(!['x','y','z'].includes(axis) || !axes.includes(axis) || !Number.isFinite(value[axis]))throw new TypeError('Read multipliers need selected finite channels.');
    out[axis]=value[axis];
  }
  return out;
}

/** Atomically copy selected native channels into typed scalar destinations.
 * Unit conversion belongs in authored data. Validate source, mapping, products
 * and every destination before mutation, so overflow never leaves a partial copy.
 * @param {object} root World. @param {object} point Native or screen point.
 * @param {Array} channels Selected [axis,variable] pairs.
 * @param {object|undefined} multipliers Optional per-axis unit multipliers.
 * @returns {boolean} Whether the complete write set was committed.
 */
export function copyPointToVariables(root,point,channels,multipliers) {
  let factors;try{factors=copyReadMultipliers(multipliers,channels.map(([axis])=>axis));}catch{return false;}
  if(!point || !channels.length || new Set(channels.map(([,name])=>name)).size!==channels.length)return false;
  const writes=channels.map(([axis,name])=>[name,point[axis]*(factors?.[axis]??1)]);
  if(channels.some(([axis,name])=>!['x','y','z'].includes(axis) || !Number.isFinite(point[axis]) || variableType(root,name)!=='number')
      || writes.some(([,value])=>!Number.isFinite(value)))return false;
  for(const [name,value] of writes)setVariable(root,name,value);
  return true;
}
