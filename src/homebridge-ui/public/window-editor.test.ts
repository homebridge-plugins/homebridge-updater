import { describe, expect, it, vi } from 'vitest'

import { validUpdateWindows } from '../../update-windows.js'
import { ConfigWriter, mergeGeneralSettings, windowValidationError } from './window-editor.js'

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
    expect(mergeGeneralSettings({ name: 'Updates', optional: 'old', custom: 42 }, { name: 'Updates' }, ['name', 'optional'])).toEqual({ name: 'Updates', custom: 42 })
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
    expect(mergeGeneralSettings(original, { name: 'Renamed', autoUpdateWindows: [] })).toEqual({ ...original, name: 'Renamed' })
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

  it('serializes writes and preserves unrelated blocks and simultaneous settings', async () => {
    let config = [
      { name: 'Updates', autoUpdateWindows: windows },
      { name: 'Other block' },
    ]
    const api = {
      getPluginConfig: vi.fn(async () => structuredClone(config)),
      updatePluginConfig: vi.fn(async (next) => {
        await Promise.resolve()
        config = structuredClone(next)
        return next
      }),
    }
    const writer = new ConfigWriter(api)
    await Promise.all([
      writer.update(current => ({ ...current, autoUpdateWindowsEnabled: true })),
      writer.update(current => mergeGeneralSettings(current, { name: 'Renamed', autoUpdateWindows: [] })),
    ])
    expect(config).toEqual([
      { name: 'Renamed', autoUpdateWindowsEnabled: true, autoUpdateWindows: windows },
      { name: 'Other block' },
    ])
  })

  it('allows retry after a failed configuration write', async () => {
    const api = {
      getPluginConfig: vi.fn(async () => [
        { name: 'Updates' },
      ]),
      updatePluginConfig: vi.fn().mockRejectedValueOnce(new Error('Disconnected')).mockResolvedValue([]),
    }
    const writer = new ConfigWriter(api)
    await expect(writer.update(current => current)).rejects.toThrow('Disconnected')
    await expect(writer.update(current => current)).resolves.toBeUndefined()
    expect(api.updatePluginConfig).toHaveBeenCalledTimes(2)
  })
})
