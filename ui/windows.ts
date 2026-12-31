/** The rules for the update windows and for the settings form next to them. No page here, so it is easy to test. */

import type { AutoUpdateWindow } from '../src/configTypes.js'

export interface WindowSettings {
  autoUpdateWindowsEnabled?: boolean
  autoUpdateWindows?: AutoUpdateWindow[]
}

type Config = Record<string, any>

const WINDOW_KEYS = ['autoUpdateWindows', 'autoUpdateWindowsEnabled']

/** Puts what the form says into the settings. The form never owns or rewrites the update windows. */
export function applyGeneralSettings(config: Config, changes: Config, formKeys: string[]): void {
  for (const key of formKeys.filter(x => !WINDOW_KEYS.includes(x))) {
    if (key in changes) {
      config[key] = changes[key]
    } else {
      delete config[key]
    }
  }
}

/** The settings without the update windows, for the form. */
export function withoutWindows(config: Config): Config {
  return Object.fromEntries(Object.entries(config).filter(([key]) => !WINDOW_KEYS.includes(key)))
}

/** The schema for the form, without the update windows, as those have an editor of their own. */
export function schemaWithoutWindows(schema: Config): Config {
  const clean = (items: any[]): any[] => items
    .filter(item => !WINDOW_KEYS.includes(typeof item === 'string'
      ? item
      : item.key))
    .map(item => Array.isArray(item?.items)
      ? {
          ...item,
          items: clean(item.items),
        }
      : item)
  return {
    ...schema,
    layout: clean(schema.layout ?? []),
    schema: {
      ...schema.schema,
      properties: withoutWindows(schema.schema.properties),
    },
  }
}

/** The windows from the settings. A malformed one becomes an empty one, so a user can repair or remove it. */
export function readWindows(config: Config): AutoUpdateWindow[] {
  return Array.isArray(config.autoUpdateWindows)
    ? config.autoUpdateWindows.map(window => window && typeof window === 'object' && !Array.isArray(window)
        ? window
        : { days: [], start: '', end: '' })
    : []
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
