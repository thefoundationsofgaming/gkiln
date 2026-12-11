/**
 * Migration algebra acceptance, not full-project or active-runtime acceptance.
 * The project codec remains unchanged until its complete typed-field migration
 * can ship atomically with the converted shared runtime.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {toZUpVector,fromZUpVector,toZUpScale,toZUpBounds} from '../src/z-up-basis.js';
import {composeWorldTransform} from '../src/transform.js';
import {EASINGS} from '../src/animation.js';
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-11, String(a)+' != '+String(b));
const dot=(a,b)=>a.x*b.x+a.y*b.y+a.z*b.z;
const cross=(a,b)=>({x:a.y*b.z-a.z*b.y,y:a.z*b.x-a.x*b.z,z:a.x*b.y-a.y*b.x});
const same=(a,b)=>{for(const key of ['x','y','z'])near(a[key],b[key]);};

test('Z basis maps oriented unit axes without reflection',()=>{
  same(toZUpVector({x:1}),{x:1,y:0,z:0});
  same(toZUpVector({y:1}),{x:0,y:0,z:-1});
  same(toZUpVector({z:1}),{x:0,y:1,z:0});
});
test('Z basis inverse preserves finite signed coordinates exactly',()=>{
  for(const value of [{x:4,y:-9,z:3},{x:0,y:0,z:0},{x:-0,y:-0,z:-0},
    {x:150.50252531694167,y:164.64466094067262,z:0}]){
    assert.deepEqual(fromZUpVector(toZUpVector(value)),value);
  }
});
test('Z basis defaults absent vector components to zero',()=>{
  assert.deepEqual(toZUpVector({}),{x:0,y:0,z:-0});
  assert.deepEqual(fromZUpVector({}),{x:0,y:-0,z:0});
});
test('Z basis rejects invalid containers and nonfinite components',()=>{
  for(const value of [undefined,null,[],4,'point',true,{x:NaN},{y:Infinity},
    {z:-Infinity},{y:null},{z:'3'}]){
    for(const fn of [toZUpVector,fromZUpVector,toZUpScale])assert.throws(()=>fn(value),TypeError);
  }
});
test('Z basis preserves lengths and dot products',()=>{
  const a={x:3,y:-4,z:12},b={x:-7,y:8,z:2};
  near(dot(a,a),dot(toZUpVector(a),toZUpVector(a)));
  near(dot(a,b),dot(toZUpVector(a),toZUpVector(b)));
});
test('Z basis preserves cross products and axial-vector handedness',()=>{
  const a={x:2,y:5,z:-3},b={x:7,y:-4,z:6};
  same(toZUpVector(cross(a,b)),cross(toZUpVector(a),toZUpVector(b)));
});
test('Z basis transports old upward velocity to positive Z',()=>{
  assert.deepEqual(toZUpVector({x:6,y:-120,z:0}),{x:6,y:0,z:120});
});
test('Z basis transports old downward gravity to negative Z',()=>{
  assert.deepEqual(toZUpVector({x:0,y:360,z:0}),{x:0,y:0,z:-360});
});
test('Z basis swaps scale slots without adding a reflection',()=>{
  assert.deepEqual(toZUpScale({x:-2,y:3,z:0}),{x:-2,y:0,z:3});
  assert.deepEqual(toZUpScale({}),{x:1,y:1,z:1});
  assert.deepEqual(toZUpScale(toZUpScale({x:2,y:3,z:4})),{x:2,y:3,z:4});
});
test('Z basis reverses ordered vertical bound endpoints',()=>{
  assert.deepEqual(toZUpBounds({minX:-8,maxX:9,minY:20,maxY:70}),
    {minX:-8,maxX:9,minZ:-70,maxZ:-20});
});
test('Z basis retains one-sided bounds without inventing a floor',()=>{
  assert.deepEqual(toZUpBounds({maxY:100}),{minZ:-100});
  assert.deepEqual(toZUpBounds({minY:-30}),{maxZ:30});
});
test('Z basis preserves absence and empty world bounds',()=>{
  assert.equal(toZUpBounds(null),null);assert.equal(toZUpBounds(undefined),undefined);
  assert.deepEqual(toZUpBounds({}),{});
});
test('Z basis rejects inverted and malformed bounds',()=>{
  for(const value of [[],false,3,'bounds',{minY:8,maxY:2},{minX:9,maxX:1},
    {minY:NaN},{maxY:Infinity},{minX:'2'}])assert.throws(()=>toZUpBounds(value));
});
test('Z basis never aliases or mutates source objects',()=>{
  const value=Object.freeze({x:2,y:3,z:4}),bounds=Object.freeze({minY:-3,maxY:9});
  for(const fn of [toZUpVector,fromZUpVector,toZUpScale]){
    const output=fn(value);output.x=100;assert.equal(value.x,2);
  }
  const output=toZUpBounds(bounds);output.maxZ=100;assert.equal(bounds.minY,-3);
});
test('Z basis conjugates planar rotation into rotation about Y',()=>{
  for(const angle of [0,.3,-.8,Math.PI/2,Math.PI]){
    const old={x:7,y:-11,z:0},c=Math.cos(angle),s=Math.sin(angle);
    const rotated={x:c*old.x-s*old.y,y:s*old.x+c*old.y,z:0};
    const next=toZUpVector(old);
    same(toZUpVector(rotated),{x:c*next.x+s*next.z,y:0,z:-s*next.x+c*next.z});
  }
});
test('Z basis preserves existing affine origin under zero-pitch display',()=>{
  let matrix=[1,0,0,1,0,0];
  for(const transform of [
    {position:{x:30,y:70,z:0},rotation:{z:.7},scale:{x:-2,y:.6}},
    {position:{x:12,y:-9,z:0},rotation:{z:-.2},scale:{x:.5,y:3}},
  ])matrix=composeWorldTransform(matrix,transform);
  const world=toZUpVector({x:matrix[4],y:matrix[5],z:0});
  assert.equal(world.x,matrix[4]);assert.equal(-world.z,matrix[5]);
});
test('Z basis preserves frozen Slider display coordinates without rounding',()=>{
  for(const point of [{x:150.50252531694167,y:164.64466094067262,z:0},
    {x:164.6446609406716,y:178.78679656440255,z:0}]){
    const next=toZUpVector(point);assert.equal(next.x,point.x);assert.equal(-next.z,point.y);
  }
});
// Linear basis transport commutes with interpolation. Exercise the production
// easing functions, not copies. This does not wire Z into the animation pass.
for(const [name,ease] of Object.entries(EASINGS))test('Z basis vertical key transport with '+name,()=>{
  const from=toZUpVector({y:-30}),to=toZUpVector({y:80});
  for(const t of [0,.125,.25,.5,.75,1]){
    const amount=ease(t),oldY=-30+110*amount;
    near(-(from.z+(to.z-from.z)*amount),oldY);
  }
});
