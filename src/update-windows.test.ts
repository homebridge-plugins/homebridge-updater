import { describe, expect, it } from 'vitest'

import { isUpdateWindowOpen, validUpdateWindows } from './update-windows.js'

const sunday = (hour: number, minute = 0) => new Date(2026, 11, 20, hour, minute)

describe('update windows in server local time', () => {
  const windows = [
    {
      days: [0],
      start: '03:00',
      end: '05:00',
    },
  ]

  it('includes opening and excludes closing', () => {
    expect(isUpdateWindowOpen(windows, sunday(2, 59))).toBe(false)
    expect(isUpdateWindowOpen(windows, sunday(3))).toBe(true)
    expect(isUpdateWindowOpen(windows, sunday(4, 59))).toBe(true)
    expect(isUpdateWindowOpen(windows, sunday(5))).toBe(false)
    expect(isUpdateWindowOpen(windows, new Date(2026, 11, 21, 3))).toBe(false)
  })

  it('assigns overnight windows to their starting weekday', () => {
    const overnight = [
      {
        days: [0],
        start: '23:00',
        end: '02:00',
      },
    ]
    expect(isUpdateWindowOpen(overnight, sunday(1))).toBe(false)
    expect(isUpdateWindowOpen(overnight, sunday(23))).toBe(true)
    expect(isUpdateWindowOpen(overnight, new Date(2026, 11, 21, 1, 59))).toBe(true)
    expect(isUpdateWindowOpen(overnight, new Date(2026, 11, 21, 2))).toBe(false)
    expect(isUpdateWindowOpen([
      {
        days: [6],
        start: '23:00',
        end: '02:00',
      },
    ], sunday(1))).toBe(true)
  })

  it('combines multiple and overlapping windows', () => {
    const combined = [
      ...windows,
      {
        days: [0, 1],
        start: '04:00',
        end: '06:00',
      },
    ]
    expect(isUpdateWindowOpen(combined, sunday(5, 30))).toBe(true)
    expect(isUpdateWindowOpen(combined, sunday(4))).toBe(true)
  })

  it.each([
    undefined,
    null,
    [],
    [{}],
    [
      { days: [], start: '03:00', end: '05:00' },
    ],
    [
      {
        days: [7],
        start: '03:00',
        end: '05:00',
      },
    ],
    [
      {
        days: ['0'],
        start: '03:00',
        end: '05:00',
      },
    ],
    [
      {
        days: [0],
        start: '3:00',
        end: '05:00',
      },
    ],
    [
      {
        days: [0],
        start: '24:00',
        end: '05:00',
      },
    ],
    [
      {
        days: [0],
        start: '03:60',
        end: '05:00',
      },
    ],
    [
      {
        days: [0],
        start: '03:00',
        end: '03:00',
      },
    ],
  ])('rejects malformed or empty schedules: %j', (value) => {
    expect(validUpdateWindows(value)).toBe(false)
  })

  it('accepts a valid schedule', () => {
    expect(validUpdateWindows(windows)).toBe(true)
  })
})
