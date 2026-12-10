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

/** Accept only finite numbers or literal strings, including empty text. */
function validValue(type, value) {
  return type === 'string' ? typeof value === 'string' : type === 'number' && Number.isFinite(value);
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
 * Type is fixed at creation; strings default to empty text, numbers to zero.
 * @param {object} root Project root. @param {string} name Unique legal name.
 * @param {number|string} [start] Literal starting value, never coerced.
 * @param {string} [type='number'] Number or string. @returns {boolean} Accepted.
 */
export function createVariable(root, name, start, type = 'number') {
  if (start === undefined) start = type === 'string' ? '' : 0;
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

/** Visit attached data and captured spawn templates when a name changes. */
function references(node, oldName, newName) {
  if (node.shape?.kind === 'text') {
    node.shape.template = node.shape.template.replace(/\{([^{}]+)\}/g,
      (whole, name) => name === oldName ? '{' + newName + '}' : whole);
  }
  for (const rule of node.rules ?? []) {
    for (const field of [rule.then, ...(rule.conditions ?? []).flatMap(entry => entry.kind === 'group' ? entry.conditions : [entry])]) {
      if (field.variable === oldName) field.variable = newName;
      if (field.kind === 'appendVariable') field.value = field.value.replace(/\{([^{}]+)\}/g,
        (whole, name) => name === oldName ? '{' + newName + '}' : whole);
    }
    if (rule.then.kind === 'spawn') references(rule.then.template, oldName, newName);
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
 * Append text using current values at this exact firing, never a cached template.
 * Known number targets and nonstring inputs throw before any session write.
 * Unknown variables fail closed. Unknown tokens stay literal, as in text nodes.
 * @param {object} root Play root. @param {string} name String variable name.
 * @param {string} text Brace template. @returns {boolean} Whether written.
 */
export function appendVariable(root, name, text) {
  const type = variableType(root, name);
  if (type && type !== 'string') throw new TypeError('Append requires a string variable: ' + name);
  if (typeof text !== 'string') throw new TypeError('Append requires text.');
  if (!type) return false;
  return setVariable(root, name, getVariable(root, name) + interpolateText(text, root));
}

/**
 * Detached action data for both authoring paths. Supply type for a string set.
 * @param {string} kind Action kind. @param {string} variable Target name.
 * @param {number|string} value Literal. @param {string} [type='number'] Target type.
 * @returns {object|null} Data, or null for an invalid literal or operation.
 */
export function variableAction(kind, variable, value, type = 'number') {
  if (kind === 'appendVariable' && type !== 'string') throw new TypeError('Append requires a string variable: ' + variable);
  if (kind === 'changeVariable' && type === 'string') throw new TypeError('Change variable requires a number variable: ' + variable);
  if (!['setVariable', 'changeVariable', 'appendVariable'].includes(kind) || !validVariableName(variable) || !validValue(type, value)) return null;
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
  const { filter = 'name', name = '', tag = '' } = selection;
  if (!['any', 'name', 'tag'].includes(filter)) throw new TypeError('Invalid overlap filter.');
  if (filter === 'tag') {
    if (tag !== '' && !validTag(tag)) throw new TypeError('Invalid tag filter.');
    return { filter, tag };
  }
  if (filter === 'any') return { filter, name: '' };
  if (typeof name !== 'string') throw new TypeError('Invalid name filter.');
  return { name };
}

/**
 * Copy serializable conditions and one level of ALL/ANY group units.
 * Groups use {kind: 'group', mode, conditions}; empty or nested groups throw.
 * Legacy flat lists preserve their data shape and order without added fields.
 * @param {object[]} conditions Optional list. @param {boolean} insideGroup Internal depth guard.
 * @returns {object[]|undefined} Detached validated data.
 */
export function copyConditions(conditions, insideGroup = false) {
  if (conditions === undefined) return undefined;
  if (!Array.isArray(conditions)) throw new TypeError('Expected a condition list.');
  return conditions.map(condition => {
    const { kind, variable, value } = condition;
    if (kind === 'group') {
      // One level keeps the visual list legible. Empty units are authoring errors.
      if (insideGroup || !Array.isArray(condition.conditions) || !condition.conditions.length) {
        throw new TypeError('Groups require conditions and cannot contain groups.');
      }
      return { kind, mode: conditionMode(condition.mode), conditions: copyConditions(condition.conditions, true) };
    }
    if (['isTouching', 'isNotTouching'].includes(kind)) return { kind, ...copyOverlapFilter(condition) };
    if (!(kind === 'isExactly' ? typeof value === 'string' : ['exactly', 'atLeast', 'atMost'].includes(kind) && Number.isFinite(value)) || !validVariableName(variable)) {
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
  if (then.kind === 'appendVariable') {
    const type = variableType(root, then.variable);
    if (typeof then.value !== 'string' || (type && type !== 'string')) throw new TypeError('Append requires a string variable and text.');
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
    if (type && (condition.kind === 'isExactly' ? type !== 'string' : type !== 'number')) {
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
  conditionMode(mode);
  if (!conditions.length) return true;
  const test = condition => {
    const { kind, variable, value } = condition;
    if (kind === 'group') {
      // Malformed direct data fails closed, including empty and nested units.
      if (!condition.conditions?.length || condition.conditions.some(entry => entry.kind === 'group')) return false;
      return conditionsPass(root, condition.conditions, condition.mode, owner);
    }
    if (kind === 'isTouching') return isTouching(root, owner, condition);
    if (kind === 'isNotTouching') return !isTouching(root, owner, condition);
    const actual = getVariable(root, variable);
    if (kind === 'isExactly') return typeof actual === 'string' && actual === value;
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
