const fs=require('node:fs');
const path=require('node:path');
const {createHash}=require('node:crypto');
const {zipSync,unzipSync}=require('./vendor/fflate-0.8.4');
const version=require('./package.json').version;
function read(file) {
  if (file.endsWith('.png')) return fs.readFileSync(file);
  return Buffer.from(fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n'));
}
const html=read('index.html').toString();
const files=['index.html','style.css','example.csv','INSTALL.txt','vendor/fflate-LICENSE.txt',
  ...Array.from(html.matchAll(/<script src="([^"?]+)/g),m=>m[1])];
const sums=[];
function pack(kind,content) {
  const name='booking-link-reader-'+kind+'-'+version+'.zip';
  const data=zipSync(content,{level:6,mtime:new Date(2026,0,1)});
  const extracted=unzipSync(data);
  for (const [file,bytes] of Object.entries(content)) {
    if (!bytes.equals(extracted[file])) throw Error('Archive mismatch: '+file);
    const dest=path.join('dist',kind,file);
    fs.mkdirSync(path.dirname(dest),{recursive:true});
    fs.writeFileSync(dest,extracted[file]);
  }
  fs.writeFileSync('dist/'+name,data);
  sums.push(createHash('sha256').update(data).digest('hex')+'  '+name);
  console.log(name,data.length);
}
const bundle=Object.fromEntries(files.map(file=>[file,read(file)]));
pack('offline',bundle);
const extension={...bundle};
extension['index.html']=Buffer.from(html.replace('</body>','<script src="bridge.js"></script></body>'));
for (const file of ['manifest.json','bridge.js','worker.js','icon16.png','icon48.png','icon128.png'])
  extension[file]=read('extension/'+file);
if (JSON.parse(extension['manifest.json']).version!==version) throw Error('Version mismatch');
pack('extension',extension);
fs.writeFileSync('dist/SHA256SUMS.txt',sums.join('\n')+'\n');
