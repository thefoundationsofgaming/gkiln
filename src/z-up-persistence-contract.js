/**
 * Coordinated persistence boundary shared by production and contract proofs.
 * Old authored envelopes transport once. Canonical publication uses schema 18.
 * Chart selection is persisted data. Runtime systems receive only native state.
 */
import { prepareZUpAuthoredProject } from './z-up-authored.js';
import { nativeProjectCodec } from '../editor/js/project.js';

/** Validate canonical data using the current native grammar, without transport.
 * The private envelope adapter is temporary proof scaffolding, not a stored save.
 * @param {object} project Canonical payload. @returns {object} Detached envelope.
 */
function canonicalEnvelope(project) {
  const accepted = nativeProjectCodec.validate({...project, schemaVersion:17});
  return {...accepted, schemaVersion:18};
}

/** Admit one chart, selected only by persisted schema data, never a live flag.
 * Both routes are detached. Unknown schemas still fail old admission.
 * @param {object|string} source Persisted data. @returns {object} Canonical save.
 */
export function admitPersistenceCandidate(source) {
  const project = typeof source === 'string' ? JSON.parse(source) : source;
  // A canonical save must never pass through authored basis transport again.
  if (project?.schemaVersion === 18) return canonicalEnvelope(project);
  const {payload} = prepareZUpAuthoredProject(project);
  return canonicalEnvelope(payload);
}

/** Publish native state in the canonical chart, together with candidate admission.
 * The native primitive table prevents public admission from recursing here.
 * @param {object} root Native root. @param {string} name Project name.
 * @returns {object} Detached canonical envelope.
 */
export function publishPersistenceCandidate(root, name = 'untitled') {
  return {...nativeProjectCodec.serialize(root, name), schemaVersion:18};
}

/** Exercise native construction after candidate admission, never before it.
 * The current constructor's envelope adapter performs no coordinate transport.
 * @param {object|string} source Persisted data. @param {Function} nodeFactory Factory.
 * @returns {object} Native root.
 */
export function decodePersistenceCandidate(source, nodeFactory) {
  const accepted = admitPersistenceCandidate(source);
  return nativeProjectCodec.deserialize({...accepted, schemaVersion:17}, nodeFactory);
}
