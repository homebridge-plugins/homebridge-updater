import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { UpdateSensor } from './updateSensor.js'

vi.mock('./sensorBase.js', () => ({
  HAPSensor: class {
    configure = vi.fn()
    setState = vi.fn()
  },
  MatterSensor: class {},
}))

/**
 * The hourly job checked for updates, and then its callback checked again. An
 * update the first check had just installed was still listed a moment later, so
 * the second one called it a failure and turned the failure sensor on.
 */
describe('the scheduled update check', () => {
  let core: any
  let sensor: any
  let failures: boolean[]
  let storagePath: string
  const log: any = Object.assign(vi.fn(), {
    debug: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
  })

  beforeEach(() => {
    storagePath = mkdtempSync(join(tmpdir(), 'updater-schedule-'))
    writeFileSync(join(storagePath, 'config.json'), '{"platforms":[]}')
    vi.useFakeTimers()
    failures = []
    const listeners: Record<string, () => void> = {}
    const api: any = {
      on: (name: string, callback: () => void) => {
        listeners[name] = callback
      },
      user: {
        storagePath: () => storagePath,
      },
    }
    sensor = new UpdateSensor(log, {} as any, api, {
      onFailureStateChange: failed => failures.push(failed),
    })
    sensor.configureAccessory({ displayName: 'Plugin Update Check' } as any)
    core = sensor.updateCore
    listeners.didFinishLaunching()
  })

  afterEach(() => {
    sensor.shutdown()
    vi.useRealTimers()
    rmSync(storagePath, { force: true, recursive: true })
    vi.clearAllMocks()
  })

  it('checks once each time, and passes the result on', async () => {
    core.checkUi = vi.fn().mockResolvedValue(1)
    await core.updatesCronJob.trigger()

    expect(core.checkUi).toHaveBeenCalledTimes(1)
    expect(sensor.sensor.setState).toHaveBeenCalledExactlyOnceWith(true)
    expect(failures).toEqual([false])
  })

  it('still reports a check that fails', async () => {
    core.checkUi = vi.fn().mockRejectedValue(new Error('no answer'))
    await core.updatesCronJob.trigger()

    expect(core.checkUi).toHaveBeenCalledTimes(1)
    expect(failures).toEqual([true])
    expect(log.error).toHaveBeenCalledTimes(1)
  })

  it('keeps the first run of the day marked until its check is done', async () => {
    core.firstDailyRun = true
    core.checkUi = vi.fn(async () => {
      await Promise.resolve()
      expect(core.firstDailyRun).toBe(true)
      return 0
    })
    await core.updatesCronJob.trigger()

    expect(failures).toEqual([false])
    expect(core.firstDailyRun).toBe(false)
  })
})
