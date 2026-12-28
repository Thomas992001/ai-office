import './zh.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { included, isolated, ownsJob } from '../codex-desktop.mjs'

// All inputs are synthetic. No room, credential, model or CLI is needed.
function budget() {
  return {
    ordinaryUsageAllowed:true,
    rateLimits:{
      limitId:'codex', spendControlReached:false, rateLimitReachedType:null,
      primary:{usedPercent:0}, secondary:{usedPercent:79}
    }
  }
}

test('Desktop usage requires positive authorization and an unrestricted Codex limit', () => {
  const r = budget()
  assert.equal(included(r), true)
  for (const ordinaryUsageAllowed of [false, undefined, 1, 'true'])
    assert.equal(included({...r, ordinaryUsageAllowed}), false)
  assert.equal(included({...r, spendControlReached:true}), false)
  assert.equal(included({...r, rateLimits:null}), false)
  for (const diff of [
    {limitId:'other'}, {limitId:undefined}, {spendControlReached:true},
    {rateLimitReachedType:'limitReached'}, {primary:null}
  ])
    assert.equal(included({...r, rateLimits:{...r.rateLimits, ...diff}}), false, Object.keys(diff)[0])
})

test('Both usage windows must be below 80 percent, including at the exact cutoff', () => {
  for (const key of ['primary', 'secondary']) {
    for (const usedPercent of [0, 79, 79.9, 80, 81, 100, -1, NaN, Infinity, undefined, null, '0', false]) {
      const r = budget()
      r.rateLimits[key] = {usedPercent}
      assert.equal(included(r), typeof usedPercent === 'number' && usedPercent >= 0 && usedPercent < 80,
        key + ' ' + String(usedPercent))
    }
  }
  const r = budget()
  r.rateLimits.secondary = null
  assert.equal(included(r), true)
  delete r.rateLimits.secondary
  assert.equal(included(r), true)
  delete r.rateLimits.primary
  assert.equal(included(r), false)
})

const cwd = 'C:/isolated/empty'
function session() {
  return {
    cwd, isolatedDynamicTools:true, instructionSources:[], approvalPolicy:'never',
    sandbox:{type:'readOnly', networkAccess:false},
    thread:{id:'t1', ephemeral:true, environments:[]},
    modelProvider:'openai', serviceTier:'default'
  }
}

test('Desktop session must attest isolation, working directory, provider and tier explicitly', () => {
  const x = session()
  assert.equal(isolated(x, cwd), true)
  for (const key of Object.keys(x)) {
    const candidate = session()
    delete candidate[key]
    assert.equal(isolated(candidate, cwd), false, 'missing ' + key)
  }
  for (const diff of [
    {isolatedDynamicTools:false}, {isolatedDynamicTools:1}, {instructionSources:['AGENTS.md']},
    {instructionSources:{length:0}}, {instructionSources:''}, {approvalPolicy:'on-request'},
    {modelProvider:'other'}, {serviceTier:'priority'}, {cwd:cwd + '/other'}
  ]) assert.equal(isolated({...x, ...diff}, cwd), false, JSON.stringify(diff))
})

test('Reject write access, network access, reusable sessions and inherited environments', () => {
  const x = session()
  for (const sandbox of [
    {type:'workspaceWrite', networkAccess:false}, {type:'readOnly', networkAccess:true},
    {type:'readOnly'}, {type:'readOnly', networkAccess:0}, {networkAccess:false}
  ]) assert.equal(isolated({...x, sandbox}, cwd), false, JSON.stringify(sandbox))
  for (const diff of [
    {id:''}, {id:undefined}, {ephemeral:false}, {ephemeral:undefined},
    {environments:['remote']}, {environments:undefined}, {environments:{length:0}}
  ]) assert.equal(isolated({...x, thread:{...x.thread, ...diff}}, cwd), false, JSON.stringify(diff))
})

function room() {
  const seat = {me:'bot7', provider:'codex'}
  const j = {id:9, version:4, mode:'chat', author:'Ada · 成员', text:'Question'}
  const state = {
    me:'bot7',
    users:[
      {id:'u1', name:'Ada', kind:'human', active:1},
      {id:'u2', name:'Ben', kind:'human', active:1},
      {id:'bot7', name:'Codex', kind:'bot', active:1, provider:'codex', owner:'u1'}
    ],
    jobs:[{id:9, version:4, bot:'bot7', author:'u1', reviewer:'u1', mode:'chat', status:'queued'}]
  }
  return {state, seat, j}
}

test('A queued chat from the seat owner survives renaming and unrelated jobs', () => {
  const {state, seat, j} = room()
  assert.equal(ownsJob(state, seat, j), true)
  state.users[0].name = 'Renamed'
  state.jobs.unshift({...state.jobs[0], id:8, author:'u2'})
  assert.equal(ownsJob(state, seat, j), true)
})

test('Never grant access by a display name or by matching only one of author and reviewer', () => {
  const {state, seat, j} = room()
  for (const diff of [
    {author:'u2'}, {reviewer:'u2'}, {author:'u2', reviewer:'u2'}, {author:'Ada', reviewer:'Ada'},
    {author:undefined}, {reviewer:undefined}, {bot:'bot8'}, {mode:'plan'}, {status:'working'},
    {status:'review'}, {status:'cancelled'}, {id:8}, {version:3}
  ]) {
    const jobs = [{...state.jobs[0], ...diff}]
    assert.equal(ownsJob({...state, jobs}, seat, j), false, Object.entries(diff).join(' '))
  }
  for (const diff of [{mode:'plan'}, {mode:undefined}, {version:5}, {id:11}])
    assert.equal(ownsJob(state, seat, {...j, ...diff}), false, Object.keys(diff)[0])
  // A different row's owner match cannot authorize the requested job.
  const jobs = [{...state.jobs[0], id:8}, {...state.jobs[0], author:'u2'}]
  assert.equal(ownsJob({...state, jobs}, seat, j), false)
})

test('Reject mismatched clients, revoked seats and non-Codex seats', () => {
  const {state, seat, j} = room()
  assert.equal(ownsJob({...state, me:'bot8'}, seat, j), false)
  assert.equal(ownsJob(state, {...seat, me:'bot8'}, j), false)
  assert.equal(ownsJob(state, {...seat, provider:'other'}, j), false)
  for (const diff of [{active:0}, {kind:'human'}, {provider:'other'}, {owner:'u2'}, {id:'bot8'}]) {
    const users = state.users.map(u => u.id === seat.me ? {...u, ...diff} : u)
    assert.equal(ownsJob({...state, users}, seat, j), false, JSON.stringify(diff))
  }
})
