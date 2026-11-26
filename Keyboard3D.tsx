import { useCallback, useEffect, useMemo, useState } from 'react'
import type { CSSProperties } from 'react'
import './keyboard3d.css'

export type KeyboardVariant = 'teal-amber' | 'cream-white' | 'obsidian'

export interface Keyboard3DProps {
  selectedCell?: number
  onSelectCell?: (cell: number) => void
  variant?: KeyboardVariant
  lighting?: {
    effect?: number
    brightness?: number
    speed?: number
    staticColor?: string
    sideMode?: number
    sideColor?: number
  }
  connected?: boolean
  isWired?: boolean
}

type KeyTone = 'teal' | 'amber' | 'dark'

interface KeySpec {
  kind: 'key'
  cell: number
  label: string
  code: string
  u: number
  tone: KeyTone
  small?: boolean
}

interface SpacerSpec {
  kind: 'spacer'
  u: number
}

interface ControlsSpec {
  kind: 'controls'
}

type RowItem = KeySpec | SpacerSpec | ControlsSpec

const key = (
  cell: number,
  label: string,
  code: string,
  u: number,
  tone: KeyTone,
  small = false,
): KeySpec => ({
  kind: 'key',
  cell,
  label,
  code,
  u,
  tone,
  small,
})

const gap = (u: number): SpacerSpec => ({ kind: 'spacer', u })

/**
 * Exact 75% exploded Lingbao MK75 layout:
 * 81 keys (cells 0..80) + Mode Switch Badge + Rotary Knob.
 * Every row sums to 16.5u.
 */
const MK75_ROWS: RowItem[][] = [
  // Row 0: Esc (1u), 0.5u, F1-F4 (4u), 0.25u, F5-F8 (4u), 0.25u, F9-F12 (4u), 0.25u, Controls (2.25u) = 16.5u
  [
    key(0, 'Esc', 'Escape', 1, 'amber', true),
    gap(0.5),
    key(1, 'F1', 'F1', 1, 'teal', true),
    key(2, 'F2', 'F2', 1, 'teal', true),
    key(3, 'F3', 'F3', 1, 'teal', true),
    key(4, 'F4', 'F4', 1, 'teal', true),
    gap(0.25),
    key(5, 'F5', 'F5', 1, 'dark', true),
    key(6, 'F6', 'F6', 1, 'dark', true),
    key(7, 'F7', 'F7', 1, 'dark', true),
    key(8, 'F8', 'F8', 1, 'dark', true),
    gap(0.25),
    key(9, 'F9', 'F9', 1, 'teal', true),
    key(10, 'F10', 'F10', 1, 'teal', true),
    key(11, 'F11', 'F11', 1, 'teal', true),
    key(12, 'F12', 'F12', 1, 'teal', true),
    gap(0.25),
    { kind: 'controls' },
  ],
  // Row 1: ~..= (13u), Backspace (2u), 0.5u, Delete (1u) = 16.5u
  [
    key(13, '~', 'Backquote', 1, 'teal'),
    key(14, '1', 'Digit1', 1, 'teal'),
    key(15, '2', 'Digit2', 1, 'teal'),
    key(16, '3', 'Digit3', 1, 'teal'),
    key(17, '4', 'Digit4', 1, 'teal'),
    key(18, '5', 'Digit5', 1, 'teal'),
    key(19, '6', 'Digit6', 1, 'teal'),
    key(20, '7', 'Digit7', 1, 'teal'),
    key(21, '8', 'Digit8', 1, 'teal'),
    key(22, '9', 'Digit9', 1, 'teal'),
    key(23, '0', 'Digit0', 1, 'teal'),
    key(24, '-', 'Minus', 1, 'teal'),
    key(25, '=', 'Equal', 1, 'teal'),
    key(26, 'Backspace', 'Backspace', 2, 'dark', true),
    gap(0.5),
    key(27, 'Del', 'Delete', 1, 'dark', true),
  ],
  // Row 2: Tab (1.5u), Q..] (12u), \ (1.5u), 0.5u, End (1u) = 16.5u
  [
    key(28, 'Tab', 'Tab', 1.5, 'dark', true),
    key(29, 'Q', 'KeyQ', 1, 'teal'),
    key(30, 'W', 'KeyW', 1, 'teal'),
    key(31, 'E', 'KeyE', 1, 'teal'),
    key(32, 'R', 'KeyR', 1, 'teal'),
    key(33, 'T', 'KeyT', 1, 'teal'),
    key(34, 'Y', 'KeyY', 1, 'teal'),
    key(35, 'U', 'KeyU', 1, 'teal'),
    key(36, 'I', 'KeyI', 1, 'teal'),
    key(37, 'O', 'KeyO', 1, 'teal'),
    key(38, 'P', 'KeyP', 1, 'teal'),
    key(39, '[', 'BracketLeft', 1, 'teal'),
    key(40, ']', 'BracketRight', 1, 'teal'),
    key(41, '\\', 'Backslash', 1.5, 'teal'),
    gap(0.5),
    key(42, 'End', 'End', 1, 'dark', true),
  ],
  // Row 3: Caps Lock (1.75u), A..' (11u), Enter (2.25u), 0.5u, PgUp (1u) = 16.5u
  [
    key(43, 'Caps', 'CapsLock', 1.75, 'dark', true),
    key(44, 'A', 'KeyA', 1, 'teal'),
    key(45, 'S', 'KeyS', 1, 'teal'),
    key(46, 'D', 'KeyD', 1, 'teal'),
    key(47, 'F', 'KeyF', 1, 'teal'),
    key(48, 'G', 'KeyG', 1, 'teal'),
    key(49, 'H', 'KeyH', 1, 'teal'),
    key(50, 'J', 'KeyJ', 1, 'teal'),
    key(51, 'K', 'KeyK', 1, 'teal'),
    key(52, 'L', 'KeyL', 1, 'teal'),
    key(53, ';', 'Semicolon', 1, 'teal'),
    key(54, "'", 'Quote', 1, 'teal'),
    key(55, 'Enter', 'Enter', 2.25, 'amber', true),
    gap(0.5),
    key(56, 'PgUp', 'PageUp', 1, 'dark', true),
  ],
  // Row 4: Shift (2.25u), Z../ (10u), Shift (1.75u), 0.25u, ↑ (1u), 0.25u, PgDn (1u) = 16.5u
  [
    key(57, 'Shift', 'ShiftLeft', 2.25, 'dark', true),
    key(58, 'Z', 'KeyZ', 1, 'teal'),
    key(59, 'X', 'KeyX', 1, 'teal'),
    key(60, 'C', 'KeyC', 1, 'teal'),
    key(61, 'V', 'KeyV', 1, 'teal'),
    key(62, 'B', 'KeyB', 1, 'teal'),
    key(63, 'N', 'KeyN', 1, 'teal'),
    key(64, 'M', 'KeyM', 1, 'teal'),
    key(65, ',', 'Comma', 1, 'teal'),
    key(66, '.', 'Period', 1, 'teal'),
    key(67, '/', 'Slash', 1, 'teal'),
    key(68, 'Shift', 'ShiftRight', 1.75, 'teal', true),
    gap(0.25),
    key(69, '↑', 'ArrowUp', 1, 'amber'),
    gap(0.25),
    key(70, 'PgDn', 'PageDown', 1, 'dark', true),
  ],
  // Row 5: Ctrl Win Alt (3*1.25u), Space (6.25u), Alt Fn Ctrl (3*1u), 0.5u, ← ↓ → (3*1u) = 16.5u
  [
    key(71, 'Ctrl', 'ControlLeft', 1.25, 'dark', true),
    key(72, 'Win', 'MetaLeft', 1.25, 'dark', true),
    key(73, 'Alt', 'AltLeft', 1.25, 'dark', true),
    key(74, '', 'Space', 6.25, 'amber', true),
    key(75, 'Alt', 'AltRight', 1, 'dark', true),
    key(76, 'Fn', 'ContextMenu', 1, 'dark', true),
    key(77, 'Ctrl', 'ControlRight', 1, 'dark', true),
    gap(0.5),
    key(78, '←', 'ArrowLeft', 1, 'amber'),
    key(79, '↓', 'ArrowDown', 1, 'amber'),
    key(80, '→', 'ArrowRight', 1, 'amber'),
  ],
]

export const MK75_KEY_LABELS: Record<number, string> = {}
const CODE_TO_CELL = new Map<string, number>()
for (const row of MK75_ROWS) {
  for (const item of row) {
    if (item.kind === 'key') {
      CODE_TO_CELL.set(item.code, item.cell)
      MK75_KEY_LABELS[item.cell] = item.code === 'Space' ? 'Space' : item.label || item.code
    }
  }
}

const SIDE_COLOR_PALETTE = [
  '#ff4d4f',
  '#ff6900',
  '#f39d09',
  '#2fcb64',
  '#06b6d4',
  '#3b82f6',
  '#a855f7',
  '#ffffff',
]

function resolveSideColor(sideColor?: number): string {
  if (sideColor === undefined || Number.isNaN(sideColor)) return '#ff6900'
  if (sideColor >= 0 && sideColor < SIDE_COLOR_PALETTE.length) {
    return SIDE_COLOR_PALETTE[sideColor]
  }
  if (sideColor >= 0 && sideColor <= 360) {
    return `hsl(${sideColor} 90% 58%)`
  }
  return `#${(sideColor & 0xffffff).toString(16).padStart(6, '0')}`
}

function resolveBrightness(brightness?: number): number {
  if (brightness === undefined || Number.isNaN(brightness)) return 1
  if (brightness <= 5) return Math.max(0.1, Math.min(1, brightness / 5))
  return Math.max(0.1, Math.min(1, brightness / 100))
}

export function Keyboard3D({
  selectedCell,
  onSelectCell,
  variant = 'teal-amber',
  lighting,
  connected = false,
  isWired = false,
}: Keyboard3DProps) {
  const [pressedCells, setPressedCells] = useState<Set<number>>(() => new Set())
  const [knobAngle, setKnobAngle] = useState(0)
  const [knobActive, setKnobActive] = useState(false)
  const [manualMode, setManualMode] = useState<'2.4G' | 'USB' | 'BT' | null>(null)

  // Physical keyboard keydown / keyup depression
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const cell = CODE_TO_CELL.get(e.code)
      if (cell === undefined) return
      setPressedCells(prev => {
        if (prev.has(cell)) return prev
        const next = new Set(prev)
        next.add(cell)
        return next
      })
    }

    const onKeyUp = (e: KeyboardEvent) => {
      const cell = CODE_TO_CELL.get(e.code)
      if (cell === undefined) return
      setPressedCells(prev => {
        if (!prev.has(cell)) return prev
        const next = new Set(prev)
        next.delete(cell)
        return next
      })
    }

    const onBlur = () => setPressedCells(new Set())

    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onBlur)
    }
  }, [])

  const setKeyPressed = useCallback((cell: number, down: boolean) => {
    setPressedCells(prev => {
      const has = prev.has(cell)
      if (down && has) return prev
      if (!down && !has) return prev
      const next = new Set(prev)
      if (down) next.add(cell)
      else next.delete(cell)
      return next
    })
  }, [])

  const handleKnobClick = useCallback(() => {
    setKnobAngle(prev => prev + 45)
    setKnobActive(prev => !prev)
  }, [])

  const activeMode: '2.4G' | 'USB' | 'BT' = useMemo(() => {
    if (manualMode) return manualMode
    if (isWired) return 'USB'
    if (connected) return '2.4G'
    return 'BT'
  }, [manualMode, isWired, connected])

  const cycleMode = useCallback(() => {
    setManualMode(prev => {
      const current = prev ?? (isWired ? 'USB' : connected ? '2.4G' : 'BT')
      if (current === '2.4G') return 'USB'
      if (current === 'USB') return 'BT'
      return '2.4G'
    })
  }, [isWired, connected])

  const brightnessFactor = connected ? resolveBrightness(lighting?.brightness) : 0
  const sideRgb = resolveSideColor(lighting?.sideColor)
  const sideMode = connected ? (lighting?.sideMode ?? 1) : 0
  const sideModeClass =
    sideMode === 0
      ? 'is-off'
      : sideMode === 2 || sideMode === 4
        ? 'is-breathe'
        : sideMode === 1
          ? 'is-spectrum'
          : 'is-static'

  const effect = connected ? (lighting?.effect ?? 11) : 0
  const staticColor = lighting?.staticColor && /^#[0-9a-f]{6}$/i.test(lighting.staticColor)
    ? lighting.staticColor
    : '#ff6900'
  const backlightMode =
    !connected || effect === 0
      ? 'off'
      : effect === 1
        ? 'static'
        : effect === 2
          ? 'breathe'
          : 'spectrum'
  const speedSec = Math.max(1.4, 5.2 - (lighting?.speed ?? 2) * 0.85)

  const stageStyle = {
    '--kb-side-rgb': sideRgb,
    '--kb-side-opacity': String(!connected || sideMode === 0 ? 0.12 : 0.95 * brightnessFactor),
    '--kb-backlight-rgb': staticColor,
    '--kb-backlight-opacity': String(!connected || effect === 0 ? 0 : 0.55 * brightnessFactor),
    '--kb-backlight-speed': `${speedSec.toFixed(2)}s`,
  } as CSSProperties

  return (
    <div className="kb-stage-wrap" data-camera="top" data-variant={variant} style={stageStyle}>
      <div className="kb-stage">
        <div className="kb-board-3d">
          <div className="kb-chassis">
            <div className="kb-chassis-shadow" aria-hidden="true" />

            {/* 3D Extruded Chassis Walls */}
            <div className="kb-wall kb-wall-front" aria-hidden="true" />
            <div className="kb-wall kb-wall-back" aria-hidden="true" />
            <div className="kb-wall kb-wall-left" aria-hidden="true">
              <div className={`kb-side-strip ${sideModeClass}`} />
            </div>
            <div className="kb-wall kb-wall-right" aria-hidden="true">
              <div className={`kb-side-strip ${sideModeClass}`} />
            </div>

            {/* Top-bezel side diffuser accents */}
            <div className={`kb-side-bezel-glow left ${sideModeClass}`} aria-hidden="true" />
            <div className={`kb-side-bezel-glow right ${sideModeClass}`} aria-hidden="true" />

            <div className={`kb-plate is-bl-${backlightMode}`} role="group" aria-label="Lingbao MK75 75% keyboard">
              {MK75_ROWS.map((row, rowIndex) => (
                <div key={rowIndex} className="kb-row">
                  {row.map((item, itemIndex) => {
                    if (item.kind === 'spacer') {
                      return (
                        <div
                          key={`sp-${rowIndex}-${itemIndex}`}
                          className="kb-spacer"
                          style={{ '--u': item.u } as CSSProperties}
                          aria-hidden="true"
                        />
                      )
                    }

                    if (item.kind === 'controls') {
                      const ledClass =
                        activeMode === 'USB'
                          ? 'is-usb'
                          : activeMode === 'BT'
                            ? 'is-bt'
                            : connected
                              ? ''
                              : 'is-off'

                      return (
                        <div key="controls" className="kb-controls-cluster">
                          <button
                            type="button"
                            className="kb-mode-badge"
                            onClick={cycleMode}
                            title={`Connection mode: ${activeMode} (click to preview)`}
                            aria-label={`Connection mode ${activeMode}`}
                          >
                            <span className={`kb-mode-led ${ledClass}`} aria-hidden="true" />
                            <span className="kb-mode-labels">
                              <span className={activeMode === '2.4G' ? 'is-active' : ''}>2.4G</span>
                              <span className={activeMode === 'USB' ? 'is-active' : ''}>USB</span>
                              <span className={activeMode === 'BT' ? 'is-active' : ''}>BT</span>
                            </span>
                          </button>

                          <div className="kb-knob-wrap">
                            <button
                              type="button"
                              className={`kb-knob-btn${knobActive ? ' is-active' : ''}`}
                              onClick={handleKnobClick}
                              aria-pressed={knobActive}
                              aria-label="Rotary volume knob"
                              title="Click to rotate knob"
                            >
                              <span
                                className="kb-knob-knurl"
                                style={{ transform: `rotate(${knobAngle}deg)` }}
                              >
                                <span className="kb-knob-cap">
                                  <span className="kb-knob-notch" />
                                </span>
                              </span>
                              <span className="kb-knob-feedback" aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                      )
                    }

                    const isSelected = selectedCell === item.cell
                    const isPressed = pressedCells.has(item.cell)

                    const keyStyle = {
                      '--u': item.u,
                    } as CSSProperties

                    return (
                      <button
                        key={item.cell}
                        type="button"
                        className={`kb-key tone-${item.tone}${isSelected ? ' is-selected' : ''}${isPressed ? ' is-pressed' : ''}`}
                        style={keyStyle}
                        data-cell={item.cell}
                        aria-pressed={isSelected}
                        aria-label={`${item.label || 'Space'} (slot ${item.cell + 1})`}
                        onClick={() => onSelectCell?.(item.cell)}
                        onPointerDown={() => setKeyPressed(item.cell, true)}
                        onPointerUp={() => setKeyPressed(item.cell, false)}
                        onPointerLeave={() => setKeyPressed(item.cell, false)}
                      >
                        <span className="kb-key-cap">
                          {item.label && (
                            <span className={`kb-key-legend${item.small ? ' is-sm' : ''}`}>
                              {item.label}
                            </span>
                          )}
                        </span>
                      </button>
                    )
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
