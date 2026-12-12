import { stringifyProjectJSON } from './project-json.js';
import { listVariables, getVariable, setVariable, variableType, validVariableName, restoreCapturedVariables } from './variables.js';

/**
 * Browser-local player memory, deliberately separate from authored project data.
 * A slot is plain JSON containing every variable by value, never a world snapshot.
 * Reads happen in preparePlayerData before simulation; load only applies that
 * immutable input snapshot. Writes update it so same-frame saves and clears are
 * visible in authored action order. No network, timers or dependencies are used.
 */
export const SAVE_ACTIONS = Object.freeze(['saveToSlot', 'loadFromSlot', 'clearSlot']);
const sessions = new WeakMap();
const prefix = 'gkiln.player.';

/**
 * Resolve an existing scene-root identity. Creators of code-only worlds assign
 * root.id themselves. The editor retains the existing optional root ID field.
 * @param {object} root Project root. @returns {string} Storage prefix.
 */
export function playerDataPrefix(root) {
  if (typeof root.id !== 'string' || !root.id) throw new TypeError('Player data needs a stable project root id.');
  return prefix + encodeURIComponent(root.id) + ':';
}

/** Validate detached authored action data without resolving its string variable.
 * @param {object} action Rule leaf. @returns {object} Detached leaf.
 */
export function copySaveAction(action) {
  if (!SAVE_ACTIONS.includes(action?.kind)) throw new TypeError('Unknown player data action.');
  if (action.slotVariable !== undefined) {
    if (!validVariableName(action.slotVariable)) throw new TypeError('Slot variable needs a legal name.');
    return {kind:action.kind, slotVariable:action.slotVariable};
  }
  if (typeof action.slot !== 'string') throw new TypeError('Slot name must be text.');
  return {kind:action.kind, slot:action.slot};
}

/** Capture a literal or a string variable now, never bind it for a later frame. */
function slotName(root, slot) {
  if (typeof slot === 'string') return slot;
  if (slot && typeof slot.variable === 'string' && variableType(root,slot.variable) === 'string') return getVariable(root,slot.variable);
  throw new TypeError('Slot name requires literal text or an existing string variable.');
}

/** Report a storage failure through the host's Console adapter and fail closed. */
function failure(session, operation, error) {
  (session?.report ?? (message => console.error(message)))('Player data ' + operation + ' failed: ' + error.message);
  return false;
}

/**
 * Snapshot all project slots outside the deterministic simulation pass. Storage
 * getters, key enumeration and reads can all throw. Keep errors as input rather
 * than throwing through the frame. Dependency injection makes tests deterministic.
 * @param {object} root Play root with stable id.
 * @param {object} [options] Optional storage and diagnostic sink.
 * @returns {boolean} Whether the storage input was readable.
 */
export function preparePlayerData(root, options = {}) {
  const prior = sessions.get(root);
  const session = {slots:new Map(), report:options.report ?? prior?.report, storage:undefined, error:null};
  sessions.set(root,session);
  try {
    const base = playerDataPrefix(root);
    session.storage = Object.hasOwn(options,'storage') ? options.storage : prior?.storage ?? globalThis.localStorage;
    if (!session.storage) throw new Error('Browser storage is unavailable.');
    for (let i=0;i<session.storage.length;i++) {
      const key = session.storage.key(i);
      if (key?.startsWith(base)) session.slots.set(key.slice(base.length),session.storage.getItem(key));
    }
    return true;
  } catch (error) {session.error=error;return false;}
}

/** Require an explicit input boundary so a load never secretly reads storage. */
function ready(root) {
  const session=sessions.get(root);
  if (!session) throw new Error('Call preparePlayerData outside the simulation before using player data.');
  if (session.error) throw session.error;
  return session;
}

/**
 * Capture every current variable, including an empty set, and write plain JSON.
 * Last write wins by synchronous action order. Failed quota/security writes do
 * not update the input cache and never escape into the simulation loop.
 * @param {object} root Play root. @param {string|{variable:string}} slot Name source.
 * @returns {boolean} Whether storage accepted the complete slot.
 */
export function saveToSlot(root, slot) {
  try {
    const session=ready(root), name=encodeURIComponent(slotName(root,slot));
    const values=listVariables(root).map(entry=>({name:entry.name,type:entry.type??'number',value:getVariable(root,entry.name)}));
    // Numeric variables may carry exact native position channels, including -0.
    const raw=stringifyProjectJSON({variables:values});
    session.storage.setItem(playerDataPrefix(root)+name,raw);
    session.slots.set(name,raw);
    return true;
  } catch(error) {return failure(sessions.get(root),'save',error);}
}

/**
 * Restore the complete saved set as atomic frame writes. Newer definitions keep
 * their current values. Removed definitions stay removed, but their captured
 * runtime values remain readable through getVariable. Saved names that still
 * exist must keep their type or the entire load fails without a partial write.
 * No definition, transform, spawned node or UI state is restored.
 * @param {object} root Play root. @param {string|{variable:string}} slot Name source.
 * @returns {boolean} Applied; missing/corrupt/incompatible inputs return false.
 */
export function loadFromSlot(root, slot) {
  try {
    const session=ready(root), raw=session.slots.get(encodeURIComponent(slotName(root,slot)));
    if (raw == null) throw new Error('Slot does not exist.');
    const data=JSON.parse(raw), seen=new Set();
    if (!data || !Array.isArray(data.variables)) throw new Error('Corrupt slot variables.');
    const writes=[];
    for (const entry of data.variables) {
      if (!entry || !validVariableName(entry.name) || seen.has(entry.name)
          || !['number','string','boolean'].includes(entry.type)
          || typeof entry.value !== entry.type || entry.type==='number' && !Number.isFinite(entry.value)) throw new Error('Corrupt slot value.');
      seen.add(entry.name);
      const type=variableType(root,entry.name);
      if (type && type!==entry.type) throw new Error('Saved variable type changed: '+entry.name);
      writes.push(entry);
    }
    restoreCapturedVariables(root,writes);
    return true;
  } catch(error) {return failure(sessions.get(root),'load',error);}
}

/** Delete one slot. Missing is success. Storage failures are not success. */
export function clearSlot(root, slot) {
  try {
    const session=ready(root), name=encodeURIComponent(slotName(root,slot));
    session.storage.removeItem(playerDataPrefix(root)+name);session.slots.delete(name);
    return true;
  } catch(error) {return failure(sessions.get(root),'clear',error);}
}

/** Execute one rules leaf through exactly the same code API as scripts. */
export function executeSaveAction(root, action) {
  const slot=action.slotVariable===undefined?action.slot:{variable:action.slotVariable};
  return action.kind==='saveToSlot'?saveToSlot(root,slot):action.kind==='loadFromSlot'?loadFromSlot(root,slot):action.kind==='clearSlot'&&clearSlot(root,slot);
}

/** Read cached slot count for an honest editor test affordance, not a save browser. */
export function playerSlotCount(root) {return sessions.get(root)?.slots.size ?? 0;}

/**
 * Clear this project's slots only. The shell asks for confirmation first. This
 * operation intentionally has no workspace undo record and touches no other key.
 * @param {object} root Project root. @returns {boolean} Complete deletion.
 */
export function clearPlayerData(root) {
  try {
    const session=ready(root), base=playerDataPrefix(root);
    for (const name of [...session.slots.keys()]) {session.storage.removeItem(base+name);session.slots.delete(name);}
    return true;
  } catch(error) {return failure(sessions.get(root),'clear all',error);}
}
