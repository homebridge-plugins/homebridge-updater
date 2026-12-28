import type { API, Logging, MatterAccessory, PlatformAccessory, PlatformConfig } from 'homebridge'

import type { SensorProtocol } from './sensorBase.js'

import { FailureSensor } from './failureSensor.js'
import { removeFromMatterAfterLaunch } from './sensorBase.js'
import { FAILURE_SENSOR_UUID_KEY, LEGACY_UPDATE_SENSOR_UUID_KEY, PLATFORM_NAME, PLUGIN_NAME, UPDATE_SENSOR_UUID_KEY } from './settings.js'
import { UpdateSensor } from './updateSensor.js'
import { isFailureSensorEnabled } from './utils.js'

export class PluginUpdateMatterPlatform {
  private readonly log: Logging
  private readonly config: PlatformConfig
  private readonly api: API
  private updateSensor: UpdateSensor
  private failureSensor: FailureSensor
  private readonly staleAccessories: PlatformAccessory[] = []

  constructor(log: Logging, config: PlatformConfig, api: API) {
    this.log = log
    this.config = config
    this.api = api
    this.failureSensor = new FailureSensor(log, api, config.failureSensorType || config.sensorType, 'matter')
    this.updateSensor = new UpdateSensor(log, config, api, {
      protocol: 'matter',
      onFailureStateChange: isFailureSensorEnabled(config)
        ? failed => this.failureSensor.setState(failed)
        : undefined,
    })
    // Register the failure sensor as a separate Matter device only when enabled
    if (isFailureSensorEnabled(config)) {
      this.failureSensor.configure({ displayName: this.failureDeviceName } as any)
    }
    // Defer removal of stale HAP accessories until the bridge is fully initialized
    api.on('didFinishLaunching', this.removeStaleAccessories.bind(this))
  }

  private get deviceName(): string {
    return (this.config as any).name || 'Plugin Update Check'
  }

  private get failureDeviceName(): string {
    return `${this.deviceName} Failure`
  }

  /**
   * Called by Homebridge for each Matter sensor it restored from its cache.
   * Registering a sensor again takes over the restored one. What is left is a
   * failure sensor that has been turned off, or a sensor from before the name in
   * the config was changed, as the id of a Matter sensor is made from its name.
   */
  configureMatterAccessory(accessory: MatterAccessory): void {
    const inUse = [
      this.deviceName,
      ...(isFailureSensorEnabled(this.config)
        ? [this.failureDeviceName]
        : []),
    ]
    if (!inUse.some(name => accessory.UUID === this.api.matter?.uuid.generate(name))) {
      removeFromMatterAfterLaunch(this.log, this.api, accessory)
    }
  }

  /**
   * Called by Homebridge for each accessory found in the platform cache.
   * When running in Matter mode, all cached HAP accessories are stale once the
   * Matter sensors are there — collect them here so they can be removed after
   * `didFinishLaunching` fires, at which point the bridge is fully initialized
   * and can process unregister calls.
   */
  configureAccessory(accessory: PlatformAccessory): void {
    this.staleAccessories.push(accessory)
  }

  /**
   * Matter can be on and still not work (its server did not start), and a sensor
   * removed from HomeKit loses its room and automations. So a HomeKit sensor only
   * goes once its Matter one is really there, and is used until then.
   */
  private async removeStaleAccessories(): Promise<void> {
    if (this.staleAccessories.length === 0) {
      return
    }
    const cached = this.staleAccessories.splice(0)
    const find = (key: string) => cached.find(({ UUID }) => UUID === this.api.hap.uuid.generate(key))
    const kept = [
      // the legacy one first, as in PluginUpdatePlatform
      await this.keepIfNotOnMatter(this.updateSensor.sensor, find(LEGACY_UPDATE_SENSOR_UUID_KEY) ?? find(UPDATE_SENSOR_UUID_KEY)),
      isFailureSensorEnabled(this.config) && await this.keepIfNotOnMatter(this.failureSensor.sensor, find(FAILURE_SENSOR_UUID_KEY)),
    ]
    const stale = cached.filter(accessory => !kept.includes(accessory))
    if (stale.length > 0) {
      this.api.unregisterPlatformAccessories(PLUGIN_NAME, PLATFORM_NAME, stale)
    }
  }

  private async keepIfNotOnMatter(sensor: SensorProtocol, accessory?: PlatformAccessory): Promise<PlatformAccessory | undefined> {
    if (!accessory || await sensor.published) {
      return undefined
    }
    sensor.useHomeKit?.(accessory)
    this.log.warn(`Keeping the HomeKit sensor '${accessory.displayName}', because Matter does not work on this bridge`)
    return accessory
  }
}
