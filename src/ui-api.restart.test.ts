import type { Logging } from 'homebridge'

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, expect, it, vi } from 'vitest'

import { UiApi } from './ui-api.js'

const directories: string[] = []

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
  directories.forEach(directory => rmSync(directory, { recursive: true, force: true }))
  directories.length = 0
})

it('never falls back to restarting Docker or the host when a service restart fails', async () => {
  vi.useFakeTimers()
  const directory = mkdtempSync(join(tmpdir(), 'updater-restart-'))
  directories.push(directory)
  writeFileSync(join(directory, 'config.json'), JSON.stringify({ platforms: [] }))
  const log = {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  } as unknown as Logging
  const api = new UiApi(directory, log)
  vi.spyOn(api, 'isConfigured').mockReturnValue(true)
  const restart = vi.spyOn(api as unknown as { makeRestartCall: (endpoint: string) => Promise<unknown> }, 'makeRestartCall')
    .mockRejectedValue(new Error('Service API unavailable'))
  expect(await api.restartHomebridge()).toBe(true)
  expect(restart.mock.calls).toEqual([
    ['/api/server/restart'],
  ])
  // Do not execute the scheduled process exit fallback in the test process.
  vi.clearAllTimers()
})

it('uses the service restart endpoint without falling back when it succeeds', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'updater-restart-'))
  directories.push(directory)
  writeFileSync(join(directory, 'config.json'), JSON.stringify({ platforms: [] }))
  const log = {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  } as unknown as Logging
  const api = new UiApi(directory, log)
  vi.spyOn(api, 'isConfigured').mockReturnValue(true)
  const restart = vi.spyOn(api as unknown as { makeRestartCall: (endpoint: string) => Promise<unknown> }, 'makeRestartCall')
    .mockResolvedValue({})
  expect(await api.restartHomebridge()).toBe(true)
  expect(restart.mock.calls).toEqual([
    ['/api/server/restart'],
  ])
})
