// The language is the one of the room, set in the page by the server.
import {lang, look} from './lang.js'

const tr = (parts, ...values) => look(parts, values).join('')
const $ = id => document.getElementById(id)
const code = $('code'), dialog = $('confirm')
const stamp = new Intl.DateTimeFormat(lang === 'zh' ? 'zh-CN' : lang, {
  year: 'numeric', month: lang === 'zh' ? '2-digit' : 'short', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
})
const validTime = t => Number.isSafeInteger(t) && t >= 0 && t <= 8640000000000000
const labels = {mention: tr`提到我`, todo: tr`待开始`, doing: tr`进行中`}
let revision = 0, timer, pending

function mask(hide) {
  code.type = hide ? 'password' : 'text'
  $('show').textContent = hide ? tr`显示` : tr`隐藏`
}

// Invalidate every prior action, including a dialog open when this tab was left.
function clearView() {
  revision++
  clearTimeout(timer)
  pending = null
  dialog.close()
  $('detail').textContent = $('notice').textContent = ''
  $('pair').hidden = $('inbox').hidden = $('retry').hidden = true
  $('deviceId').textContent = ''
  $('deviceCard').hidden = true
  $('events').replaceChildren()
  $('expires').textContent = $('mode').textContent = ''
  code.value = ''
  mask(true)
}

function notice(message, error = false) {
  $('notice').classList.toggle('error', error)
  $('notice').textContent = message
}

function unpair(message, error = false) {
  clearView()
  $('pair').hidden = false
  notice(message, error)
}

function validate(box) {
  if (!box || !Array.isArray(box.events) || box.events.length > 50 ||
      typeof box.group !== 'boolean' || typeof box.more !== 'boolean' ||
      !validTime(box.expires) || !validTime(box.cooldownUntil)) return false
  return box.events.every(e => e && Number.isSafeInteger(e.id) && e.id > 0 &&
    validTime(e.created) && typeof e.sent === 'boolean' &&
    ((e.type === 'mention' && e.status === 'mention') ||
     (e.type === 'task' && ['todo', 'doing'].includes(e.status))))
}

function element(tag, text, cls) {
  const node = document.createElement(tag)
  node.textContent = text
  if (cls) node.className = cls
  return node
}

function render(box) {
  const now = Date.now(), version = revision
  if (box.expires <= now) return unpair(tr`配对已过期，请重新配对。`)
  const cooling = box.group && box.cooldownUntil > now
  $('mode').textContent = !box.group ? tr`只私下提醒，不会在群里发消息。` : cooling
    ? tr`下一条频道提醒要等到 ${stamp.format(box.cooldownUntil)}。`
    : tr`可以在原频道发一条固定提醒，频道成员都能看到。每件事一次，每小时最多一条。`
  $('empty').hidden = box.events.length !== 0
  $('more').hidden = !box.more
  $('expires').textContent = tr`配对有效至 ${stamp.format(box.expires)} · ${stamp.resolvedOptions().timeZone}`
  const list = $('events')
  list.replaceChildren()
  for (const {type, id, status, created, sent} of box.events) {
    const title = type === 'mention' ? tr`消息 #${id}` : tr`任务 #${id}`
    const row = element('li', ''), info = element('div', '')
    const date = element('time', stamp.format(created))
    date.dateTime = new Date(created).toISOString()
    info.append(element('strong', title), element('span', labels[status], status), date)
    row.append(info)
    if (sent) row.append(element('small', tr`已在频道提醒`))
    else if (box.group && !cooling) {
      const button = element('button', tr`在原频道 @ 本人`)
      button.setAttribute('aria-label', tr`在原频道 @ 本人，${title}`)
      button.onclick = () => {
        if (version !== revision || dialog.open) return
        if (box.expires <= Date.now()) return unpair(tr`配对已过期，请重新配对。`)
        pending = {type, id}
        $('detail').textContent = tr`将为${title} 发送固定提醒。原频道内所有成员都能看到这条消息。`
        dialog.showModal()
      }
      row.append(button)
    }
    list.append(row)
  }
  $('inbox').hidden = false
  // Local eligibility only. Never poll, schedule a send or retry a POST here.
  const next = cooling ? Math.min(box.cooldownUntil, box.expires) : box.expires
  timer = setTimeout(() => {
    if (revision === version) render(box)
  }, Math.min(next - now, 2147483647))
}

async function api(path, body) {
  const response = await fetch('/api/dot/' + path, {
    cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(15000),
    method: body ? 'POST' : 'GET',
    headers: {'x-room': '1', 'Accept-Language': lang, ...(body ? {'Content-Type': 'application/json'} : {})},
    body: body ? JSON.stringify(body) : undefined
  })
  if (!response.ok) throw response.status
  const result = await response.json()
  if (path === 'device') {
    if (!/^[A-F0-9]{16}$/.test(result?.device) || !validTime(result.expires)) throw Error()
  } else if (body ? result?.ok !== true : !validate(result)) throw Error()
  return result
}

async function update(action, body) {
  clearView()
  const version = revision
  notice(action === 'nudge' ? tr`正在发送…` : tr`正在连接…`)
  let done = ''
  try {
    if (action) {
      await api(action, body)
      if (version !== revision) return
      if (action === 'logout') return unpair(tr`已退出配对。`)
      done = action === 'pair' ? tr`配对成功。` : tr`已在原频道发送提醒。`
    }
    const box = await api('inbox')
    if (version !== revision) return
    notice(done)
    render(box)
  } catch (status) {
    if (version !== revision) return
    if (action === 'pair' && !done && [400, 401, 403, 410].includes(status)) {
      return unpair(tr`配对码无效或已过期，请核对或重新获取。`, true)
    }
    if (status === 401) return unpair(action ? tr`配对已失效，请重新配对。` : '')
    clearView()
    let failed = done ? tr`${done}暂时无法连接，请稍后再试。` : tr`暂时无法连接，请稍后再试。`
    if (action === 'nudge' && !done) {
      failed = [403, 404, 409, 429].includes(status)
        ? tr`此项目前无法发送，请重新连接后核对权限和提醒状态。`
        : tr`未能确认发送结果，请重新连接后核对。`
    } else if (status === 403) {
      failed = tr`请使用未登录工作群账号的独立云浏览器打开本页。`
    } else if (status === 429) failed = tr`操作频繁，请稍后重新连接。`
    else if (action === 'logout') failed = tr`未能确认退出结果，请重新连接后核对。`
    notice(failed, true)
    $('retry').hidden = false
  }
}

$('device').onclick = async () => {
  if ($('pair').hidden) return
  const version = ++revision
  $('device').disabled = true
  $('deviceCard').hidden = true
  notice(tr`正在申请…`)
  try {
    const d = await api('device', {})
    if (version !== revision) return
    $('deviceId').textContent = d.device
    $('validUntil').textContent = tr`请在 ${stamp.format(d.expires)} 前确认，确认后再检查配对状态。`
    $('deviceCard').hidden = false
    notice('')
  } catch (e) {
    if (version === revision) {
      if (e === 409) return update()
      notice(tr`暂时不能生成设备编号，请稍后重试。`, true)
    }
  } finally { $('device').disabled = false }
}
$('checkDevice').onclick = () => update()
$('show').onclick = () => mask(code.type !== 'password')
$('pairForm').onsubmit = event => {
  event.preventDefault()
  if (!$('pair').hidden && code.reportValidity()) update('pair', {code: code.value})
}
$('refresh').onclick = $('retry').onclick = () => update()
$('logout').onclick = () => update('logout', {})
$('cancel').onclick = () => dialog.close()
dialog.onclose = () => { pending = null }
$('send').onclick = () => {
  if (pending && dialog.open) update('nudge', pending)
}
window.addEventListener('pagehide', clearView)
window.addEventListener('pageshow', event => { if (event.persisted) update() })
document.addEventListener('visibilitychange', () => {
  if (document.hidden) mask(true)
  else if (!$('inbox').hidden) update()
})
update()
