/* Tests without Google: appearance follows the device, supports overrides and survives reload. */
const fs=require('fs'),vm=require('vm'),assert=require('assert'),path=require('path');
process.chdir(path.join(__dirname,'..'));
const code=fs.readFileSync('js/appearance.js','utf8'),key='sro-gear:appearance';
function make(storage={},dark=false,blocked=false){
 const events={},root={dataset:{}},meta={},picker={id:'appearanceMode'},system={matches:dark,addEventListener:(k,f)=>events.system=f};
 const ctx=vm.createContext({localStorage:{getItem:k=>{if(blocked)throw Error('blocked');return storage[k]||null;},setItem:(k,v)=>{if(blocked)throw Error('blocked');storage[k]=v;}},matchMedia:()=>system,document:{documentElement:root,querySelector:()=>meta,getElementById:()=>picker,addEventListener:(k,f)=>events[k]=f},window:{addEventListener:(k,f)=>events[k]=f}});
 vm.runInContext(code,ctx);
 return {root,meta,picker,ctx,change(value){events.change({target:{id:picker.id,value}});},system(value){system.matches=value;events.system();},storage(){events.storage({key});}};
}
const store={}, app=make(store,true);
assert.equal(app.root.dataset.mode,'dark');assert.equal(app.meta.content,'#121319');assert.equal(app.picker.value,'auto');
app.system(false);assert.equal(app.root.dataset.mode,'light');assert.equal(app.meta.content,'#f4f4f8');
app.change('dark');assert.equal(store[key],'dark');assert.equal(app.root.dataset.mode,'dark');
app.system(false);assert.equal(app.root.dataset.mode,'dark','manual override survives OS change');
assert.equal(make(store,false).root.dataset.mode,'dark','stored override survives reload');
app.change('light');app.system(true);assert.equal(app.root.dataset.mode,'light');
app.change('auto');assert.equal(app.root.dataset.mode,'dark');assert.equal(app.picker.value,'auto');
app.change('invalid');assert.equal(store[key],'auto');
store[key]='light';app.storage();assert.equal(app.root.dataset.mode,'light','same-browser tabs stay in step');
assert(vm.runInContext('appearancePanel()',app.ctx).includes('value="light" selected'));
assert.equal(make({[key]:'invalid'},true).root.dataset.mode,'dark');
const privateMode=make({},false,true);privateMode.change('dark');assert.equal(privateMode.root.dataset.mode,'dark');
assert(fs.readFileSync('sw.js','utf8').includes("'js/appearance.js'"));
const html=fs.readFileSync('index.html','utf8');assert(html.indexOf('js/appearance.js')<html.indexOf('css/styles.css'),'mode initializes before CSS');
console.log('PASS: auto follows system, manual modes persist and resist system changes, tabs synchronize, no-storage mode works, offline assets included.');

// These values are the Trip Planner default theme roles, not approximations.
const css=fs.readFileSync('css/styles.css','utf8');
const tokens=block=>Object.fromEntries([...block.matchAll(/(--[\w-]+):\s*(#[0-9a-f]{6})\s*;/gi)].map(m=>[m[1],m[2].toUpperCase()]));
const light=tokens(css.match(/:root\s*\{([^}]+)\}/)[1]);
const dark={...light,...tokens(css.match(/:root\[data-mode="dark"\]\s*\{([^}]+)\}/)[1])};
for(const [actual,expected] of [[light,{'--pink':'#EA2088','--pink-ink':'#DC1E80','--pink-dark':'#CE1C78','--pink-display':'#EA2088','--pink-button':'#DC1E80','--pink-soft':'#FEEFF7','--bg':'#F4F4F8','--surface':'#FFFFFF','--panel':'#ECEEF3','--ink':'#1C1B1F','--line':'#D9D9E3'}],[dark,{'--pink':'#EA2088','--pink-ink':'#ED3B96','--pink-dark':'#F063AC','--pink-display':'#EA2088','--pink-button':'#DC1E80','--pink-soft':'#401E38','--bg':'#121319','--surface':'#1B1D27','--panel':'#262836','--ink':'#E9E9F2','--line':'#34374A'}]])for(const [key,value] of Object.entries(expected))assert.equal(actual[key],value,key);
assert.equal(JSON.parse(fs.readFileSync('manifest.webmanifest','utf8')).theme_color.toUpperCase(),light['--bg']);
console.log('PASS: exact Trip Planner colour roles in both modes.');
