/**
 * Rotation-aware collision contracts. Expected boundaries below are derived by
 * hand from local coordinates, not from a second detector. The Canvas recorder
 * independently postmultiplies operations to witness the renderer's world math.
 * Broken assumption: runtime transforms are now canonical XZ with Y rotation.
 * Hand-derived fixture coordinates remain projected XY and enter via helpers.
 * All cases run headless in the normal CI test glob, with no random inputs.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { Node } from '../src/node.js';
import { composeWorldTransform } from '../src/transform.js';
import { createRenderer2D } from '../src/renderer2d.js';
import { collectTouches, collisionShape, shapesTouch, isTouching, resetOverlaps } from '../src/systems/collision.js';
import { createEditorState } from '../editor/js/editor-state.js';
import { serializeScene, deserializeScene } from '../editor/js/project.js';
import { runRules } from '../src/systems/rules.js';
import { conditionsPass, getVariable } from '../src/variables.js';
const identity = [1,0,0,1,0,0];
function node(kind,x=0,y=0,angle=0) {
  const n = new Node(kind);
  n.shape = kind === 'rect' ? {kind,w:10,h:2,color:'#ffffff'} : {kind,r:1,color:'#ffffff'};
  Object.assign(n.transform.position,{x,y:0,z:-y}); n.transform.rotation.y = angle;
  return n;
}
function pair(a,b) {
  const root = new Node('World'); root.addChild(a); root.addChild(b);
  return root;
}
const hit = (a,b) => collectTouches(pair(a,b)).length === 1;
const at = (n,x,y) => Object.assign(n.transform.position,{x,y:0,z:-y});
const localPoint = (n,x,y) => at(n,Math.cos(n.transform.rotation.y)*x-Math.sin(n.transform.rotation.y)*y,
  Math.sin(n.transform.rotation.y)*x+Math.cos(n.transform.rotation.y)*y);

for (const sx of [-2,0,1,2]) for (const sy of [-1,0,1]) {
  test('rotation zero exactly preserves old rectangle detector scales '+sx+','+sy, () => {
    const a=node('rect',-3,7), b=node('rect');
    a.transform.scale.x=sx; a.transform.scale.z=sy;
    b.shape.w=4; b.shape.h=6;
    const w=Math.abs(sx)*5+2, h=Math.abs(sy)+3;
    // Includes all four exact edges, all four exact corners, containment and gaps.
    for (const x of [-w-0.001,-w,-w+0.001,0,w-0.001,w,w+0.001]) {
      for (const y of [-h-0.001,-h,0,h,h+0.001]) {
        at(b,a.transform.position.x+x,(-a.transform.position.z)+y);
        const old=Math.abs(a.transform.position.x-b.transform.position.x)<=w &&
          Math.abs((-a.transform.position.z)-(-b.transform.position.z))<=h;
        assert.equal(hit(a,b),old,JSON.stringify({x,y,sx,sy}));
      }
    }
  });
}
for (const angle of [Math.PI/4,Math.PI/6]) {
  test('oriented SAT face tangency and near tangent '+angle, () => {
    const a=node('rect',0,0,angle), b=node('rect',0,0,angle);
    // Both half-heights are 1: normal separation 2 is exact face contact.
    for (const [d,expected] of [[1.999999,true],[2,true],[2.000001,false]]) {
      at(b,-Math.sin(angle)*d,Math.cos(angle)*d);
      assert.equal(hit(a,b),expected);
    }
    // Both half-widths are 5: local (10,2) touches at one corner only.
    at(b,Math.cos(angle)*10-Math.sin(angle)*2,Math.sin(angle)*10+Math.cos(angle)*2);
    assert.equal(hit(a,b),true);
  });
}
test('different rectangle axes reject bounding box false positives', () => {
  const a=node('rect',0,0,Math.PI/4), b=node('rect',0,0,-Math.PI/4);
  assert.equal(hit(a,b),true);
  // At x=9 the AABBs have a gap: each x extent is 6/sqrt(2).
  at(b,9,0); assert.equal(hit(a,b),false);
  b.transform.rotation.y=Math.PI/4; at(b,0,3);
  // Parallel strips: normal distance 3/sqrt(2)>2 despite overlapping AABBs.
  assert.equal(hit(a,b),false);
});
test('true circles use center distance including exact tangency', () => {
  const a=node('circle'),b=node('circle'); b.shape.r=4;
  // 3-4-5 triangle: radii sum 5, exactly tangent.
  for (const [x,y,expected] of [[3,4,true],[3,4.00001,false],[0,0,true],[0,5,true],[0,5.00001,false]]) {
    at(b,x,y); assert.equal(hit(a,b),expected);
  }
});
for (const angle of [0,Math.PI/6,Math.PI/4]) test('circle closest face and corner '+angle, () => {
  const box=node('rect',0,0,angle), ball=node('circle');
  const put=(x,y)=>at(ball,Math.cos(angle)*x-Math.sin(angle)*y,Math.sin(angle)*x+Math.cos(angle)*y);
  // Face distance at local (0,2) is 1. Corner delta (.6,.8) has length 1.
  for (const [x,y,expected] of [[0,2,true],[0,2.00001,false],[5.6,1.8,true],[5.60001,1.8,false],[0,0,true]]) {
    put(x,y); assert.equal(hit(box,ball),expected);
    assert.equal(hit(ball,box),expected);
  }
});
test('circle slips past corner formerly caught by its box', () => {
  const a=node('rect'), b=node('circle',5.9,1.9);
  // Old AABBs: 5.9 <= 5+1 and 1.9 <= 1+1. True distance sqrt(1.62)>1.
  assert.ok(Math.abs(b.transform.position.x)<=6 && Math.abs((-b.transform.position.z))<=2);
  assert.equal(hit(a,b),false);
});
test('ancestor transforms match actual renderer operations including shear and mirror', () => {
  const root=new Node('World'), parent=new Node('Parent'), child=node('rect',3,-2,Math.PI/6);
  root.addChild(parent); parent.addChild(child);
  at(root,10,20); root.transform.rotation.y=Math.PI/6;
  at(parent,7,9); parent.transform.rotation.y=Math.PI/4;
  Object.assign(parent.transform.scale,{x:-2,z:3});
  let m=identity.slice(), recorded, stack=[];
  // Independent generic Canvas matrix product, not composeWorldTransform.
  const mul=n=>{ const [a,b,c,d,x,y]=m, [e,f,g,h,u,v]=n;
    m=[a*e+c*f,b*e+d*f,a*g+c*h,b*g+d*h,a*u+c*v+x,b*u+d*v+y]; };
  const ctx={save(){stack.push(m.slice());},restore(){m=stack.pop();},clearRect(){},
    translate(x,y){mul([1,0,0,1,x,y]);},rotate(t){mul([Math.cos(t),Math.sin(t),-Math.sin(t),Math.cos(t),0,0]);},
    scale(x,y){mul([x,0,0,y,0,0]);},fillRect(){recorded=m.slice();}};
  createRenderer2D({width:800,height:600,getContext:()=>ctx}).draw(root);
  let world=identity;
  for (const n of [root,parent,child]) world=composeWorldTransform(world,n.transform);
  world.forEach((v,i)=>assert.ok(Math.abs(v-recorded[i])<1e-12));
  const shape=collisionShape(child,world);
  assert.deepEqual([shape.x,shape.y],[recorded[4],recorded[5]]);
  const ball=node('circle',recorded[4],recorded[5]); ball.shape.r=0.1; root.children.push(ball);
  // Put probe in root-local space by using a separate identity world container.
  root.children.pop();
  const outer=new Node('Outer'); outer.addChild(root); outer.addChild(ball);
  assert.deepEqual(collectTouches(outer),[[child,ball]]);
});
test('ancestor rotation changes contact at the rendered child position', () => {
  const parent=new Node('Parent'), child=node('circle',10,0), probe=node('circle',0,10);
  parent.transform.rotation.y=Math.PI/2; parent.addChild(child);
  const root=pair(parent,probe);
  assert.deepEqual(collectTouches(root),[[child,probe]]);
  at(probe,10,0); assert.equal(collectTouches(root).length,0);
});
test('nonuniform circles remain rendered ellipses rather than bounding boxes', () => {
  const a=node('circle'),b=node('circle'); a.transform.scale.x=3;
  for (const [x,y,expected] of [[0,2,true],[0,2.01,false],[4,0,true],[4.01,0,false],[3.9,1.9,false],[0,0,true]]) {
    at(b,x,y); assert.equal(hit(a,b),expected,JSON.stringify({x,y}));
  }
  const box=node('rect',0,3); assert.equal(hit(a,box),false);
});
for (const selector of [{filter:'any'},{filter:'name',name:'Wall'},{filter:'tag',tag:'wall'}]) {
  test('new geometry drives edges and conditions '+selector.filter, () => {
    const state=createEditorState(); state.createVariable('score');
    const wall=state.addNode('rect',{x:0,y:0}), ball=state.addNode('circle',{x:0,y:0});
    wall.name='Wall'; wall.tags=['wall']; wall.shape={kind:'rect',w:10,h:2,color:'#ffffff'};
    wall.transform.rotation.y=Math.PI/4; ball.shape={kind:'circle',r:1,color:'#ffffff'};
    ball.rules=[{id:'begin',when:{kind:'overlapBegins',...selector},then:{kind:'changeVariable',variable:'score',value:1}},
      {id:'end',when:{kind:'overlapEnds',...selector},then:{kind:'changeVariable',variable:'score',value:10}}];
    const frame=(d,first=false)=>{
      at(ball,-Math.sin(Math.PI/4)*d,Math.cos(Math.PI/4)*d);
      const contacts=collectTouches(state.root); runRules(state.root,contacts,first); return contacts;
    };
    assert.equal(frame(2.01,true).length,0);
    assert.equal(conditionsPass(state.root,[{kind:'isTouching',...selector}],'ALL',ball),false);
    assert.equal(frame(2).edges.begins.length,1); assert.equal(getVariable(state.root,'score'),1);
    assert.equal(isTouching(state.root,ball,selector),true);
    assert.equal(conditionsPass(state.root,[{kind:'isTouching',...selector}],'ALL',ball),true);
    assert.equal(isTouching(state.root,ball,{name:'Missing'}),false);
    assert.equal(isTouching(state.root,ball,{filter:'tag',tag:'Missing'}),false);
    assert.equal(frame(1.9).edges.begins.length,0);
    assert.equal(frame(2.01).edges.ends.length,1); assert.equal(getVariable(state.root,'score'),11);
    assert.equal(conditionsPass(state.root,[{kind:'isTouching',...selector}],'ALL',ball),false);
  });
}
test('text and shapeless exclusions retain collidable descendants', () => {
  const text=node('text'), empty=new Node('Empty'), ball=node('circle');
  const root=pair(text,empty); empty.addChild(ball);
  assert.equal(collectTouches(root).length,0);
  const other=node('circle'); root.addChild(other);
  assert.deepEqual(collectTouches(root),[[ball,other]]);
});
test('deterministic snapshots and code API leave old project data unchanged', () => {
  const state=createEditorState(), a=state.addNode('rect',{x:0,y:0}), b=state.addNode('circle',{x:0,y:0});
  const saved=serializeScene(state.root), bytes=JSON.stringify(saved);
  for(let i=0;i<20;i++) {
    resetOverlaps(state.root);
    const contacts=collectTouches(state.root);
    assert.deepEqual(contacts,[[a,b]]); assert.equal(contacts.edges.begins.length,1);
    assert.equal(JSON.stringify(serializeScene(state.root)),bytes);
    const ga=collisionShape(a,composeWorldTransform(identity,a.transform));
    const gb=collisionShape(b,composeWorldTransform(identity,b.transform));
    assert.equal(shapesTouch(ga,gb),true);
  }
  assert.deepEqual(serializeScene(deserializeScene(saved,name=>new Node(name))),saved);
});
