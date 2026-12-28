import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { PluginUpdatePlatform } from './Platform.HAP.js'
import { PluginUpdateMatterPlatform } from './Platform.Matter.js'
import { createPlatformProxy } from './utils.js'

/**
 * With "Enable Matter support" off, on a bridge that has Matter on, `api.matter`
 * is still there. The HomeKit sensor was then set up as a Matter one, and the
 * error stopped Homebridge at every start.
 */
describe('the homekit sensor on a bridge with matter on', () => {
  let storagePath: string
  const log: any = Object.assign(vi.fn(), {
    debug: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
  })

  class FakeAccessory {
    services = new Map<unknown, any>()
    constructor(public displayName: string, public UUID: string) {}
    getService(type: unknown) {
      return this.services.get(type)
    }

    addService(type: unknown) {
      const service = {
        setCharacteristic: vi.fn(),
      }
      this.services.set(type, service)
      return service
    }
  }

  beforeEach(() => {
    storagePath = mkdtempSync(join(tmpdir(), 'updater-protocol-'))
    writeFileSync(join(storagePath, 'config.json'), '{"platforms":[]}')
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
    rmSync(storagePath, { force: true, recursive: true })
    vi.clearAllMocks()
  })

  it('is made and registered on homekit when matter is turned off in the plugin', () => {
    const listeners: Record<string, Array<() => void>> = {}
    const api: any = {
      hap: {
        Characteristic: { MotionDetected: 'MotionDetected' },
        Service: { MotionSensor: 'MotionSensor' },
        uuid: {
          generate: (key: string) => `uuid-${key}`,
        },
      },
      isMatterAvailable: () => true,
      isMatterEnabled: () => true,
      matter: {
        registerPlatformAccessories: vi.fn(async () => {}),
      },
      on: (name: string, callback: () => void) => {
        (listeners[name] ??= []).push(callback)
      },
      platformAccessory: FakeAccessory,
      registerPlatformAccessories: vi.fn(),
      user: {
        storagePath: () => storagePath,
      },
    }
    const Proxy = createPlatformProxy(PluginUpdatePlatform, PluginUpdateMatterPlatform)
    void new Proxy(log, { enableMatter: false, name: 'Updates' }, api)

    for (const listener of listeners.didFinishLaunching) {
      listener()
    }

    expect(api.registerPlatformAccessories).toHaveBeenCalledTimes(1)
    const [sensor] = api.registerPlatformAccessories.mock.calls[0][2]
    expect(sensor.displayName).toBe('Updates')
    expect(sensor.getService('MotionSensor').setCharacteristic).toHaveBeenCalledWith('MotionDetected', false)
    expect(api.matter.registerPlatformAccessories).not.toHaveBeenCalled()

    for (const listener of listeners.shutdown) {
      listener()
    }
  })
})
