/**
 * Lossless triage telemetry for unchanged assertion failures and test outcomes.
 * Report observations only. Never repair scheduling, deadlines or assertions.
 */
import { stringifyProjectData } from '../src/project-json.js';

/** Copy enumerable data and Error own fields without dropping signed zero.
 * @param {unknown} value Test event data. @param {WeakSet} seen Cycle guard.
 * @returns {unknown} A detached diagnostic record, not a replacement oracle.
 */
function observe(value, seen = new WeakSet()) {
  if (!value || typeof value !== 'object') return value;
  if (seen.has(value)) return '[circular diagnostic reference]';
  seen.add(value);
  const out = Array.isArray(value) ? [] : {};
  for (const key of Object.getOwnPropertyNames(value)) {
    if (Array.isArray(value) && key === 'length') continue;
    out[key] = observe(value[key], seen);
  }
  seen.delete(value);
  return out;
}

/** Preserve both raw orders and observations on a real test failure.
 * @param {AsyncIterable} events Native test runner events.
 * @yields {string} Lossless event lines suitable for immutable CI evidence.
 */
export default async function* report(events) {
  for await (const event of events) {
    if (event.type === 'test:fail') {
      yield 'GKILN_TRIAGE_FAILURE ' + stringifyProjectData(observe(event.data)) + String.fromCharCode(10);
    } else if (event.type === 'test:pass') {
      yield 'GKILN_TRIAGE_PASS ' + stringifyProjectData({name:event.data.name,
        file:event.data.file,line:event.data.line,column:event.data.column}) + String.fromCharCode(10);
    } else if (event.type === 'test:summary' || event.type === 'test:diagnostic') {
      yield 'GKILN_TRIAGE_SUMMARY ' + stringifyProjectData(observe(event.data)) + String.fromCharCode(10);
    }
  }
}
