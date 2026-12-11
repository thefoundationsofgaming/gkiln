/**
 * The editor's small serverless share door. Export delegates to the existing
 * all-or-nothing download control; links use exactly the same export text.
 */
import { makePlayLink, LINK_BYTES } from './sharing.js';

/** Mount once outside the remounted authoring main, with live state callbacks.
 * @param {Document} doc Existing shell DOM.
 * @param {object} options Existing exporter and complete project text getter.
 * @returns {Function} Remove the share surface and its listeners.
 */
export function mountShareDialog(doc, { getText, download, editorURL, clipboard = globalThis.navigator?.clipboard }) {
  const controller = new AbortController(), signal = controller.signal;
  const command = doc.createElement('button');
  command.type = 'button'; command.textContent = 'Share';
  const menu = doc.querySelector('[data-command="project-export"]');
  menu.after(command);
  const dialog = doc.createElement('dialog');
  dialog.setAttribute('aria-labelledby', 'share-title');
  // Only fixed house markup enters HTML. Project names never do.
  dialog.innerHTML = '<h2 id="share-title">Share game</h2><p>A shared game is an open book. Anyone with the file or link can open and inspect the whole project.</p><p>Links carry up to '+LINK_BYTES+' bytes of project JSON. Larger games use the file.</p><button type="button" id="share-file">Download game file</button> <button type="button" id="share-link">Copy play link</button><p id="share-status" role="status"></p><button type="button" id="share-close">Close</button>';
  doc.body.append(dialog);
  const message = dialog.querySelector('#share-status'), copy = dialog.querySelector('#share-link');
  command.addEventListener('click', () => { message.textContent = ''; dialog.showModal(); }, { signal });
  dialog.querySelector('#share-close').addEventListener('click', () => dialog.close(), { signal });
  dialog.querySelector('#share-file').addEventListener('click', () => { download(); }, { signal });
  copy.addEventListener('click', async () => {
    copy.disabled = true;
    try {
      const link = await makePlayLink(getText(), editorURL);
      if (!clipboard?.writeText) throw new Error('Clipboard access is unavailable. Download the game file instead.');
      await clipboard.writeText(link);
      message.textContent = 'Play link copied. Anyone with this link can extract the complete project.';
    } catch (error) { message.textContent = error.message; }
    finally { copy.disabled = false; }
  }, { signal });
  return () => { controller.abort(); command.remove(); dialog.remove(); };
}
