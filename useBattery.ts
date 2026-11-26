import {useEffect, useState} from 'react'
import {batteryRequest, parseBatteryReport, receiverReport} from './device'

type Sample = NonNullable<ReturnType<typeof parseBatteryReport>> & {stale: boolean}

export function useBattery(device: HIDDevice | undefined) {
  const [reading, setReading] = useState<{device: HIDDevice; sample: Sample}>()
  const [status, setStatus] = useState('')
  const [refresh, setRefresh] = useState<(() => void)>()

  useEffect(() => {
    setReading(undefined)
    setStatus('')
    setRefresh(undefined)
    if (!device) return
    let disposed = false
    let pending = false
    let misses = 0
    let timeout: ReturnType<typeof setTimeout> | undefined

    function receive(event: HIDInputReportEvent) {
      if (disposed) return
      const sample = parseBatteryReport(event.reportId, event.data)
      if (!sample) return
      clearTimeout(timeout)
      pending = false
      misses = 0
      setReading({device: device!, sample: {...sample, stale: false}})
      setStatus('')
    }

    function missed(message: string) {
      if (disposed || !pending) return
      pending = false
      misses++
      setStatus(message)
      if (misses >= 2) setReading(previous => previous && {...previous, sample: {...previous.sample, stale: true}})
    }

    async function query() {
      if (disposed || pending || !device?.opened) return
      pending = true
      setStatus('Reading battery…')
      timeout = setTimeout(() => missed('Keyboard asleep or unreachable'), 5000)
      try {
        await device.sendReport(receiverReport, batteryRequest())
      } catch {
        clearTimeout(timeout)
        missed('Battery query could not be sent')
      }
    }

    device.addEventListener('inputreport', receive)
    setRefresh(() => query)
    void query()
    const onVisibility = () => {
      if (document.visibilityState === 'visible') void query()
    }
    document.addEventListener('visibilitychange', onVisibility)
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') void query()
    }, 30_000)
    return () => {
      disposed = true
      clearInterval(interval)
      clearTimeout(timeout)
      document.removeEventListener('visibilitychange', onVisibility)
      device.removeEventListener('inputreport', receive)
    }
  }, [device])

  return {sample: device && reading?.device === device ? reading.sample : null, status: device ? status : '', refresh}
}
