/* Category picker, serialization and catalogue filtering, without Google or a browser. */
const fs=require('fs'),vm=require('vm'),assert=require('assert'),path=require('path');
process.chdir(path.join(__dirname,'..'));
const ctx=vm.createContext({console,Date,Intl,APP_VERSION:'test',window:{addEventListener(){}},document:{getElementById:()=>({}),addEventListener(){}},FormData:class{constructor(form){this.rows=form.rows;}*[Symbol.iterator](){yield* this.rows;}getAll(name){return this.rows.filter(([k])=>k===name).map(([,v])=>v);}}});
vm.runInContext(fs.readFileSync('js/app.js','utf8').replace(/\nboot\(\);\s*$/,''),ctx);
const run=s=>vm.runInContext(s,ctx),json=s=>JSON.parse(run('JSON.stringify('+s+')'));
run(`data={schemaVersion:21,me:{id:'owner'},categories:['Paddling','Safety','Tools'].map(name=>({name})),gear:[]};
const bag={id:'bag',ownerId:'owner',category:'Paddling',categories:['Paddling','Safety','Safety'],product:'Throw bag'};
data.gear=[bag,{id:'other',ownerId:'owner',category:'Tools'}];view='My equipment';`);
assert.deepEqual(json('itemCategories(bag)'),['Paddling','Safety']);
assert.deepEqual(json("itemCategories({category:'Tools'})"),['Tools']);
assert.equal((run('pill(bag)').match(/gear-category-pill/g)||[]).length,2);
assert(run("pill({category:'<script>'})").includes('&lt;script&gt;'));
for(const [cat,ids] of [['Safety','bag'],['Paddling','bag'],['Tools','other'],['','bag,other']]){
 run('filter.category='+JSON.stringify(cat));assert.equal(run('filtered().map(g=>g.id).join()'),ids);
}
const html=run('gearCategoryFields(bag)');
assert(html.includes('Primary category')&&html.includes('Additional categories (optional)'));
assert(html.includes('value="Safety" checked'));
assert(html.includes('value="Paddling" disabled'));
run('data.schemaVersion=20');assert(!run('gearCategoryFields(bag)').includes('additionalCategories'));
run('data.schemaVersion=21');
run(`const makeForm=(rows,hasExtras=true)=>({rows,querySelector:()=>hasExtras?{}:null,querySelectorAll:()=>[{name:'additionalCategories',checked:true},{name:'ordinary',checked:false}]});
const labels=[{value:'Paddling',checked:false},{value:'Safety',checked:true},{value:'Tools',checked:true}].map(x=>({...x,label:{},closest(){return this.label;}}));
const f={elements:{category:{value:'Safety'}},querySelectorAll:()=>labels};syncGearCategoryChoices(f);`);
assert.deepEqual(json('labels.map(x=>[!!x.disabled,!!x.label.hidden,x.checked])'),[[false,false,false],[true,true,false],[false,false,true]]);
assert.deepEqual(json("values(makeForm([['category','Safety'],['additionalCategories','Paddling'],['additionalCategories','Tools']]))"),{category:'Safety',additionalCategories:['Paddling','Tools'],ordinary:false});
assert.deepEqual(json("values(makeForm([['category','Safety']]))"),{category:'Safety',additionalCategories:[],ordinary:false});
assert(!('additionalCategories' in json("values(makeForm([['category','Safety']],false))")));
console.log('PASS: category chooser, legacy backend fallback, no duplicate pills, additional category filters, primary change, multi-value payload and clearing categories.');
