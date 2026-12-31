'use strict';
/* Appearance is a device preference, independent of membership and available offline. */
const appearance = (() => {
  const key = 'sro-gear:appearance';
  const supported = v => ['auto', 'light', 'dark'].includes(v);
  const system = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;
  function read() {
    try { const v = localStorage.getItem(key); return supported(v) ? v : 'auto'; }
    catch (_) { return 'auto'; }
  }
  let choice = read();
  function apply() {
    const mode = choice === 'dark' || (choice === 'auto' && system?.matches) ? 'dark' : 'light';
    document.documentElement.dataset.mode = mode;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = mode === 'dark' ? '#121319' : '#f4f4f8';
    const picker = document.getElementById('appearanceMode');
    if (picker) picker.value = choice;
  }
  function set(value) {
    if (!supported(value)) return;
    choice = value;
    try { localStorage.setItem(key, value); } catch (_) { /* still apply in this tab */ }
    apply();
  }
  // Apply before the stylesheet loads; changing modes never rerenders or discards a form.
  apply();
  const changed = () => { if (choice === 'auto') apply(); };
  if (system?.addEventListener) system.addEventListener('change', changed);
  else if (system?.addListener) system.addListener(changed);
  window.addEventListener('storage', e => { if (e.key === key || e.key === null) { choice = read(); apply(); } });
  document.addEventListener('change', e => { if (e.target.id === 'appearanceMode') set(e.target.value); });
  return { get: () => choice };
})();
function appearancePanel() {
  const current = appearance.get();
  return '<section class="panel profile appearance-panel"><h2>Appearance</h2><label class="f"><span>Display mode</span><select id="appearanceMode">'
    + [['auto','Auto (follow device)'],['light','Light'],['dark','Dark']].map(([value,label]) => '<option value="'+value+'" '+(current===value?'selected':'')+'>'+label+'</option>').join('')
    + '</select></label><p class="caption">Saved on this device.</p></section>';
}
