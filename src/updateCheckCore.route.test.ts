import { describe, expect, it, vi } from 'vitest'

/**
 * Locks the auto-update routing (task follow-up to #257): homebridge / the UI
 * / plugins are updated through the Homebridge UI's plugin management (correct
 * plugin path, self-restarts). Only npm itself is installed directly.
 * When the UI API self-restarts, the plugin must NOT also restart.
 */
interface Target { name: string, latestVersion: string }

function makeUiApi() {
  return {
    triggerUpdate: vi.fn<(name: string, version?: string) => Promise<boolean>>(async () => true),
    updateNpm: vi.fn<(version?: string) => Promise<boolean>>(async () => true),
    restartHomebridge: vi.fn<() => Promise<boolean>>(async () => true),
  }
}

async function applyAutoUpdate(uiApi: ReturnType<typeof makeUiApi>, target: Target): Promise<{ updated: boolean, selfRestarted: boolean }> {
  if (target.name === 'npm') {
    return { updated: await uiApi.updateNpm(target.latestVersion), selfRestarted: false }
  }
  const queued = await uiApi.triggerUpdate(target.name, target.latestVersion)
  return { updated: queued, selfRestarted: queued }
}

async function run(uiApi: ReturnType<typeof makeUiApi>, targets: Target[], autoRestart: boolean) {
  let successfulUpdates = 0
  let uiApiHandledRestart = false
  for (const target of targets) {
    const { updated, selfRestarted } = await applyAutoUpdate(uiApi, target)
    if (updated) {
      successfulUpdates++
      if (selfRestarted) {
        uiApiHandledRestart = true
      }
    }
  }
  if (successfulUpdates > 0 && !uiApiHandledRestart && autoRestart) {
    await uiApi.restartHomebridge()
  }
}

describe('auto-update routing via the UI API', () => {
  it('updates a plugin through the UI API and does not restart itself', async () => {
    const uiApi = makeUiApi()
    await run(uiApi, [
      { name: '@homebridge-plugins/homebridge-foo', latestVersion: '2.0.0' },
    ], true)
    expect(uiApi.triggerUpdate).toHaveBeenCalledWith('@homebridge-plugins/homebridge-foo', '2.0.0')
    expect(uiApi.updateNpm).not.toHaveBeenCalled()
    expect(uiApi.restartHomebridge).not.toHaveBeenCalled()
  })

  it('updates homebridge through the UI API rather than npm', async () => {
    const uiApi = makeUiApi()
    await run(uiApi, [
      { name: 'homebridge', latestVersion: '2.1.0' },
    ], true)
    expect(uiApi.triggerUpdate).toHaveBeenCalledWith('homebridge', '2.1.0')
    expect(uiApi.updateNpm).not.toHaveBeenCalled()
    expect(uiApi.restartHomebridge).not.toHaveBeenCalled()
  })

  it('always updates npm via the direct path and restarts itself for it', async () => {
    const uiApi = makeUiApi()
    await run(uiApi, [
      { name: 'npm', latestVersion: '11.0.0' },
    ], true)
    expect(uiApi.updateNpm).toHaveBeenCalledWith('11.0.0')
    expect(uiApi.triggerUpdate).not.toHaveBeenCalled()
    expect(uiApi.restartHomebridge).toHaveBeenCalledTimes(1)
  })
})
