/**
 * Deterministic JSON for detached, JSON-ready project data.
 * Native signed zero is data: JSON.parse accepts -0, while the platform writer
 * otherwise emits 0. Keep the numeric token without changing schemas, strings,
 * key order, indentation or any nonzero arithmetic. Callers supply plain data
 * with no getters or stateful toJSON hooks, as produced by project validation.
 */

/** Write standard JSON while retaining each negative-zero number exactly.
 * @param {*} value Detached JSON-ready data.
 * @param {number|string} [space] Standard JSON indentation.
 * @returns {string|undefined} JSON text with ordinary parse semantics.
 */
export function stringifyProjectData(value, space) {
  const ordinary = JSON.stringify(value, null, space);
  if (ordinary === undefined) return ordinary;
  // Pick a complete encoded string token absent from the original JSON. This
  // avoids confusing an authored string, including escaped text, with a number.
  let marker = '\u0000gkiln-negative-zero';
  while (ordinary.includes(JSON.stringify(marker))) marker += ':';
  const token = JSON.stringify(marker);
  const encoded = JSON.stringify(value, (_key, item) => Object.is(item, -0) ? marker : item, space);
  // Replace only our complete tokens. No parsed number is normalized afterward.
  return encoded.split(token).join('-0');
}
