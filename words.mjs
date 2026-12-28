// What the room says and writes, in the languages of public/lang.js. The Chinese words
// in the code are the source, each other language is a file of pairs like server.en.mjs.
//
//   say`任务 #${n} · ${title}`     is written once, in the language of the room
//   told`每天次数请填 1 至 ${n}`   is an error with a value, put into words for whoever asked
//
// An error without a value is a plain text and is looked up as it is.
import {languages,speaker} from './public/lang.js'

const books={},tongues={}
for(const l of Object.keys(languages)){
 books[l]=l==='zh'?{}:(await import('./server.'+l+'.mjs')).default
 tongues[l]=speaker(books[l])
}
export const isLanguage=l=>typeof l==='string'&&Object.hasOwn(languages,l)
export const speak=l=>(parts,...values)=>tongues[l](parts,values).join('')
export const tell=(l,text)=>text?.parts?tongues[l](text.parts,text.values.map(v=>v?.parts?tell(l,v):v)).join(''):
 Object.hasOwn(books[l],text)?books[l][text]:text
export const told=(parts,...values)=>({parts,values,toString(){return tell('zh',this)}})
// What went wrong, as a value for the text around it.
export const cause=e=>e.told?.parts?e.told:told([String(e.told??e.message)])
// The first language somebody asks for that is here. Programs ask for none.
export const wanted=(header,usual)=>(header||'').split(',').map(v=>v.trim().slice(0,2).toLowerCase()).find(isLanguage)||usual
// For a window that opens before the language of the room is known.
export const both=text=>[...new Set(Object.keys(languages).map(l=>tell(l,text)))].join('\n')
