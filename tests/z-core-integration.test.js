/**
 * Canonical integration admission contracts. The frozen fixture is read, never
 * rewritten. CI executes these through the repository's ordinary test command.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { integrateZUpVelocity } from '../src/systems/movement.js';
import { composeZUpWorldTransform, worldTransformAffine } from '../src/transform.js';

/** Frozen pre-run composition. Never delegate oracle arithmetic to production. */
function frozenCompose(p,t) {
  const [a,b,c,d,x,y]=p, u=Math.cos(t.rotation.z),v=Math.sin(t.rotation.z);
  const m=[(a*u+c*v)*t.scale.x,(b*u+d*v)*t.scale.x,
    (c*u-a*v)*t.scale.y,(d*u-b*v)*t.scale.y,
    a*t.position.x+c*t.position.y+x,b*t.position.x+d*t.position.y+y];
  m.z=(p.z ?? 0)+(p.scaleZ ?? 1)*t.position.z;
  m.scaleZ=(p.scaleZ ?? 1)*t.scale.z;
  return m;
}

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
      const oldWorld = frozenCompose(oldParent,{...local,position:p});
      const canonicalWorld = composeZUpWorldTransform(canonicalParent,{...transform(local),position:q});
      assert.deepEqual(canonicalWorld,worldTransformAffine(oldWorld));
    }
    oldParent = frozenCompose(oldParent,{...local,position:p});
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

/** Build ballistic traces in local coordinates, then inspect real affine output. */
function arc(parent) {
  let old = {x:3,y:-20,z:7}, canonical = basis(old);
  const drift = {vx:2.5,vy:-12,vz:0.75};
  const rows = [];
  for (let frame=0;frame<240;frame++) {
    // Old downward acceleration becomes canonical negative-Z acceleration.
    drift.vy += 9.8*(1/60);
    old = oldStep(old,drift,1/60);
    canonical = integrateZUpVelocity(canonical,velocity(drift),1/60);
    assert.deepEqual(canonical,basis(old));
    const local = {position:old,rotation:{z:0.2},scale:{x:1.5,y:-0.75,z:2}};
    const actual = composeZUpWorldTransform(worldTransformAffine(parent),{...transform(local),position:canonical});
    assert.deepEqual(actual,worldTransformAffine(frozenCompose(parent,local)));
    rows.push({...canonical});
  }
  return rows;
}

test('canonical nonzero-Z arcs repeat all 240 steps with parent and nested reflection', () => {
  let parent = [1,0,0,1,0,0];
  for (const angle of [0,0.7,-0.4]) {
    parent = frozenCompose(parent,{position:{x:12,y:-8,z:4},
      rotation:{z:angle},scale:{x:-1.2,y:0.8,z:2}});
    const first = arc(parent);
    assert.deepEqual(first,arc(parent));
    assert.ok(first[0].z>20);
    assert.ok(first.at(-1).z<20);
    assert.ok(first.some((p,i) => i>0 && p.z<first[i-1].z));
  }
});

test('canonical integration leaves frozen inputs intact and optional depth unaddressed', () => {
  const p = Object.freeze({x:3,y:-0,z:24});
  const v = Object.freeze({vx:2,vz:5});
  const next = integrateZUpVelocity(p,v,1/60);
  assert.ok(Object.is(next.y,-0));
  assert.deepEqual(p,{x:3,y:-0,z:24});
  assert.deepEqual(v,{vx:2,vz:5});
  assert.notEqual(next,p);
});
