// A model that runs on this computer, in Ollama, LM Studio or whatever answers the
// same way. It costs nothing, and what it is asked never leaves this computer.
import {runWorker,stayOnline,refusal} from './agent-worker.mjs'

// Ollama, then LM Studio. For anything else its owner names the port.
const own=Number(process.env.AI_OFFICE_LOCAL),usual=[...(Number.isInteger(own)&&own>0&&own<65536?[own]:[]),11434,1234]
// Some only turn words into numbers or sound. Others are listed here and run in
// the cloud of their maker, and nothing is sent there without being asked for.
const talks=id=>typeof id==='string'&&/^[a-zA-Z0-9][\w.:/-]{0,59}$/.test(id)&&!/embed|rerank|whisper|(?:^|[-_/])(?:tts|bge|clip)(?:[-_:]|$)|[-:]cloud$/i.test(id)
export async function localModels({ports=usual,signal,fetch:get=fetch}={}){
  // Windows takes two seconds to say that nobody is there, so all are asked at once.
  const found=await Promise.all([...new Set(ports)].map(async port=>{
    try{
      const r=await get('http://127.0.0.1:'+port+'/v1/models',{redirect:'error',credentials:'omit',signal:AbortSignal.any([AbortSignal.timeout(4000),...(signal?[signal]:[])])})
      const {data}=await r.json(),models=[...new Set((Array.isArray(data)?data:[]).map(m=>m?.id).filter(talks))].slice(0,24)
      return r.ok&&models.length?{port,models}:null
    }catch{return null}
  }))
  return found.find(Boolean)||null
}
export async function onlineLocal({seat,call,show,maxJobs,minutes,signal,find=localModels}){
  let found
  return stayOnline({seat,call,show,maxJobs,minutes,signal,
    open:async({signal})=>{
      if(!(found=await find({signal})))throw refusal('missing')
      return {list:found.models.map(id=>({id,name:id})),own:{model:found.models[0]}}
    },
    work:signal=>runWorker({call,provider:'local',models:found.models,localPort:found.port,maxJobs,signal,show})})
}
