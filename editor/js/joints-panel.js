import { jointPoints, jointWarning } from '../../src/joints.js';

/**
 * Distance joint authoring door. Every mutation calls the same state/core API
 * as code and one existing workspace transaction. Selection is session-only.
 * The scene overlay draws composed world attachments, never local guesses.
 * @param {Document} doc Host document. @param {Element} host Details column.
 * @param {object} state Shared editor state. @param {object} options Lifecycle.
 * @returns {{draw:Function}} Overlay and cheap panel synchronization per frame.
 */
export function mountJointsPanel(doc,host,state,{active,changed,report,view}) {
  host.querySelector('#joints-panel')?.remove();
  const panel=doc.createElement('section'); panel.id='joints-panel';
  panel.setAttribute('aria-label','Distance joints');
  const title=doc.createElement('h2'); title.textContent='Distance joints'; panel.append(title);
  const help=doc.createElement('p');
  help.textContent='Pick node attachments or one fixed world point. Offsets follow the full composed transform. Walls win constraint conflicts. No torque.';
  panel.append(help); host.append(panel);
  let selected='',signature='';
  const content=doc.createElement('div'); panel.append(content);
  function nodes() { return state.listNodes().map(row=>row.node); }
  function button(label,run,parent=content) {
    const b=doc.createElement('button'); b.type='button'; b.textContent=label;
    b.addEventListener('click',()=>{if(!active())return; try {run();} catch(e){report(e.message);} });
    parent.append(b); return b;
  }
  function field(label,value,apply,type='number',parent=content) {
    const l=doc.createElement('label'),input=doc.createElement('input');
    l.textContent=label; input.type=type; input.value=value; input.setAttribute('aria-label',label);
    if(type==='number') input.step='any';
    input.addEventListener('change',()=>{
      if(!active())return;
      try {apply(type==='number'?Number(input.value):input.value); commit();}
      catch(e){report(e.message);render();}
    }); l.append(input); parent.append(l); return input;
  }
  function select(label,values,value,apply,parent=content) {
    const l=doc.createElement('label'),input=doc.createElement('select');
    l.textContent=label; input.setAttribute('aria-label',label);
    for(const [key,name] of values) {const o=doc.createElement('option');o.value=key;o.textContent=name;input.append(o);}
    input.value=value;
    input.addEventListener('change',()=>{if(!active())return;try{apply(input.value);}catch(e){report(e.message);render();}});
    l.append(input); parent.append(l); return input;
  }
  function commit() {changed();signature='';render();}
  function replace(j) {
    state.setJoints((state.root.joints??[]).map(old=>old.name===selected?j:old));
    selected=j.name;
  }
  function render() {
    content.replaceChildren();
    const list=state.root.joints??[], all=nodes();
    // Cache empty lists too, so idle frames never replace focused controls.
    signature=JSON.stringify([all.map(n=>[n.id,n.name]),state.root.joints]);
    if(!list.some(j=>j.name===selected)) selected=list[0]?.name??'';
    select('Selected joint',[['','None'],...list.map(j=>[j.name,j.name])],selected,v=>{selected=v;render();});
    button('Add distance joint',()=>{
      if(!all.length)throw new Error('Add a node from the palette first.');
      let n=1;while(list.some(j=>j.name==='Joint '+n))n++;
      const j=state.addJoint({name:'Joint '+n,kind:'RIGID',a:{nodeId:all[0].id,x:0,y:0},
        b:all[1]?{nodeId:all[1].id,x:0,y:0}:{x:all[0].transform.position.x,y:all[0].transform.position.y-100}});
      selected=j.name;commit();
    });
    const j=list.find(j=>j.name===selected); if(!j)return;
    field('Joint name',j.name,v=>replace({...j,name:v}),'text');
    select('Joint kind',[['RIGID','RIGID'],['SPRING','SPRING']],j.kind,v=>{replace({...j,kind:v});commit();});
    for(const side of ['a','b']) {
      const box=doc.createElement('fieldset'),legend=doc.createElement('legend');
      legend.textContent='Endpoint '+side.toUpperCase();box.append(legend);content.append(box);
      select('Endpoint '+side.toUpperCase()+' node',[['','Fixed world point'],...all.map(n=>[n.id,n.name+' ('+n.id+')'])],j[side].nodeId??'',v=>{
        const {x,y}=j[side]; replace({...j,[side]:{...(v&&{nodeId:v}),x,y}});commit();
      },box);
      for(const axis of ['x','y'])field('Endpoint '+side.toUpperCase()+' '+axis.toUpperCase(),j[side][axis],v=>replace({...j,[side]:{...j[side],[axis]:v}}),'number',box);
    }
    field('Target distance',j.distance,v=>replace({...j,distance:v}));
    button('Set target to current separation',()=>{
      const p=jointPoints(state.root,j);if(!p)throw new Error('Endpoint not found.');
      replace({...j,distance:Math.hypot(p.b.x-p.a.x,p.b.y-p.a.y)});commit();
    });
    if(j.kind==='SPRING') {
      field('Spring stiffness',j.stiffness,v=>replace({...j,stiffness:v}));
      field('Spring damping',j.damping,v=>replace({...j,damping:v}));
    }
    const warning=doc.createElement('p');warning.setAttribute('role','status');warning.textContent=jointWarning(j);
    content.append(warning);
    const code=doc.createElement('pre');code.textContent="import { addJoint } from './src/joints.js';\naddJoint(world, "+JSON.stringify(j,null,2)+');';
    code.style.whiteSpace='pre-wrap';code.style.overflowWrap='anywhere';content.append(code);
    button('Remove selected joint',()=>{state.setJoints(list.filter(old=>old.name!==selected));selected='';commit();});
    signature=JSON.stringify([all.map(n=>[n.id,n.name]),state.root.joints]);
  }
  render();
  return {draw(ctx) {
    panel.inert=!active();
    const next=JSON.stringify([nodes().map(n=>[n.id,n.name]),state.root.joints]);
    if(next!==signature)render();
    if(!active())return;
    const j=state.root.joints?.find(j=>j.name===selected), p=j&&jointPoints(state.root,j);if(!p)return;
    const point=p=>({x:view.x+p.x*view.zoom,y:view.y+p.y*view.zoom});
    const a=point(p.a),b=point(p.b);
    ctx.save();ctx.strokeStyle='#83f6ef';ctx.fillStyle='#ffe0a6';ctx.lineWidth=2;
    ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();
    for(const p of [a,b]){ctx.beginPath();ctx.arc(p.x,p.y,4,0,Math.PI*2);ctx.fill();}
    ctx.restore();
  }};
}
