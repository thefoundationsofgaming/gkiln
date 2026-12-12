import { playCameraSession, readPlaySettings, setPlayZoom, readCameraConfig } from '../../src/play-camera.js';

/**
 * Browser adapters for the shared play camera API. Inputs touch only the
 * disposable world. Project fields call the same state methods as scripts,
 * letting the editor's existing history and autosave boundary own persistence.
 */

/** Bind wheel and plus/minus for one play session.
 * @param {HTMLCanvasElement} canvas Viewport, wheel input stays over this area.
 * @param {object} world Disposable scene. @param {Function} paused Clock gate.
 * @returns {Function} Remove every listener on Stop.
 */
export function bindPlayZoom(canvas, world, paused = () => false) {
  const controller = new AbortController();
  const options = { signal: controller.signal };
  function change(direction) {
    setPlayZoom(world, playCameraSession(world).zoom * (direction > 0 ? 1.25 : 0.8));
  }
  canvas.addEventListener('wheel', event => {
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!paused() && event.deltaY) change(event.deltaY < 0 ? 1 : -1);
  }, { ...options, passive: false, capture: true });
  window.addEventListener('keydown', event => {
    if (paused() || event.ctrlKey || event.metaKey || event.altKey
      || event.target.closest?.('input, textarea, select, [contenteditable]')) return;
    if (!['+', '=', '-'].includes(event.key)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    change(event.key === '-' ? -1 : 1);
  }, { ...options, capture: true });
  return () => controller.abort();
}

/** Mount friendly project controls outside the selection inspector.
 * @param {HTMLElement} host Settings home. @param {object} state Editor API.
 * @returns {HTMLFieldSetElement} Parent can disable settings during play.
 */
export function mountPlaySettings(host, state) {
  host.querySelector('#play-settings')?.remove();
  const fieldset = document.createElement('fieldset');
  fieldset.id = 'play-settings';
  const legend = document.createElement('legend');
  legend.textContent = 'Play camera';
  fieldset.append(legend);
  const settings = readPlaySettings(state.root);
  for (const [key, title, step, min, max, method] of [
    ['cameraSmoothing', 'Catch-up seconds (0 locks on)', '0.1', '0', null, 'setCameraSmoothing'],
    ['defaultPlayZoom', 'Starting play zoom', '0.05', '0.25', '4', 'setDefaultPlayZoom'],
  ]) {
    const label = document.createElement('label');
    label.textContent = title;
    const input = document.createElement('input');
    Object.assign(input, { type: 'number', step, min, value: settings[key] });
    input.id = 'play-' + key;
    if (max) input.max = max;
    label.htmlFor = input.id;
    input.addEventListener('change', () => {
      if (input.value !== '' && input.checkValidity()) state[method](Number(input.value));
      input.value = readPlaySettings(state.root)[key];
      fieldset.dispatchEvent(new Event('camera-settings-change'));
    });
    label.append(input);
    fieldset.append(label);
  }
  const help = document.createElement('p');
  help.textContent = 'Catch-up shortcut sets X, Y and Z together. Higher catch-up is lazier. Play zoom: wheel or + and -. Stop restores the project starting zoom.';
  fieldset.append(help);
  host.append(fieldset);
  if (host.ownerDocument) mountCameraInspector(fieldset,state);
  return fieldset;
}

/**
 * Project camera inspector, inside the existing Play camera group. View > Camera
 * opens this same group rather than creating a new dock or editing a scene node.
 * Every field writes through state.setCameraConfig, the public authoring API;
 * invalid candidates are rejected atomically and the accepted values are redrawn.
 * @param {HTMLElement} host Existing inspector fieldset.
 * @param {object} state Editor model with root and setCameraConfig.
 * @returns {HTMLDetailsElement} Camera selection section.
 */
export function mountCameraInspector(host,state) {
  const doc=host.ownerDocument;
  const section=doc.createElement('details'); section.id='camera-inspector';
  const summary=doc.createElement('summary'); summary.textContent='Camera configuration';
  const body=doc.createElement('div');
  const status=doc.createElement('p'); status.setAttribute('role','status');
  section.append(summary,body,status); host.append(section);
  function render() {
    body.replaceChildren();
    const c=readCameraConfig(state.root);
    const quick=host.querySelector('#play-cameraSmoothing');
    // The shortcut represents all three native axes, never only the drawing pair.
    if(quick) { quick.value=c.smoothingX===c.smoothingY && c.smoothingY===c.smoothingZ ? c.smoothingX : ''; quick.placeholder='Axes differ'; }
    const zoom=host.querySelector('#play-defaultPlayZoom');
    if(zoom) zoom.value=c.zoom;
    function write(patch) {
      try { state.setCameraConfig(patch); status.textContent='Camera settings saved.'; }
      catch(error) { status.textContent=error.message; }
      render();
    }
    function input(key,title,value,type='number',apply=null) {
      const label=doc.createElement('label'); label.textContent=title;
      const control=doc.createElement('input'); control.id='camera-'+key; control.type=type;
      if(type==='checkbox') control.checked=value;
      else {control.value=value;control.step='any';}
      label.htmlFor=control.id;
      control.addEventListener('change',()=> {
        const value=type==='checkbox' ? control.checked : control.value==='' ? null : Number(control.value);
        if(apply) apply(value); else write({[key]:value});
      });
      label.append(control); body.append(label); return control;
    }
    input('enabled','Enable runtime camera',c.enabled,'checkbox');
    const label=doc.createElement('label'); label.textContent='Follow target';
    const target=doc.createElement('select'); target.id='camera-followTarget'; label.htmlFor=target.id;
    const choices=[['','None'],...state.listNodes().map(({node})=>[node.id,node.name])];
    if(c.followTarget && !choices.some(([id])=>id===c.followTarget)) choices.push([c.followTarget,'Missing target']);
    for(const [id,name] of choices) {
      const option=doc.createElement('option');option.value=id;option.textContent=name;target.append(option);
    }
    target.value=c.followTarget ?? '';
    target.addEventListener('change',()=>write({followTarget:target.value || null}));
    label.append(target);body.append(label);
    for(const [key,title] of [['smoothingX','Follow catch-up X seconds'],['smoothingY','Follow catch-up Y seconds'],['smoothingZ','Follow catch-up Z seconds'],
      ['offsetX','Follow offset X'],['offsetY','Follow offset Y'],['offsetZ','Follow offset Z'],['pitch','View pitch radians'],['zoom','Authored camera zoom']]) input(key,title,c[key]);
    for(const key of ['minX','maxX','minY','maxY','minZ','maxZ']) input(key,'Center bound '+key+' (blank is unlimited)',c.bounds?.[key] ?? '',
      'number',value=> {
        const bounds={...readCameraConfig(state.root).bounds};
        if(value===null) delete bounds[key]; else bounds[key]=value;
        write({bounds:Object.keys(bounds).length ? bounds : null});
      });
    for(const key of ['strength','duration','seed']) input('shake-'+key,'Shake '+key,c.shake[key],'number',value=>
      write({shake:{...readCameraConfig(state.root).shake,[key]:value}}));
    const help=doc.createElement('p');
    help.textContent='Catch-up 0 locks on. Higher seconds follow lazily on each fixed simulation step. Bounds clamp the world-space center. Runtime moves, zoom and shake reset on Stop.';
    body.append(help);
  }
  host.addEventListener('camera-settings-change',render);
  render();
  // Hidden command is a real focus/open action used by the existing menu router.
  doc.querySelector('#camera-select')?.remove();
  const command=doc.createElement('button');command.id='camera-select';command.type='button';command.hidden=true;
  command.textContent='Select project camera';
  command.addEventListener('click',()=> {
    render();section.open=true;
    const toggle=doc.querySelector('[data-dock-toggle="inspector-dock"]');
    if(toggle?.getAttribute('aria-pressed')==='false') toggle.click();
    for(let parent=section.parentElement;parent;parent=parent.parentElement) if(parent.tagName==='DETAILS') parent.open=true;
    section.scrollIntoView({block:'nearest'});body.querySelector('input')?.focus();
  });
  host.append(command);return section;
}
