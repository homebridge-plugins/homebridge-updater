import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import registerPlatform from './index.js'

/**
 * Homebridge puts cached Matter sensors back on the bridge at every start, and
 * tells the plugin through `configureMatterAccessory` on the class it was given.
 * The proxy did not have it, so a sensor that was turned off stayed in the Home
 * app for good, with its last state.
 */
describe('matter sensors that homebridge restores from its cache', () => {
  const UPDATE = { UUID: 'matter-Updates', displayName: 'Updates' }
  const FAILURE = { UUID: 'matter-Updates Failure', displayName: 'Updates Failure' }
  let storagePath: string
  let shutdown: () => void

  beforeEach(() => {
    storagePath = mkdtempSync(join(tmpdir(), 'updater-restored-'))
    writeFileSync(join(storagePath, 'config.json'), '{"platforms":[]}')
    vi.useFakeTimers()
  })

  afterEach(() => {
    shutdown()
    vi.useRealTimers()
    rmSync(storagePath, { force: true, recursive: true })
  })

  async function restart(config: Record<string, unknown>, unregister = async () => {}) {
    const listeners: Record<string, Array<() => void>> = {}
    const registered: string[] = []
    const removed: string[] = []
    const log: any = {
      debug: vi.fn(),
      error: vi.fn(),
      info: vi.fn(),
      warn: vi.fn(),
    }
    let Platform: any
    const api: any = {
      hap: {
        Characteristic: {},
        Service: {},
        uuid: {
          generate: (key: string) => `uuid-${key}`,
        },
      },
      isMatterAvailable: () => true,
      isMatterEnabled: () => true,
      matter: {
        deviceTypes: {
          ContactSensor: {
            requirements: {},
            with: () => ({}),
          },
        },
        getAccessoryState: async () => ({ stateValue: true }),
        registerPlatformAccessories: async (_plugin: string, _platform: string, accessories: any[]) => {
          registered.push(...accessories.map(accessory => accessory.UUID))
        },
        unregisterPlatformAccessories: async (_plugin: string, _platform: string, accessories: any[]) => {
          await unregister()
          removed.push(...accessories.map(accessory => accessory.UUID))
        },
        updateAccessoryState: async () => {},
        uuid: {
          generate: (name: string) => `matter-${name}`,
        },
      },
      on: (name: string, callback: () => void) => {
        (listeners[name] ??= []).push(callback)
      },
      platformAccessory: class {
        getService() {
          return {
            setCharacteristic: () => {},
          }
        }
      },
      registerPlatform: (_plugin: string, _name: string, ctor: unknown) => {
        Platform = ctor
      },
      registerPlatformAccessories: vi.fn(),
      user: {
        storagePath: () => storagePath,
      },
    }
    const emit = (name: string) => listeners[name].forEach(listener => listener())
    shutdown = () => emit('shutdown')

    registerPlatform(api)
    const platform = new Platform(log, { name: 'Updates', sensorType: 'contact', ...config }, api)
    for (const accessory of [UPDATE, FAILURE]) {
      // as Homebridge does: only when the platform has the method
      platform.configureMatterAccessory?.(accessory)
    }
    const removedBeforeLaunch = [...removed]
    emit('didFinishLaunching')
    await vi.advanceTimersByTimeAsync(0)
    return {
      api,
      log,
      registered,
      removed,
      removedBeforeLaunch,
    }
  }

  it('are removed when matter is turned off in the plugin', async () => {
    const { api, removed, removedBeforeLaunch } = await restart({ autoUpdatePlugins: true, enableMatter: false })

    expect(removedBeforeLaunch).toEqual([])
    expect(removed).toEqual([UPDATE.UUID, FAILURE.UUID])
    expect(api.registerPlatformAccessories).toHaveBeenCalledTimes(2)
  })

  it('are kept, and registered again, in matter mode', async () => {
    const { registered, removed } = await restart({ autoUpdatePlugins: true })

    expect(removed).toEqual([])
    expect(registered.sort()).toEqual([UPDATE.UUID, FAILURE.UUID])
  })

  it.each([
    [
      'set to none',
      { autoUpdatePlugins: true, failureSensorType: 'none' },
    ],
    ['not needed without automatic updates', {}],
  ])('lose only the failure sensor when that is %s', async (_name, config) => {
    const { registered, removed } = await restart(config)

    expect(removed).toEqual([FAILURE.UUID])
    expect(registered).toEqual([UPDATE.UUID])
  })

  it('are replaced when the name in the config is changed', async () => {
    const { registered, removed } = await restart({ autoUpdatePlugins: true, name: 'New name' })

    expect(removed).toEqual([UPDATE.UUID, FAILURE.UUID])
    expect(registered.sort()).toEqual(['matter-New name', 'matter-New name Failure'])
  })

  it('give one warning each when homebridge can not remove them', async () => {
    const { log, removed } = await restart({ enableMatter: false }, async () => {
      throw new Error('not possible now')
    })

    expect(removed).toEqual([])
    expect(log.warn).toHaveBeenCalledTimes(2)
  })
})
