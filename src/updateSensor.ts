import type { API, Logging, PlatformAccessory, PlatformConfig } from 'homebridge'

import type { SensorProtocol } from './sensorBase.js'

import process from 'node:process'

import { HAPSensor, MatterSensor } from './sensorBase.js'
import { PLATFORM_NAME, PLUGIN_NAME, UPDATE_SENSOR_UUID_KEY } from './settings.js'
import { UpdateCheckCore } from './updateCheckCore.js'

interface UpdateSensorOptions {
  onFailureStateChange?: (failed: boolean) => void
  protocol?: 'hap' | 'matter'
}

export class UpdateSensor {
  private readonly log: Logging
  private readonly config: PlatformConfig
  private readonly api: API
  private readonly updateCore: UpdateCheckCore
  private readonly protocol: 'hap' | 'matter'
  private readonly sensor: SensorProtocol
  private readonly onFailureStateChange?: (failed: boolean) => void
  private accessory?: PlatformAccessory
  private registered = false
  private initialCheckTimer?: ReturnType<typeof setTimeout>

  constructor(log: Logging, config: PlatformConfig, api: API, options: UpdateSensorOptions = {}) {
    this.log = log
    this.config = config
    this.api = api
    this.onFailureStateChange = options.onFailureStateChange
    // The official Homebridge Docker image sets this environment variable, so use
    // it to detect Docker. Without this the Docker image update check never ran,
    // regardless of the "check Docker updates" toggle (#264).
    const isDocker = process.env.DOCKER_HOMEBRIDGE_VERSION !== undefined
    this.updateCore = new UpdateCheckCore(log, config, api.user.storagePath(), isDocker)
    this.protocol = options.protocol ?? (api.matter ? 'matter' : 'hap')
    // Choose protocol implementation
    if (this.protocol === 'matter') {
      this.sensor = new MatterSensor({ log, api, sensorType: config.sensorType })
    } else {
      this.sensor = new HAPSensor({ log, api, sensorType: config.sensorType })
    }
    api.on('didFinishLaunching', this.addUpdateSensor.bind(this))

    // Stop the scheduled checks on the way out. UpdateCheckCore has always had a
    // stopScheduledChecks() for this, but nothing ever called it - so a check
    // could start against a torn-down sensor while Homebridge was shutting down.
    api.on('shutdown', () => this.shutdown())
  }

  configureAccessory(accessory: PlatformAccessory): void {
    this.sensor.configure(accessory)
    this.accessory = accessory
    this.registered = true
  }

  addUpdateSensor(): void {
    const deviceName = (this.config as any).name || 'Plugin Update Check'
    if (!this.registered) {
      // Create or get accessory (for HAP) or just pass config (for Matter).
      // Not decided by `api.matter`: that is also there when Matter is on for the
      // bridge and turned off in this plugin.
      if (this.protocol === 'hap') {
        // HAP: create accessory and register
        const uuid = this.api.hap.uuid.generate(UPDATE_SENSOR_UUID_KEY)
        const Accessory = this.api.platformAccessory
        const accessory = new Accessory(deviceName, uuid)
        this.sensor.configure(accessory)
        this.api.registerPlatformAccessories(PLUGIN_NAME, PLATFORM_NAME, [accessory])
        this.accessory = accessory
      } else {
        // Matter: configure with dummy accessory (not used)
        this.sensor.configure({ displayName: deviceName } as PlatformAccessory)
      }
      this.registered = true
    } else if (this.accessory && this.accessory.displayName !== deviceName) {
      // The accessory was restored from cache. If the user renamed the sensor
      // in the config, the cached accessory keeps its old name unless we sync it,
      // so the new name never reaches the Homebridge UI or HomeKit (#251).
      this.accessory.displayName = deviceName
      this.accessory.getService(this.api.hap.Service.AccessoryInformation)?.setCharacteristic(this.api.hap.Characteristic.Name, deviceName)
      this.sensor.updateName?.(deviceName)
      this.api.updatePlatformAccessories([this.accessory])
      this.log.info(`Updated update sensor name to '${deviceName}'`)
    }
    // Always start checks (whether accessory was newly created or restored from cache)
    this.initialCheckTimer = setTimeout(() => {
      this.doCheck()
    }, this.updateCore.initialCheckDelay * 1000)
    // Schedule periodic checks
    this.updateCore.startScheduledChecks(() => this.doCheck())
  }

  /** Cancel the first check and the scheduled ones, on the way out */
  shutdown(): void {
    if (this.initialCheckTimer) {
      clearTimeout(this.initialCheckTimer)
      this.initialCheckTimer = undefined
    }
    this.updateCore.stopScheduledChecks()
  }

  async doCheck(): Promise<void> {
    try {
      const updates = await this.updateCore.checkUi()
      this.sensor.setState(!!updates)
      this.onFailureStateChange?.(this.updateCore.getLastAutoUpdateFailed())
    } catch (e: any) {
      this.onFailureStateChange?.(true)
      this.log.error(e)
    }
  }
}
