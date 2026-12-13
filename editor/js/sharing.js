/**
 * Serverless sharing codec. Files remain the complete, readable project.
 * The transport header is not authored data and never changes the schema.
 * Limits apply to UTF-8 JSON bytes before compression, not character count.
 */
import { validateProject } from './project.js';
export const LINK_BYTES = 16384;
export const TOO_LARGE = 'This project is too large for a link. Download the game file instead.';
export const BAD_LINK = 'Could not load this play link. Ask the creator for a new link or game file.';
const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });
const HEADER = 10;

/** CRC detects damage in either transport, including valid-but-altered JSON. */
function checksum(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/** Admit one complete native graph for file, hash and structured-clone handoff.
 * Known-schema gating precedes graph validation. No transport may guess an old
 * basis or round-trip an object through a lossy JSON writer to gain admission.
 * @param {object} project Parsed or structured-cloned authored project.
 * @returns {object} Detached, validated graph with exact coordinate signs.
 */
export function admitSharedProject(project) {
  // The project boundary alone owns authored transport. Sharing only rejects
  // unknown schema tags, then preserves the canonical result for later Start.
  if (!Number.isInteger(project?.schemaVersion) || project.schemaVersion < 1 || project.schemaVersion > 18) throw new Error('This game uses an unsupported project schema. Ask the creator to export it from the current editor.');
  return validateProject(project);
}

/** Read portable text through the same admission used by detached preview. */
export function readSharedProject(text) {
  return admitSharedProject(JSON.parse(text));
}

/** Bound streamed output as well as input so a small compressed bomb fails closed. */
async function transform(bytes, Stream) {
  const reader = new Blob([bytes]).stream().pipeThrough(new Stream('gzip')).getReader();
  const chunks = []; let length = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      length += value.length;
      if (length > LINK_BYTES + 1024) { await reader.cancel(); throw new Error(BAD_LINK); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const result = new Uint8Array(length); let offset = 0;
  for (const chunk of chunks) { result.set(chunk, offset); offset += chunk.length; }
  return result;
}

/** Platform gzip when available; the flag records raw fallback explicitly.
 * @param {string} text Existing all-or-nothing exportFile JSON.
 * @param {object} options Injectable platform API for deterministic tests.
 * @returns {Promise<string>} Canonical base64url hash without the hash marker.
 */
export async function packProject(text, { Compression = globalThis.CompressionStream } = {}) {
  const raw = encoder.encode(text);
  if (raw.length > LINK_BYTES) throw new Error(TOO_LARGE);
  readSharedProject(text);
  const payload = Compression ? await transform(raw, Compression) : raw;
  const bytes = new Uint8Array(HEADER + payload.length);
  bytes[0] = 1; bytes[1] = Compression ? 1 : 0;
  const view = new DataView(bytes.buffer);
  view.setUint32(2, raw.length); view.setUint32(6, checksum(raw));
  bytes.set(payload, HEADER);
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

/** Reject malformed, truncated, unsupported and oversized envelopes atomically. */
export async function unpackProject(hash, { Decompression = globalThis.DecompressionStream } = {}) {
  try {
    const encoded = hash.replace(/^#/, '');
    if (!encoded || encoded.length > 24000 || !/^[A-Za-z0-9_-]+$/.test(encoded) || encoded.length % 4 === 1) throw new Error(BAD_LINK);
    const binary = atob(encoded.replaceAll('-', '+').replaceAll('_', '/'));
    const bytes = Uint8Array.from(binary, c => c.charCodeAt(0));
    const canonical = btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
    if (canonical !== encoded || bytes.length <= HEADER || bytes[0] !== 1 || bytes[1] > 1) throw new Error(BAD_LINK);
    const view = new DataView(bytes.buffer), length = view.getUint32(2);
    if (length > LINK_BYTES || !length) throw new Error(BAD_LINK);
    if (bytes[1] && !Decompression) throw new Error('This browser cannot unpack this compressed link. Ask for a game file or use a current browser.');
    const raw = bytes[1] ? await transform(bytes.subarray(HEADER), Decompression) : bytes.subarray(HEADER);
    if (raw.length !== length || checksum(raw) !== view.getUint32(6)) throw new Error(BAD_LINK);
    return readSharedProject(decoder.decode(raw));
  } catch (error) {
    if (/unsupported project schema|cannot unpack/.test(error.message)) throw error;
    throw new Error(BAD_LINK);
  }
}

/** Resolve beside editor under the actual Pages repository prefix. */
export async function makePlayLink(text, editorURL, options) {
  const url = new URL('../player/', editorURL);
  url.hash = await packProject(text, options);
  return url.href;
}
