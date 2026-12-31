import { describe, expect, it } from 'vitest'

import { validUpdateWindows } from '../src/update-windows.js'
import { applyGeneralSettings, windowValidationError } from './windows.js'

const windows = [
  {
    days: [0, 3],
    start: '03:00',
    end: '05:00',
  },
  {
    days: [5],
    start: '23:00',
    end: '02:00',
  },
]

describe('window editor configuration', () => {
  it('removes omitted owned optional fields and preserves unknown data', () => {
    const config = { name: 'Updates', optional: 'old', custom: 42 }
    applyGeneralSettings(config, { name: 'Updates' }, ['name', 'optional'])
    expect(config).toEqual({ name: 'Updates', custom: 42 })
  })

  it.each([
    [],
    null,
    1,
    'bad',
    {},
    { days: 5 },
  ])('reports malformed entries without throwing: %j', (window) => {
    expect(windowValidationError({
      autoUpdateWindowsEnabled: true,
      autoUpdateWindows: [window] as any,
    })).not.toBe('')
  })

  it('preserves both windows when general settings change', () => {
    const original = {
      name: 'Updates',
      autoUpdateWindowsEnabled: true,
      autoUpdateWindows: windows,
      _bridge: { username: 'AA:BB:CC:DD:EE:FF' },
    }
    const config = structuredClone(original)
    applyGeneralSettings(config, { name: 'Renamed', autoUpdateWindows: [] }, ['name', 'autoUpdateWindows', 'autoUpdateWindowsEnabled'])
    expect(config).toEqual({ ...original, name: 'Renamed' })
  })

  it('validates the same day and time format as the scheduler', () => {
    for (const schedule of [
      windows,
      [],
      [
        { days: [], start: '03:00', end: '05:00' },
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
          start: '03:00',
          end: '03:00',
        },
      ],
    ]) {
      expect(windowValidationError({ autoUpdateWindowsEnabled: true, autoUpdateWindows: schedule }) === '').toBe(validUpdateWindows(schedule))
    }
  })

  it('allows no windows when restrictions are disabled', () => {
    expect(windowValidationError({ autoUpdateWindowsEnabled: false, autoUpdateWindows: [] })).toBe('')
  })
})
