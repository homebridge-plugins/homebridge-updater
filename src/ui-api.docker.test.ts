import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { UiApi } from './ui-api.js'

/** The UI uses https, with a certificate that people often make themselves. */
function storageDir() {
  const dir = mkdtempSync(join(tmpdir(), 'updater-docker-'))
  writeFileSync(join(dir, 'config.json'), JSON.stringify({
    bridge: {},
    platforms: [
      {
        platform: 'config',
        port: 8581,
        ssl: { key: 'key.pem' },
      },
    ],
  }))
  writeFileSync(join(dir, '.uix-secrets'), JSON.stringify({ secretKey: 'test-secret-key' }))
  return dir
}

describe('a homebridge ui with https', () => {
  const log = {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  } as any
  let api: any
  let request: any

  beforeEach(() => {
    vi.stubEnv('DOCKER_HOMEBRIDGE_VERSION', '2026-01-01')
    api = new UiApi(storageDir(), log)
    request = vi.spyOn(api, 'nativeRequest').mockResolvedValue({ results: [] })
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  it('accepts its own certificate for the ui, on this computer', async () => {
    await api.getPlugins()
    const [, url, options] = request.mock.calls[0]
    expect(url).toMatch(/^https:\/\/localhost:8581\//)
    expect(options.agent.options.rejectUnauthorized).toBe(false)
  })

  it('looks for docker updates with the normal certificate check', async () => {
    await api.getDocker()
    const [, url, options] = request.mock.calls[0]
    expect(url).toMatch(/^https:\/\/hub\.docker\.com\//)
    expect(options.agent).toBeUndefined()
  })
})
