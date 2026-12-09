/**
 * Named finite numbers and text templates shared by code, rules and the editor.
 * Definitions belong to the project root. Values belong only to a play root's
 * WeakMap entry, so exporting a running world cannot leak score into its start.
 * Names are case-sensitive nonempty strings without braces or outer whitespace.
 * Node labels already accept strings; braces are reserved for interpolation.
 */
const sessions = new WeakMap();

/** @param {string} name Human-readable variable name. @returns {boolean} */
export function validVariableName(name) {
  return typeof name === 'string' && name.length > 0 && name.trim() === name && !/[{}\r\n]/.test(name);
}

/** Return detached definitions, never the mutable runtime values. */
export function listVariables(root) {
  return (root.variables ?? []).map(entry => ({ ...entry }));
}

/** Create a unique named number. Reject rather than silently coerce input. */
export function createVariable(root, name, start = 0) {
  if (!validVariableName(name) || !Number.isFinite(start) || root.variables?.some(v => v.name === name)) return false;
  (root.variables ??= []).push({ name, start });
  return true;
}

/** Change the starting value only; a running score is not a project edit. */
export function setVariableStart(root, name, start) {
  const entry = root.variables?.find(v => v.name === name);
  if (!entry || !Number.isFinite(start)) return false;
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
    for (const field of [rule.then, ...(rule.conditions ?? [])]) {
      if (field.variable === oldName) field.variable = newName;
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

/** Begin a disposable play session, always from the stored starting numbers. */
export function resetVariableValues(root) {
  sessions.set(root, new Map(listVariables(root).map(v => [v.name, v.start])));
}

/** Read a play value, or a starting value when drawing the editing workspace. */
export function getVariable(root, name) {
  const values = sessions.get(root);
  return values ? values.get(name) : root.variables?.find(v => v.name === name)?.start;
}

/** Write only known finite numbers; never mutate definitions. */
export function setVariable(root, name, value) {
  if (!Number.isFinite(value) || !root.variables?.some(v => v.name === name)) return false;
  if (!sessions.has(root)) resetVariableValues(root);
  sessions.get(root).set(name, value);
  return true;
}

/** Add a signed number through the same guarded write used by set. */
export function changeVariable(root, name, amount) {
  return Number.isFinite(amount) && setVariable(root, name, getVariable(root, name) + amount);
}

/** Detached action data for both rule authoring paths. */
export function variableAction(kind, variable, value) {
  if (!['setVariable', 'changeVariable'].includes(kind) || !validVariableName(variable) || !Number.isFinite(value)) return null;
  return { kind, variable, value };
}

/** Copy an optional AND list. Undefined preserves legacy always-true rules. */
export function copyConditions(conditions) {
  if (conditions === undefined) return undefined;
  if (!Array.isArray(conditions)) throw new TypeError('Expected a condition list.');
  return conditions.map(({ kind, variable, value }) => {
    if (!['exactly', 'atLeast', 'atMost'].includes(kind) || !validVariableName(variable) || !Number.isFinite(value)) {
      throw new TypeError('Invalid variable condition.');
    }
    return { kind, variable, value };
  });
}

/** Evaluate afresh at each firing so earlier writes in this pass are visible. */
export function conditionsPass(root, conditions = []) {
  return conditions.every(({ kind, variable, value }) => {
    const actual = getVariable(root, variable);
    if (!Number.isFinite(actual)) return false;
    return kind === 'exactly' ? actual === value : kind === 'atLeast' ? actual >= value : kind === 'atMost' && actual <= value;
  });
}

/** Compute display data without a canvas or DOM. Unknown tokens remain literal. */
export function interpolateText(template, root) {
  return template.replace(/\{([^{}]+)\}/g, (whole, name) => {
    const value = getVariable(root, name);
    return value === undefined ? whole : String(value);
  });
}
