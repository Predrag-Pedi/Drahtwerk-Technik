// Build off the web host. Keep the private signing key outside the checkout.
import {execFileSync} from 'node:child_process';
import {createHash,createPrivateKey,createPublicKey,generateKeyPairSync,sign} from 'node:crypto';
import {mkdirSync,readFileSync,writeFileSync,unlinkSync} from 'node:fs';
import {resolve} from 'node:path';

const root=resolve(import.meta.dirname,'..'),cwd=resolve(root,'connector');
const test=process.argv.includes('--test'),keyFile=process.env.SCHALTBASE_SIGNING_KEY_FILE;
if(!test&&!keyFile)throw Error('Offline-Signaturschlüssel angeben oder --test verwenden.');
const key=test?generateKeyPairSync('ed25519').privateKey:createPrivateKey(readFileSync(keyFile));
if(key.asymmetricKeyType!=='ed25519')throw Error('Ed25519-Schlüssel erforderlich.');
const pub=createPublicKey(key).export({type:'spki',format:'der'}).toString('base64');
const output=resolve(root,test?'runtime/connector-test':'runtime/connector');
const exe=resolve(output,'SchaltBase-Setup.exe');
const version=readFileSync(resolve(cwd,'service.go'),'utf8').match(/^var version = "(\d+\.\d+\.\d+)"$/m)[1];
mkdirSync(output,{recursive:true});
const run=(cmd,args,env=process.env)=>execFileSync(cmd,args,{cwd,env,stdio:'inherit'});

// Wrap the brand PNG losslessly as one Explorer icon resource.
const icon=resolve(output,'setup.ico'),png=readFileSync(resolve(cwd,'ui/schaltbase.png'));
const header=Buffer.from('0000010001005c5c0000010020000000000016000000','hex');
header.writeUInt32LE(png.length,14);
writeFileSync(icon,Buffer.concat([header,png]));
const resource=resolve(cwd,'resource_windows_amd64.syso');
run('rsrc',['-arch','amd64','-ico',icon,'-o',resource]);
try{
 const ldflags='-H=windowsgui -s -w -X main.updatePublicKey='+pub+(test?' -X main.site=http://127.0.0.1:4173':'');
 run('go',['build','-buildvcs=false','-trimpath','-ldflags',ldflags,'-o',exe,'.'],{...process.env,GOOS:'windows',GOARCH:'amd64',CGO_ENABLED:'0'});
}finally{unlinkSync(resource);}
if(!test&&process.env.SCHALTBASE_AUTHENTICODE_SIGNER)run(process.env.SCHALTBASE_AUTHENTICODE_SIGNER,[exe]);
const sha256=createHash('sha256').update(readFileSync(exe)).digest('hex');
const signature=sign(null,Buffer.from('SchaltBase/windows-amd64/'+version+'/'+sha256),key).toString('base64');
writeFileSync(resolve(output,'public-key.txt'),pub+'\n');
writeFileSync(resolve(output,'release.json'),JSON.stringify({version,sha256,signature,test})+'\n');
console.log(test?'Lokaler Testbuild, nur Loopback.':'Release-Build',version,output);
