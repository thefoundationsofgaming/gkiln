/**
 * Shared bounded content snapshots for imported and retained drawing assets.
 * This leaf module has no catalog or drawing imports, avoiding a dependency
 * cycle when both replacement and live painting preserve previous content.
 * @param {object} asset Stable catalog record, validated by the caller.
 * @returns {void} Appends a detached snapshot and drops the oldest above ten.
 */
export function rememberAssetSnapshot(asset) {
  const { name, dataURL, drawing } = asset;
  const snapshot = { name, dataURL,
    ...(drawing !== undefined && { drawing: structuredClone(drawing) }) };
  asset.versions = [...(asset.versions ?? []), snapshot].slice(-10);
}
