// The language of the client on this computer. The Chinese words in the code are
// the source, each other language is a file of pairs like client.en.mjs.
import {readFileSync} from 'node:fs'
import {languages,speaker} from './public/lang.js'

const known=l=>Object.hasOwn(languages,l)?l:''
// A package speaks like the page it was downloaded from.
function packed(){
  try{return known(readFileSync(new URL('room.txt',import.meta.url),'utf8').split(/\r?\n/)[1]?.trim()??'')}catch{return ''}
}
// AI_OFFICE_LANG comes first, the language of the computer is the last resort.
export const lang=known((process.env.AI_OFFICE_LANG||'').slice(0,2).toLowerCase())||packed()||
  (Intl.DateTimeFormat().resolvedOptions().locale.startsWith('zh')?'zh':'en')
const look=speaker(lang==='zh'?null:(await import('./client.'+lang+'.mjs')).default)
export const tr=(parts,...values)=>look(parts,values).join('')
