/**
 * Project schema 2 stores one named workspace and its complete ordered world.
 * This module does not construct engine objects or touch storage until asked.
 * Rotation and scale travel with position whenever the transform supplies them.
 */
export const WORKSPACE_KEY = 'gkiln.workspace';

/** Copy a live tree into a detached, JSON-ready project envelope. */
export function serializeScene(sceneRoot, name = 'untitled') {
  function encode(node) {
    const { position, rotation, scale } = node.transform;
    return {
      name: node.name,
      position: { ...position },
      ...(rotation && { rotation: { ...rotation } }),
      ...(scale && { scale: { ...scale } }),
      ...(node.shape != null && { shape: { ...node.shape } }),
      behaviors: Object.values(node.behaviors ?? {}).map(behavior => ({ ...behavior })),
      children: node.children.map(encode),
    };
  }
  const project = { kind: 'gkiln-project', schemaVersion: 2, name, world: encode(sceneRoot) };
  return validateProject(project);
}

/** Validate the envelope and all nodes before a caller can replace a world. */
export function validateProject(project) {
  if (project?.kind !== 'gkiln-project') throw new Error('Not a gKILN project.');
  const legacy = project.schemaVersion === 1;
  if (!legacy && project.schemaVersion !== 2) {
    throw new Error('Unsupported gKILN project schema version. This editor supports schemas 1 and 2 only.');
  }
  const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const vector = value => object(value) && ['x', 'y', 'z'].every(key => Number.isFinite(value[key]));
  const positive = n => Number.isFinite(n) && n > 0;
  function validNode(node) {
    if (!object(node) || typeof node.name !== 'string' || !vector(node.position)
        || (node.rotation !== undefined && !vector(node.rotation))
        || (node.scale !== undefined && !vector(node.scale)) || !Array.isArray(node.children)) return false;
    if (node.shape !== undefined) {
      const shape = node.shape;
      if (!object(shape) || typeof shape.color !== 'string' || !/^#[0-9a-f]{6}$/i.test(shape.color)
          || !(shape.kind === 'rect' ? positive(shape.w) && positive(shape.h)
            : shape.kind === 'circle' && positive(shape.r))) return false;
    }
    if (!legacy) {
      if (!Array.isArray(node.behaviors)) return false;
      const kinds = new Set();
      for (const behavior of node.behaviors) {
        if (!object(behavior) || !['drift', 'bounce'].includes(behavior.kind)
            || !Number.isFinite(behavior.vx) || !Number.isFinite(behavior.vy)
            || kinds.has(behavior.kind)) return false;
        kinds.add(behavior.kind);
      }
    }
    return node.children.every(validNode);
  }
  if (typeof project.name !== 'string' || !validNode(project.world)) {
    throw new Error('Invalid gKILN project name or world data.');
  }
  // Schema 1 never stored behaviors. Upgrade without inventing any or mutating the input.
  if (legacy) {
    const upgrade = node => ({ ...node, behaviors: [], children: node.children.map(upgrade) });
    return { ...project, schemaVersion: 2, world: upgrade(project.world) };
  }
  return project;
}

/** Rebuild with a factory (name => Node), retaining engine prototypes. */
export function deserializeScene(json, nodeFactory) {
  const project = validateProject(typeof json === 'string' ? JSON.parse(json) : json);
  function decode(data) {
    const node = nodeFactory(data.name);
    for (const key of ['position', 'rotation', 'scale']) {
      if (data[key]) Object.assign(node.transform[key], data[key]);
    }
    if (data.shape) node.shape = { ...data.shape };
    if (data.behaviors.length) {
      node.behaviors = Object.fromEntries(data.behaviors.map(behavior => [behavior.kind, { ...behavior }]));
    }
    // Use the engine API so decoded and freshly made trees behave alike.
    for (const child of data.children) node.addChild(decode(child));
    return node;
  }
  return decode(project.world);
}

/** Produce the whole file before handing it to a download or storage. */
export function exportFile(name, sceneRoot) {
  return JSON.stringify(serializeScene(sceneRoot, name), null, 2) + '\n';
}

/** Replace one storage entry atomically; tests can inject a storage double. */
export function saveWorkspace(name, sceneRoot, storage = globalThis.localStorage) {
  storage.setItem(WORKSPACE_KEY, exportFile(name, sceneRoot));
}

/** Return validated project data, or null if no workspace is stored. */
export function loadWorkspace(storage = globalThis.localStorage) {
  const raw = storage.getItem(WORKSPACE_KEY);
  return raw === null ? null : validateProject(JSON.parse(raw));
}
