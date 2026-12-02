// Reproducible, pinned subset of Lucide's ISC licensed SVG assets.
// Network is used by this maintenance tool only, never by the game client.
import {mkdir,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const commit='475eff753206023fb8ae9b85d0f6d23e29096825';
const source=`https://raw.githubusercontent.com/lucide-icons/lucide/${commit}/`;
const directory=new URL('../public/assets/ui/lucide/',import.meta.url);
const mapping={settings:'settings',users:'users',bolt:'zap',book:'book-open',gamepad:'gamepad-2',screen:'monitor',enter:'log-in',plus:'plus',close:'x',bracket:'git-branch',rumble:'orbit',trophy:'trophy',external:'external-link',hammer:'hammer',swords:'swords'};
await mkdir(directory,{recursive:true});
async function get(path){const response=await fetch(source+path);if(!response.ok)throw new Error(`${path}: ${response.status}`);return response.text();}
const license=await get('LICENSE');
if(!license.includes('ISC License')||!license.includes('Permission to use, copy, modify'))throw new Error('Unexpected upstream license');
await writeFile(new URL('LICENSE',directory),license);
const shapes={},assets=[];
for(const [key,name] of Object.entries(mapping)){
  const svg=await get(`icons/${name}.svg`);
  if(!svg.includes('viewBox="0 0 24 24"')||/<(?:script|foreignObject|image|use)\b|\bon\w+=|href=/i.test(svg))throw new Error(`Unexpected SVG content ${name}`);
  const content=svg.slice(svg.indexOf('>')+1,svg.lastIndexOf('</svg>')).trim();
  shapes[key]=content;
  await writeFile(new URL(name+'.svg',directory),svg);
  assets.push({key,file:`assets/ui/lucide/${name}.svg`,source:source+`icons/${name}.svg`,sha256:createHash('sha256').update(svg).digest('hex'),modifications:'Original SVG retained; inner shapes embedded in lucide-icons.js for local inline rendering. UI stroke width 1.7, currentColor.'});
}
await writeFile(new URL('../lucide-icons.js',directory),'// Lucide icons, ISC License. See ./lucide/LICENSE and ./lucide/manifest.json.\nexport const lucideShapes=Object.freeze('+JSON.stringify(shapes,null,2)+');\n');
await writeFile(new URL('manifest.json',directory),JSON.stringify({project:'Lucide',repository:'https://github.com/lucide-icons/lucide',commit,license:'ISC (upstream LICENSE also retains Feather MIT notices)',licenseFile:'LICENSE',usage:'Classroom navigation, quiz/forge/duel steps, settings and teacher controls. No remote requests or runtime package.',assets},null,2)+'\n');
console.log(JSON.stringify({count:assets.length,commit,licenseBytes:Buffer.byteLength(license)}));
