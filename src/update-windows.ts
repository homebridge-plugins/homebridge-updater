import type { AutoUpdateWindow } from './configTypes.js'

const timePattern = /^(?:[01]\d|2[0-3]):[0-5]\d$/

function minutes(time: string): number {
  const [hour, minute] = time.split(':').map(Number)
  return hour * 60 + minute
}

/** Reject malformed schedules rather than silently allowing unattended updates. */
export function validUpdateWindows(windows: unknown): windows is AutoUpdateWindow[] {
  return Array.isArray(windows) && windows.length > 0 && windows.every(window =>
    window && typeof window === 'object'
    && Array.isArray(window.days) && window.days.length > 0
    && window.days.every((day: unknown) => Number.isInteger(day) && Number(day) >= 0 && Number(day) <= 6)
    && typeof window.start === 'string' && timePattern.test(window.start)
    && typeof window.end === 'string' && timePattern.test(window.end)
    && window.start !== window.end,
  )
}

/** Local server time; overnight windows belong to their starting weekday. */
export function isUpdateWindowOpen(windows: AutoUpdateWindow[], now = new Date()): boolean {
  const day = now.getDay()
  const previousDay = (day + 6) % 7
  const current = now.getHours() * 60 + now.getMinutes()
  return windows.some((window) => {
    const start = minutes(window.start)
    const end = minutes(window.end)
    if (start < end) {
      return window.days.includes(day) && current >= start && current < end
    }
    return (window.days.includes(day) && current >= start)
      || (window.days.includes(previousDay) && current < end)
  })
}
