import type { IHomebridgePluginUi, IHomebridgeUiFormHelper } from '@homebridge/plugin-ui-utils'

import type { AutoUpdateWindow } from '../../configTypes.js'

interface WindowSettings {
  autoUpdateWindowsEnabled?: boolean
  autoUpdateWindows?: AutoUpdateWindow[]
}

type Config = Record<string, any>

/** General settings never own or rewrite the window editor's data. */
export function mergeGeneralSettings(current: Config, changes: Config, ownedKeys: string[] = Object.keys(changes)): Config {
  const general = { ...changes }
  delete general.autoUpdateWindows
  delete general.autoUpdateWindowsEnabled
  const next = { ...current }
  for (const key of ownedKeys) {
    if (!['autoUpdateWindows', 'autoUpdateWindowsEnabled'].includes(key)) {
      delete next[key]
    }
  }
  return {
    ...next,
    ...general,
  }
}

export function windowValidationError(settings: WindowSettings): string {
  if (!settings.autoUpdateWindowsEnabled) {
    return ''
  }
  if (!Array.isArray(settings.autoUpdateWindows) || settings.autoUpdateWindows.length === 0) {
    return 'Add at least one update window, or turn off the window restriction.'
  }
  for (const [index, window] of settings.autoUpdateWindows.entries()) {
    if (!window || typeof window !== 'object' || Array.isArray(window)) {
      return `Window ${index + 1}: replace or remove this malformed window.`
    }
    if (!Array.isArray(window.days) || window.days.length === 0
      || window.days.some(day => !Number.isInteger(day) || day < 0 || day > 6)) {
      return `Window ${index + 1}: select at least one weekday.`
    }
    if (typeof window.start !== 'string' || typeof window.end !== 'string'
      || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(window.start)
      || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(window.end)) {
      return `Window ${index + 1}: enter start and end times in HH:MM format.`
    }
    if (window.start === window.end) {
      return `Window ${index + 1}: start and end times must be different.`
    }
  }
  return ''
}

/** Serialize changes and merge with the latest draft so simultaneous editors cannot overwrite each other. */
export class ConfigWriter {
  private pending = Promise.resolve()

  constructor(private readonly api: Pick<IHomebridgePluginUi, 'getPluginConfig' | 'updatePluginConfig'>) {}

  update(change: (config: Config) => Config): Promise<void> {
    const next = this.pending.then(async () => {
      const config = await this.api.getPluginConfig()
      config[0] = change(config[0] || { platform: 'HomebridgeUpdater', name: 'Plugin Update' })
      await this.api.updatePluginConfig(config)
    })
    this.pending = next.catch(() => {})
    return next
  }
}

/** Use Homebridge's form for scalar settings and native controls for window arrays. */
export async function createWindowEditor(api: IHomebridgePluginUi, root: HTMLElement): Promise<{ show: () => Promise<void>, hide: () => void }> {
  const config = await api.getPluginConfig()
  const initial = config[0] || {}
  const settings: WindowSettings = {
    autoUpdateWindowsEnabled: initial.autoUpdateWindowsEnabled === true,
    autoUpdateWindows: Array.isArray(initial.autoUpdateWindows)
      ? structuredClone(initial.autoUpdateWindows).map(window => window && typeof window === 'object' && !Array.isArray(window)
          ? window
          : { days: [], start: '', end: '' })
      : [],
  }
  const schema = structuredClone(await api.getPluginConfigSchema()) as Parameters<IHomebridgePluginUi['createForm']>[0]
  delete schema.schema.properties.autoUpdateWindows
  delete schema.schema.properties.autoUpdateWindowsEnabled
  const removeWindowFields = (items: any[]): any[] => items.filter(item =>
    !['autoUpdateWindows', 'autoUpdateWindowsEnabled'].includes(typeof item === 'string'
      ? item
      : item.key),
  ).map(item => typeof item === 'object' && Array.isArray(item.items)
    ? {
        ...item,
        items: removeWindowFields(item.items),
      }
    : item)
  schema.layout = removeWindowFields(schema.layout || [])

  const writer = new ConfigWriter(api)
  let form: IHomebridgeUiFormHelper | undefined
  let pendingWrites = 0
  let writeFailed = false
  const heading = document.createElement('h3')
  heading.textContent = 'Update windows'
  root.append(heading)
  const help = document.createElement('p')
  help.textContent = 'Timezone: unavailable (uses the Homebridge server clock). Checks still run at startup and five minutes past each hour. Overnight windows belong to the starting weekday. Existing installations and required service restarts can finish after a window closes.'
  root.append(help)
  void api.request('/timezone').then((timezone) => {
    if (typeof timezone === 'string' && timezone) {
      help.textContent = help.textContent!.replace('unavailable (uses the Homebridge server clock)', timezone)
    }
  }).catch(() => {})
  const enabledLabel = document.createElement('label')
  const enabled = document.createElement('input')
  enabled.type = 'checkbox'
  enabled.checked = settings.autoUpdateWindowsEnabled === true
  enabledLabel.append(enabled, ' Restrict automatic updates to these windows')
  root.append(enabledLabel)
  const list = document.createElement('div')
  root.append(list)
  const add = document.createElement('button')
  add.type = 'button'
  add.className = 'btn btn-primary mt-2'
  add.textContent = 'Add window'
  root.append(add)
  const error = document.createElement('p')
  error.className = 'text-danger mt-2'
  error.setAttribute('role', 'alert')
  root.append(error)

  const updateSaveState = () => {
    const validation = windowValidationError(settings)
    error.textContent = validation || (writeFailed
      ? 'Could not update configuration. Edit a field to retry before saving.'
      : pendingWrites > 0
        ? 'Updating configuration. Please wait before saving.'
        : '')
    if (validation || pendingWrites > 0 || writeFailed) {
      api.disableSaveButton()
    } else {
      api.enableSaveButton()
    }
    api.fixScrollHeight()
  }
  const write = async (change: (current: Config) => Config) => {
    pendingWrites++
    updateSaveState()
    try {
      await writer.update(change)
      writeFailed = false
    } catch (e) {
      writeFailed = true
      api.toast.error(String(e), 'Could not update configuration')
    } finally {
      pendingWrites--
      updateSaveState()
    }
  }
  const changed = () => {
    updateSaveState()
    if (windowValidationError(settings)) {
      return
    }
    const snapshot = structuredClone(settings)
    void write(current => ({
      ...current,
      ...snapshot,
    }))
  }
  const render = () => {
    list.replaceChildren()
    for (const [index, window] of (settings.autoUpdateWindows || []).entries()) {
      const fieldset = document.createElement('fieldset')
      fieldset.className = 'border rounded p-3 mt-3'
      const legend = document.createElement('legend')
      legend.textContent = `Window ${index + 1}`
      fieldset.append(legend)
      const days = document.createElement('div')
      const dayNames = [
        'Sunday',
        'Monday',
        'Tuesday',
        'Wednesday',
        'Thursday',
        'Friday',
        'Saturday',
      ]
      dayNames.forEach((name, day) => {
        const label = document.createElement('label')
        label.className = 'mr-3 me-3'
        const checkbox = document.createElement('input')
        checkbox.type = 'checkbox'
        checkbox.checked = Array.isArray(window.days) && window.days.includes(day)
        checkbox.addEventListener('change', () => {
          const selected = new Set<number>(Array.isArray(window.days)
            ? window.days.filter(day => Number.isInteger(day) && day >= 0 && day <= 6)
            : [])
          if (checkbox.checked) {
            selected.add(day)
          } else {
            selected.delete(day)
          }
          window.days = [...selected].sort((a, b) => a - b)
          changed()
        })
        label.append(checkbox, ` ${name}`)
        days.append(label)
      })
      fieldset.append(days)
      for (const [key, title] of [
        ['start', 'Start time'],
        ['end', 'End time'],
      ] as const) {
        const label = document.createElement('label')
        label.className = 'd-block mt-2'
        label.textContent = title
        const input = document.createElement('input')
        input.type = 'time'
        input.className = 'form-control'
        input.value = typeof window[key] === 'string'
          ? window[key]
          : ''
        input.required = true
        input.addEventListener('input', () => {
          window[key] = input.value
          changed()
        })
        label.append(input)
        fieldset.append(label)
      }
      const remove = document.createElement('button')
      remove.type = 'button'
      remove.className = 'btn btn-outline-danger mt-2'
      remove.textContent = `Remove window ${index + 1}`
      remove.addEventListener('click', () => {
        settings.autoUpdateWindows!.splice(index, 1)
        render()
        changed()
      })
      fieldset.append(remove)
      list.append(fieldset)
    }
    updateSaveState()
  }
  enabled.addEventListener('change', () => {
    settings.autoUpdateWindowsEnabled = enabled.checked
    changed()
  })
  add.addEventListener('click', () => {
    settings.autoUpdateWindows!.push({ days: [], start: '03:00', end: '05:00' })
    render()
    changed()
  })
  render()

  return {
    async show() {
      root.style.display = 'block'
      api.hideSchemaForm()
      form?.end()
      const latest = await api.getPluginConfig()
      const general = { ...latest[0] }
      delete general.autoUpdateWindows
      delete general.autoUpdateWindowsEnabled
      form = api.createForm(schema, general)
      form.onChange((data) => {
        void write(current => mergeGeneralSettings(current, data, Object.keys(schema.schema.properties)))
      })
      updateSaveState()
    },
    hide() {
      root.style.display = 'none'
      form?.end()
      form = undefined
    },
  }
}
