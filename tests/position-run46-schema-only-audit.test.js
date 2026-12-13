/**
 * Freeze both raw orders of the four schema-only capture adaptations.
 * Every other character, including negative-zero tokens, remains identical.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const rows=[
  {
    "old": "position-systems-before.json",
    "after": "position-run46-systems-canonical.json",
    "beforeHash": "a3379bbfca53c5fe3e0346298da588bed9ca63a22fcf91414399b7974cbcb31e",
    "afterHash": "5c0134214d3b4209954fd44065a5683e4ad3d8cc760ad46c3160901900b1b806"
  },
  {
    "old": "position-native-mechanisms-before.json",
    "after": "position-run46-native-mechanisms-canonical.json",
    "beforeHash": "5714c3127d60eb5fc55d10a73a01423f9df67bfe828e72afba03b4153bd5d1e3",
    "afterHash": "62251999c1ebcf0142a0480dd8c7f3fdb867f5b2c0501ceab107fd5605a402f6"
  },
  {
    "old": "position-native-variables-before.json",
    "after": "position-run46-native-variables-canonical.json",
    "beforeHash": "41ac99030e1a3f48f3c5687ece369b5a9a1b733ff30745525a9356f908a0c1d0",
    "afterHash": "e22421fe6843fec8bbfce67e24a908cb97225ca917ea140c58b3421a9b20f3f9"
  },
  {
    "old": "position-active-hinge-before.json",
    "after": "position-run46-active-hinge-canonical.json",
    "beforeHash": "3fd518c88f679f16569629c3eb03285c7a661d20b8aa30eef0cda0cb1a9af9b0",
    "afterHash": "9f216de67fc08b673fdcbe7f7b256193ace3dd75ed25622c9a93f9c637f1cd1c"
  }
];
for (const row of rows) test('paired raw publication capture stays exact: '+row.old,()=>{
  const before=readFileSync(new URL('./'+row.old,import.meta.url),'utf8');
  const after=readFileSync(new URL('./'+row.after,import.meta.url),'utf8');
  const digest=text=>createHash('sha256').update(text,'utf8').digest('hex');
  assert.equal(digest(before),row.beforeHash);assert.equal(digest(after),row.afterHash);
  const oldChart=after.replace(/(schemaVersion\\*":)18/g,(_,prefix)=>prefix+'17');
  assert.equal(oldChart,before,'Only the explicitly supported publication schema tokens change');
  assert.deepEqual(JSON.parse(oldChart),JSON.parse(before));
});
