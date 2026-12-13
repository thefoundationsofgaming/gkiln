/**
 * Frozen preconversion characterization for the Z core migration gate.
 * This file does not implement or claim the Z runtime. Keep the authored source
 * and measured samples immutable when a later migration changes axis names.
 * Compare the converted world in the old display frame at that future gate.
 *
 * Position surfaces audited before writing this fixture: transforms, hierarchy,
 * movement, gravity, glides, rules, spawn, presets, servos, joints, colliders,
 * COM, sleep, camera, rendering, input, animation, tiles, editor manipulation,
 * variable bridges, project history, persistence and sharing.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { Node } from '../src/node.js';
import { deserializeScene, serializeScene, exportFile } from '../editor/js/project.js';
import { createKeyState } from '../src/key-state.js';
import { stepPlay } from '../src/play-step.js';
import { packProject, unpackProject, readSharedProject } from '../editor/js/sharing.js';

// Exact browser bytes, not a reserialized imitation. Stored schema predates the
// current codec. Mere page loading must not silently overwrite this workspace.
const original = "{\"kind\":\"gkiln-project\",\"schemaVersion\":12,\"variables\":[],\"editorSettings\":{\"snapEnabled\":true,\"gridSize\":10,\"rotationStep\":15,\"gridType\":\"square\",\"nodeSnapThreshold\":6},\"playSettings\":{\"cameraSmoothing\":0,\"defaultPlayZoom\":1},\"sounds\":[],\"assets\":[],\"name\":\"Oriented collision proof\",\"world\":{\"name\":\"Scene\",\"tags\":[],\"position\":{\"x\":0,\"y\":0,\"z\":0},\"rotation\":{\"x\":0,\"y\":0,\"z\":0},\"scale\":{\"x\":1,\"y\":1,\"z\":1},\"behaviors\":[],\"rules\":[],\"children\":[{\"name\":\"Wall\",\"tags\":[],\"position\":{\"x\":200,\"y\":200,\"z\":0},\"rotation\":{\"x\":0,\"y\":0,\"z\":0.7853981633974483},\"scale\":{\"x\":1,\"y\":1,\"z\":1},\"shape\":{\"kind\":\"rect\",\"w\":100,\"h\":10,\"color\":\"#ca8766\"},\"behaviors\":[],\"id\":\"e7f2f149-bf5e-4184-8228-d0a121309a8e\",\"rules\":[{\"id\":\"da05ed7e-5787-4ad5-86bc-3e2424fce36c\",\"when\":{\"kind\":\"overlapBegins\",\"name\":\"\"},\"then\":{\"kind\":\"changeColor\",\"color\":\"#00ff00\"}}],\"children\":[]},{\"name\":\"Slider\",\"tags\":[],\"position\":{\"x\":150.50252531694167,\"y\":164.64466094067262,\"z\":0},\"rotation\":{\"x\":0,\"y\":0,\"z\":0},\"scale\":{\"x\":1,\"y\":1,\"z\":1},\"shape\":{\"kind\":\"circle\",\"r\":5,\"color\":\"#7fae9b\"},\"behaviors\":[{\"kind\":\"drift\",\"vx\":7.0710678118654755,\"vy\":7.0710678118654755}],\"id\":\"74bf8875-371e-415c-9a25-701716bedabf\",\"rules\":[],\"children\":[]},{\"name\":\"Corner pass\",\"tags\":[],\"position\":{\"x\":245,\"y\":205,\"z\":0},\"rotation\":{\"x\":0,\"y\":0,\"z\":0},\"scale\":{\"x\":1,\"y\":1,\"z\":1},\"shape\":{\"kind\":\"circle\",\"r\":5,\"color\":\"#7fae9b\"},\"behaviors\":[],\"id\":\"bb4fb065-d849-4b3e-aa31-7e12cdf9c94d\",\"rules\":[],\"children\":[]}]}}";
const goldenProject = {
  "kind": "gkiln-project",
  "schemaVersion": 17,
  "clips": [],
  "ui": [],
  "variables": [],
  "editorSettings": {
    "snapEnabled": true,
    "gridSize": 10,
    "rotationStep": 15,
    "gridType": "square",
    "nodeSnapThreshold": 6
  },
  "playSettings": {
    "cameraSmoothing": 0,
    "defaultPlayZoom": 1
  },
  "camera": {
    "enabled": false,
    "followTarget": null,
    "smoothingX": 0,
    "smoothingY": 0,
    "offsetX": 0,
    "offsetY": 0,
    "zoom": 1,
    "bounds": null,
    "shake": {
      "strength": 8,
      "duration": 0.3,
      "seed": 1
    }
  },
  "sounds": [],
  "assets": [],
  "name": "Oriented collision proof",
  "world": {
    "name": "Scene",
    "tags": [],
    "position": {
      "x": 0,
      "y": 0,
      "z": 0
    },
    "rotation": {
      "x": 0,
      "y": 0,
      "z": 0
    },
    "scale": {
      "x": 1,
      "y": 1,
      "z": 1
    },
    "behaviors": [],
    "rules": [],
    "children": [
      {
        "name": "Wall",
        "tags": [],
        "position": {
          "x": 200,
          "y": 200,
          "z": 0
        },
        "rotation": {
          "x": 0,
          "y": 0,
          "z": 0.7853981633974483
        },
        "scale": {
          "x": 1,
          "y": 1,
          "z": 1
        },
        "shape": {
          "kind": "rect",
          "w": 100,
          "h": 10,
          "color": "#ca8766"
        },
        "behaviors": [],
        "id": "e7f2f149-bf5e-4184-8228-d0a121309a8e",
        "rules": [
          {
            "id": "da05ed7e-5787-4ad5-86bc-3e2424fce36c",
            "when": {
              "kind": "overlapBegins",
              "name": ""
            },
            "then": {
              "kind": "changeColor",
              "color": "#00ff00"
            }
          }
        ],
        "children": []
      },
      {
        "name": "Slider",
        "tags": [],
        "position": {
          "x": 150.50252531694167,
          "y": 164.64466094067262,
          "z": 0
        },
        "rotation": {
          "x": 0,
          "y": 0,
          "z": 0
        },
        "scale": {
          "x": 1,
          "y": 1,
          "z": 1
        },
        "shape": {
          "kind": "circle",
          "r": 5,
          "color": "#7fae9b"
        },
        "behaviors": [
          {
            "kind": "drift",
            "vx": 7.0710678118654755,
            "vy": 7.0710678118654755
          }
        ],
        "id": "74bf8875-371e-415c-9a25-701716bedabf",
        "rules": [],
        "children": []
      },
      {
        "name": "Corner pass",
        "tags": [],
        "position": {
          "x": 245,
          "y": 205,
          "z": 0
        },
        "rotation": {
          "x": 0,
          "y": 0,
          "z": 0
        },
        "scale": {
          "x": 1,
          "y": 1,
          "z": 1
        },
        "shape": {
          "kind": "circle",
          "r": 5,
          "color": "#7fae9b"
        },
        "behaviors": [],
        "id": "bb4fb065-d849-4b3e-aa31-7e12cdf9c94d",
        "rules": [],
        "children": []
      }
    ]
  }
};
// Observed through the real shared runtime on Pages on December 11, 2026.
// These are state observations, not a visual canvas acceptance claim.
const goldenTrace = [
  {
    "frame": 0,
    "nodes": [
      {
        "name": "Wall",
        "position": {
          "x": 200,
          "y": 200,
          "z": 0
        },
        "color": "#ca8766",
        "drift": null
      },
      {
        "name": "Slider",
        "position": {
          "x": 150.50252531694167,
          "y": 164.64466094067262,
          "z": 0
        },
        "color": "#7fae9b",
        "drift": {
          "kind": "drift",
          "vx": 7.0710678118654755,
          "vy": 7.0710678118654755
        }
      },
      {
        "name": "Corner pass",
        "position": {
          "x": 245,
          "y": 205,
          "z": 0
        },
        "color": "#7fae9b",
        "drift": null
      }
    ]
  },
  {
    "frame": 1,
    "nodes": [
      {
        "name": "Wall",
        "position": {
          "x": 200,
          "y": 200,
          "z": 0
        },
        "color": "#ca8766",
        "drift": null
      },
      {
        "name": "Slider",
        "position": {
          "x": 150.62037644713942,
          "y": 164.76251207087037,
          "z": 0
        },
        "color": "#7fae9b",
        "drift": {
          "kind": "drift",
          "vx": 7.0710678118654755,
          "vy": 7.0710678118654755
        }
      },
      {
        "name": "Corner pass",
        "position": {
          "x": 245,
          "y": 205,
          "z": 0
        },
        "color": "#7fae9b",
        "drift": null
      }
    ]
  },
  {
    "frame": 30,
    "nodes": [
      {
        "name": "Wall",
        "position": {
          "x": 200,
          "y": 200,
          "z": 0
        },
        "color": "#ca8766",
        "drift": null
      },
      {
        "name": "Slider",
        "position": {
          "x": 154.03805922287415,
          "y": 168.1801948466051,
          "z": 0
        },
        "color": "#7fae9b",
        "drift": {
          "kind": "drift",
          "vx": 7.0710678118654755,
          "vy": 7.0710678118654755
        }
      },
      {
        "name": "Corner pass",
        "position": {
          "x": 245,
          "y": 205,
          "z": 0
        },
        "color": "#7fae9b",
        "drift": null
      }
    ]
  },
  {
    "frame": 60,
    "nodes": [
      {
        "name": "Wall",
        "position": {
          "x": 200,
          "y": 200,
          "z": 0
        },
        "color": "#00ff00",
        "drift": null
      },
      {
        "name": "Slider",
        "position": {
          "x": 157.57359312880664,
          "y": 171.7157287525376,
          "z": 0
        },
        "color": "#7fae9b",
        "drift": {
          "kind": "drift",
          "vx": 7.0710678118654755,
          "vy": 7.0710678118654755
        }
      },
      {
        "name": "Corner pass",
        "position": {
          "x": 245,
          "y": 205,
          "z": 0
        },
        "color": "#7fae9b",
        "drift": null
      }
    ]
  },
  {
    "frame": 90,
    "nodes": [
      {
        "name": "Wall",
        "position": {
          "x": 200,
          "y": 200,
          "z": 0
        },
        "color": "#00ff00",
        "drift": null
      },
      {
        "name": "Slider",
        "position": {
          "x": 161.10912703473912,
          "y": 175.25126265847007,
          "z": 0
        },
        "color": "#7fae9b",
        "drift": {
          "kind": "drift",
          "vx": 7.0710678118654755,
          "vy": 7.0710678118654755
        }
      },
      {
        "name": "Corner pass",
        "position": {
          "x": 245,
          "y": 205,
          "z": 0
        },
        "color": "#7fae9b",
        "drift": null
      }
    ]
  },
  {
    "frame": 120,
    "nodes": [
      {
        "name": "Wall",
        "position": {
          "x": 200,
          "y": 200,
          "z": 0
        },
        "color": "#00ff00",
        "drift": null
      },
      {
        "name": "Slider",
        "position": {
          "x": 164.6446609406716,
          "y": 178.78679656440255,
          "z": 0
        },
        "color": "#7fae9b",
        "drift": {
          "kind": "drift",
          "vx": 7.0710678118654755,
          "vy": 7.0710678118654755
        }
      },
      {
        "name": "Corner pass",
        "position": {
          "x": 245,
          "y": 205,
          "z": 0
        },
        "color": "#7fae9b",
        "drift": null
      }
    ]
  }
];
const make = name => new Node(name);

/** Run disposable data through the production passes, including zero-time start.
 * No wall clock, renderer, physics substitute or browser storage participates.
 * @param {object|string} project Authored data. @returns {object[]} Frame trace.
 */
function trace(project) {
  const world = deserializeScene(project, make);
  // Public admission already selected and transported the authored chart once.
  let keys = createKeyState();
  const frames = [];
  for (let frame = 0; frame <= 120; frame++) {
    keys = stepPlay(world, frame === 0 ? 0 : 1/60, {
      first: frame === 0, keys, schedule: () => {}, camera: () => {},
    });
    frames.push({frame, nodes:world.children.map(node => ({
      name:node.name, position:{x:node.transform.position.x,y:-node.transform.position.z,z:node.transform.position.y}, color:node.shape?.color,
      drift:node.behaviors?.drift ? {kind:node.behaviors.drift.kind,vx:node.behaviors.drift.vx,vy:-node.behaviors.drift.vz} : null,
    }))});
  }
  return frames;
}
// Compare the current envelope without rewriting frozen fixture bytes or traces.
// Native camera channel defaults are neutral data, not a schema migration.
/** Independently state the frozen fixture's basis, without using transport code.
 * @param {object} node Frozen authored node. @returns {object} Canonical oracle.
 */
function canonicalFixtureNode(node) {
  const vector = value => ({x:value.x,y:value.z,z:-value.y});
  return {...node,position:vector(node.position),rotation:vector(node.rotation),
    scale:{x:node.scale.x,y:node.scale.z,z:node.scale.y},
    behaviors:node.behaviors.map(behavior=>behavior.kind==='drift'
      ? {kind:'drift',vx:behavior.vx,vy:behavior.vz??0,vz:-behavior.vy} : {...behavior}),
    children:node.children.map(canonicalFixtureNode)};
}
/** The frozen old bytes stay old. Only their explicit expected chart changes. */
const currentEnvelope = project => ({...project,schemaVersion:18,
  world:canonicalFixtureNode(project.world),camera:{...project.camera,
    smoothingY:project.camera.smoothingZ??0,smoothingZ:project.camera.smoothingY,
    offsetY:project.camera.offsetZ??0,offsetZ:-project.camera.offsetY,pitch:0}});
const selected = frames => frames.filter(row => [0,1,30,60,90,120].includes(row.frame));

test('Z migration baseline preserves exact standing workspace bytes', () => {
  assert.equal(original.length,1473);
  assert.equal(createHash('sha256').update(original,'utf8').digest('hex'),
    'beb34c1f05b5af45f188eb3a44acf340c0ca6a27bdfc817e284765f090838f8c');
  assert.equal(JSON.parse(original).schemaVersion,12);
});

test('Z migration baseline normalizes legacy data without mutating the input', () => {
  const input = JSON.parse(original), before = JSON.stringify(input);
  const current = serializeScene(deserializeScene(input,make),'Oriented collision proof');
  assert.deepEqual(current,currentEnvelope(goldenProject));
  assert.equal(JSON.stringify(input),before);
  assert.equal(goldenProject.schemaVersion,17);
});

test('Z migration baseline matches measured Wall Slider Corner state samples', () => {
  assert.deepEqual(selected(trace(goldenProject)),goldenTrace);
  assert.deepEqual(selected(trace(original)),goldenTrace);
});

test('Z migration baseline repeats every fixed step exactly on disposable worlds', () => {
  const before = JSON.stringify(goldenProject);
  assert.deepEqual(trace(goldenProject),trace(goldenProject));
  assert.equal(JSON.stringify(goldenProject),before);
});

test('Z migration baseline codec round trip preserves every fixed-step state', () => {
  const root = deserializeScene(goldenProject,make);
  assert.deepEqual(trace(exportFile('Oriented collision proof',root)),trace(goldenProject));
});

test('Z migration baseline packed player data preserves the same runtime trace', async () => {
  const text = JSON.stringify(goldenProject);
  for (const Compression of [null,globalThis.CompressionStream]) {
    const packed = await packProject(text,{Compression});
    const project = await unpackProject(packed);
    assert.deepEqual(project,currentEnvelope(goldenProject));
    assert.deepEqual(trace(project),trace(goldenProject));
  }
  // Unknown schema rejection remains strict after canonical support shipped.
  assert.throws(() => readSharedProject(JSON.stringify({...goldenProject,schemaVersion:19})));
});
