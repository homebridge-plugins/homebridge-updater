import type { Logging } from 'homebridge'

import * as childProcess from 'node:child_process'
import { EventEmitter } from 'node:events'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import https from 'node:https'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { UpdateCheckCore } from './updateCheckCore.js'

vi.mock('node:child_process', async (importOriginal) => {
  const original = await importOriginal<typeof import('node:child_process')>()
  return {
    ...original,
    spawnSync: vi.fn(original.spawnSync),
  }
})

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
    const concurrent = core.checkUi()
    await concurrent
    await first
    expect(core.uiApi.triggerUpdate).toHaveBeenCalledOnce()
  })
  it('times out a stuck check and ignores its late result', async () => {
    let finish!: (value: ReturnType<typeof target>[]) => void
    vi.spyOn(core.uiApi, 'getPlugins').mockImplementationOnce(() => new Promise((resolve) => {
      finish = resolve
    }))
    Object.assign(core, { checkPlugins: true, respectDisabledPlugins: false })
    const first = core.checkUi()
    expect(core.checkUi()).toBe(first)
    const rejection = expect(first).rejects.toThrow('timed out')
    await vi.advanceTimersByTimeAsync(10 * 60_000)
    await rejection
    vi.mocked(core.uiApi.getPlugins).mockResolvedValue([])
    await core.checkUi()
    finish([
      target('homebridge-expired'),
    ])
    await vi.advanceTimersByTimeAsync(0)
    expect(core.uiApi.triggerUpdate).not.toHaveBeenCalled()
    expect(core.getLastAutoUpdateFailed()).toBe(false)
  })

  it('does not install after an expired backup completes', async () => {
    let finish!: (value: boolean) => void
    vi.mocked(core.uiApi.createBackup).mockImplementationOnce(() => new Promise((resolve) => {
      finish = resolve
    }))
    const first = check(target('homebridge-expired'))
    const rejection = expect(first).rejects.toThrow('timed out')
    await vi.advanceTimersByTimeAsync(10 * 60_000)
    await rejection
    finish(true)
    await vi.advanceTimersByTimeAsync(0)
    expect(core.uiApi.triggerUpdate).not.toHaveBeenCalled()
  })

  it('does not submit another package or restart after an expired install completes', async () => {
    let finish!: (value: boolean) => void
    vi.mocked(core.uiApi.isConfigured).mockReturnValue(false)
    core.config.allowDirectNpmUpdates = true
    core.config.autoRestartAfterUpdates = true
    vi.spyOn(core.uiApi, 'updatePlugin').mockImplementationOnce(() => new Promise((resolve) => {
      finish = resolve
    }))
    const restart = vi.spyOn(core.uiApi, 'restartHomebridge').mockResolvedValue(true)
    const first = check(target('homebridge-one'), target('homebridge-two'))
    const rejection = expect(first).rejects.toThrow('timed out')
    await vi.advanceTimersByTimeAsync(10 * 60_000)
    await rejection
    finish(true)
    await vi.advanceTimersByTimeAsync(0)
    expect(core.uiApi.updatePlugin).toHaveBeenCalledOnce()
    expect(restart).not.toHaveBeenCalled()
    expect(core.getLastAutoUpdateFailed()).toBe(true)
  })

  it('reserves an in-flight installation across a check timeout', async () => {
    let finish!: (value: boolean) => void
    vi.mocked(core.uiApi.triggerUpdate).mockImplementationOnce(() => new Promise((resolve) => {
      finish = resolve
    }))
    const first = check(target('homebridge-pending'))
    const rejection = expect(first).rejects.toThrow('timed out')
    await vi.advanceTimersByTimeAsync(10 * 60_000)
    await rejection
    await check(target('homebridge-pending'))
    expect(core.uiApi.triggerUpdate).toHaveBeenCalledOnce()
    finish(true)
    await vi.advanceTimersByTimeAsync(0)
    expect(core.getLastAutoUpdateFailed()).toBe(true)
  })

  it('rounds the remaining subprocess timeout to a positive integer', () => {
    const signal = new AbortController().signal
    const internals = core as unknown as {
      checkDeadlines: WeakMap<AbortSignal, number>
      remainingCheckTime: (signal: AbortSignal) => number
    }
    internals.checkDeadlines.set(signal, performance.now() + 1000.75)
    const timeout = internals.remainingCheckTime(signal)
    expect(timeout).toBe(1000)
    const result = childProcess.spawnSync('true', [], { timeout })
    expect(result.status).toBe(0)
  })

  it('does not clear a Node update failure when a plugin update succeeds', async () => {
    Object.assign(core, { checkNode: true })
    core.config.autoUpdateNode = true
    vi.spyOn(https, 'get').mockImplementation(((_url: unknown, callback: (response: EventEmitter) => void) => {
      const response = new EventEmitter()
      const request = Object.assign(new EventEmitter(), {
        setTimeout: vi.fn(),
      })
      queueMicrotask(() => {
        callback(response)
        response.emit('data', JSON.stringify([
          { version: 'v99.0.0', lts: true },
        ]))
        response.emit('end')
      })
      return request
    }) as typeof https.get)
    vi.mocked(childProcess.spawnSync).mockReturnValue({ status: 1, stdout: '', stderr: 'failed' } as ReturnType<typeof childProcess.spawnSync>)
    await check(target('homebridge-example'))
    expect(core.uiApi.triggerUpdate).toHaveBeenCalledOnce()
    expect(core.getLastAutoUpdateFailed()).toBe(true)
    expect(childProcess.spawnSync).toHaveBeenCalledWith('hb-service', ['--help'], expect.objectContaining({ timeout: 600_000, killSignal: 'SIGKILL' }))
  })

  it('clears a manually resolved target outside the window while retaining other failures', async () => {
    vi.mocked(core.uiApi.triggerUpdate).mockResolvedValue(false)
    await check(target('homebridge-one'), target('homebridge-two'))
    vi.setSystemTime(new Date(2026, 11, 20, 12))
    await check({
      ...target('homebridge-one'),
      installedVersion: '1.1.0',
      updateAvailable: false,
    }, target('homebridge-two'))
    expect(core.getLastAutoUpdateFailed()).toBe(true)
    await check({
      ...target('homebridge-two'),
      installedVersion: '1.1.0',
      updateAvailable: false,
    })
    expect(core.getLastAutoUpdateFailed()).toBe(false)
  })

  it('clears a failed Node lookup on the next successful lookup with windows disabled', async () => {
    Object.assign(core, { checkNode: true })
    core.config.autoUpdateWindowsEnabled = false
    let fail = true
    vi.spyOn(https, 'get').mockImplementation(((_url: unknown, callback: (response: EventEmitter) => void) => {
      const response = new EventEmitter()
      const request = Object.assign(new EventEmitter(), {
        setTimeout: vi.fn(),
      })
      queueMicrotask(() => {
        if (fail) {
          request.emit('error', new Error('offline'))
          return
        }
        callback(response)
        response.emit('data', JSON.stringify([
          { version: 'v1.0.0', lts: true },
        ]))
        response.emit('end')
      })
      return request
    }) as typeof https.get)
    await check()
    expect(core.getLastAutoUpdateFailed()).toBe(true)
    fail = false
    await check()
    expect(core.getLastAutoUpdateFailed()).toBe(false)
  })

  it('allows Node installation to exceed the check budget without a kill or discarded result', async () => {
    Object.assign(core, { checkNode: true })
    core.config.autoUpdateNode = true
    vi.spyOn(https, 'get').mockImplementation(((_url: unknown, callback: (response: EventEmitter) => void) => {
      const response = new EventEmitter()
      const request = Object.assign(new EventEmitter(), {
        setTimeout: vi.fn(),
      })
      queueMicrotask(() => {
        callback(response)
        response.emit('data', JSON.stringify([
          { version: 'v99.0.0', lts: true },
        ]))
        response.emit('end')
      })
      return request
    }) as typeof https.get)
    let elapsed = 0
    vi.spyOn(performance, 'now').mockImplementation(() => elapsed)
    vi.mocked(childProcess.spawnSync).mockImplementation(((_command: string, args: string[], options: unknown) => {
      if (args[0] === 'update-node') {
        expect(options).toEqual({ encoding: 'utf8' })
        elapsed += 11 * 60_000
      }
      return { status: 0, stdout: 'update-node', stderr: '' }
    }) as typeof childProcess.spawnSync)
    let finish!: (value: ReturnType<typeof target>[]) => void
    vi.spyOn(core.uiApi, 'getPlugins').mockImplementationOnce(() => new Promise((resolve) => {
      finish = resolve
    }))
    Object.assign(core, { checkPlugins: true, respectDisabledPlugins: false })
    const active = core.checkUi()
    await vi.advanceTimersByTimeAsync(0)
    expect(core.checkUi()).toBe(active)
    await vi.advanceTimersByTimeAsync(10 * 60_000)
    expect(core.checkUi()).toBe(active)
    expect(childProcess.spawnSync).toHaveBeenCalledTimes(2)
    finish([])
    await active
    expect(core.getLastAutoUpdateFailed()).toBe(false)
  })

  it('preserves failed targets across absent, malformed, ignored, and rejected observations', async () => {
    vi.mocked(core.uiApi.triggerUpdate).mockResolvedValue(false)
    await check(target('homebridge-failed'))
    vi.setSystemTime(new Date(2026, 11, 20, 12))
    await check()
    expect(core.getLastAutoUpdateFailed()).toBe(true)
    await check({
      ...target('homebridge-failed'),
      installedVersion: '',
      latestVersion: '',
      updateAvailable: false,
    })
    expect(core.getLastAutoUpdateFailed()).toBe(true)
    Object.assign(core, { respectDisabledPlugins: true })
    vi.spyOn(core.uiApi, 'getIgnoredPlugins').mockResolvedValue(['homebridge-failed'])
    vi.mocked(core.uiApi.getPlugins).mockResolvedValue([
      {
        ...target('homebridge-failed'),
        installedVersion: '1.1.0',
        updateAvailable: false,
      },
    ])
    await core.checkUi()
    expect(core.getLastAutoUpdateFailed()).toBe(true)
    vi.mocked(core.uiApi.getPlugins).mockRejectedValueOnce(new Error('offline'))
    await expect(core.checkUi()).rejects.toThrow('offline')
    expect(core.getLastAutoUpdateFailed()).toBe(true)
  })

  it('keeps a failed beta UI update until the effective policy confirms it is current', async () => {
    Object.assign(core, { checkHBUI: true, respectDisabledPlugins: false })
    core.config.autoUpdateHomebridgeUI = true
    vi.spyOn(core.uiApi, 'getHomebridgeUiUpdatePolicy').mockReturnValue('beta')
    const tags = vi.spyOn(core.uiApi, 'getNpmDistTags').mockResolvedValue({ beta: '1.2.0-beta.1' })
    vi.mocked(core.uiApi.triggerUpdate).mockResolvedValue(false)
    await check(target('homebridge-config-ui-x'))
    vi.setSystemTime(new Date(2026, 11, 20, 12))
    await check({
      ...target('homebridge-config-ui-x'),
      latestVersion: '1.0.0',
      updateAvailable: false,
    })
    expect(core.getLastAutoUpdateFailed()).toBe(true)
    tags.mockRejectedValueOnce(new Error('offline'))
    await check({
      ...target('homebridge-config-ui-x'),
      latestVersion: '1.0.0',
      updateAvailable: false,
    })
    expect(core.getLastAutoUpdateFailed()).toBe(true)
    tags.mockResolvedValue({ beta: '1.2.0-beta.1' })
    await check({
      ...target('homebridge-config-ui-x'),
      installedVersion: '1.2.0-beta.1',
      latestVersion: '1.0.0',
      updateAvailable: false,
    })
    expect(core.getLastAutoUpdateFailed()).toBe(false)
  })

  it('keeps an update failure through deferred checks until an update succeeds', async () => {
    vi.mocked(core.uiApi.triggerUpdate).mockResolvedValueOnce(false)
    await check(target('homebridge-failed'))
    expect(core.getLastAutoUpdateFailed()).toBe(true)
    vi.setSystemTime(new Date(2026, 11, 20, 12))
    await check(target('homebridge-other'))
    expect(core.getLastAutoUpdateFailed()).toBe(true)
    vi.setSystemTime(new Date(2026, 11, 27, 3))
    await check(target('homebridge-failed'))
    expect(core.getLastAutoUpdateFailed()).toBe(false)
  })

  it('keeps checks at five minutes past the hour without a window-opening check', async () => {
    vi.setSystemTime(new Date(2026, 11, 20, 2, 59))
    const run = vi.spyOn(core, 'checkUi').mockResolvedValue(1)
    const callback = vi.fn(async () => {
      await core.checkUi()
    })
    core.startScheduledChecks(callback)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(run).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(5 * 60_000)
    expect(run).toHaveBeenCalledOnce()
    expect(callback).toHaveBeenCalledOnce()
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
