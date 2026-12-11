import { EASINGS, ANIMATION_PROPERTIES, copySprite } from '../../src/animation.js';

/**
 * Mount animation authoring inside the established dock. Every edit delegates
 * to editor-state, so history, autosave, validation and code share one path.
 * DOM text is created with textContent, never interpreted as creator HTML.
 * This is a keyframe table, deliberately not a scrubbing timeline.
 * @param {Document} doc Editor document. @param {object} state Editing facade.
 * @param {object} options active, refresh and report callbacks plus signal.
 */
export function mountAnimations(doc,state,{active,refresh,report,signal}) {
  const host=doc.querySelector('#dock-animations');
  let index=0, trackIndex=0;
  const el=(tag,text,parent=host) => { const e=doc.createElement(tag); if(text !== undefined) e.textContent=text; parent.append(e); return e; };
  const button=(label,fn,parent=host) => { const e=el('button',label,parent); e.type='button'; e.onclick=()=>{if(active()) attempt(fn);}; return e; };
  const attempt=fn=>{try {fn();} catch(error) {report(error.message);} };
  function field(label,value,change,parent=host,type='text') {
    const row=el('label',label+' ',parent), input=el('input',undefined,row);
    input.type=type; input.setAttribute('aria-label',label);
    if(type === 'checkbox') input.checked=value; else input.value=value;
    input.onchange=()=>{if(active()) attempt(()=>change(type === 'checkbox'?input.checked:type === 'number'?Number(input.value):input.value));};
    return input;
  }
  function select(label,values,value,change,parent=host) {
    const row=el('label',label+' ',parent), input=el('select',undefined,row);
    input.setAttribute('aria-label',label);
    for(const v of values) {const o=el('option',v,row === input?row:input); o.value=v;}
    input.value=value; input.onchange=()=>{if(active()) attempt(()=>change(input.value));}; return input;
  }
  function change(fn) { const data=state.listClips(); fn(data); state.setClips(data); render(); refresh(); }
  function render() {
    host.replaceChildren();
    el('h3','Animations');
    el('p','Author seconds and sample at simulation steps. No visual timeline. Transform animation writes after physics and can fight dynamic bodies.');
    const data=state.listClips(); index=Math.max(0,Math.min(index,data.length-1));
    const list=el('div');
    data.forEach((c,i)=>{const b=button(c.name,()=>{index=i;trackIndex=0;render();},list);b.setAttribute('aria-pressed',String(i===index));});
    button('Add clip',()=>change(all=>{let n=1;while(all.some(c=>c.name==='Clip '+n)) n++;all.push({name:'Clip '+n,loop:false,tracks:[]});index=all.length-1;trackIndex=0;}));
    const clip=data[index];
    if(clip) {
      field('Clip name',clip.name,value=>change(all=>{all[index].name=value;}));
      field('Loop clip',clip.loop,value=>change(all=>{all[index].loop=value;}),host,'checkbox');
      button('Delete clip',()=>change(all=>{all.splice(index,1);trackIndex=0;}));
      const tracks=el('div');
      clip.tracks.forEach((t,i)=>button(t.property,()=>{trackIndex=i;render();},tracks));
      const available=ANIMATION_PROPERTIES.filter(p=>!clip.tracks.some(t=>t.property===p));
      let property=available[0];
      if(available.length) {select('New track property',available,property,v=>{property=v;});button('Add track',()=>change(all=>{all[index].tracks.push({property,keys:[]});trackIndex=all[index].tracks.length-1;}));}
      const track=clip.tracks[trackIndex];
      if(track) {
        el('h4','Track: '+track.property);
        button('Delete track',()=>change(all=>{all[index].tracks.splice(trackIndex,1);trackIndex=0;}));
        const table=el('table'), head=el('tr',undefined,el('thead',undefined,table));
        ['Time (seconds)','Value','Easing after key',''].forEach(s=>el('th',s,head));
        const body=el('tbody',undefined,table);
        track.keys.forEach((k,i)=>{
          const row=el('tr',undefined,body), time=el('td',undefined,row), value=el('td',undefined,row), ease=el('td',undefined,row), remove=el('td',undefined,row);
          field('Key '+(i+1)+' time',k.time,v=>change(all=>{all[index].tracks[trackIndex].keys[i].time=v;}),time,'number').step='any';
          field('Key '+(i+1)+' value',k.value,v=>change(all=>{all[index].tracks[trackIndex].keys[i].value=v;}),value,track.property==='color'?'text':'number').step='any';
          select('Key '+(i+1)+' easing',Object.keys(EASINGS),k.easing,v=>change(all=>{all[index].tracks[trackIndex].keys[i].easing=v;}),ease);
          button('Remove key '+(i+1),()=>change(all=>all[index].tracks[trackIndex].keys.splice(i,1)),remove);
        });
        button('Add key',()=>change(all=>{const keys=all[index].tracks[trackIndex].keys;keys.push({time:(keys.at(-1)?.time ?? -1)+1,value:track.property==='color'?'#ffffff':0,easing:'linear'});}));
      }
    }
    const node=state.selection;
    el('h3','Selected node: '+(node?.name ?? 'none'));
    button('Sync selection',render);
    if(!node) return;
    if(node.assetId) {
      el('h4','Sprite frame grid');
      if(!node.sprite) button('Add frame grid',()=>{state.setSprite(node,{columns:1,rows:1,frame:0,fps:8,loop:true,playing:true});render();refresh();});
      else {
        const s=copySprite(node.sprite);
        for(const key of ['columns','rows','frame','fps','loop','playing']) field('Sprite '+key,s[key],v=>{const next={...s,[key]:v};state.setSprite(node,next);render();refresh();},host,typeof s[key]==='boolean'?'checkbox':'number');
        button('Remove frame grid',()=>{state.setSprite(node,undefined);render();refresh();});
      }
    }
    el('h4','Animation rule for selected node');
    let action='playAnimation', code='KeyB', prop='y', targetValue=100, seconds=1, easing='ease-in-out-quad';
    select('Animation action',['playAnimation','stopAnimation','tween'],action,v=>{action=v;});
    field('Key code',code,v=>{code=v;});
    select('Tween property',ANIMATION_PROPERTIES,prop,v=>{prop=v;});
    field('Tween value',targetValue,v=>{targetValue=v;});
    field('Tween seconds',seconds,v=>{seconds=v;},host,'number').step='any';
    select('Tween easing',Object.keys(EASINGS),easing,v=>{easing=v;});
    button('Add animation key rule',()=>{
      const then=action==='playAnimation'?{kind:action,clip:clip?.name ?? ''}:action==='stopAnimation'?{kind:action}:{kind:action,property:prop,value:prop==='color'?targetValue:Number(targetValue),duration:seconds,easing};
      if(!state.addRule(node,{when:{kind:'key',code,label:code,mode:'tapped'},then})) throw new Error('Animation rule rejected. Select a clip and valid fields.');
      refresh(); report('Animation rule added.');
    });
  }
  doc.querySelector('#tab-animations').addEventListener('click',render,{signal});
  render();
}
