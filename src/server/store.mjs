// Saved chats, memories and photos, in one SQLite file on this computer.
import {DatabaseSync} from 'node:sqlite'

const photoId=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/
const kinds=['memory','document','instructions']
export function openStore(path){
  const db=new DatabaseSync(path)
  db.exec('CREATE TABLE IF NOT EXISTS chats (id TEXT PRIMARY KEY, title TEXT, messages TEXT, updated INTEGER)')
  db.exec('CREATE TABLE IF NOT EXISTS records (id TEXT PRIMARY KEY, kind TEXT NOT NULL, body TEXT NOT NULL)')
  // A photo lives as long as a saved chat mentions it.
  db.exec('CREATE TABLE IF NOT EXISTS photos (id TEXT PRIMARY KEY, data BLOB NOT NULL)')
  const mentioned=id=>!!db.prepare('SELECT 1 FROM chats WHERE instr(messages,?) LIMIT 1').get(id)
  const photosIn=id=>JSON.parse(db.prepare('SELECT messages FROM chats WHERE id=?').get(id)?.messages??'[]').map(m=>m.photo).filter(p=>photoId.test(p))
  const dropUnused=ids=>{for(const id of ids)if(!mentioned(id))db.prepare('DELETE FROM photos WHERE id=?').run(id)}
  return {
    chats:()=>db.prepare('SELECT * FROM chats ORDER BY updated DESC').all().map(c=>({...c,messages:JSON.parse(c.messages)})),
    count:()=>db.prepare('SELECT count(*) AS n FROM chats').get().n,
    save(id,title,messages){
      const before=photosIn(id)
      db.prepare('INSERT OR REPLACE INTO chats VALUES (?,?,?,?)').run(id,title,JSON.stringify(messages),Date.now())
      dropUnused(before)
    },
    remove(id){
      const before=photosIn(id)
      db.prepare('DELETE FROM chats WHERE id=?').run(id)
      dropUnused(before)
    },
    rename:(id,title)=>db.prepare('UPDATE chats SET title=? WHERE id=?').run(title,id).changes>0,
    /** Replace a title only while nobody has changed it. */
    retitle:(id,title,before)=>db.prepare('UPDATE chats SET title=? WHERE id=? AND title=?').run(title,id,before),
    records:()=>db.prepare('SELECT body FROM records').all().map(r=>JSON.parse(r.body)).filter(r=>kinds.includes(r.kind)),
    keepRecord(id,record){
      if(record===null)return !!db.prepare('DELETE FROM records WHERE id=?').run(id)
      if(record?.id!==id||!kinds.includes(record.kind)||typeof record.text!=='string')return false
      db.prepare('INSERT OR REPLACE INTO records VALUES (?,?,?)').run(id,record.kind,JSON.stringify(record))
      return true
    },
    photo:id=>photoId.test(id)?db.prepare('SELECT data FROM photos WHERE id=?').get(id)?.data??null:null,
    /** JPEG only, and only for a chat that is already saved. */
    keepPhoto(id,data){
      if(!photoId.test(id)||data.length>3000000||data[0]!==0xff||data[1]!==0xd8||!mentioned(id))return false
      db.prepare('INSERT OR REPLACE INTO photos VALUES (?,?)').run(id,data)
      return true
    }
  }
}
