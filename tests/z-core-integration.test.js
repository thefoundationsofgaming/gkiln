/**
 * Canonical integration admission contracts. The frozen fixture is read, never
 * rewritten. CI executes these through the repository's ordinary test command.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { integrateZUpVelocity } from '../src/systems/movement.js';
import { composeZUpWorldTransform, composeWorldTransform, worldTransformAffine } from '../src/transform.js';

const frozen = readFileSync(new URL('./z-core-baseline.test.js', import.meta.url), 'utf8');
const project = JSON.parse(frozen.match(/const goldenProject = ([\s\S]*?);\n/)[1]);
const samples = JSON.parse(frozen.match(/const goldenTrace = ([\s\S]*?);\n/)[1]);
const basis = p => ({x:p.x,y:p.z,z:-p.y});
const velocity = v => ({vx:v.vx,vy:v.vz ?? 0,vz:-v.vy});
const transform = t => ({position:basis(t.position),rotation:{y:t.rotation.z},
  scale:{x:t.scale.x,y:t.scale.z,z:t.scale.y}});

/** Freeze the old expression order as an independent admission oracle. */
function oldStep(p,v,dt) {
  return {x:p.x+v.vx*dt,y:p.y+v.vy*dt,z:p.z+(v.vz ?? 0)*dt};
}

test('canonical integration reproduces every frozen standing step and selected sample', () => {
  for (const node of project.world.children) {
    let old = {...node.position}, canonical = basis(old);
    const drift = node.behaviors.find(b => b.kind === 'drift');
    for (let frame=0; frame<=120; frame++) {
      const dt = frame === 0 ? 0 : 1/60;
      if (drift) {
        old = oldStep(old,drift,dt);
        canonical = integrateZUpVelocity(canonical,velocity(drift),dt);
      }
      assert.deepEqual(canonical,basis(old));
      const sample = samples.find(s => s.frame === frame)?.nodes.find(n => n.name === node.name);
      if (sample) assert.deepEqual(canonical,basis(sample.position));
    }
  }
});

test('canonical local integration composes through the same nested affine geometry', () => {
  let oldParent = [1,0,0,1,0,0], canonicalParent = null;
  for (const [angle,sx,sy,sz] of [[0.3,2,-3,4],[-0.7,0.5,1.5,-2],[1.1,-2,0.7,3]]) {
    const local = {position:{x:13,y:-21,z:8},rotation:{z:angle},scale:{x:sx,y:sy,z:sz}};
    const drift = {vx:7.0710678118654755,vy:-2.75,vz:0.125};
    let p = local.position, q = basis(p);
    for (let frame=0;frame<=120;frame++) {
      const dt = frame === 0 ? 0 : 1/60;
      p = oldStep(p,drift,dt);
      q = integrateZUpVelocity(q,velocity(drift),dt);
      const oldWorld = composeWorldTransform(oldParent,{...local,position:p});
      const canonicalWorld = composeZUpWorldTransform(canonicalParent,{...transform(local),position:q});
      assert.deepEqual(canonicalWorld,worldTransformAffine(oldWorld));
    }
    oldParent = composeWorldTransform(oldParent,{...local,position:p});
    canonicalParent = composeZUpWorldTransform(canonicalParent,{...transform(local),position:q});
  }
});

test('canonical integration is detached and retains conjugated signed zeros', () => {
  for (const n of [0,-0,1,-1,150.50252531694167]) {
    const p = Object.freeze({x:n,y:n,z:n});
    const v = Object.freeze({vx:n,vy:n,vz:n});
    const actual = integrateZUpVelocity(basis(p),velocity(v),0);
    assert.deepEqual(actual,basis(oldStep(p,v,0)));
    assert.notEqual(actual,p);
  }
});
