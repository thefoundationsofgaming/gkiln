/**
 * Paired raw authored and canonical observations for run forty-six triage.
 * The old validator is a read-only reference. Production alone owns admission.
 * This diagnostic never edits workspace storage, oracle fixtures or deadlines.
 */
import assert from 'node:assert/strict';
import { Node } from '../src/node.js';
import { validateSchema17Project } from '../src/schema17-project-codec.js';
import { validateProject, deserializeScene, serializeScene } from '../editor/js/project.js';
import { stringifyProjectData as s } from '../src/project-json.js';

/** Independent literal basis specification for these pose-only fixtures.
 * @param {object} node Old normalized pose. @returns {object} Expected native pose.
 */
function expectedNode(node) {
  const vector=value=>({x:value.x,y:value.z,z:-value.y});
  return {...node,position:vector(node.position),rotation:vector(node.rotation),
    scale:{x:node.scale.x,y:node.scale.z,z:node.scale.y},
    children:node.children.map(expectedNode)};
}

for (const schemaVersion of [1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17]) {
  const source={...serializeScene(new Node('Scene'),'Paired authored observation'),
    kind:'gkiln-project',schemaVersion,name:'Paired authored observation',
    world:{name:'Scene',tags:[],position:{x:-0,y:3,z:-4},rotation:{x:0,y:-0,z:0.25},
      scale:{x:1,y:2,z:3},behaviors:[],rules:[],children:[
        {name:'Child',tags:[],position:{x:-7,y:2,z:-0},rotation:{x:-0,y:0,z:0},
          scale:{x:1,y:1,z:1},behaviors:[],rules:[],children:[]}]}};
  const raw=s(source),old=validateSchema17Project(source),canonical=validateProject(source);
  assert.equal(old.schemaVersion,17);assert.equal(canonical.schemaVersion,18);
  assert.deepEqual(canonical.world,expectedNode(old.world));
  assert.equal(s(source),raw);assert.notEqual(canonical.world,source.world);
  assert.equal(s(validateProject(canonical)),s(canonical));
  const resaved=serializeScene(deserializeScene(canonical,n=>new Node(n)),source.name);
  assert.deepEqual(resaved,canonical);
  console.log('GKILN_PAIRED_OBSERVATION '+s({schemaVersion,source:raw,
    frozenBefore:s(old),canonicalAfter:s(canonical),resaved:s(resaved)}));
}
