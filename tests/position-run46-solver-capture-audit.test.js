/**
 * Retain both outer capture orders while the real public door owns transport.
 * Independent canonical force and contact frames must remain bit exact.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {stringifyProjectData as s} from '../src/project-json.js';
const rows=[
  [
    {
      "path": "position-canonical-forces.json",
      "hash": "fbb6ea61752ca1bf435767e221d14a17fef28c51952bf2d3a67cb08ef2e78aa5"
    },
    {
      "path": "position-run46-forces-canonical.json",
      "hash": "82e70a9c10498eea3aa4dfbaaef655828ecba23814f4a5108c742fd50e048356"
    }
  ],
  [
    {
      "path": "position-canonical-joints.json",
      "hash": "21aad12cb516bb9d3f0443c27d5298f7b29e8c3225123445e546888cde77a2ab"
    },
    {
      "path": "position-run46-joints-canonical.json",
      "hash": "55c8d59ab4184a36c48e783c4994d99b104820c08efc1c03debf40a35bd24b9b"
    }
  ]
];
for(const row of rows)test('public solver capture preserves independent canonical frames: '+row[0].path,()=>{
  const texts=row.map(entry=>{const raw=readFileSync(new URL('./'+entry.path,import.meta.url),'utf8');assert.equal(createHash('sha256').update(raw).digest('hex'),entry.hash);return raw;});
  const before=JSON.parse(texts[0]),after=JSON.parse(texts[1]);
  const oldCases=before.cases||[before],newCases=after.cases||[after];
  assert.equal(newCases.length,oldCases.length);
  for(let i=0;i<newCases.length;i++){const old=oldCases[i],now=newCases[i];
    // Source text and independent numerical oracles are never recaptured.
    assert.equal(now.old.raw,old.old.raw);
    assert.equal(s(now.canonical.before),s(old.canonical.before));
    assert.equal(s(now.canonical.runtime),s(old.canonical.runtime));
    assert.equal(now.canonicalRuntimeMatch,true);
    assert.equal(s(now.old.runtime),s(now.canonical.runtime));
    assert.equal(now.old.saved,now.canonical.saved);
  }
});
