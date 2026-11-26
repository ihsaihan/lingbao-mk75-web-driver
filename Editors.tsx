import {useCallback, useEffect, useRef, useState, type CSSProperties} from 'react'
import {applyConfig, applyStaticColor, bindMacro, isWired, readBlock, readConfig, remap, saveTextMacro} from './settings'

export interface EditorsProps {
  device?: HIDDevice
  section: 'Lighting' | 'Settings' | 'Keymap' | 'Macros' | 'Profiles'
  selectedCell?: number
  onSelectCell?: (cell: number) => void
  onLightingPreview?: (preview: {
    effect?: number
    brightness?: number
    speed?: number
    staticColor?: string
    sideMode?: number
    sideColor?: number
  }) => void
}

const controls = {
  Lighting: [
    [10, 'Backlight effect', [0, 1, 2, 3, 4, 5, 7, 8, 9, 10, 11, 12, 13, 15, 16, 17]],
    [5, 'Use global backlight levels', [0, 1]],
    [6, 'Global backlight brightness', [0, 1, 2, 3, 4]],
    [7, 'Global backlight speed', [0, 1, 2, 3, 4]],
    [18, 'Side light mode', [0, 1, 2, 3, 4]],
    [19, 'Side light color', [0, 1, 2, 3, 4, 5, 6, 7]],
    [20, 'Side light brightness', [0, 1, 2, 3, 4]],
    [21, 'Side light speed', [0, 1, 2, 3, 4]],
  ],
  Settings: [
    [3, 'Debounce level', [0, 1, 2, 3, 4]],
    [24, 'Wireless sleep', [0, 1, 2, 3, 4, 6, 8, 10, 20, 30, 40]],
    [26, 'Knob mode', [0, 1]],
    [16, 'Full key lock', [0, 1]],
  ],
} as const

const backlightControls = controls.Lighting.slice(0, 4)
const sidelightControls = controls.Lighting.slice(4)

const fields = [...controls.Lighting, ...controls.Settings]
const profileKey = 'mk75-workshop:lighting-settings'
const libraryKey = 'mk75-workshop:profiles-v1'
type Library = Record<string, Record<number, number>>
type LightingTab = 'backlight' | 'sidelight'

const EFFECT_PAGE_SIZE = 8
const KEYMAP_PAGE_SIZE = 12
const PROFILE_PAGE_SIZE = 4

function validatedPreset(input: unknown) {
  if (!input || typeof input !== 'object') return {}
  const values = input as Record<number, unknown>
  return Object.fromEntries(fields.flatMap(([offset, , allowed]) =>
    allowed.some(value => value === values[offset]) ? [[offset, values[offset] as number]] : []))
}

function readLibrary(): Library {
  try {
    const saved = localStorage.getItem(libraryKey)
    if (saved) return JSON.parse(saved)
    const legacy = validatedPreset(JSON.parse(localStorage.getItem(profileKey) ?? 'null'))
    return Object.keys(legacy).length ? {'Imported preset': legacy} : {}
  } catch { return {} }
}

const EFFECT_NAMES: Record<number, string> = {
  0: 'Off',
  1: 'Fixed On',
  2: 'Respire',
  3: 'Rainbow',
  4: 'Flash Away',
  5: 'Raindrops',
  7: 'Ripples Shining',
  8: 'Stars Twinkle',
  9: 'Shadow Disappear',
  10: 'Retro Snake',
  11: 'Neon Stream',
  12: 'Reaction',
  13: 'Sine Wave',
  15: 'Rotating Windmill',
  16: 'Colorful Waterfall',
  17: 'Blossoming',
}

const SIDE_COLOR_SWATCHES = [
  {value: 0, label: 'Red', hex: '#ff4d4f'},
  {value: 1, label: 'Green', hex: '#2fcb64'},
  {value: 2, label: 'Blue', hex: '#3b82f6'},
  {value: 3, label: 'Yellow', hex: '#f39d09'},
  {value: 4, label: 'Purple', hex: '#a855f7'},
  {value: 5, label: 'Cyan', hex: '#06b6d4'},
  {value: 6, label: 'White', hex: '#ffffff'},
  {value: 7, label: 'Off', hex: '#2b2e33'},
] as const

const STATIC_PRESETS = ['#ff4d4f', '#ff6900', '#f39d09', '#2fcb64', '#06b6d4', '#3b82f6', '#a855f7', '#ffffff'] as const

const labels: Record<number, string[]> = {
  5: ['Per-effect', 'Global'],
  16: ['Unlocked', 'Locked'],
  18: ['Off', 'Rainbow Wave', 'Rainbow Breathe', 'Static', 'Color Breathe'],
  19: ['Red', 'Green', 'Blue', 'Yellow', 'Purple', 'Cyan', 'White', 'Off'],
  26: ['Media', 'Gaming'],
}

function formatSleepLabel(item: number): string {
  if (item === 0) return 'Never'
  const sec = item * 30
  if (sec < 60) return `${sec} s`
  const min = sec / 60
  return Number.isInteger(min) ? `${min} min` : `${min.toFixed(1)} min`
}

const syncBarStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: '8px',
  padding: '6px 10px',
  borderRadius: 'var(--radius-md)',
  backgroundColor: 'var(--bg-elevated)',
  border: '1px solid var(--border-subtle)',
  fontSize: 'var(--text-xs)',
  color: 'var(--text-muted)',
}

const refreshButtonStyle: CSSProperties = {
  padding: '4px 10px',
  fontSize: 'var(--text-xs)',
  minHeight: 'auto',
}

const pagerStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: '8px',
  fontSize: 'var(--text-xs)',
  color: 'var(--text-muted)',
}

const keyGridStyle: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
  gap: '6px',
}

export function Editors({device, section, selectedCell, onSelectCell, onLightingPreview}: EditorsProps) {
  const [library, setLibrary] = useState(readLibrary)
  const [profileName, setProfileName] = useState('')
  const [profilePage, setProfilePage] = useState(0)
  const [config, setConfig] = useState<Uint8Array>()
  const [changes, setChanges] = useState<Record<number, number>>({})
  const [working, setWorking] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const [synced, setSynced] = useState(false)
  const [message, setMessage] = useState('')
  const [lightingTab, setLightingTab] = useState<LightingTab>('backlight')
  const [effectPage, setEffectPage] = useState(0)
  const [staticHex, setStaticHex] = useState('#ff6900')
  const [layer, setLayer] = useState(0)
  const [map, setMap] = useState<{layer: number; bytes: Uint8Array}>()
  const [keymapPage, setKeymapPage] = useState(0)
  const [cell, setCell] = useState('')
  const [key, setKey] = useState('A')
  const [macroSlots, setMacroSlots] = useState<number>()
  const [macroName, setMacroName] = useState('')
  const [macroText, setMacroText] = useState('')
  const [macroId, setMacroId] = useState('')

  const previewRef = useRef(onLightingPreview)
  previewRef.current = onLightingPreview

  useEffect(() => {
    previewRef.current?.({
      effect: changes[10] ?? config?.[10],
      brightness: changes[6] ?? config?.[6],
      speed: changes[7] ?? config?.[7],
      staticColor: staticHex,
      sideMode: changes[18] ?? config?.[18],
      sideColor: changes[19] ?? config?.[19],
    })
  }, [config, changes, staticHex])

  const syncSection = useCallback(async (isCancelled?: () => boolean) => {
    if (!device || !device.opened) return
    setSyncing(true)
    setMessage('')
    try {
      if (section === 'Keymap') {
        await readConfig(device)
        const bytes = await readBlock(device, 0x41, layer)
        if (bytes.length !== (isWired(device) ? 512 : 504)) {
          throw new Error('Unable to verify keyboard layout. Please reconnect and try again.')
        }
        if (isCancelled?.()) return
        setMap({layer, bytes})
        setSynced(true)
      } else if (section === 'Macros') {
        const block = await readBlock(device, 0x43)
        if (block.length < 4) throw new Error('Macro storage could not be read.')
        const offset = block[0] | (block[1] << 8)
        if (offset % 4 || offset > 4096) throw new Error('Macro storage data is invalid.')
        if (isCancelled?.()) return
        setMacroSlots(offset / 4)
        setSynced(true)
      } else {
        const nextConfig = await readConfig(device)
        if (isCancelled?.()) return
        setConfig(nextConfig)
        setChanges({})
        setSynced(true)
      }
    } catch (error) {
      if (!isCancelled?.()) {
        setMessage(error instanceof Error ? error.message : String(error))
      }
    } finally {
      if (!isCancelled?.()) setSyncing(false)
    }
  }, [device, section, layer])

  useEffect(() => {
    if (!device || !device.opened) {
      setConfig(undefined)
      setChanges({})
      setMap(undefined)
      setMacroSlots(undefined)
      setSynced(false)
      return
    }
    let cancelled = false
    void syncSection(() => cancelled)
    return () => {
      cancelled = true
    }
  }, [device, syncSection])

  const validSlots = map?.layer === layer
    ? Array.from({length: 126}, (_, index) => {
        const code = map.bytes[index * 4 + 3]
        if (map.bytes[index * 4] !== 0 || code <= 0) return null
        const letter = code >= 4 && code <= 29 ? String.fromCharCode(61 + code) : undefined
        return {index, code, letter}
      }).filter((slot): slot is {index: number; code: number; letter: string | undefined} => slot !== null)
    : []

  useEffect(() => {
    if (selectedCell === undefined) return
    setCell(String(selectedCell))
    const slotPosition = validSlots.findIndex(slot => slot.index === selectedCell)
    if (slotPosition >= 0) {
      setKeymapPage(Math.floor(slotPosition / KEYMAP_PAGE_SIZE))
    }
  }, [selectedCell, validSlots.length])

  async function run(operation: () => Promise<void>) {
    setWorking(true)
    setMessage('')
    try { await operation() }
    catch (error) { setMessage(error instanceof Error ? error.message : String(error)) }
    finally { setWorking(false) }
  }

  async function apply() {
    setConfig(await applyConfig(device!, changes))
    setChanges({})
    setMessage('Settings saved to keyboard.')
  }

  function saveProfile() {
    if (!config || !profileName.trim()) return
    const profile = validatedPreset({...Object.fromEntries(config.entries()), ...changes})
    const next = {...library, [profileName.trim()]: profile}
    localStorage.setItem(libraryKey, JSON.stringify(next))
    setLibrary(next)
    setMessage('Saved locally.')
  }

  function stageProfile(input: unknown) {
    const staged = validatedPreset(input)
    if (!Object.keys(staged).length) throw new Error('The profile has no supported settings.')
    if (staged[10] !== undefined) staged[9] = 0
    setChanges(staged)
    setMessage('Profile staged. Save to Keyboard to apply.')
  }

  function exportProfile(name = profileName) {
    const profile = library[name]
    if (!profile) return
    const url = URL.createObjectURL(new Blob([JSON.stringify({version: 1, model: 'MK75', settings: profile}, null, 2)], {type: 'application/json'}))
    const link = document.createElement('a')
    link.href = url
    link.download = 'mk75-profile.json'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  const canUse = !!device && device.opened && !working && !syncing
  const totalKeymapPages = Math.max(1, Math.ceil(validSlots.length / KEYMAP_PAGE_SIZE))
  const safeKeymapPage = Math.min(keymapPage, totalKeymapPages - 1)
  const pagedSlots = validSlots.slice(safeKeymapPage * KEYMAP_PAGE_SIZE, (safeKeymapPage + 1) * KEYMAP_PAGE_SIZE)

  const profileNames = Object.keys(library)
  const totalProfilePages = Math.max(1, Math.ceil(profileNames.length / PROFILE_PAGE_SIZE))
  const safeProfilePage = Math.min(profilePage, totalProfilePages - 1)
  const pagedProfiles = profileNames.slice(safeProfilePage * PROFILE_PAGE_SIZE, (safeProfilePage + 1) * PROFILE_PAGE_SIZE)

  const lightingOptions = lightingTab === 'backlight' ? backlightControls : sidelightControls
  const activeOptions = section === 'Lighting' ? lightingOptions : section === 'Settings' ? controls.Settings : []

  const syncStatusLabel = !device || !device.opened
    ? 'Keyboard not connected'
    : syncing
      ? 'Syncing with keyboard…'
      : synced
        ? 'Synced with keyboard'
        : 'Ready'

  function updateSetting(offset: number, value: number) {
    const next = {...changes, [offset]: value}
    if (offset === 10) next[9] = 0
    setChanges(next)
  }

  function renderHardwareControl([offset, label, values]: readonly [number, string, readonly number[]]) {
    const value = changes[offset] ?? config?.[offset]
    const disabled = !config || !canUse

    if (offset === 10) {
      const totalEffectPages = Math.max(1, Math.ceil(values.length / EFFECT_PAGE_SIZE))
      const safeEffectPage = Math.min(effectPage, totalEffectPages - 1)
      const pagedEffects = values.slice(safeEffectPage * EFFECT_PAGE_SIZE, (safeEffectPage + 1) * EFFECT_PAGE_SIZE)
      return (
        <div key={offset} className="control-block">
          <div className="control-head">
            <span>{label}</span>
            <span className="control-value">{value !== undefined ? EFFECT_NAMES[value] ?? `#${value}` : '—'}</span>
          </div>
          <div className="effect-grid" role="group" aria-label={label}>
            {pagedEffects.map(item => (
              <button
                key={item}
                type="button"
                className="effect-chip"
                disabled={disabled}
                aria-pressed={value === item}
                onClick={() => updateSetting(offset, item)}
              >
                {EFFECT_NAMES[item] ?? item}
              </button>
            ))}
          </div>
          {totalEffectPages > 1 && (
            <div className="pagination">
              <button
                type="button"
                disabled={safeEffectPage === 0}
                onClick={() => setEffectPage(p => Math.max(0, p - 1))}
              >
                Prev
              </button>
              <span>{safeEffectPage + 1} / {totalEffectPages}</span>
              <button
                type="button"
                disabled={safeEffectPage >= totalEffectPages - 1}
                onClick={() => setEffectPage(p => Math.min(totalEffectPages - 1, p + 1))}
              >
                Next
              </button>
            </div>
          )}
        </div>
      )
    }

    if (offset === 18) {
      return (
        <div key={offset} className="control-block">
          <div className="control-head">
            <span>{label}</span>
            <span className="control-value">{value !== undefined ? labels[18][value] ?? value : '—'}</span>
          </div>
          <div className="effect-grid" role="group" aria-label={label}>
            {values.map(item => (
              <button
                key={item}
                type="button"
                className="effect-chip"
                disabled={disabled}
                aria-pressed={value === item}
                onClick={() => updateSetting(offset, item)}
              >
                {labels[18][item] ?? item}
              </button>
            ))}
          </div>
        </div>
      )
    }

    if (offset === 19) {
      return (
        <div key={offset} className="control-block">
          <div className="control-head">
            <span>{label}</span>
            <span className="control-value">{value !== undefined ? labels[19][value] ?? value : '—'}</span>
          </div>
          <div className="swatch-row" role="group" aria-label={label}>
            {SIDE_COLOR_SWATCHES.map(swatch => (
              <button
                key={swatch.value}
                type="button"
                className="swatch-btn"
                disabled={disabled}
                aria-pressed={value === swatch.value}
                aria-label={swatch.label}
                title={swatch.label}
                style={{'--swatch-color': swatch.hex} as CSSProperties}
                onClick={() => updateSetting(offset, swatch.value)}
              />
            ))}
          </div>
        </div>
      )
    }

    if (offset === 6 || offset === 7 || offset === 20 || offset === 21) {
      const displayLevel = value !== undefined ? value + 1 : 1
      return (
        <label key={offset} className="range-field">
          <span className="control-head">
            <span>{label}</span>
            <span className="control-value">{value !== undefined ? `${displayLevel} / 5` : '—'}</span>
          </span>
          <input
            type="range"
            min={0}
            max={4}
            step={1}
            disabled={disabled}
            value={value ?? 0}
            onChange={e => updateSetting(offset, Number(e.target.value))}
          />
        </label>
      )
    }

    if (offset === 5 || offset === 16 || offset === 26 || offset === 3) {
      return (
        <div key={offset} className="control-block">
          <div className="control-head">
            <span>{label}</span>
            <span className="control-value">
              {value === undefined ? '—' : offset === 3 ? `Level ${value + 1}` : labels[offset]?.[value] ?? value}
            </span>
          </div>
          <div className="segment-group" role="group" aria-label={label}>
            {values.map(item => (
              <button
                key={item}
                type="button"
                className="segment-btn"
                disabled={disabled}
                aria-pressed={value === item}
                onClick={() => updateSetting(offset, item)}
              >
                {offset === 3 ? item + 1 : labels[offset]?.[item] ?? item}
              </button>
            ))}
          </div>
        </div>
      )
    }

    return (
      <label key={offset}>
        {label}
        <select
          disabled={disabled}
          value={value ?? ''}
          onChange={e => updateSetting(offset, Number(e.target.value))}
        >
          {!values.some(item => item === value) && (
            <option value={value ?? ''}>
              {value === undefined ? 'Waiting for sync…' : 'Current · ' + value}
            </option>
          )}
          {values.map(item => (
            <option key={item} value={item}>
              {offset === 24 ? formatSleepLabel(item) : labels[offset]?.[item] ?? item}
            </option>
          ))}
        </select>
      </label>
    )
  }

  return (
    <div className="editor">
      {!device && <p>Connect your keyboard to configure hardware settings.</p>}

      {section === 'Keymap' ? (
        <>
          <label>
            Layer
            <select
              disabled={working || syncing}
              value={layer}
              onChange={e => {
                setLayer(Number(e.target.value))
                setCell('')
                setKeymapPage(0)
              }}
            >
              <option value={0}>Base</option>
              <option value={1}>Fn</option>
            </select>
          </label>

          {map?.layer === layer && (
            <>
              <div className="editor-group">
                <div style={keyGridStyle}>
                  {pagedSlots.map(slot => {
                    const isSelected = cell === String(slot.index)
                    return (
                      <button
                        key={slot.index}
                        type="button"
                        aria-pressed={isSelected}
                        style={{
                          padding: '8px 6px',
                          display: 'grid',
                          gap: '2px',
                          justifyItems: 'center',
                          borderColor: isSelected ? 'var(--accent-primary)' : undefined,
                          backgroundColor: isSelected ? 'var(--accent-subtle)' : undefined,
                        }}
                        onClick={() => {
                          setCell(String(slot.index))
                          onSelectCell?.(slot.index)
                        }}
                      >
                        <span style={{fontWeight: 600}}>{slot.letter ?? 'Key'}</span>
                        <span style={{fontSize: 'var(--text-xs)', color: 'var(--text-muted)'}}>
                          #{slot.index + 1}
                        </span>
                      </button>
                    )
                  })}
                </div>

                <div style={pagerStyle}>
                  <button
                    type="button"
                    style={refreshButtonStyle}
                    disabled={safeKeymapPage === 0}
                    onClick={() => setKeymapPage(p => Math.max(0, p - 1))}
                  >
                    Prev
                  </button>
                  <span>
                    Page {safeKeymapPage + 1} of {totalKeymapPages}
                  </span>
                  <button
                    type="button"
                    style={refreshButtonStyle}
                    disabled={safeKeymapPage >= totalKeymapPages - 1}
                    onClick={() => setKeymapPage(p => Math.min(totalKeymapPages - 1, p + 1))}
                  >
                    Next
                  </button>
                </div>
              </div>

              <label>
                Assign letter
                <select value={key} onChange={e => setKey(e.target.value)}>
                  {'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map(letter => (
                    <option key={letter}>{letter}</option>
                  ))}
                </select>
              </label>

              <label>
                Macro Preset (optional)
                <input
                  type="number"
                  min={0}
                  max={255}
                  value={macroId}
                  onChange={e => setMacroId(e.target.value)}
                />
              </label>

              <button
                className="primary"
                disabled={!canUse || cell === ''}
                onClick={() =>
                  void run(async () => {
                    await readConfig(device!)
                    if (macroId !== '') await bindMacro(device!, layer, Number(cell), Number(macroId))
                    else await remap(device!, layer, Number(cell), key.charCodeAt(0) - 61)
                    const bytes = await readBlock(device!, 0x41, layer)
                    if (bytes.length === (isWired(device!) ? 512 : 504)) {
                      setMap({layer, bytes})
                    }
                    setMessage('Key assignment saved.')
                  })
                }
              >
                Apply remap
              </button>
            </>
          )}
        </>
      ) : section === 'Macros' ? (
        <>
          {macroSlots !== undefined && <p>{macroSlots} macro(s) stored</p>}
          <label>
            Macro name
            <input maxLength={24} value={macroName} onChange={e => setMacroName(e.target.value)} />
          </label>
          <label>
            Letters to type
            <input maxLength={32} value={macroText} onChange={e => setMacroText(e.target.value)} />
          </label>
          <button
            className="primary"
            disabled={!canUse || !macroName.trim() || !/^[a-z]{1,32}$/i.test(macroText)}
            onClick={() =>
              void run(async () => {
                const id = await saveTextMacro(device!, macroName.trim(), macroText)
                setMacroSlots(id + 1)
                setMessage(`Saved to preset ${id}. Bind it under Keymap.`)
              })
            }
          >
            Save text macro
          </button>
        </>
      ) : (
        <>
          {section === 'Lighting' && (
            <div role="tablist" aria-label="Lighting sections" className="segmented-tabs">
              {(
                [
                  ['backlight', 'Backlight'],
                  ['sidelight', 'Side Light'],
                ] as const
              ).map(([tabKey, tabLabel]) => {
                const active = lightingTab === tabKey
                return (
                  <button
                    key={tabKey}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setLightingTab(tabKey)}
                  >
                    {tabLabel}
                  </button>
                )
              })}
            </div>
          )}

          {activeOptions.map(renderHardwareControl)}

          {section === 'Lighting' && lightingTab === 'backlight' && (
            <div className="control-block">
              <div className="control-head">
                <span>Static color</span>
                <span className="control-value">{staticHex.toUpperCase()}</span>
              </div>
              <div className="swatch-row" role="group" aria-label="Static color presets">
                {STATIC_PRESETS.map(preset => (
                  <button
                    key={preset}
                    type="button"
                    className="swatch-btn"
                    disabled={!config || !canUse}
                    aria-pressed={staticHex.toLowerCase() === preset}
                    aria-label={preset}
                    style={{'--swatch-color': preset} as CSSProperties}
                    onClick={() => setStaticHex(preset)}
                  />
                ))}
              </div>
              <div className="static-color-row">
                <input
                  type="color"
                  className="static-color-picker"
                  aria-label="Custom static color"
                  disabled={!config || !canUse}
                  value={/^#[0-9a-f]{6}$/i.test(staticHex) ? staticHex : '#ff6900'}
                  onChange={e => setStaticHex(e.target.value)}
                />
                <input
                  type="text"
                  className="mono"
                  maxLength={7}
                  aria-label="Static color hex"
                  disabled={!config || !canUse}
                  value={staticHex}
                  onChange={e => setStaticHex(e.target.value)}
                />
                <button
                  type="button"
                  disabled={!config || !canUse || !/^#[0-9a-f]{6}$/i.test(staticHex)}
                  onClick={() => {
                    const currentEffect = changes[10] ?? config?.[10] ?? 1
                    const targetEffect = currentEffect >= 1 && currentEffect <= 17 ? currentEffect : 1
                    void run(async () => {
                      const nextConfig = await applyStaticColor(device!, targetEffect, staticHex)
                      setConfig(nextConfig)
                      setChanges({})
                      setMessage(`Static color applied to ${EFFECT_NAMES[targetEffect] ?? 'Fixed On'}.`)
                    })
                  }}
                >
                  Apply color
                </button>
              </div>
            </div>
          )}

          {section === 'Profiles' && (
            <div className="editor-actions">
              <label>
                Profile name
                <input
                  value={profileName}
                  maxLength={60}
                  onChange={e => setProfileName(e.target.value)}
                />
              </label>
              <button
                disabled={!config || working || syncing || !profileName.trim()}
                onClick={() => void run(async () => saveProfile())}
              >
                Save local profile
              </button>

              {profileNames.length > 0 && (
                <div className="editor-group">
                  {pagedProfiles.map(name => {
                    const selected = profileName === name
                    return (
                      <div
                        key={name}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '8px',
                        }}
                      >
                        <button
                          type="button"
                          style={{
                            flex: 1,
                            justifyContent: 'flex-start',
                            borderColor: selected ? 'var(--accent-primary)' : undefined,
                            backgroundColor: selected ? 'var(--accent-subtle)' : undefined,
                          }}
                          onClick={() => setProfileName(name)}
                        >
                          {name}
                        </button>
                        <button
                          type="button"
                          style={refreshButtonStyle}
                          disabled={working || syncing}
                          onClick={() => {
                            setProfileName(name)
                            void run(async () => stageProfile(library[name]))
                          }}
                        >
                          Stage
                        </button>
                        <button
                          type="button"
                          style={refreshButtonStyle}
                          onClick={() => exportProfile(name)}
                        >
                          Export
                        </button>
                      </div>
                    )
                  })}

                  <div style={pagerStyle}>
                    <button
                      type="button"
                      style={refreshButtonStyle}
                      disabled={safeProfilePage === 0}
                      onClick={() => setProfilePage(p => Math.max(0, p - 1))}
                    >
                      Prev
                    </button>
                    <span>
                      Page {safeProfilePage + 1} of {totalProfilePages}
                    </span>
                    <button
                      type="button"
                      style={refreshButtonStyle}
                      disabled={safeProfilePage >= totalProfilePages - 1}
                      onClick={() => setProfilePage(p => Math.min(totalProfilePages - 1, p + 1))}
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}

              <label>
                Import JSON
                <input
                  type="file"
                  accept=".json,application/json"
                  onChange={event => {
                    const file = event.target.files?.[0]
                    event.target.value = ''
                    if (!file) return
                    void run(async () => {
                      if (file.size > 32768) throw new Error('Profile file is too large.')
                      const data = JSON.parse(await file.text())
                      if (data.version !== 1 || data.model !== 'MK75') throw new Error('Unsupported MK75 profile.')
                      stageProfile(data.settings)
                    })
                  }}
                />
              </label>
            </div>
          )}

          <button
            className="primary"
            disabled={!canUse || !Object.keys(changes).length}
            onClick={() => void run(apply)}
          >
            Save to Keyboard
          </button>
        </>
      )}

      <p role="status">{working ? 'Communicating with keyboard…' : message}</p>
    </div>
  )
}
