import type { Logging } from 'homebridge'

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { UpdateCheckCore } from './updateCheckCore.js'

function target(name: string) {
  return {
    name,
    installedVersion: '1.0.0',
    latestVersion: '1.1.0',
    updateAvailable: true,
  }
}

describe('production automatic update window enforcement', () => {
  let directory: string
  let core: UpdateCheckCore
  const log = {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    log: vi.fn(),
  } as unknown as Logging

  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 11, 20, 3))
    directory = mkdtempSync(join(tmpdir(), 'updater-windows-'))
    writeFileSync(join(directory, 'config.json'), JSON.stringify({ platforms: [] }))
    core = new UpdateCheckCore(log, {
      platform: 'HomebridgeUpdater',
      name: 'Updates',
      autoUpdatePlugins: true,
      autoUpdateWindowsEnabled: true,
      autoUpdateWindows: [
        {
          days: [0],
          start: '03:00',
          end: '05:00',
        },
      ],
    }, directory, true)
    vi.spyOn(core.uiApi, 'isConfigured').mockReturnValue(true)
    vi.spyOn(core.uiApi, 'createBackup').mockResolvedValue(true)
    vi.spyOn(core.uiApi, 'triggerUpdate').mockResolvedValue(true)
  })

  afterEach(() => {
    core.stopScheduledChecks()
    vi.restoreAllMocks()
    vi.useRealTimers()
    rmSync(directory, { recursive: true, force: true })
  })

  // Exercise the actual production entry point without network requests.
  async function check(...targets: ReturnType<typeof target>[]) {
    vi.spyOn(core.uiApi, 'getPlugins').mockResolvedValue(targets)
    Object.assign(core, { checkPlugins: true, respectDisabledPlugins: false })
    return core.checkUi()
  }

  it('still reports updates outside a window without backing up or installing', async () => {
    vi.setSystemTime(new Date(2026, 11, 20, 12))
    expect(await check(target('homebridge-example'))).toBe(1)
    expect(core.uiApi.createBackup).not.toHaveBeenCalled()
    expect(core.uiApi.triggerUpdate).not.toHaveBeenCalled()
    expect(core.getLastAutoUpdateFailed()).toBe(false)
  })

  it('installs inside the window', async () => {
    await check(target('homebridge-example'))
    expect(core.uiApi.triggerUpdate).toHaveBeenCalledWith('homebridge-example', '1.1.0')
  })

  it('preserves unrestricted behavior when scheduling is disabled', async () => {
    core.config.autoUpdateWindowsEnabled = false
    vi.setSystemTime(new Date(2026, 11, 20, 12))
    await check(target('homebridge-example'))
    expect(core.uiApi.triggerUpdate).toHaveBeenCalledOnce()
  })

  it('fails closed for an enabled invalid schedule', async () => {
    core.config.autoUpdateWindows = []
    await check(target('homebridge-example'))
    expect(core.uiApi.triggerUpdate).not.toHaveBeenCalled()
    expect(core.getLastAutoUpdateFailed()).toBe(true)
  })

  it('finishes the current installation but defers the next after closing', async () => {
    vi.mocked(core.uiApi.triggerUpdate).mockImplementation(async () => {
      vi.setSystemTime(new Date(2026, 11, 20, 5))
      return true
    })
    await check(target('homebridge-one'), target('homebridge-two'))
    expect(core.uiApi.triggerUpdate).toHaveBeenCalledOnce()
  })

  it('rechecks the window after backup completes', async () => {
    vi.mocked(core.uiApi.createBackup).mockImplementation(async () => {
      vi.setSystemTime(new Date(2026, 11, 20, 5))
      return true
    })
    await check(target('homebridge-example'))
    expect(core.uiApi.triggerUpdate).not.toHaveBeenCalled()
  })

  it('does not allow overlapping checks to queue duplicate installations', async () => {
    const first = check(target('homebridge-example'))
    await expect(core.checkUi()).rejects.toThrow('already in progress')
    await first
    expect(core.uiApi.triggerUpdate).toHaveBeenCalledOnce()
  })
  it('keeps checks at five minutes past the hour without a window-opening check', async () => {
    vi.setSystemTime(new Date(2026, 11, 20, 2, 59))
    const run = vi.spyOn(core, 'checkUi').mockResolvedValue(1)
    const callback = vi.fn()
    core.startScheduledChecks(callback)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(run).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(5 * 60_000)
    expect(run).toHaveBeenCalledOnce()
    expect(callback).toHaveBeenCalledWith(1)
    core.stopScheduledChecks()
    await vi.advanceTimersByTimeAsync(60 * 60_000)
    expect(run).toHaveBeenCalledOnce()
  })

  it('allows a required service restart after the window closes', async () => {
    vi.mocked(core.uiApi.isConfigured).mockReturnValue(false)
    core.config.allowDirectNpmUpdates = true
    core.config.autoRestartAfterUpdates = true
    vi.spyOn(core.uiApi, 'updatePlugin').mockImplementation(async () => {
      vi.setSystemTime(new Date(2026, 11, 20, 5))
      return true
    })
    const restart = vi.spyOn(core.uiApi, 'restartHomebridge').mockResolvedValue(true)
    await check(target('homebridge-example'))
    expect(restart).toHaveBeenCalledOnce()
  })
})
