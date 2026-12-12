import assert from 'node:assert/strict';
import test from 'node:test';
import { Transform } from '../src/transform.js';

test('defaults to the identity transform', () => {
  const transform = new Transform();
  assert.deepEqual(transform.position, { x: 0, y: 0, z: 0 });
  assert.deepEqual(transform.rotation, { x: 0, y: 0, z: 0 });
  assert.deepEqual(transform.scale, { x: 1, y: 1, z: 1 });
});

test('sets and reads every axis of position, rotation, and scale', () => {
  const transform = new Transform();
  const values = {
    position: { x: 4, y: -5, z: 6 },
    rotation: { x: Math.PI, y: -Math.PI / 2, z: Math.PI / 4 },
    scale: { x: 0, y: 2, z: 3 },
  };
  for (const [field, vector] of Object.entries(values)) {
    for (const [axis, value] of Object.entries(vector)) transform[field][axis] = value;
    assert.deepEqual(transform[field], vector);
  }
  assert.deepEqual(new Transform(values), transform);
});

test('clones all values without sharing mutable vectors', () => {
  const original = new Transform({ position: { z: 3 }, rotation: { z: 1 }, scale: { z: 2 } });
  const copy = original.clone();
  assert.deepEqual(copy, original);
  assert.notEqual(copy, original);
  for (const field of ['position', 'rotation', 'scale']) {
    assert.notEqual(copy[field], original[field]);
    copy[field].z += 10;
  }
  assert.deepEqual([original.position.z, original.rotation.z, original.scale.z], [3, 1, 2]);
});

/** Native projection contracts exercise the real renderer and input doors.
 * Frozen zero-pitch arithmetic remains exact. Tilted expectations are evaluated
 * from the orthographic equation, never a migrated fixture or physics oracle.
 */
import { composeWorldTransform, projectWorldTransform, inverseProjectedPoint } from '../src/transform.js';
import { createRenderer2D } from '../src/renderer2d.js';
import { hitTouchNodes, queueTouch, startInput, sampleInput, readInput } from '../src/input.js';
import { Node } from '../src/node.js';

test('zero pitch preserves the entire canonical projection and signed zeros verbatim', () => {
  const m=composeWorldTransform([1,0,0,1,0,0],new Transform({position:{x:-0,y:-0,z:0}}));
  for(const pitch of [0,-0]) {
    assert.equal(projectWorldTransform(m,pitch),m);
    for(let i=0;i<6;i++) assert.ok(Object.is(projectWorldTransform(m,pitch)[i],m[i]));
  }
  assert.throws(()=>projectWorldTransform(m,NaN));
  assert.equal(inverseProjectedPoint([1,0,0,0,0,0],{x:0,y:0}),null);
  assert.equal(inverseProjectedPoint([1,0,0,1,0,0],{x:Infinity,y:0}),null);
});

test('multi-angle canonical projection retains independent depth and invertible drawing planes', () => {
  const parent=composeWorldTransform([1,0,0,1,0,0],new Transform({position:{x:8,y:7,z:9},scale:{x:2,y:3,z:4}}));
  const child=composeWorldTransform(parent,new Transform({position:{x:5,y:6,z:7},scale:{x:3,y:2,z:2}}));
  for(const pitch of [-0.8,-0.3,0.3,0.8]) {
    const s=Math.sin(pitch),c=Math.cos(pitch),m=projectWorldTransform(child,pitch);
    assert.deepEqual([m[0],m[3],m[4],m[5]],[6,c*8,18,s*25-c*37]);
    assert.ok(Object.is(m[2],-child.affine[2]));
    assert.equal(m[1],s*child.affine[4]-c*child.affine[8]);
    const point={x:m[4],y:m[5]};
    assert.deepEqual(inverseProjectedPoint(m,point),{x:0,y:0});
    assert.equal(m.affine,child.affine);
  }
});

test('actual renderer uses complete tilted matrices and stable global depth order', () => {
  const root=new Node('World'),far=new Node('Far'),near=new Node('Near'),tie=new Node('Tie');
  for(const [n,color,y] of [[near,'near',20],[far,'far',-20],[tie,'tie',20]]) {
    n.shape={kind:'rect',w:12,h:10,color};n.transform.position={x:10,y,z:4};root.addChild(n);
  }
  const painted=[],matrices=[];let color;
  const ctx=new Proxy({}, {get:(_,key)=>key==='setTransform'?(...m)=>matrices.push(m):key==='fillRect'?()=>painted.push(color):()=>{},
    set:(_,key,value)=>{if(key==='fillStyle')color=value;return true;}});
  const renderer=createRenderer2D({width:960,height:600,getContext:()=>ctx});
  for(const pitch of [0.3,0.8]) {
    painted.length=0;matrices.length=0;
    renderer.draw(root,{zoom:2,x:40,y:30,pitch});
    assert.deepEqual(painted,['far','near','tie']);
    assert.ok(matrices.some(m=>m[4]===60 && m[5]===(Math.sin(pitch)*20-Math.cos(pitch)*4)*2+30));
  }
  painted.length=0;renderer.draw(root,{zoom:1,x:0,y:0,pitch:0});
  assert.deepEqual(painted,['near','far','tie']);
});

test('real queued tilted touches hit nested native planes and retain begin targets', () => {
  const root=new Node('World'),parent=new Node('Parent'),child=new Node('Child');
  root.addChild(parent);parent.addChild(child);child.id='native-hit';
  parent.transform.position={x:10,y:20,z:30};parent.transform.scale={x:-2,y:3,z:2};
  child.transform.position={x:5,y:4,z:6};child.shape={kind:'rect',w:10,h:10,color:'#123456'};
  for(const pitch of [-0.7,0.4,0.9]) {
    const projected={x:0,y:Math.sin(pitch)*32-Math.cos(pitch)*42};
    assert.deepEqual(hitTouchNodes(root,projected,{pitch}),['native-hit']);
    assert.deepEqual(hitTouchNodes(root,{x:1000,y:1000},{pitch}),[]);
    const stop=startInput(root),view={zoom:2,x:30,y:40,pitch};
    assert.equal(queueTouch(root,'begin',1,{x:30,y:projected.y*2+40},960,600,view),true);
    sampleInput(root);assert.deepEqual(readInput(root).events[0].targets,['native-hit']);
    queueTouch(root,'end',1,{x:1000,y:1000},960,600,view);sampleInput(root);
    assert.deepEqual(readInput(root).events[0].targets,['native-hit']);stop();
  }
});
