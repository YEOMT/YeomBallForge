import fs from 'node:fs/promises';
import path from 'node:path';
import {gzipSync,gunzipSync} from 'node:zlib';
import assert from 'node:assert/strict';
export async function readEvidence(file){try{return await fs.readFile(file);}catch(e){if(e.code!=='ENOENT')throw e;return gunzipSync(await fs.readFile(file+'.gz'));}}
export async function writeMatches(file,records){await fs.writeFile(file+'.gz',gzipSync(Buffer.from(JSON.stringify(records)),{level:6}));}
// Only task-generated artifacts may be packed. Verify a lossless round trip
// and the saved archive before removing the redundant uncompressed file.
export async function packArtifact(file){
 const root=path.resolve('artifacts')+path.sep,target=path.resolve(file);assert.ok(target.startsWith(root),'outside task artifacts');
 const bytes=await fs.readFile(target);JSON.parse(bytes);const zipped=gzipSync(bytes,{level:6});assert.deepEqual(gunzipSync(zipped),bytes);
 await fs.writeFile(target+'.gz',zipped);assert.deepEqual(gunzipSync(await fs.readFile(target+'.gz')),bytes);await fs.unlink(target);
 return {file,originalBytes:bytes.length,compressedBytes:zipped.length};
}
