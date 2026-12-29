// Builds the small tray program and puts Nomi in the Start menu and on the desktop.
//   npm run desktop            builds when needed, then installs the shortcuts
//   npm run desktop -- --build  only builds Nomi.exe again
import {spawnSync} from 'node:child_process'
import {existsSync} from 'node:fs'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'

const root=fileURLToPath(new URL('../',import.meta.url)),only=process.argv.includes('--build')
const run=(file,args)=>{
  const {status,error}=spawnSync(file,args,{cwd:root,stdio:'inherit'})
  if(error||status)throw Error('Could not run '+file+'. Check that this folder is writable.')
}
if(process.platform!=='win32')throw Error('The tray program is for Windows. Use npm start.')
if(only||!existsSync(join(root,'Nomi.exe'))){
  run(join(process.env.WINDIR,'Microsoft.NET/Framework64/v4.0.30319/csc.exe'),['/nologo','/target:winexe','/optimize+','/win32icon:desktop\\Nomi.ico','/out:Nomi.exe',
    '/r:System.Drawing.dll','/r:System.Windows.Forms.dll','/r:Microsoft.CSharp.dll','desktop\\Nomi.cs'])
}
if(!only)run(join(root,'Nomi.exe'),['--install'])
