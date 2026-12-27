import './styles.css'
import { ALL_GAMES, GAME_PAGES, type GameEntry } from './catalog'
import {
  CONTROL_ACTIONS,
  MAX_BINDINGS_PER_ACTION,
  buildCodeLookup,
  formatControlsHint,
  formatKeyCode,
  isRebindableCode,
  loadBindings,
  removeBinding,
  resetBindings,
  saveBindings,
  setBinding,
  type ControlAction,
  type ControlBindings,
} from './controls'
import { NesPlayer, type NesButton } from './emulator'
import {
  getOfflineState,
  initOffline,
  retryOfflineCache,
  subscribeOffline,
  triggerPlayOffline,
} from './offline'
import { playClick, playHover } from './sfx'

type AppMode = 'menu' | 'play'

interface AppState {
  mode: AppMode
  pageIndex: number
  activeGame: GameEntry | null
  loading: boolean
  errorMessage: string | null
}

const player = new NesPlayer()

const state: AppState = {
  mode: 'menu',
  pageIndex: 0,
  activeGame: null,
  loading: false,
  errorMessage: null,
}

let bindings: ControlBindings = loadBindings()
let codeLookup = buildCodeLookup(bindings)
let controlsOpen = false
let offlineModalOpen = false
let listeningTarget: { action: ControlAction; slotIndex: number | null } | null =
  null
let wasPausedBeforeControls = false

const TURBO_HALF_CYCLE_MS = 20

const PREVENT_SCROLL_CODES = new Set([
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Space',
])

const heldKeyToButton = new Map<string, NesButton>()
const activeTurbos = new Map<
  string,
  { target: NesButton; isDown: boolean; lastToggle: number }
>()
let turboRafId: number | null = null

function isButtonHeldByKeyboard(btn: NesButton): boolean {
  for (const held of heldKeyToButton.values()) {
    if (held === btn) return true
  }
  return false
}

function releaseAllKeyboardInputs(): void {
  const buttonsToRelease = new Set(heldKeyToButton.values())
  heldKeyToButton.clear()
  for (const btn of buttonsToRelease) {
    player.pressUp(btn)
  }
  stopAllTurbos()
}

function tickTurbos(now: number): void {
  if (activeTurbos.size === 0) {
    turboRafId = null
    return
  }
  for (const entry of activeTurbos.values()) {
    if (now - entry.lastToggle >= TURBO_HALF_CYCLE_MS) {
      entry.lastToggle = now
      if (entry.isDown) {
        entry.isDown = false
        player.pressUp(entry.target)
      } else {
        entry.isDown = true
        player.pressDown(entry.target)
      }
    }
  }
  turboRafId = window.requestAnimationFrame(tickTurbos)
}

function startTurbo(id: string, target: NesButton): void {
  if (activeTurbos.has(id)) return
  player.pressDown(target)
  activeTurbos.set(id, {
    target,
    isDown: true,
    lastToggle: performance.now(),
  })
  if (turboRafId === null) {
    turboRafId = window.requestAnimationFrame(tickTurbos)
  }
}

function stopTurbo(id: string): void {
  const entry = activeTurbos.get(id)
  if (!entry) return
  if (entry.isDown) player.pressUp(entry.target)
  activeTurbos.delete(id)
  if (activeTurbos.size === 0 && turboRafId !== null) {
    window.cancelAnimationFrame(turboRafId)
    turboRafId = null
  }
}

function stopAllTurbos(): void {
  for (const id of [...activeTurbos.keys()]) stopTurbo(id)
}

const appRoot = document.querySelector<HTMLDivElement>('#app')
if (!appRoot) throw new Error('#app mount node missing')

function setPage(nextIndex: number): void {
  const total = GAME_PAGES.length
  state.pageIndex = ((nextIndex % total) + total) % total
  playClick()
  render()
}

async function startGame(game: GameEntry): Promise<void> {
  playClick()
  releaseAllKeyboardInputs()
  state.mode = 'play'
  state.activeGame = game
  state.pageIndex = game.page - 1
  state.loading = true
  state.errorMessage = null
  render()

  const stageHost = document.querySelector<HTMLDivElement>('#emu-host')
  if (!stageHost) return

  try {
    await player.launch(game, stageHost)
    if (state.activeGame?.id === game.id && state.mode === 'play') {
      state.loading = false
      updateOverlay()
      if (controlsOpen) {
        wasPausedBeforeControls = false
        player.pause()
      } else {
        player.focusCanvas()
      }
    }
  } catch (err) {
    if (state.activeGame?.id === game.id && state.mode === 'play') {
      state.loading = false
      state.errorMessage =
        err instanceof Error ? err.message : 'Failed to start game.'
      updateOverlay()
    }
  }
}

function playAdjacentGame(delta: number): void {
  if (!state.activeGame) return
  const idx = ALL_GAMES.findIndex((g) => g.id === state.activeGame?.id)
  if (idx === -1) return
  const next = ALL_GAMES[(idx + delta + ALL_GAMES.length) % ALL_GAMES.length]
  void startGame(next)
}

function returnToMenu(): void {
  playClick()
  releaseAllKeyboardInputs()
  player.stop()
  state.mode = 'menu'
  state.loading = false
  state.errorMessage = null
  render()
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function updateOverlay(): void {
  const overlay = document.querySelector<HTMLDivElement>('#stage-overlay')
  if (!overlay) return

  if (state.loading) {
    overlay.classList.remove('hidden')
    overlay.textContent = 'Loading...'
  } else if (state.errorMessage) {
    overlay.classList.remove('hidden')
    overlay.innerHTML = `
      <span>${escapeHtml(state.errorMessage)}</span>
      <button type="button" class="btn" id="btn-retry">Retry</button>
    `
    overlay.querySelector('#btn-retry')?.addEventListener('click', () => {
      if (state.activeGame) void startGame(state.activeGame)
    })
  } else {
    overlay.classList.add('hidden')
  }
}

function renderCredit(): string {
  return `
    <footer class="credit">
      <span>Compiled with ♥ by Tito's and Tita's</span>
      <span class="credit-version">v${escapeHtml(__APP_VERSION__)} · ${escapeHtml(__GIT_COMMIT__)}</span>
    </footer>
  `
}

function renderMenu(): string {
  const page = GAME_PAGES[state.pageIndex]

  const content = page.imagePath
    ? `
      <div class="photo-box">
        <img src="${page.imagePath}" alt="Game Menu Page ${page.page}" draggable="false" />
        ${page.games
          .map(
            (g) => `
          <button
            type="button"
            class="hotspot"
            data-game-id="${g.id}"
            aria-label="Play ${escapeHtml(g.title)}"
            title="${escapeHtml(g.title)}"
            style="left:${g.hotspot.left.toFixed(3)}%;top:${g.hotspot.top.toFixed(3)}%;width:${g.hotspot.width.toFixed(3)}%;height:${g.hotspot.height.toFixed(3)}%;"
          ></button>
        `
          )
          .join('')}
      </div>
    `
    : `
      <div class="photo-box text-page">
        <h2 class="text-page-title">GAME MENU</h2>
        <ul class="text-page-list">
          ${page.games
            .map(
              (g) => `
            <li>
              <button type="button" class="text-page-item" data-game-id="${g.id}">
                <span>${g.slot}. ${escapeHtml(g.title)}</span>
              </button>
            </li>
          `
            )
            .join('')}
        </ul>
      </div>
    `

  return `
    <div class="wrap">
      <main class="stage">
        ${content}

        <div class="nav-bar">
          <button type="button" class="btn" id="btn-prev-page">PREV</button>
          <span class="meta">Page ${page.page} / ${GAME_PAGES.length}</span>
          <button type="button" class="btn" id="btn-next-page">NEXT</button>
        </div>

        <div class="menu-footer">
          <div class="menu-links">
            <button type="button" class="menu-link" id="btn-play-offline"${shouldHideOfflineButton() ? ' hidden' : ''}>${escapeHtml(getOfflineButtonLabel())}</button>
            <span class="menu-link-sep pc-only" aria-hidden="true">/</span>
            <button type="button" class="menu-link pc-only" id="btn-menu-controls">CONTROLS</button>
          </div>
          ${renderCredit()}
        </div>
      </main>
    </div>
  `
}

function renderPlayer(): string {
  const game = state.activeGame
  if (!game) return ''

  return `
    <div class="wrap">
      <main class="stage is-play">
        <div class="player-bar">
          <span class="player-title">${escapeHtml(game.title)}</span>
          <div class="player-btns">
            <button type="button" tabindex="-1" class="btn pc-only" id="btn-controls">CONTROLS</button>
            <button type="button" tabindex="-1" class="btn" id="btn-prev-game">PREV</button>
            <button type="button" tabindex="-1" class="btn" id="btn-next-game">NEXT</button>
            <button type="button" tabindex="-1" class="btn" id="btn-reset">RESET</button>
            <button type="button" tabindex="-1" class="btn" id="btn-back-menu">MENU</button>
          </div>
        </div>

        <div class="screen" id="stage-screen">
          <div id="emu-host" style="width:100%;height:100%;"></div>
          <div class="overlay ${state.loading || state.errorMessage ? '' : 'hidden'}" id="stage-overlay"></div>
        </div>

        <div class="touch-pad" aria-label="Touch Controls">
          <div class="touch-dpad" id="touch-dpad" role="group" aria-label="8-way D-Pad">
            <span class="tbtn td-diag td-ul" data-diag="ul">↖</span>
            <span class="tbtn td-up" data-dpad-dir="up">▲</span>
            <span class="tbtn td-diag td-ur" data-diag="ur">↗</span>
            <span class="tbtn td-left" data-dpad-dir="left">◄</span>
            <span class="td-mid"></span>
            <span class="tbtn td-right" data-dpad-dir="right">►</span>
            <span class="tbtn td-diag td-dl" data-diag="dl">↙</span>
            <span class="tbtn td-down" data-dpad-dir="down">▼</span>
            <span class="tbtn td-diag td-dr" data-diag="dr">↘</span>
          </div>

          <div class="touch-center">
            <button type="button" tabindex="-1" class="tbtn tbtn-pill" data-nes-btn="select">SELECT</button>
            <button type="button" tabindex="-1" class="tbtn tbtn-pill" data-nes-btn="start">START</button>
          </div>

          <div class="touch-ab">
            <button type="button" tabindex="-1" class="tbtn tbtn-round tbtn-turbo" data-turbo-btn="b" aria-label="X (Turbo B)">X</button>
            <button type="button" tabindex="-1" class="tbtn tbtn-round tbtn-turbo" data-turbo-btn="a" aria-label="Y (Turbo A)">Y</button>
            <button type="button" tabindex="-1" class="tbtn tbtn-round" data-nes-btn="b">B</button>
            <button type="button" tabindex="-1" class="tbtn tbtn-round" data-nes-btn="a">A</button>
          </div>
        </div>

        <p class="hint" id="controls-hint">${escapeHtml(formatControlsHint(bindings))}</p>
        ${renderCredit()}
      </main>
    </div>
  `
}

function render(): void {
  appRoot!.innerHTML = state.mode === 'menu' ? renderMenu() : renderPlayer()
  bindEvents()
  if (state.mode === 'play') updateOverlay()
  else updateOfflineButton()
}

function bindEvents(): void {
  if (state.mode === 'menu') {
    document
      .querySelectorAll<HTMLButtonElement>('[data-game-id]')
      .forEach((btn) => {
        const id = Number(btn.dataset.gameId)
        const game = ALL_GAMES.find((g) => g.id === id)
        if (!game) return
        btn.addEventListener('pointerenter', () => playHover())
        btn.addEventListener('click', () => void startGame(game))
      })

    document
      .querySelector('#btn-prev-page')
      ?.addEventListener('pointerenter', () => playHover())
    document
      .querySelector('#btn-prev-page')
      ?.addEventListener('click', () => setPage(state.pageIndex - 1))
    document
      .querySelector('#btn-next-page')
      ?.addEventListener('pointerenter', () => playHover())
    document
      .querySelector('#btn-next-page')
      ?.addEventListener('click', () => setPage(state.pageIndex + 1))
    document
      .querySelector('#btn-menu-controls')
      ?.addEventListener('pointerenter', () => playHover())
    document
      .querySelector('#btn-menu-controls')
      ?.addEventListener('click', () => openControlsModal())
    document
      .querySelector('#btn-play-offline')
      ?.addEventListener('pointerenter', () => playHover())
    document
      .querySelector('#btn-play-offline')
      ?.addEventListener('click', () => handlePlayOfflineClick())
  } else {
    document
      .querySelector('#stage-screen')
      ?.addEventListener('pointerdown', () => player.focusCanvas())

    document.querySelector('#btn-controls')?.addEventListener('click', (e) => {
      ;(e.currentTarget as HTMLButtonElement).blur()
      openControlsModal()
    })

    document.querySelector('#btn-prev-game')?.addEventListener('click', (e) => {
      ;(e.currentTarget as HTMLButtonElement).blur()
      playAdjacentGame(-1)
    })
    document.querySelector('#btn-next-game')?.addEventListener('click', (e) => {
      ;(e.currentTarget as HTMLButtonElement).blur()
      playAdjacentGame(1)
    })
    document.querySelector('#btn-reset')?.addEventListener('click', (e) => {
      ;(e.currentTarget as HTMLButtonElement).blur()
      playClick()
      player.restart()
    })
    document
      .querySelector('#btn-back-menu')
      ?.addEventListener('click', returnToMenu)

    // Block native mobile long-press selection / context menu on touch controls
    const touchPad = document.querySelector<HTMLElement>('.touch-pad')
    if (touchPad) {
      const block = (e: Event): void => e.preventDefault()
      touchPad.addEventListener('contextmenu', block)
      touchPad.addEventListener('selectstart', block)
      touchPad.addEventListener('touchstart', block, { passive: false })
      touchPad.addEventListener('touchmove', block, { passive: false })
    }

    // Continuous 8-way D-Pad (supports diagonals & thumb sliding)
    const dpad = document.querySelector<HTMLElement>('#touch-dpad')
    if (dpad) {
      const DIRS: readonly NesButton[] = ['up', 'down', 'left', 'right']
      const activeDirs = new Set<NesButton>()
      let activePointerId: number | null = null

      const syncDpad = (next: Set<NesButton>): void => {
        for (const dir of DIRS) {
          const had = activeDirs.has(dir)
          const has = next.has(dir)
          if (has && !had) {
            activeDirs.add(dir)
            player.pressDown(dir)
          } else if (!has && had) {
            activeDirs.delete(dir)
            player.pressUp(dir)
          }
          dpad
            .querySelector(`[data-dpad-dir="${dir}"]`)
            ?.classList.toggle('pressed', has)
        }
        dpad
          .querySelector('[data-diag="ul"]')
          ?.classList.toggle('pressed', next.has('up') && next.has('left'))
        dpad
          .querySelector('[data-diag="ur"]')
          ?.classList.toggle('pressed', next.has('up') && next.has('right'))
        dpad
          .querySelector('[data-diag="dl"]')
          ?.classList.toggle('pressed', next.has('down') && next.has('left'))
        dpad
          .querySelector('[data-diag="dr"]')
          ?.classList.toggle('pressed', next.has('down') && next.has('right'))
      }

      const updateFromPoint = (clientX: number, clientY: number): void => {
        const r = dpad.getBoundingClientRect()
        const nx = (clientX - (r.left + r.width / 2)) / (r.width / 2)
        const ny = (clientY - (r.top + r.height / 2)) / (r.height / 2)
        const next = new Set<NesButton>()
        const dead = 0.25
        if (nx < -dead) next.add('left')
        else if (nx > dead) next.add('right')
        if (ny < -dead) next.add('up')
        else if (ny > dead) next.add('down')
        syncDpad(next)
      }

      const releaseDpad = (e: PointerEvent): void => {
        if (activePointerId !== e.pointerId) return
        activePointerId = null
        syncDpad(new Set())
      }

      dpad.addEventListener('pointerdown', (e) => {
        e.preventDefault()
        if (activePointerId !== null) return
        activePointerId = e.pointerId
        dpad.setPointerCapture?.(e.pointerId)
        updateFromPoint(e.clientX, e.clientY)
      })
      dpad.addEventListener('pointermove', (e) => {
        if (activePointerId !== e.pointerId) return
        e.preventDefault()
        updateFromPoint(e.clientX, e.clientY)
      })
      dpad.addEventListener('pointerup', releaseDpad)
      dpad.addEventListener('pointercancel', releaseDpad)
      dpad.addEventListener('lostpointercapture', releaseDpad)
    }

    document
      .querySelectorAll<HTMLButtonElement>('[data-nes-btn]')
      .forEach((btn) => {
        const nesBtn = btn.dataset.nesBtn as NesButton
        let activePointerId: number | null = null

        const press = (e: PointerEvent): void => {
          e.preventDefault()
          if (activePointerId !== null) return
          activePointerId = e.pointerId
          btn.setPointerCapture?.(e.pointerId)
          btn.classList.add('pressed')
          player.pressDown(nesBtn)
        }

        const release = (e: PointerEvent): void => {
          if (activePointerId !== e.pointerId) return
          activePointerId = null
          btn.classList.remove('pressed')
          player.pressUp(nesBtn)
        }

        btn.addEventListener('pointerdown', press)
        btn.addEventListener('pointerup', release)
        btn.addEventListener('pointercancel', release)
        btn.addEventListener('lostpointercapture', release)
      })

    document
      .querySelectorAll<HTMLButtonElement>('[data-turbo-btn]')
      .forEach((btn, idx) => {
        const target = btn.dataset.turboBtn as NesButton
        const turboId = `touch-${target}-${idx}`
        let activePointerId: number | null = null

        const press = (e: PointerEvent): void => {
          e.preventDefault()
          if (activePointerId !== null) return
          activePointerId = e.pointerId
          btn.setPointerCapture?.(e.pointerId)
          btn.classList.add('pressed')
          startTurbo(turboId, target)
        }

        const release = (e: PointerEvent): void => {
          if (activePointerId !== e.pointerId) return
          activePointerId = null
          btn.classList.remove('pressed')
          stopTurbo(turboId)
        }

        btn.addEventListener('pointerdown', press)
        btn.addEventListener('pointerup', release)
        btn.addEventListener('pointercancel', release)
        btn.addEventListener('lostpointercapture', release)
      })
  }
}

const controlsModal = document.createElement('div')
controlsModal.id = 'controls-modal'
controlsModal.className = 'modal-backdrop hidden'
controlsModal.setAttribute('role', 'dialog')
controlsModal.setAttribute('aria-modal', 'true')
controlsModal.setAttribute('aria-label', 'PC Controls')
document.body.appendChild(controlsModal)

controlsModal.addEventListener('click', (e) => {
  if (e.target === controlsModal) {
    closeControlsModal()
  }
})

const offlineModal = document.createElement('div')
offlineModal.id = 'offline-modal'
offlineModal.className = 'modal-backdrop hidden'
offlineModal.setAttribute('role', 'dialog')
offlineModal.setAttribute('aria-modal', 'true')
offlineModal.setAttribute('aria-label', 'Play Offline')
document.body.appendChild(offlineModal)

offlineModal.addEventListener('click', (e) => {
  if (e.target === offlineModal) {
    closeOfflineModal()
  }
})

function shouldHideOfflineButton(): boolean {
  const off = getOfflineState()
  return off.installed && (!off.checked || off.status === 'ready')
}

function getOfflineButtonLabel(): string {
  const off = getOfflineState()
  if (!off.supported) return 'PLAY OFFLINE'
  if (off.status === 'caching') {
    const pct = off.total > 0 ? Math.round((off.done / off.total) * 100) : 0
    return `SAVING ${pct}%`
  }
  if (off.status === 'ready') {
    return off.canInstall ? 'ADD SHORTCUT' : 'OFFLINE READY ✓'
  }
  if (off.status === 'error') return 'RETRY OFFLINE'
  return 'PLAY OFFLINE'
}

function updateOfflineButton(): void {
  const btn = document.querySelector<HTMLButtonElement>('#btn-play-offline')
  if (!btn) return
  const off = getOfflineState()
  btn.hidden = shouldHideOfflineButton()
  btn.textContent = getOfflineButtonLabel()
  btn.classList.toggle('btn-offline-ready', off.status === 'ready' && !off.canInstall)
  btn.disabled = off.status === 'caching' && !off.canInstall
}

function openOfflineModal(): void {
  offlineModalOpen = true
  offlineModal.classList.remove('hidden')
  renderOfflineModal()
}

function closeOfflineModal(): void {
  if (!offlineModalOpen) return
  playClick()
  offlineModalOpen = false
  offlineModal.classList.add('hidden')
  offlineModal.innerHTML = ''
}

function handlePlayOfflineClick(): void {
  playClick()
  const off = getOfflineState()
  if (!off.supported) {
    openOfflineModal()
    return
  }
  const { showShortcutGuide } = triggerPlayOffline()
  updateOfflineButton()
  if (showShortcutGuide || off.status === 'error') {
    openOfflineModal()
  }
}

function renderOfflineModal(): void {
  if (!offlineModalOpen) return
  const off = getOfflineState()
  const pct = off.total > 0 ? Math.round((off.done / off.total) * 100) : 0

  let cacheHtml = ''
  if (!off.supported) {
    cacheHtml = `<p class="offline-note">Offline caching requires HTTPS or localhost in a modern browser.</p>`
  } else if (off.status === 'caching') {
    cacheHtml = `
      <div class="offline-progress">
        <div class="offline-progress-row">
          <span>Downloading games &amp; emulator...</span>
          <span>${off.done} / ${off.total} (${pct}%)</span>
        </div>
        <div class="offline-bar"><div class="offline-bar-fill" style="width:${pct}%"></div></div>
      </div>
    `
  } else if (off.status === 'ready') {
    cacheHtml = `
      <div class="offline-progress">
        <div class="offline-progress-row">
          <span>All ${ALL_GAMES.length} games &amp; emulator cached ✓</span>
          <span>100%</span>
        </div>
        <div class="offline-bar"><div class="offline-bar-fill" style="width:100%"></div></div>
      </div>
    `
  } else if (off.status === 'error') {
    cacheHtml = `
      <div class="offline-progress">
        <p class="offline-error">${escapeHtml(off.errorMessage ?? 'Download interrupted.')}</p>
        <button type="button" class="btn btn-sm" id="btn-offline-retry">RETRY DOWNLOAD</button>
      </div>
    `
  }

  let shortcutHtml = ''
  if (off.installed) {
    shortcutHtml = `<p class="offline-note">Shortcut installed. Launch anytime from your home screen — even without internet.</p>`
  } else if (off.isIos) {
    shortcutHtml = `
      <div class="offline-steps">
        <p class="offline-steps-title">Save Home Screen Shortcut (iPhone / iPad)</p>
        <ol>
          <li>Tap the <strong>Share</strong> button in Safari's toolbar.</li>
          <li>Scroll down and tap <strong>Add to Home Screen</strong>.</li>
        </ol>
      </div>
    `
  } else {
    shortcutHtml = `
      <div class="offline-steps">
        <p class="offline-steps-title">Save Home Screen Shortcut</p>
        <ol>
          <li>Open your browser menu (<strong>⋮</strong> or <strong>⋯</strong>).</li>
          <li>Tap <strong>Add to Home screen</strong> or <strong>Install app</strong>.</li>
        </ol>
      </div>
    `
  }

  offlineModal.innerHTML = `
    <div class="modal-card">
      <div class="modal-header">
        <div>
          <h2 class="modal-title">Play Offline</h2>
          <p class="modal-sub">All ${ALL_GAMES.length} games work without internet once saved</p>
        </div>
        <button type="button" class="modal-close" id="btn-offline-close" aria-label="Close">×</button>
      </div>
      ${cacheHtml}
      ${shortcutHtml}
      <div class="modal-footer">
        <span></span>
        <button type="button" class="btn btn-primary" id="btn-offline-done">DONE</button>
      </div>
    </div>
  `

  offlineModal
    .querySelector('#btn-offline-close')
    ?.addEventListener('click', closeOfflineModal)
  offlineModal
    .querySelector('#btn-offline-done')
    ?.addEventListener('click', closeOfflineModal)
  offlineModal
    .querySelector('#btn-offline-retry')
    ?.addEventListener('click', () => {
      playClick()
      retryOfflineCache()
    })
}

subscribeOffline(() => {
  updateOfflineButton()
  if (offlineModalOpen) renderOfflineModal()
})

function updateHintBar(): void {
  const hint = document.querySelector<HTMLElement>('#controls-hint')
  if (hint) {
    hint.textContent = formatControlsHint(bindings)
  }
}

function applyBindings(next: ControlBindings, persist = true): void {
  releaseAllKeyboardInputs()
  bindings = next
  codeLookup = buildCodeLookup(bindings)
  if (persist) saveBindings(bindings)
  updateHintBar()
  if (controlsOpen) renderControlsModal()
}

function openControlsModal(): void {
  if (controlsOpen) return
  playClick()
  releaseAllKeyboardInputs()
  controlsOpen = true
  listeningTarget = null
  if (state.mode === 'play' && player.isRunning) {
    wasPausedBeforeControls = player.isPaused
    if (!wasPausedBeforeControls) player.pause()
  } else {
    wasPausedBeforeControls = false
  }
  controlsModal.classList.remove('hidden')
  renderControlsModal()
}

function closeControlsModal(): void {
  if (!controlsOpen) return
  playClick()
  controlsOpen = false
  listeningTarget = null
  controlsModal.classList.add('hidden')
  controlsModal.innerHTML = ''
  if (state.mode === 'play' && player.isRunning) {
    if (!wasPausedBeforeControls) {
      player.resume()
    } else {
      player.focusCanvas()
    }
  }
}

function renderControlsModal(): void {
  const rowsHtml = CONTROL_ACTIONS.map(({ action, label }) => {
    const codes = bindings[action]
    const chipsHtml = codes
      .map((code, idx) => {
        const isListening =
          listeningTarget?.action === action &&
          listeningTarget.slotIndex === idx
        const keyLabel = isListening ? 'Press key...' : formatKeyCode(code)
        return `
          <span class="key-chip-wrap">
            <button
              type="button"
              class="key-chip ${isListening ? 'listening' : ''}"
              data-rebind-action="${action}"
              data-rebind-slot="${idx}"
            >${escapeHtml(keyLabel)}</button>
            <button
              type="button"
              class="key-remove"
              data-remove-action="${action}"
              data-remove-slot="${idx}"
              title="Unbind ${escapeHtml(formatKeyCode(code))}"
              aria-label="Unbind ${escapeHtml(label)} ${escapeHtml(formatKeyCode(code))}"
            >×</button>
          </span>
        `
      })
      .join('')

    const isAdding =
      listeningTarget?.action === action && listeningTarget.slotIndex === null
    const addHtml =
      codes.length < MAX_BINDINGS_PER_ACTION
        ? isAdding
          ? `<button type="button" class="key-chip listening" data-rebind-action="${action}" data-rebind-slot="add">Press key...</button>`
          : `<button type="button" class="key-add" data-rebind-action="${action}" data-rebind-slot="add" title="Add alternate key" aria-label="Add alternate key for ${escapeHtml(label)}">+</button>`
        : ''

    return `
      <div class="control-row">
        <span class="control-label">${escapeHtml(label)}</span>
        <div class="control-keys">
          ${chipsHtml}
          ${addHtml}
        </div>
      </div>
    `
  }).join('')

  const statusText = listeningTarget
    ? 'Press any key to bind · Esc to cancel'
    : 'Click a key to remap · Saved for this session'

  controlsModal.innerHTML = `
    <div class="modal-card">
      <div class="modal-header">
        <div>
          <h2 class="modal-title">PC Controls</h2>
          <p class="modal-sub">${statusText}</p>
        </div>
        <button type="button" class="modal-close" id="btn-controls-close" aria-label="Close">×</button>
      </div>
      <div class="controls-list">
        ${rowsHtml}
      </div>
      <div class="modal-footer">
        <button type="button" class="btn" id="btn-controls-reset">RESET DEFAULTS</button>
        <button type="button" class="btn btn-primary" id="btn-controls-done">DONE</button>
      </div>
    </div>
  `

  controlsModal
    .querySelector('#btn-controls-close')
    ?.addEventListener('click', closeControlsModal)
  controlsModal
    .querySelector('#btn-controls-done')
    ?.addEventListener('click', closeControlsModal)
  controlsModal
    .querySelector('#btn-controls-reset')
    ?.addEventListener('click', () => {
      playClick()
      listeningTarget = null
      applyBindings(resetBindings(), false)
    })

  controlsModal
    .querySelectorAll<HTMLButtonElement>('[data-rebind-action]')
    .forEach((btn) => {
      btn.addEventListener('click', () => {
        const action = btn.dataset.rebindAction as ControlAction
        const slotAttr = btn.dataset.rebindSlot
        const slotIndex = slotAttr === 'add' ? null : Number(slotAttr)
        playClick()
        if (
          listeningTarget?.action === action &&
          listeningTarget.slotIndex === slotIndex
        ) {
          listeningTarget = null
        } else {
          listeningTarget = { action, slotIndex }
        }
        renderControlsModal()
      })
    })

  controlsModal
    .querySelectorAll<HTMLButtonElement>('[data-remove-action]')
    .forEach((btn) => {
      btn.addEventListener('click', () => {
        const action = btn.dataset.removeAction as ControlAction
        const slotIndex = Number(btn.dataset.removeSlot)
        playClick()
        listeningTarget = null
        applyBindings(removeBinding(bindings, action, slotIndex), true)
      })
    })
}

window.addEventListener(
  'keydown',
  (e) => {
    if (offlineModalOpen) {
      e.stopPropagation()
      if (e.code === 'Escape') {
        e.preventDefault()
        closeOfflineModal()
      }
      return
    }
    if (controlsOpen) {
      e.stopPropagation()
      if (listeningTarget) {
        e.preventDefault()
        if (e.code === 'Escape') {
          listeningTarget = null
          renderControlsModal()
          return
        }
        if (isRebindableCode(e.code)) {
          playClick()
          const next = setBinding(
            bindings,
            listeningTarget.action,
            listeningTarget.slotIndex,
            e.code
          )
          listeningTarget = null
          applyBindings(next, true)
        }
        return
      }
      if (e.code === 'Escape') {
        e.preventDefault()
        closeControlsModal()
      }
      return
    }

    if (state.mode === 'play') {
      const isCtrlCode =
        e.code === 'ControlLeft' || e.code === 'ControlRight'
      const isAltCode = e.code === 'AltLeft' || e.code === 'AltRight'
      const ctrlIsBoundHeld =
        heldKeyToButton.has('ControlLeft') ||
        heldKeyToButton.has('ControlRight') ||
        activeTurbos.has('key-ControlLeft') ||
        activeTurbos.has('key-ControlRight')
      const altIsBoundHeld =
        heldKeyToButton.has('AltLeft') ||
        heldKeyToButton.has('AltRight') ||
        activeTurbos.has('key-AltLeft') ||
        activeTurbos.has('key-AltRight')
      const meta = codeLookup.get(e.code)
      const isBrowserShortcut =
        e.metaKey ||
        (e.ctrlKey && !isCtrlCode && !(ctrlIsBoundHeld && meta)) ||
        (e.altKey && !isAltCode && !(altIsBoundHeld && meta))
      if (isBrowserShortcut) return

      // Prevent raw physical keys from bypassing custom bindings into RetroArch
      e.stopPropagation()

      if (!meta) {
        if (PREVENT_SCROLL_CODES.has(e.code)) e.preventDefault()
        return
      }

      e.preventDefault()
      if (document.activeElement instanceof HTMLButtonElement) {
        player.focusCanvas()
      }
      if (e.repeat) return

      if (meta.turbo) {
        startTurbo(`key-${e.code}`, meta.button)
      } else if (!heldKeyToButton.has(e.code)) {
        const alreadyHeld = isButtonHeldByKeyboard(meta.button)
        heldKeyToButton.set(e.code, meta.button)
        if (!alreadyHeld) {
          player.pressDown(meta.button)
        }
      }
      return
    }

    if (e.key === 'ArrowRight') {
      e.preventDefault()
      setPage(state.pageIndex + 1)
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault()
      setPage(state.pageIndex - 1)
    }
  },
  true
)

window.addEventListener(
  'keyup',
  (e) => {
    if (controlsOpen) {
      e.stopPropagation()
      return
    }
    if (state.mode !== 'play') return
    e.stopPropagation()

    const heldBtn = heldKeyToButton.get(e.code)
    if (heldBtn) {
      heldKeyToButton.delete(e.code)
      if (!isButtonHeldByKeyboard(heldBtn)) {
        player.pressUp(heldBtn)
      }
      return
    }
    stopTurbo(`key-${e.code}`)
  },
  true
)

window.addEventListener('blur', () => {
  if (state.mode !== 'play') return
  releaseAllKeyboardInputs()
})

initOffline()
render()
