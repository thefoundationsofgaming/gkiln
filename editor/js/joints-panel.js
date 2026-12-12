import { stringifyProjectData } from '../../src/project-json.js';
import { composeWorldTransform } from '../../src/transform.js';
import { jointPoints, jointWarning, jointAxis, hingeAngles } from '../../src/joints.js';

/**
 * Distance, slider and hinge authoring door. Every mutation calls the same state/core API
 * as code and one existing workspace transaction. Selection is session-only.
 * The scene overlay draws composed world attachments, never local guesses.
 * @param {Document} doc Host document. @param {Element} host Details column.
 * @param {object} state Shared editor state. @param {object} options Lifecycle.
 * @returns {{draw:Function}} Overlay and cheap panel synchronization per frame.
 */
export function mountJointsPanel(doc,host,state,{active,changed,report,view}) {
  host.querySelector('#joints-panel')?.remove();
  const panel=doc.createElement('section'); panel.id='joints-panel';
  panel.setAttribute('aria-label','Joints');
  const title=doc.createElement('h2'); title.textContent='Joints'; panel.append(title);
  const help=doc.createElement('p');
  help.textContent='Pick node attachments or one fixed world point. Offsets follow the full composed transform. Walls win constraint conflicts. Hinges alone carry torque. Enable Angular response and Center of mass for an offset-mass door; legacy origin-pivot doors work best near the pin.';
  panel.append(help); host.append(panel);
  // Session-only list indices keep multiple unnamed joints individually editable.
  let selected=-1,signature='';
  const content=doc.createElement('div'); panel.append(content);
  function nodes() { return state.listNodes().map(row=>row.node); }
  /** Capture a native world origin, including independent inherited depth. */
  function origin(target) {
    function visit(node,parent) {
      const matrix=composeWorldTransform(parent,node.transform);
      if(node===target)return {x:matrix.affine[3],y:matrix.affine[7],z:matrix.affine[11]};
      for(const child of node.children){const found=visit(child,matrix);if(found)return found;}
      return null;
    }
    return visit(state.root,[1,0,0,1,0,0]);
  }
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
    state.setJoints((state.root.joints??[]).map((old,index)=>index===selected?j:old));

  }
  function render() {
    content.replaceChildren();
    const list=state.root.joints??[], all=nodes();
    // Cache empty lists too, so idle frames never replace focused controls.
    signature=stringifyProjectData([all.map(n=>[n.id,n.name]),state.root.joints]);
    if(!list[selected]) selected=list.length?0:-1;
    select('Selected joint',[['-1','None'],...list.map((j,index)=>[String(index),j.name?.trim()?j.name:'Unnamed joint '+(index+1)])],String(selected),v=>{selected=Number(v);render();});
    button('Add distance joint',()=>{
      if(!all.length)throw new Error('Add a node from the palette first.');
      let n=1;while(list.some(j=>j.name==='Joint '+n))n++;
      const p=origin(all[0]);
      const j=state.addJoint({name:'Joint '+n,kind:'RIGID',a:{nodeId:all[0].id,x:0,y:0,z:0},
        b:all[1]?{nodeId:all[1].id,x:0,y:0,z:0}:{...p,z:p.z+100}});
      selected=state.root.joints.length-1;commit();
    });
    button('Add slider joint',()=>{
      if(!all.length)throw new Error('Add a node from the palette first.');
      let n=1;while(list.some(j=>j.name==='Rail '+n))n++;
      const node=all.find(n=>n.shape)??all[0];
      const p=origin(node);
      const j=state.addJoint({name:'Rail '+n,kind:'SLIDER',mode:'RIGID',
        a:{...p},b:{nodeId:node.id,x:0,y:0,z:0},axis:{x:1,y:0,z:0}});
      selected=state.root.joints.length-1;commit();
    });
    button('Add hinge joint',()=>{
      if(!all.length)throw new Error('Add a node from the palette first.');
      let n=1;while(list.some(j=>j.name==='Hinge '+n))n++;
      const node=all.find(n=>n.shape)??all[0];
      const p=origin(node);
      const j=state.addJoint({name:'Hinge '+n,kind:'HINGE',
        a:{...p},b:{nodeId:node.id,x:0,y:0,z:0}});
      selected=state.root.joints.length-1;commit();
    });
    const j=list[selected]; if(!j)return;
    field('Joint name',j.name??'',v=>replace({...j,name:v}),'text');
    select('Joint kind',[['RIGID','Distance RIGID'],['SPRING','Distance SPRING'],['SLIDER','SLIDER'],['HINGE','HINGE']],j.kind,v=>{const p=jointPoints(state.root,j); replace({...j,kind:v,distance:j.distance??Math.hypot(p.b.x-p.a.x,p.b.y-p.a.y)});commit();});
    for(const side of ['a','b']) {
      const box=doc.createElement('fieldset'),legend=doc.createElement('legend');
      legend.textContent='Endpoint '+side.toUpperCase();box.append(legend);content.append(box);
      select('Endpoint '+side.toUpperCase()+' node',[['','Fixed world point'],...all.map(n=>[n.id,n.name+' ('+n.id+')'])],j[side].nodeId??'',v=>{
        const {x,y,z}=j[side]; replace({...j,[side]:{...(v&&{nodeId:v}),x,y,z}});commit();
      },box);
      for(const axis of ['x','y','z'])field('Endpoint '+side.toUpperCase()+' '+axis.toUpperCase(),j[side][axis],v=>replace({...j,[side]:{...j[side],[axis]:v}}),'number',box);
    }
    if(j.kind !== 'SLIDER' && j.kind !== 'HINGE') {
    field('Target distance',j.distance,v=>replace({...j,distance:v}));
    button('Set target to current separation',()=>{
      const p=jointPoints(state.root,j);if(!p)throw new Error('Endpoint not found.');
      replace({...j,distance:Math.hypot(p.b.x-p.a.x,p.b.y-p.a.y)});commit();
    });
    }
    if(j.kind==='HINGE' || j.kind==='SLIDER') {
      // Blank preserves field absence; shared admission rejects invalid fractions
      // atomically. Code samples below use this same validated plain record.
      field('Limit bounce fraction (blank dead stop)',j.limitBounce??'',v=>{
        const next={...j};
        if(v.trim()==='')delete next.limitBounce;else next.limitBounce=Number(v);
        replace(next);
      },'text');
      const help=doc.createElement('p');
      help.textContent='Limit bounce: 0 to 1 of approach speed returns away from a stop in the same movement pass. Blank or 0 is a dead stop; 1 preserves speed. Approach at or below 1e-8 stops. Position still clamps; equal bounds lock. Motors keep the existing stop hold. Decay requires bounce below 1 without added work.';
      content.append(help);
    }
    if(j.kind==='HINGE') {
      const note=doc.createElement('p');
      note.textContent='Rigid point hinge. Blank angles mean free swing; equal bounds lock. Angles are degrees from the authored initial pose, not absolute rotation. Stops clamp position and reflect outward spin only when Limit bounce is positive. Stops outrank the optional speed motor. Motor drive writes spin, not linear force. Enable Angular response and Center of mass to balance an offset door about its computed mass center. Without Center of mass, keep its origin near the hinge to reduce legacy wobble. Finite projection and collision conflicts can still leave pin error.';
      content.append(note);
      // All edits pass through setJoints in radians, including the toggle.
      select('Hinge motor',[['off','Off'],['on','On']],j.motorEnabled===true?'on':'off',v=>{
        replace({...j,motorEnabled:v==='on'});commit();
      });
      field('Motor speed degrees per second', (j.motorSpeed??0)*180/Math.PI,
        v=>replace({...j,motorSpeed:v*Math.PI/180}));
      field('Motor strength degrees per second squared (blank 360)',
        j.motorStrength===undefined?'':j.motorStrength*180/Math.PI,v=>{
          const next={...j};
          if(v.trim()==='')delete next.motorStrength;else next.motorStrength=Number(v)*Math.PI/180;
          replace(next);
        },'text');
      for(const key of ['minAngle','maxAngle']) {
        field(key==='minAngle'?'Minimum angle degrees (blank unbounded)':'Maximum angle degrees (blank unbounded)',
          j[key] === undefined ? '' : j[key]*180/Math.PI,v=>{
            const next={...j};
            if(v.trim()==='')delete next[key];else next[key]=Number(v)*Math.PI/180;
            replace(next);
          },'text');
      }
    }
    if(j.kind==='SLIDER') {
      select('Slider mode',[['RIGID','RIGID'],['SPRING','SPRING']],j.mode,v=>{replace({...j,mode:v});commit();});
      const note=doc.createElement('p');
      note.textContent='Axis is endpoint A local space (+X by default). Travel is signed B minus A in world units. Blank limits mean unbounded. Stops outrank the optional translation-only motor; Limit bounce optionally reflects approach. Motor speed is B minus A world units/s and strength is units/s squared. Rigid uses eight 80% corrections; residual error can remain. Spring stability depends on step and mass.';
      content.append(note);
      for(const axis of ['x','y','z'])field('Axis '+axis.toUpperCase(),j.axis[axis],v=>replace({...j,axis:{...j.axis,[axis]:v}}));
      select('Slider motor',[['off','Off'],['on','On']],j.motorEnabled===true?'on':'off',v=>{
        replace({...j,motorEnabled:v==='on'});commit();
      });
      field('Motor speed units per second', (j.motorSpeed??0),
        v=>replace({...j,motorSpeed:v}));
      field('Motor strength units per second squared (blank 360)',
        j.motorStrength===undefined?'':j.motorStrength,v=>{
          const next={...j};
          if(v.trim()==='')delete next.motorStrength;else next.motorStrength=Number(v);
          replace(next);
        },'text');
      for(const key of ['minTravel','maxTravel']) {
        // Text preserves blank as absence instead of Number('') becoming zero.
        field(key==='minTravel'?'Minimum travel (blank unbounded)':'Maximum travel (blank unbounded)',j[key]??'',v=>{
          const next={...j}; if(v.trim()==='')delete next[key];else next[key]=Number(v);
          replace(next);
        },'text');
      }
    }
    if(j.kind==='SPRING' || (j.kind==='SLIDER' && j.mode==='SPRING')) {
      field('Spring stiffness',j.stiffness,v=>replace({...j,stiffness:v}));
      field('Spring damping',j.damping,v=>replace({...j,damping:v}));
    }
    const warning=doc.createElement('p');warning.setAttribute('role','status');warning.textContent=jointWarning(j,state.root);
    content.append(warning);
    const code=doc.createElement('pre');code.textContent="import { addJoint } from './src/joints.js';\naddJoint(world, "+stringifyProjectData(j.kind==='HINGE'?{...j,
      ...(j.minAngle!==undefined&&{minAngle:j.minAngle*180/Math.PI}),
      ...(j.maxAngle!==undefined&&{maxAngle:j.maxAngle*180/Math.PI}),
      ...(j.motorSpeed!==undefined&&{motorSpeed:j.motorSpeed*180/Math.PI}),
      ...(j.motorStrength!==undefined&&{motorStrength:j.motorStrength*180/Math.PI})}:j,2)+');';
    code.style.whiteSpace='pre-wrap';code.style.overflowWrap='anywhere';content.append(code);
    button('Remove selected joint',()=>{state.setJoints(list.filter((old,index)=>index!==selected));selected=-1;commit();});
    signature=stringifyProjectData([all.map(n=>[n.id,n.name]),state.root.joints]);
  }
  render();
  return {draw(ctx) {
    panel.inert=!active();
    const next=stringifyProjectData([nodes().map(n=>[n.id,n.name]),state.root.joints]);
    if(next!==signature)render();
    if(!active())return;
    drawServoTarget(ctx,state.selection,view,state.root);
    const j=state.root.joints?.[selected], p=j&&jointPoints(state.root,j);if(!p)return;
    // The solver exposes its frozen X/-Z arithmetic; only the overlay adds
    // inherited native depth. Constraint data and planar support stay untouched.
    const point=(p,e=j.a)=>jointOverlayPoint(state.root,e,p,view);
    const a=point(p.a,j.a),b=point(p.b,j.b),tilt=Math.cos(view.pitch ?? 0);
    ctx.save();ctx.strokeStyle='#83f6ef';ctx.fillStyle='#ffe0a6';ctx.lineWidth=2;
    if(j.kind==='HINGE' && (j.minAngle!==undefined || j.maxAngle!==undefined)) {
      const angles=hingeAngles(state.root,j);
      if(angles) {
        // The house cyan anchor becomes a translucent allowed-turn wedge.
        const start=angles.base+(j.minAngle??-Math.PI),end=angles.base+(j.maxAngle??Math.PI);
        ctx.beginPath();ctx.moveTo(a.x,a.y);
        if((view.pitch ?? 0)===0)ctx.arc(a.x,a.y,38,start,end);
        else ctx.ellipse(a.x,a.y,38,38*Math.abs(tilt),0,
          tilt<0?-start:start,tilt<0?-end:end,tilt<0);
        ctx.closePath();
        ctx.fillStyle='rgba(131,246,239,0.16)';ctx.fill();ctx.stroke();
        ctx.fillStyle='#ffe0a6';
      }
    }
    // Signed tangent arrow also works for a free hinge without an allowed wedge.
    if(j.kind==='HINGE' && j.motorEnabled===true && j.motorSpeed) {
      const angles=hingeAngles(state.root,j);
      if(angles) {
        const ray=angles.base+angles.angle,sign=Math.sign(j.motorSpeed);
        const x=a.x+48*Math.cos(ray),y=a.y+48*Math.sin(ray)*tilt;
        const size=(view.pitch ?? 0)===0?1:Math.hypot(Math.sin(ray),Math.cos(ray)*tilt)||1;
        const tx=-Math.sin(ray)*sign/size,ty=Math.cos(ray)*tilt*sign/size;
        ctx.beginPath();ctx.moveTo(x-10*tx,y-10*ty);ctx.lineTo(x+10*tx,y+10*ty);
        ctx.lineTo(x+4*tx+4*ty,y+4*ty-4*tx);ctx.moveTo(x+10*tx,y+10*ty);
        ctx.lineTo(x+4*tx-4*ty,y+4*ty+4*tx);ctx.strokeStyle='#ffd170';ctx.stroke();
      }
    }
    if(j.kind==='SLIDER') {
      const axis=jointAxis(state.root,j);
      if(axis) {
        const length=Math.hypot(axis.x,axis.y*tilt);
        // A collapsed projected rail has no display tangent, but its endpoints
        // and constraint remain valid. Zero-pitch vectors keep their exact bits.
        const dx=(view.pitch ?? 0)===0?axis.x:length?axis.x/length:0;
        const dy=(view.pitch ?? 0)===0?axis.y:length?axis.y*tilt/length:0;
        const at=t=>point({x:p.a.x+axis.x*t,y:p.a.y+axis.y*t});
        const lo=at(j.minTravel??-100),hi=at(j.maxTravel??100);
        ctx.beginPath();ctx.moveTo(lo.x,lo.y);ctx.lineTo(hi.x,hi.y);ctx.stroke();
        // Display-only signed drive arrow, like the hinge tangent arrow.
        if(j.motorEnabled===true && j.motorSpeed) {
          const sign=Math.sign(j.motorSpeed),tx=dx*sign,ty=dy*sign;
          const x=b.x-dy*15,y=b.y+dx*15;
          ctx.beginPath();ctx.moveTo(x-10*tx,y-10*ty);ctx.lineTo(x+10*tx,y+10*ty);
          ctx.lineTo(x+4*tx+4*ty,y+4*ty-4*tx);ctx.moveTo(x+10*tx,y+10*ty);
          ctx.lineTo(x+4*tx-4*ty,y+4*ty+4*tx);ctx.strokeStyle='#ffd170';ctx.stroke();
        }
        // Stop ticks are world-distance endpoints, not local-scale distances.
        for(const limit of [j.minTravel,j.maxTravel])if(limit!==undefined) {
          const q=at(limit);ctx.beginPath();ctx.moveTo(q.x-dy*7,q.y+dx*7);
          ctx.lineTo(q.x+dy*7,q.y-dx*7);ctx.stroke();
        }
      }
    }
    ctx.setLineDash([4,4]);
    ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();ctx.setLineDash([]);
    for(const p of [a,b]){ctx.beginPath();ctx.arc(p.x,p.y,4,0,Math.PI*2);ctx.fill();}
    ctx.restore();
  }};
}

/**
 * Display-only target crosshair, matching the cyan joint overlay. Local marks
 * are recomposed each draw through all ancestors, using the COM affine path.
 * Parentless local uses identity. World retains its original arithmetic. Like
 * hinge wedges it has no pointer handler: edit through Physics fields or code.
 * @param {CanvasRenderingContext2D} ctx Overlay context.
 * @param {object|null} node Selected authored node. @param {object} view Camera.
 * @param {object} [root=node] Scene root; omitted treats the node as parentless.
 */
export function drawServoTarget(ctx,node,view,root=node) {
  const servo = node?.behaviors?.physics?.positionServo;
  if (!servo?.enabled) return;
  // Project native height only at the display boundary, never rewrite authored data.
  let target={x:servo.target.x,y:-servo.target.z,z:servo.target.z},depth=servo.target.y ?? 0;
  if (servo.targetSpace === 'local') {
    // The coordinate frame is the parent, not the selected body or its COM.
    // Nodes store children only. Find the parent frame from the actual tree,
    // never a nonexistent parent pointer or an authored node ID.
    let m=[1,0,0,1,0,0];
    function find(current,parent) {
      if (current === node) {m=parent;return true;}
      const world=composeWorldTransform(parent,current.transform);
      return current.children.some(child=>find(child,world));
    }
    find(root,m);
    depth=m.affine ? m.affine[7]+m.affine[5]*depth : depth;
    target={x:m[0]*target.x-m[2]*target.z+m[4],y:m[1]*target.x-m[3]*target.z+m[5]};
  }
  // Preserve the frozen zero-pitch arithmetic. Tilt projects world depth only
  // at this display boundary; no diagnostic writes a servo or node transform.
  const pitch=view.pitch ?? 0;
  if(pitch!==0)target.y=Math.sin(pitch)*depth-Math.cos(pitch)*-target.y;
  const x = view.x+target.x*view.zoom, y = view.y+target.y*view.zoom;
  ctx.save(); ctx.strokeStyle='#83f6ef'; ctx.fillStyle='rgba(131,246,239,0.16)'; ctx.lineWidth=2;
  ctx.beginPath(); ctx.arc(x,y,9,0,Math.PI*2); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x-15,y); ctx.lineTo(x+15,y);
  ctx.moveTo(x,y-15); ctx.lineTo(x,y+15); ctx.stroke(); ctx.restore();
}

/**
 * Project one solver point on its endpoint's inherited native depth plane.
 * Solver XY is the canonical X/-Z door, not native XYZ. Keeping that arithmetic
 * at zero pitch preserves bit identity and never changes authored attachments.
 * @param {object} root Scene root. @param {object} endpoint Joint attachment.
 * @param {{x:number,y:number}} point Frozen solver point. @param {object} view Camera.
 * @returns {{x:number,y:number}} Overlay backing-pixel coordinates.
 */
export function jointOverlayPoint(root,endpoint,point,view) {
  const pitch=view.pitch ?? 0;
  let depth=endpoint.y ?? 0;
  if(pitch!==0 && endpoint.nodeId) {
    function visit(node,parent) {
      const m=composeWorldTransform(parent,node.transform);
      if(node.id===endpoint.nodeId) {
        const a=m.affine;
        depth=a[7]+a[4]*endpoint.x+a[5]*(endpoint.y ?? 0)+a[6]*(endpoint.z ?? 0);
        return true;
      }
      return node.children.some(child=>visit(child,m));
    }
    visit(root,[1,0,0,1,0,0]);
  }
  const y=pitch===0?point.y:Math.sin(pitch)*depth+Math.cos(pitch)*point.y;
  return {x:view.x+point.x*view.zoom,y:view.y+y*view.zoom};
}
