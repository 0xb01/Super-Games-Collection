import { Nostalgist } from 'nostalgist'
import type { GameEntry } from './catalog'

export type NesButton =
  | 'up'
  | 'down'
  | 'left'
  | 'right'
  | 'a'
  | 'b'
  | 'start'
  | 'select'

function sanitizeInesHeader(raw: Uint8Array): Uint8Array {
  if (
    raw.length >= 16 &&
    raw[0] === 0x4e &&
    raw[1] === 0x45 &&
    raw[2] === 0x53 &&
    raw[3] === 0x1a
  ) {
    const isNes2 = (raw[7] & 0x0c) === 0x08
    const hasTrailingGarbage =
      (raw[12] | raw[13] | raw[14] | raw[15]) !== 0
    if (!isNes2 && hasTrailingGarbage) {
      const cleaned = new Uint8Array(raw)
      for (let i = 7; i < 16; i++) cleaned[i] = 0
      return cleaned
    }
  }
  return raw
}

export class NesPlayer {
  private instance: Nostalgist | null = null
  private canvas: HTMLCanvasElement | null = null
  private launchSeq = 0
  private paused = false
  private muted = false

  get isPaused(): boolean {
    return this.paused
  }

  get isMuted(): boolean {
    return this.muted
  }

  get isRunning(): boolean {
    return this.instance !== null
  }

  async launch(game: GameEntry, host: HTMLElement): Promise<void> {
    const seq = ++this.launchSeq
    this.stopInternal()

    const resp = await fetch(game.romPath)
    if (!resp.ok) {
      throw new Error(`ROM fetch failed (${resp.status}): ${game.romPath}`)
    }
    const rawBytes = new Uint8Array(await resp.arrayBuffer())
    if (seq !== this.launchSeq) return

    const romBytes = sanitizeInesHeader(rawBytes)

    host.innerHTML = ''
    const canvas = document.createElement('canvas')
    canvas.tabIndex = 0
    host.appendChild(canvas)

    const nostalgist = await Nostalgist.launch({
      core: {
        name: 'fceumm',
        js: new URL('./cores/fceumm_libretro.js', window.location.href),
        wasm: new URL('./cores/fceumm_libretro.wasm', window.location.href),
      },
      element: canvas,
      respondToGlobalEvents: true,
      rom: {
        fileName: game.romFile,
        fileContent: romBytes,
      },
      size: { width: 512, height: 480 },
      retroarchConfig: {
        input_player1_a: 'x',
        input_player1_b: 'z',
        input_player1_start: 'enter',
        input_player1_select: 'rshift',
        input_player1_up: 'up',
        input_player1_down: 'down',
        input_player1_left: 'left',
        input_player1_right: 'right',
        input_menu_toggle: 'nul',
        audio_mute_enable: this.muted,
      },
    })

    if (seq !== this.launchSeq) {
      try {
        nostalgist.exit({ removeCanvas: true })
      } catch {
        // ignore teardown error on superseded launch
      }
      return
    }

    this.instance = nostalgist
    this.canvas = canvas
    this.paused = false
    this.focusCanvas()
  }

  focusCanvas(): void {
    if (document.activeElement instanceof HTMLElement && document.activeElement !== this.canvas) {
      document.activeElement.blur()
    }
    this.canvas?.focus({ preventScroll: true })
  }

  pressDown(button: NesButton): void {
    if (!this.instance) return
    this.instance.pressDown(button)
  }

  pressUp(button: NesButton): void {
    if (!this.instance) return
    this.instance.pressUp(button)
  }

  restart(): void {
    if (!this.instance) return
    this.instance.restart()
    if (this.paused) {
      this.instance.resume()
      this.paused = false
    }
    this.focusCanvas()
  }

  pause(): void {
    if (!this.instance || this.paused) return
    this.instance.pause()
    this.paused = true
  }

  resume(): void {
    if (!this.instance || !this.paused) return
    this.instance.resume()
    this.paused = false
    this.focusCanvas()
  }

  togglePause(): boolean {
    if (!this.instance) return false
    if (this.paused) {
      this.instance.resume()
      this.paused = false
    } else {
      this.instance.pause()
      this.paused = true
    }
    this.focusCanvas()
    return this.paused
  }

  toggleMute(): boolean {
    this.muted = !this.muted
    if (this.instance) {
      this.instance.sendCommand('MUTE')
    }
    this.focusCanvas()
    return this.muted
  }

  stop(): void {
    this.launchSeq++
    this.stopInternal()
  }

  private stopInternal(): void {
    if (this.instance) {
      try {
        this.instance.exit({ removeCanvas: true })
      } catch {
        // ignore exit errors if already terminated
      }
      this.instance = null
    }
    this.canvas = null
    this.paused = false
  }
}
