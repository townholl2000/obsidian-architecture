// Compile the actual TS modules with the project's TypeScript, then test without external APIs.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const ts = require('typescript');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(),'obsidian-kt2-'));
for(const name of ['catalog','standards','specification','api']){
  const src=fs.readFileSync(path.join(__dirname,'../lib',name+'.ts'),'utf8');
  const out=ts.transpileModule(src,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS},reportDiagnostics:true});
  assert.equal(out.diagnostics.length,0);
  fs.writeFileSync(path.join(tmp,name+'.js'),out.outputText);
}
const {catalog,alternativesFor}=require(path.join(tmp,'catalog.js'));
const {standards}=require(path.join(tmp,'standards.js'));
const {normalizeAnalysis,replaceMaterial,estimateTotal,specificationCSV,unitPrice}=require(path.join(tmp,'specification.js'));
const {handleApi}=require(path.join(tmp,'api.js'));
const result=()=>normalizeAnalysis({selections:[{id:'roof',zoneLabel:'Кровля',evidence:'visible'},{id:'brick',zoneLabel:'Фасад',evidence:'visible'}]},'KZ');
test('20 unique material cards; all references resolve',()=>{assert.equal(catalog.length,20);assert.equal(new Set(catalog.map(m=>m.id)).size,20);for(const m of catalog){assert.ok(m.sources.length);for(const r of m.standardRefs||[])assert.ok(standards.some(s=>s.id===r.id));}});
test('all six application groups have alternatives; no cross-group suggestions',()=>{for(const id of ['roof','glass','wool','stone','paving','brick'])assert.ok(alternativesFor(id).length>=2);assert.ok(alternativesFor('roof').every(x=>x.id.startsWith('roof-')))});
test('AI cannot inject material prices or unknown IDs',()=>{const r=normalizeAnalysis({selections:[{id:'fake',price:5},{id:'roof',quantity:200,unitPrice:1,evidence:'visible'},{id:'roof'}]},'KZ');assert.equal(r.materials.length,1);assert.equal(unitPrice(r.materials[0]),5350);assert.equal(r.materials[0].quantity,undefined);assert.equal(r.materials[0].evidence,'assumed');});
test('replacement preserves zone and quantity but not old manual price',()=>{const r=result();r.materials[0].quantity=100;r.materials[0].unitPrice=8000;r.materials[0].manualPrice=true;const n=replaceMaterial(r,'roof','roof-12');assert.equal(n.materials[0].quantity,100);assert.equal(unitPrice(n.materials[0]),4650);assert.equal(n.materials[0].zoneLabel,'Кровля');assert.equal(n.materials[0].substituted,true);assert.equal(estimateTotal(n.materials).total,465000);});
test('cross-zone and duplicate substitutions rejected',()=>{const r=result();assert.equal(replaceMaterial(r,'roof','glass'),r);assert.equal(replaceMaterial(r,'roof','brick'),r);});
test('missing quantities and prices do not count as zero-priced materials',()=>{const r=result();assert.deepEqual(estimateTotal(r.materials),{known:0,count:2,total:0});r.materials[0].quantity=10;assert.deepEqual(estimateTotal(r.materials),{known:1,count:2,total:53500});});
test('manual price override and CSV export with KZT and provenance',()=>{const r=result();r.materials[0].quantity=2;r.materials[0].unitPrice=7000;r.materials[0].manualPrice=true;assert.equal(estimateTotal(r.materials).total,14000);r.budgetLimit=20000;const csv=specificationCSV(r);assert.match(csv,/Цена за ед., KZT/);assert.match(csv,/14000/);assert.match(csv,/Введена пользователем/);assert.match(csv,/20000/);assert.match(csv,/1 из 2/);});
test('CSV distinguishes missing estimate from zero',()=>assert.match(specificationCSV(result()),/Сумма известных строк, KZT";"Не определена/));
const payload={image:'data:image/png;base64,AAAA',style:'Минимализм',building:'Частный дом',climate:'Алматы',description:'test',budget:'Базовый',jurisdiction:'KZ',previous:['roof','fake']};
const req=(action,body)=>new Request('https://test.local/api/'+action,{method:'POST',headers:{origin:'https://test.local','content-type':'application/json'},body:JSON.stringify(body)});
test('material API receives catalog prices and previous known selections',async()=>{const old=global.fetch;try{global.fetch=async(url,init)=>{assert.match(url,/responses$/);const body=JSON.parse(init.body);const prompt=body.input[0].content[0].text;assert.match(prompt,/"previous":\["roof"\]/);assert.match(prompt,/"priceKZT":4650/);return Response.json({output:[{content:[{type:'output_text',text:JSON.stringify({selections:[{id:'roof-12',zoneLabel:'Кровля'}]})}]}]})};const r=await handleApi(req('materials',payload),{OPENAI_API_KEY:'fake',reservePaidAttempt:async()=>true});assert.equal(r.status,200);assert.equal((await r.json()).materials[0].id,'roof-12');}finally{global.fetch=old;}});
test('render request uses the new selected visible product, not old or hidden products',async()=>{const old=global.fetch;try{global.fetch=async(url,init)=>{assert.match(url,/images\/edits$/);const prompt=init.body.get('prompt');assert.match(prompt,/ST10/);assert.doesNotMatch(prompt,/ST01|ТЕХНОВЕНТ/);return Response.json({data:[{b64_json:'AAAA'}]})};const r=await handleApi(req('render',{...payload,materials:[{id:'stone-10'},{id:'wool-prof'}]}),{OPENAI_API_KEY:'fake',reservePaidAttempt:async()=>true});assert.equal(r.status,200);assert.match((await r.json()).image,/data:image\/jpeg/);}finally{global.fetch=old;}});
test.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));
