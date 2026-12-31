import { openPage } from '@bwp91/plugin-ui-kit/testing'
import { afterEach, describe, expect, it, vi } from 'vitest'

import ui from './main.js'
import sample from './sample.js'

afterEach(() => {
  document.body.innerHTML = ''
})

function open(data = {}) {
  return openPage(ui, {
    ...sample,
    ...data,
  }, 'HomebridgeUpdater')
}

describe('the settings page', () => {
  it('keeps all settings as they were when a user looks around and saves', async () => {
    const { click, host } = await open()
    for (const { label } of [...ui.tabs, ui.tabs[0]]) {
      await click(label)
    }
    expect(host.save()).toEqual([
      { platform: 'HomebridgeUpdater', ...sample.config },
    ])
  })

  it('gives a new user the first settings', async () => {
    const { click, host } = await open({ config: undefined })
    await click('Continue →')
    expect(host.save()).toEqual([
      {
        platform: 'HomebridgeUpdater',
        ...{ name: 'PluginUpdate' },
      },
    ])
  })

  it('shows the details of a device', async () => {
    const { click, text } = await open()
    await click('My Devices')
    expect(text()).toContain('Serial NumberU-1')
    expect(text()).toContain('ModelUpdater')
    expect(text()).toContain('Firmware Version3.2.2')
  })
})

describe('the update windows', () => {
  it('show the windows and the time zone, and a form without them', async () => {
    const { host, page, text } = await open()
    expect(text()).toContain('Timezone: Europe/London.')
    expect(page.findAll('.uk-card .uk-card')).toHaveLength(1)
    expect(page.findAll('.uk-card .uk-card input[type="checkbox"]').map(day => (day.element as HTMLInputElement).checked))
      .toEqual([
        true,
        false,
        false,
        true,
        false,
        false,
        false,
      ])
    expect(host.isFormShown).toBe(false)
    expect(host.ownForm!.data).toEqual({ platform: 'HomebridgeUpdater', name: 'PluginUpdate', checkHomebridgeUpdates: true })
    expect(JSON.stringify(host.ownForm!.schema)).not.toContain('autoUpdateWindows')
  })

  it('cannot be saved until a new window is complete', async () => {
    const { click, host, page, text } = await open()
    await click('Add Window')
    expect(text()).toContain('Window 2: select at least one weekday.')
    expect(host.canSave).toBe(false)
    expect(host.blocks[0].autoUpdateWindows).toHaveLength(1)

    await page.findAll('.uk-card .uk-card')[1].findAll('input[type="checkbox"]')[5].setValue(true)
    await page.findAll('.uk-card .uk-card')[1].findAll('input[type="time"]')[0].setValue('23:00')
    await vi.waitFor(() => expect(host.canSave).toBe(true))
    expect(host.save()[0].autoUpdateWindows).toEqual([
      ...sample.config.autoUpdateWindows,
      {
        days: [5],
        start: '23:00',
        end: '05:00',
      },
    ])
  })

  it('stay as they are when another setting changes in the form', async () => {
    const { host } = await open()
    host.ownForm!.change({ name: 'Renamed' })
    await vi.waitFor(() => expect(host.blocks[0].name).toBe('Renamed'))
    // The form left this one out, so the user emptied it
    expect(host.save()).toEqual([
      {
        platform: 'HomebridgeUpdater',
        name: 'Renamed',
        autoUpdateWindowsEnabled: true,
        autoUpdateWindows: sample.config.autoUpdateWindows,
      },
    ])
  })

  it('keep an unfinished window when the user looks at another tab', async () => {
    const { click, host, page } = await open()
    await click('Add Window')
    await click('My Devices')
    expect(host.ownForm).toBeUndefined()
    expect(host.canSave).toBe(true)
    await click('Settings')
    expect(page.findAll('.uk-card .uk-card')).toHaveLength(2)
    expect(host.ownForm).toBeDefined()
    expect(host.canSave).toBe(false)
  })

  it('can repair or remove a window that is not valid', async () => {
    const { click, host, text } = await open({
      config: {
        ...sample.config,
        autoUpdateWindows: [
          'bad',
          {
            days: [1],
            start: '01:00',
            end: '02:00',
          },
        ],
      },
    })
    expect(text()).toContain('Window 1: select at least one weekday.')
    await click('Remove Window 1')
    await vi.waitFor(() => expect(host.canSave).toBe(true))
    expect(host.save()[0].autoUpdateWindows).toEqual([
      {
        days: [1],
        start: '01:00',
        end: '02:00',
      },
    ])
  })
})
