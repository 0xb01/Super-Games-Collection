import type { NesButton } from './emulator'

export type ControlAction = NesButton | 'turboB' | 'turboA'

export type ControlBindings = Record<ControlAction, string[]>

export interface ControlActionMeta {
  action: ControlAction
  label: string
  button: NesButton
  turbo: boolean
}

export const MAX_BINDINGS_PER_ACTION = 3

const STORAGE_KEY = 'sgc_pc_controls_v1'

export const CONTROL_ACTIONS: readonly ControlActionMeta[] = [
  { action: 'up', label: 'Up', button: 'up', turbo: false },
  { action: 'down', label: 'Down', button: 'down', turbo: false },
  { action: 'left', label: 'Left', button: 'left', turbo: false },
  { action: 'right', label: 'Right', button: 'right', turbo: false },
  { action: 'b', label: 'B', button: 'b', turbo: false },
  { action: 'a', label: 'A', button: 'a', turbo: false },
  { action: 'turboB', label: 'Turbo B', button: 'b', turbo: true },
  { action: 'turboA', label: 'Turbo A', button: 'a', turbo: true },
  { action: 'start', label: 'Start', button: 'start', turbo: false },
  { action: 'select', label: 'Select', button: 'select', turbo: false },
]

export const DEFAULT_BINDINGS: Readonly<
  Record<ControlAction, readonly string[]>
> = {
  up: ['ArrowUp', 'KeyW'],
  down: ['ArrowDown', 'KeyS'],
  left: ['ArrowLeft', 'KeyA'],
  right: ['ArrowRight', 'KeyD'],
  b: ['KeyZ', 'KeyJ'],
  a: ['KeyX', 'KeyK', 'Space'],
  turboB: ['KeyC'],
  turboA: ['KeyV'],
  start: ['Enter', 'NumpadEnter'],
  select: ['ShiftRight', 'ShiftLeft', 'Backspace'],
}

const DISALLOWED_REBIND_CODES = new Set([
  'Escape',
  'MetaLeft',
  'MetaRight',
  'OSLeft',
  'OSRight',
  'ContextMenu',
  'PrintScreen',
  'Pause',
  'CapsLock',
  'NumLock',
  'ScrollLock',
])

const KEY_LABELS: Readonly<Record<string, string>> = {
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
  Space: 'Space',
  Enter: 'Enter',
  NumpadEnter: 'Num Enter',
  Backspace: 'Bksp',
  Tab: 'Tab',
  ShiftLeft: 'L-Shift',
  ShiftRight: 'R-Shift',
  ControlLeft: 'L-Ctrl',
  ControlRight: 'R-Ctrl',
  AltLeft: 'L-Alt',
  AltRight: 'R-Alt',
  Semicolon: ';',
  Quote: "'",
  Comma: ',',
  Period: '.',
  Slash: '/',
  Backslash: '\\',
  BracketLeft: '[',
  BracketRight: ']',
  Minus: '-',
  Equal: '=',
  Backquote: '`',
  Delete: 'Del',
  Insert: 'Ins',
  Home: 'Home',
  End: 'End',
  PageUp: 'PgUp',
  PageDown: 'PgDn',
  NumpadAdd: 'Num +',
  NumpadSubtract: 'Num -',
  NumpadMultiply: 'Num *',
  NumpadDivide: 'Num /',
  NumpadDecimal: 'Num .',
}

export function cloneBindings(
  source: Readonly<Record<ControlAction, readonly string[]>>
): ControlBindings {
  return {
    up: [...source.up],
    down: [...source.down],
    left: [...source.left],
    right: [...source.right],
    b: [...source.b],
    a: [...source.a],
    turboB: [...source.turboB],
    turboA: [...source.turboA],
    start: [...source.start],
    select: [...source.select],
  }
}

export function isRebindableCode(code: string): boolean {
  return code.length > 0 && !DISALLOWED_REBIND_CODES.has(code)
}

export function formatKeyCode(code: string): string {
  if (KEY_LABELS[code]) return KEY_LABELS[code]
  if (code.startsWith('Key') && code.length === 4) return code.slice(3)
  if (code.startsWith('Digit') && code.length === 6) return code.slice(5)
  if (code.startsWith('Numpad') && code.length === 7) return `Num ${code.slice(6)}`
  return code
}

export function loadBindings(): ControlBindings {
  const defaults = cloneBindings(DEFAULT_BINDINGS)
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY)
    if (!raw) return defaults
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return defaults

    const record = parsed as Record<string, unknown>
    const seen = new Set<string>()
    const result = {} as ControlBindings

    for (const { action } of CONTROL_ACTIONS) {
      const value = record[action]
      const list = Array.isArray(value) ? value : defaults[action]
      const cleaned: string[] = []
      for (const item of list) {
        if (
          typeof item === 'string' &&
          isRebindableCode(item) &&
          !seen.has(item)
        ) {
          seen.add(item)
          cleaned.push(item)
          if (cleaned.length >= MAX_BINDINGS_PER_ACTION) break
        }
      }
      result[action] = cleaned
    }
    return result
  } catch {
    return defaults
  }
}

export function saveBindings(bindings: ControlBindings): void {
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(bindings))
  } catch {
    // ignore storage errors in restricted browsing contexts
  }
}

export function resetBindings(): ControlBindings {
  try {
    window.sessionStorage.removeItem(STORAGE_KEY)
  } catch {
    // ignore storage errors
  }
  return cloneBindings(DEFAULT_BINDINGS)
}

export function setBinding(
  bindings: ControlBindings,
  action: ControlAction,
  slotIndex: number | null,
  code: string
): ControlBindings {
  if (!isRebindableCode(code)) return bindings

  const next = cloneBindings(bindings)
  const targetList = next[action]
  const isReplace =
    slotIndex !== null && slotIndex >= 0 && slotIndex < targetList.length
  const previousCode = isReplace ? targetList[slotIndex] : null

  if (previousCode === code) return next

  // Find if code is already assigned anywhere
  let conflictAction: ControlAction | null = null
  let conflictIndex = -1
  for (const meta of CONTROL_ACTIONS) {
    const idx = next[meta.action].indexOf(code)
    if (idx !== -1) {
      conflictAction = meta.action
      conflictIndex = idx
      break
    }
  }

  if (conflictAction === action) {
    // Already bound on same action in another slot
    if (isReplace) {
      targetList[slotIndex] = code
      targetList.splice(conflictIndex, 1)
    }
    return next
  }

  if (conflictAction !== null) {
    if (previousCode !== null) {
      // Swap keys so neither action loses a binding unexpectedly
      next[conflictAction][conflictIndex] = previousCode
    } else {
      next[conflictAction].splice(conflictIndex, 1)
    }
  }

  if (isReplace) {
    targetList[slotIndex] = code
  } else if (targetList.length < MAX_BINDINGS_PER_ACTION) {
    targetList.push(code)
  }

  return next
}

export function removeBinding(
  bindings: ControlBindings,
  action: ControlAction,
  slotIndex: number
): ControlBindings {
  const next = cloneBindings(bindings)
  if (slotIndex >= 0 && slotIndex < next[action].length) {
    next[action].splice(slotIndex, 1)
  }
  return next
}

export function buildCodeLookup(
  bindings: ControlBindings
): Map<string, ControlActionMeta> {
  const map = new Map<string, ControlActionMeta>()
  for (const meta of CONTROL_ACTIONS) {
    for (const code of bindings[meta.action]) {
      if (!map.has(code)) {
        map.set(code, meta)
      }
    }
  }
  return map
}

function formatMoveHint(bindings: ControlBindings): string {
  const dirs: readonly ControlAction[] = ['up', 'down', 'left', 'right']
  const primary = dirs.map((d) => bindings[d][0] ?? '')
  const alt = dirs.map((d) => bindings[d][1] ?? '')

  const fmtQuad = (codes: string[]): string => {
    const key = codes.join(',')
    if (key === 'ArrowUp,ArrowDown,ArrowLeft,ArrowRight') return 'Arrows'
    if (key === 'KeyW,KeyS,KeyA,KeyD') return 'WASD'
    return codes.map((c) => (c ? formatKeyCode(c) : '—')).join('/')
  }

  const parts = [fmtQuad(primary)]
  if (alt.every(Boolean)) {
    parts.push(fmtQuad(alt))
  }
  return parts.join(' / ')
}

function formatActionKeys(codes: readonly string[]): string {
  return codes.length > 0 ? codes.map(formatKeyCode).join(' / ') : '—'
}

export function formatControlsHint(bindings: ControlBindings): string {
  const move = formatMoveHint(bindings)
  const b = formatActionKeys(bindings.b)
  const a = formatActionKeys(bindings.a)
  const tb = formatActionKeys(bindings.turboB)
  const ta = formatActionKeys(bindings.turboA)
  const start = formatActionKeys(bindings.start)
  const select = formatActionKeys(bindings.select)
  return `${move}: Move · ${b}: B · ${a}: A · ${tb} / ${ta}: Turbo B / A · ${start}: Start · ${select}: Select`
}
