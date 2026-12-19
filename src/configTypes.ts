import type { PlatformIdentifier, PlatformName } from 'homebridge'

export interface AutoUpdateWindow {
  /** Days on which the window starts: Sunday = 0, Saturday = 6. */
  days: number[]
  start: string
  end: string
}

export interface PluginUpdatePlatformConfig {
  autoUpdateWindowsEnabled?: boolean
  autoUpdateWindows?: AutoUpdateWindow[]
  autoUpdateNode?: boolean
  checkNodeUpdates?: boolean
  autoUpdateNpm?: boolean
  checkNpmUpdates?: boolean
  name: string
  platform: PlatformName | PlatformIdentifier
  sensorType?: string
  checkHomebridgeUpdates?: boolean
  checkHomebridgeUIUpdates?: boolean
  checkPluginUpdates?: boolean
  checkDockerUpdates?: boolean
  initialCheckDelay?: number
  autoUpdateHomebridge?: boolean
  autoUpdateHomebridgeUI?: boolean
  autoUpdatePlugins?: boolean
  allowDirectNpmUpdates?: boolean
  autoRestartAfterUpdates?: boolean
  autoUpdateSkipMajorVersions?: boolean
  failureSensorType?: string
  respectDisabledPlugins?: boolean
  enableMatter?: boolean
}
