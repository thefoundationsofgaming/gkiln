/**
 * Independent-depth authored transport contracts.
 * These are candidate admission proofs, not a native runtime or migration gate.
 * The ordinary Actions test command executes them with every standing test.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { toZUpBehavior } from '../src/z-up-authored.js';
import { toZUpVector } from '../src/z-up-basis.js';
import { integrateZUpVelocity, copyBehavior } from '../src/systems/movement.js';

for (const kind of ['drift','bounce']) {
  test('typed '+kind+' transports independent depth without dropping accepted velocity', () => {
    for (const vz of [-19,19,-0,0,Number.MIN_VALUE]) {
      const source=Object.freeze({kind,vx:7,vy:-11,vz});
      const actual=toZUpBehavior(source);
      assert.deepEqual(actual,{kind,vx:7,vy:vz,vz:11});
      actual.vy=99;
      assert.ok(Object.is(source.vz,vz));
      assert.deepEqual(copyBehavior(source),source);
    }
  });

  test('typed '+kind+' depth transport preserves 240 exact canonical integration steps', () => {
    for (const vz of [-0.125,0.125]) {
      const source=Object.freeze({kind,vx:7.0710678118654755,vy:-2.75,vz});
      const velocity=toZUpBehavior(source);
      let old={x:13,y:-21,z:8}, canonical=toZUpVector(old);
      for (let frame=0;frame<240;frame++) {
        const dt=1/60;
        // Freeze the published chart arithmetic independently of the transporter.
        old={x:old.x+source.vx*dt,y:old.y+source.vy*dt,z:old.z+source.vz*dt};
        canonical=integrateZUpVelocity(canonical,velocity,dt);
        assert.deepEqual(canonical,toZUpVector(old));
      }
    }
  });

  test('typed '+kind+' depth transport retains finite validation before output', () => {
    for (const vz of [NaN,Infinity,-Infinity,'3',null]) {
      const source=Object.freeze({kind,vx:1,vy:2,vz});
      assert.equal(copyBehavior(source),null);
      assert.throws(()=>toZUpBehavior(source),TypeError);
    }
  });
}

test('typed linear transport keeps the existing absent-depth output contract', () => {
  for (const kind of ['drift','bounce']) {
    const source=Object.freeze({kind,vx:3,vy:4});
    assert.deepEqual(toZUpBehavior(source),{kind,vx:3,vy:0,vz:-4});
    assert.equal(Object.hasOwn(source,'vz'),false);
  }
});

test('typed linear transport retains conjugated signed zero on all velocity axes', () => {
  for (const kind of ['drift','bounce']) for (const vx of [0,-0]) {
    for (const vy of [0,-0]) for (const vz of [0,-0]) {
      const source=Object.freeze({kind,vx,vy,vz});
      const actual=toZUpBehavior(source);
      assert.ok(Object.is(actual.vx,vx));
      assert.ok(Object.is(actual.vy,vz));
      assert.ok(Object.is(actual.vz,-vy));
    }
  }
});
