async function fetchFolders() {
  const res = await fetch('/api/folders')
  if (res.status === 401) { location.href = '/'; return { items: [] } }
  return res.json()
}

async function fetchEpisodes(folder) {
  const res = await fetch(`/api/folder/${encodeURIComponent(folder)}`)
  if (res.status === 401) { location.href = '/'; return { items: [] } }
  return res.json()
}

function fmtSize(n){
  if (n < 1024) return n + ' B'
  if (n < 1024**2) return (n/1024).toFixed(1) + ' KB'
  if (n < 1024**3) return (n/1024**2).toFixed(1) + ' MB'
  return (n/1024**3).toFixed(2) + ' GB'
}

function highlight(text, query, targetName) {
  if (!query) return text
  const regex = new RegExp(`(${query})`, 'gi')
  return text.replace(regex, `<span class="hl" data-ep="${encodeURIComponent(targetName)}">$1</span>`)
}

function renderFolders(items){
  const list = document.getElementById('list')
  const search = document.getElementById('search')
  const count = document.getElementById('count')
  const q = search.value.trim().toLowerCase()
  const filtered = items.filter(f => f.toLowerCase().includes(q))

  count.textContent = `共 ${filtered.length} 部劇`
  list.innerHTML = ''

  if (filtered.length === 0) {
    list.innerHTML = '<li class="muted">沒有找到符合的劇集</li>'
    return
  }

  for (const f of filtered){
    const li = document.createElement('li')
    li.className = 'card file'
    li.innerHTML = `<div class="file-name">${highlight(f, q, f)}</div><button data-folder="${encodeURIComponent(f)}">進入</button>`
    list.appendChild(li)
  }
}

function renderEpisodes(folder, items){
  const list = document.getElementById('list')
  const search = document.getElementById('search')
  const count = document.getElementById('count')
  const q = search.value.trim().toLowerCase()
  const filtered = items.filter(v => v.displayName.toLowerCase().includes(q))

  count.textContent = `${folder} - 共 ${filtered.length} 集`
  list.innerHTML = '<button id="backBtn" class="outline">返回劇集清單</button>'

  if (filtered.length === 0) {
    list.innerHTML += '<li class="muted">沒有找到符合的影片</li>'
    document.getElementById('backBtn').addEventListener('click', init)
    return
  }

  for (const v of filtered){
    const li = document.createElement('li')
    li.className = 'card file'
    li.innerHTML = `<div class="file-name">${highlight(v.displayName, q, v.name)}</div><div class="muted">${fmtSize(v.size)}</div><button data-ep="${encodeURIComponent(v.name)}" data-folder="${encodeURIComponent(folder)}">播放</button>`
    list.appendChild(li)
  }
  document.getElementById('backBtn').addEventListener('click', init)

  bindEpisodes(folder, items)
}

function bindFolders(items){
  const list = document.getElementById('list')
  list.addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-folder]')
    if (!btn) return
    const folder = decodeURIComponent(btn.getAttribute('data-folder'))
    const data = await fetchEpisodes(folder)
    currentFolder = folder
    currentItems = data.items || []
    renderEpisodes(folder, currentItems)
  })
}

function bindEpisodes(folder, items){
  const list = document.getElementById('list')
  const player = document.getElementById('player')
  const now = document.getElementById('now')

  list.addEventListener('click', (e) => {
    const hl = e.target.closest('.hl')
    if (hl) {
      const file = decodeURIComponent(hl.getAttribute('data-ep'))
      playEpisode(folder, file, items, player, now)
      return
    }

    const btn = e.target.closest('button[data-ep]')
    if (!btn) return
    const file = decodeURIComponent(btn.getAttribute('data-ep'))
    playEpisode(folder, file, items, player, now)
  })
}

function playEpisode(folder, file, items, player, now){
  const current = items.find(v => v.name === file)
  player.src = `/stream/${encodeURIComponent(folder)}/${encodeURIComponent(file)}`
  player.play()
  now.innerHTML = `正在播放：${folder} - ${current.displayName}`

  player.onended = () => {
    const currentIndex = items.findIndex(v => v.name === file)
    if (currentIndex >= 0 && currentIndex < items.length - 1) {
      const next = items[currentIndex + 1]
      playEpisode(folder, next.name, items, player, now)
    }
  }
}

let currentFolder = null
let currentItems = []

async function init(){
  const data = await fetchFolders()
  const items = data.items || []
  currentFolder = null
  currentItems = []
  renderFolders(items)
  bindFolders(items)
}

document.getElementById('logoutBtn').addEventListener('click', async () => {
  await fetch('/api/logout', { method: 'POST' })
  location.href = '/'
})

document.getElementById('search').addEventListener('input', () => {
  if (currentFolder) {
    renderEpisodes(currentFolder, currentItems)
  } else {
    init()
  }
})

init()
