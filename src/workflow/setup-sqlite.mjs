import {execFileSync} from 'node:child_process'
import {readFileSync,mkdirSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {createRequire} from 'node:module'
import {fileURLToPath} from 'node:url'
// n8n needs this one compiled file. It is fetched from its own release and checked.
process.chdir(fileURLToPath(new URL('.',import.meta.url)))
if(process.platform!=='win32'||process.arch!=='x64')throw Error('This setup targets Windows x64.')
const require=createRequire(new URL('./engine/package.json',import.meta.url))
if(require('sqlite3/package.json').version!=='5.1.7')throw Error('Unexpected SQLite version.')
mkdirSync('../../data/n8n',{recursive:true})
const archive='../../data/n8n/sqlite-win-x64.tar.gz'
execFileSync('curl.exe',['-fsSL','--ssl-revoke-best-effort','--retry','3','-o',archive,'https://github.com/TryGhost/node-sqlite3/releases/download/v5.1.7/sqlite3-v5.1.7-napi-v6-win32-x64.tar.gz'],{windowsHide:true})
if(createHash('sha256').update(readFileSync(archive)).digest('hex')!=='7a55f7adb5fc3126156c56253511ec5ac38110531281ecbafbe71244555e93ce')throw Error('SQLite archive changed.')
execFileSync('tar.exe',['-xf',archive,'-C','engine/node_modules/sqlite3','build/Release/node_sqlite3.node'],{windowsHide:true})
console.log('SQLite ready',require('sqlite3').VERSION)
