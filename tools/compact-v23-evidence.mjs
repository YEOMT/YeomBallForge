// Keep each measured scene/profile on one JSON line; preserve every data value.
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
for(const file of ['docs/evidence-v2.3/v23-final-rumble.json','docs/v2.3-content.json','docs/evidence-v2.3/visual/visual-report.json']){
  const original=JSON.parse(await fs.readFile(file,'utf8'));
  const text='{\n'+Object.entries(original).map(([key,value])=>{
    const formatted=Array.isArray(value)?value.length?'[\n'+value.map(row=>'    '+JSON.stringify(row)).join(',\n')+'\n  ]':'[]':JSON.stringify(value,null,2).replaceAll('\n','\n  ');
    return '  '+JSON.stringify(key)+': '+formatted;
  }).join(',\n')+'\n}\n';
  assert.deepEqual(JSON.parse(text),original);await fs.writeFile(file,text);console.log(file+' preserved');
}
