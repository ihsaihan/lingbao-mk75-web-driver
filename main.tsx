import {useEffect, useState, type ComponentProps, type ReactNode} from 'react'
import {createRoot} from 'react-dom/client'
import {Analytics} from '@vercel/analytics/react'
import '@fontsource/inter/400.css'
import '@fontsource/inter/600.css'
import '@fontsource/ibm-plex-mono/400.css'
import {batteryLabel, receiverFilter, vendorCollections} from './device'
import {useBattery} from './useBattery'
import {Editors} from './Editors'
import {Keyboard3D, type KeyboardVariant} from './Keyboard3D'
import {isWired, wiredFilter, readConfig, readBlock} from './settings'
import './keyboard3d.css'
import './style.css'

const sections = ['Device','Lighting','Keymap','Macros','Profiles','Settings'] as const
type Section = typeof sections[number]
type Theme = 'dark' | 'light'

const themeKey = 'mk75-studio:theme'
const variantKey = 'mk75-studio:variant'

const VARIANTS: readonly {id: KeyboardVariant; label: string; primary: string; accent: string}[] = [
  {id: 'teal-amber', label: 'Teal & Amber', primary: '#5e968c', accent: '#dca056'},
  {id: 'cream-white', label: 'Cream White', primary: '#ece8df', accent: '#d96b38'},
  {id: 'obsidian', label: 'Obsidian', primary: '#23262c', accent: '#f07324'},
]

function readInitialVariant(): KeyboardVariant {
  try {
    const saved = localStorage.getItem(variantKey)
    if (saved === 'teal-amber' || saved === 'cream-white' || saved === 'obsidian') return saved
  } catch {
    // Ignore storage errors
  }
  return 'teal-amber'
}

function readInitialTheme(): Theme {
  try {
    return localStorage.getItem(themeKey) === 'light' ? 'light' : 'dark'
  } catch {
    return 'dark'
  }
}

const copy: Record<Section, string> = {
  Device: 'Connect your keyboard to check battery and manage its settings.',
  Lighting: 'Configure keyboard and side lighting.',
  Keymap: 'Sync a layer and customize standard key assignments.',
  Macros: 'Create a text macro and bind it under Keymap.',
  Profiles: 'Save and apply local lighting and settings presets.',
  Settings: 'Adjust the knob, debounce, and wireless sleep.',
}

const sectionIcons: Record<Section, ReactNode> = {
  Device: (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="1.5" y="4" width="13" height="8" rx="1.5"/>
      <path d="M4 7h1m2.5 0h1M11 7h1M4.5 9.5h7"/>
    </svg>
  ),
  Lighting: (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="8" cy="8" r="3"/>
      <path d="M8 1.5v1.5M8 13v1.5M1.5 8H3M13 8h1.5M3.4 3.4l1.1 1.1M11.5 11.5l1.1 1.1M12.6 3.4l-1.1 1.1M4.5 11.5l-1.1 1.1"/>
    </svg>
  ),
  Keymap: (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="2" y="2" width="5" height="5" rx="1"/>
      <rect x="9" y="2" width="5" height="5" rx="1"/>
      <rect x="2" y="9" width="5" height="5" rx="1"/>
      <rect x="9" y="9" width="5" height="5" rx="1"/>
    </svg>
  ),
  Macros: (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9 1.5L3.5 9H8l-1 5.5L12.5 7H8l1-5.5z"/>
    </svg>
  ),
  Profiles: (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2 5.5L8 2l6 3.5L8 9 2 5.5z"/>
      <path d="M2 8.5L8 12l6-3.5M2 11.5L8 15l6-3.5"/>
    </svg>
  ),
  Settings: (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2.5 4.5h11M2.5 8h11M2.5 11.5h11"/>
      <circle cx="5.5" cy="4.5" r="1.25" fill="currentColor"/>
      <circle cx="10.5" cy="8" r="1.25" fill="currentColor"/>
      <circle cx="6.5" cy="11.5" r="1.25" fill="currentColor"/>
    </svg>
  ),
}

function App() {
  const [section, setSection] = useState<Section>('Device')
  const [theme, setTheme] = useState<Theme>(readInitialTheme)
  const [variant, setVariant] = useState<KeyboardVariant>(readInitialVariant)
  const [device, setDevice] = useState<HIDDevice>()
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const hid = navigator.hid
  const battery = useBattery(device && !isWired(device) ? device : undefined)
  const [confirmed, setConfirmed] = useState<HIDDevice>()
  const [selectedCell, setSelectedCell] = useState<number>()
  const [lightingPreview, setLightingPreview] = useState<ComponentProps<typeof Keyboard3D>['lighting']>()

  useEffect(() => {
    try {
      localStorage.setItem(variantKey, variant)
    } catch {
      // Ignore storage errors
    }
  }, [variant])

  useEffect(() => {
    document.documentElement.classList.remove('dark', 'light')
    document.documentElement.classList.add(theme)
    try {
      localStorage.setItem(themeKey, theme)
    } catch {
      // Ignore storage errors in restricted environments
    }
  }, [theme])

  useEffect(() => {
    if (!hid) return
    const disconnect = (event: HIDConnectionEvent) => {
      setConfirmed(current => current === event.device ? undefined : current)
      setDevice(current => current === event.device ? undefined : current)
    }
    hid.addEventListener('disconnect', disconnect)
    return () => hid.removeEventListener('disconnect', disconnect)
  }, [hid])

  async function verifyHardware(target: HIDDevice) {
    await readConfig(target)
    const map = await readBlock(target, 0x41)
    if (map.length !== (isWired(target) ? 512 : 504)) {
      throw new Error('Unable to verify keyboard layout. Please reconnect and try again.')
    }
  }

  useEffect(() => {
    if (!device || !device.opened || confirmed === device) return
    let cancelled = false
    let checking = false

    const tryWake = async () => {
      if (cancelled || checking || !device.opened) return
      checking = true
      try {
        await verifyHardware(device)
        if (!cancelled && device.opened) {
          setConfirmed(device)
          setNotice('')
          battery.refresh?.()
        }
      } catch {
        // Still asleep; keep waiting for wake-up
      } finally {
        checking = false
      }
    }

    const onInputReport = () => {
      void tryWake()
    }

    device.addEventListener('inputreport', onInputReport)
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') void tryWake()
    }, 2500)

    return () => {
      cancelled = true
      clearInterval(timer)
      device.removeEventListener('inputreport', onInputReport)
    }
  }, [device, confirmed, battery.refresh])

  useEffect(() => {
    if (!device || !device.opened || confirmed !== device) return
    if (battery.status !== 'Keyboard asleep or unreachable') return
    const onWakeReport = () => {
      battery.refresh?.()
    }
    device.addEventListener('inputreport', onWakeReport)
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') battery.refresh?.()
    }, 4000)
    return () => {
      clearInterval(timer)
      device.removeEventListener('inputreport', onWakeReport)
    }
  }, [device, confirmed, battery.status, battery.refresh])

  async function connect(wired = false) {
    if (!hid) return
    setBusy(true)
    setNotice('')
    try {
      const choices = await hid.requestDevice({filters: [wired ? wiredFilter : receiverFilter]})
      const candidate = choices.find(item => vendorCollections(item.collections).some(collection =>
        wired ? collection.featureReports?.some(report => report.reportId === 6) : collection.usagePage === 0xff02 && collection.usage === 2 &&
        collection.inputReports?.some(report => report.reportId === 0x13) &&
        collection.outputReports?.some(report => report.reportId === 0x13)))
      if (candidate) {
        if (!candidate.opened) await candidate.open()
        setDevice(candidate)
        try {
          await verifyHardware(candidate)
          setConfirmed(candidate)
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err)
          if (msg.includes('Unable to verify keyboard layout')) {
            setDevice(undefined)
            setConfirmed(undefined)
            await candidate.close().catch(() => {})
            throw err
          }
          setConfirmed(undefined)
          setNotice('Keyboard is asleep. Press any key on your MK75 to wake it — it will connect automatically.')
        }
      } else {
        setDevice(undefined)
        setConfirmed(undefined)
        setNotice(choices.length ? 'The selected device did not match a supported MK75 interface.' : 'No device selected.')
      }
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not connect to the keyboard.')
    } finally {
      setBusy(false)
    }
  }

  const wired = !!(device && isWired(device))
  const validBattery = battery.sample && Number.isInteger(battery.sample.percent) && battery.sample.percent >= 0 && battery.sample.percent <= 100
    ? battery.sample
    : null
  const batteryPercent = wired ? 100 : validBattery?.percent ?? 0
  const batteryLevel = wired ? 'wired' : !validBattery ? 'empty' : batteryPercent >= 50 ? 'high' : batteryPercent >= 20 ? 'mid' : 'low'
  const connectionLabel = device ? (wired ? 'USB-C Wired' : '2.4 GHz Wireless') : 'Disconnected'
  const statusLabel = device ? (confirmed === device ? 'Ready' : 'Connecting') : 'Not Connected'
  const batteryText = wired
    ? 'Wired Power'
    : `${batteryLabel(battery.sample)}${validBattery?.charging && !validBattery.stale ? ' · Charging' : ''}`

  return <div className="shell">
    <aside>
      <div className="brand"><span className="brand-thumb"><img src="/favicon.png" alt="Lingbao MK75" draggable={false}/></span><span>MK75<br/><small>STUDIO</small></span></div>
      <nav aria-label="Workspace">
        {sections.map(item => (
          <button key={item} onClick={() => setSection(item)} aria-current={item === section ? 'page' : undefined}>
            {sectionIcons[item]}
            <span>{item}</span>
          </button>
        ))}
      </nav>
    </aside>
    <main>
      <header>
        <span className="status-pill" data-connected={!!device}>
          {wired ? (
            <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M8 2v9M5.5 5L8 2l2.5 3M5 11h6v2.5a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V11z"/>
            </svg>
          ) : device ? (
            <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M1.5 6.2a9.5 9.5 0 0 1 13 0"/>
              <path d="M4.2 9a5.8 5.8 0 0 1 7.6 0"/>
              <circle cx="8" cy="12.2" r="1.1" fill="currentColor" stroke="none"/>
            </svg>
          ) : (
            <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M1.5 6.2a9.5 9.5 0 0 1 13 0" opacity="0.45"/>
              <path d="M4.2 9a5.8 5.8 0 0 1 7.6 0" opacity="0.45"/>
              <circle cx="8" cy="12.2" r="1" fill="currentColor" stroke="none" opacity="0.45"/>
              <path d="M2.5 2.5l11 11"/>
            </svg>
          )}
          <span>{device ? (wired ? 'USB-C' : '2.4 GHz') : 'Disconnected'}</span>
        </span>
        <div className="header-actions">
          <div className="variant-picker" role="group" aria-label="Keyboard color variant">
            {VARIANTS.map(v => (
              <button
                key={v.id}
                type="button"
                className="variant-btn"
                aria-pressed={variant === v.id}
                title={v.label}
                onClick={() => setVariant(v.id)}
              >
                <span className="variant-dots" aria-hidden="true">
                  <i style={{backgroundColor: v.primary}} />
                  <i style={{backgroundColor: v.accent}} />
                </span>
                <span>{v.label}</span>
              </button>
            ))}
          </div>
          <span className="battery" aria-label={`Battery: ${batteryText}`} title={batteryText}>
            <span className="battery-meter" data-level={batteryLevel} aria-hidden="true">
              <span className="battery-fill" style={{width: `${wired ? 100 : validBattery ? batteryPercent : 0}%`}}/>
              <span className="battery-pct">
                {wired ? 'USB' : validBattery ? `${batteryPercent}%` : '—'}
              </span>
            </span>
            <span className="battery-cap" aria-hidden="true"/>
            {validBattery?.charging && !validBattery.stale && (
              <svg className="battery-bolt" width="11" height="11" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                <path d="M9.5 1L3.5 9H8l-1 6 6-8H8.5l1-6z"/>
              </svg>
            )}
          </span>
          {device ? (
            <button onClick={() => {setConfirmed(undefined); setDevice(undefined); void device.close().catch(() => setNotice('Could not close the device connection.'))}}>Disconnect</button>
          ) : (
            <>
              <button className="primary" disabled={!hid || busy} onClick={() => void connect()}>{busy ? 'Connecting…' : 'Connect Wireless'}</button>
              <button disabled={!hid || busy} onClick={() => void connect(true)}>Connect USB-C</button>
            </>
          )}
          <button
            type="button"
            className="theme-toggle"
            onClick={() => setTheme(current => current === 'dark' ? 'light' : 'dark')}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          >
            {theme === 'dark' ? (
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="8" cy="8" r="3"/>
                <path d="M8 1.5v1.5M8 13v1.5M1.5 8H3M13 8h1.5M3.4 3.4l1.1 1.1M11.5 11.5l1.1 1.1M12.6 3.4l-1.1 1.1M4.5 11.5l-1.1 1.1"/>
              </svg>
            ) : (
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M13.5 9.8A5.5 5.5 0 0 1 6.2 2.5a5.5 5.5 0 1 0 7.3 7.3z"/>
              </svg>
            )}
          </button>
        </div>
      </header>
      <div className="content">
        <div className="title"><div><h1>{section === 'Device' ? 'Lingbao MK75' : section}</h1><p>{copy[section]}</p></div></div>
        {(!hid || notice) && <p role="status" className="notice">{notice || 'WebHID requires a Chromium-based desktop browser (Chrome or Edge).'}</p>}
        <div className="workspace">
          <section className="panel board-panel" aria-label="Keyboard">
            <div className="stage">
              <Keyboard3D
                selectedCell={selectedCell}
                onSelectCell={setSelectedCell}
                variant={variant}
                lighting={lightingPreview}
                connected={!!device}
                isWired={device ? isWired(device) : false}
              />
            </div>
          </section>
          <section className="panel details">
            <h2>{section === 'Device' ? 'Device information' : section + ' controls'}</h2>
            {section === 'Device' && (
              <dl>
                <dt>Connection</dt>
                <dd>{connectionLabel}</dd>
                <dt>Status</dt>
                <dd>{statusLabel}</dd>
                <dt>Battery</dt>
                <dd role="status">{batteryText}</dd>
              </dl>
            )}
            <div hidden={section === 'Device'}>
              <Editors
                key={device ? 'connected' : 'disconnected'}
                device={confirmed === device ? device : undefined}
                section={section === 'Device' ? 'Lighting' : section}
                selectedCell={selectedCell}
                onSelectCell={setSelectedCell}
                onLightingPreview={setLightingPreview}
              />
            </div>
          </section>
        </div>
      </div>
      <footer>
        <a
          className="footer-link"
          href="https://github.com/ihsaihan/lingbao-mk75-web-driver"
          target="_blank"
          rel="noopener noreferrer"
        >
          <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
            <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8z"/>
          </svg>
          <span>GitHub</span>
        </a>
        <span>@Ismail Hossain Saihan</span>
      </footer>
    </main>
  </div>
}

createRoot(document.getElementById('root')!).render(
  <>
    <App />
    <Analytics />
  </>,
)






