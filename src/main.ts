import './styles.css'
import { ALL_GAMES, GAME_PAGES, type GameEntry } from './catalog'
import { NesPlayer, type NesButton } from './emulator'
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

const ALIAS_KEY_TO_BTN: Readonly<Record<string, NesButton>> = {
  KeyW: 'up',
  KeyS: 'down',
  KeyA: 'left',
  KeyD: 'right',
  KeyJ: 'b',
  KeyK: 'a',
  Space: 'a',
  NumpadEnter: 'start',
  ShiftLeft: 'select',
  Backspace: 'select',
}

const TURBO_KEY_TO_BTN: Readonly<Record<string, NesButton>> = {
  KeyC: 'b',
  KeyV: 'a',
}

const TURBO_HALF_CYCLE_MS = 20

const PREVENT_SCROLL_CODES = new Set([
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Space',
])

const heldAliasKeys = new Set<string>()
const activeTurbos = new Map<
  string,
  { target: NesButton; isDown: boolean; lastToggle: number }
>()
let turboRafId: number | null = null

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
  heldAliasKeys.clear()
  stopAllTurbos()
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
      player.focusCanvas()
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
  heldAliasKeys.clear()
  stopAllTurbos()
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

        <footer class="credit">Compiled with ♥ by Tito's and Tita's</footer>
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

        <p class="hint">Arrows / WASD: Move · Z / J: B · X / K / Space: A · C / V: Turbo B / A · Enter: Start · Shift: Select</p>
        <footer class="credit">Compiled with ♥ by Tito's and Tita's</footer>
      </main>
    </div>
  `
}

function render(): void {
  appRoot!.innerHTML = state.mode === 'menu' ? renderMenu() : renderPlayer()
  bindEvents()
  if (state.mode === 'play') updateOverlay()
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
  } else {
    document
      .querySelector('#stage-screen')
      ?.addEventListener('pointerdown', () => player.focusCanvas())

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

window.addEventListener(
  'keydown',
  (e) => {
    if (state.mode === 'play') {
      if (PREVENT_SCROLL_CODES.has(e.code)) e.preventDefault()

      if (document.activeElement instanceof HTMLButtonElement) {
        player.focusCanvas()
      }

      const aliasBtn = ALIAS_KEY_TO_BTN[e.code]
      if (aliasBtn && !heldAliasKeys.has(e.code)) {
        e.preventDefault()
        heldAliasKeys.add(e.code)
        player.pressDown(aliasBtn)
        return
      }

      const turboBtn = TURBO_KEY_TO_BTN[e.code]
      if (turboBtn) {
        e.preventDefault()
        startTurbo(`key-${e.code}`, turboBtn)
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
    if (state.mode !== 'play') return
    const aliasBtn = ALIAS_KEY_TO_BTN[e.code]
    if (aliasBtn && heldAliasKeys.has(e.code)) {
      heldAliasKeys.delete(e.code)
      player.pressUp(aliasBtn)
      return
    }
    if (TURBO_KEY_TO_BTN[e.code]) {
      stopTurbo(`key-${e.code}`)
    }
  },
  true
)

window.addEventListener('blur', () => {
  if (state.mode !== 'play') return
  for (const code of heldAliasKeys) {
    const btn = ALIAS_KEY_TO_BTN[code]
    if (btn) player.pressUp(btn)
  }
  heldAliasKeys.clear()
  stopAllTurbos()
})

render()
