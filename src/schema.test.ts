import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import Ajv from 'ajv'
import { beforeAll, describe, expect, it } from 'vitest'

// ESM equivalent of __dirname
const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

describe('config schema validation', () => {
  let schema: any
  let ajv: InstanceType<typeof Ajv>

  beforeAll(() => {
    // Load the config schema
    const schemaPath = path.resolve(__dirname, '../config.schema.json')
    const schemaContent = fs.readFileSync(schemaPath, 'utf8')
    const fullSchema = JSON.parse(schemaContent)
    schema = fullSchema.schema

    ajv = new Ajv()
    // Homebridge config schemas include UI-only layout metadata.
    ajv.addKeyword('layout', {})
  })

  describe('name field validation', () => {
    it('should accept valid names with letters, numbers, spaces, hyphens, and underscores', () => {
      const validNames = [
        'Plugin Update',
        'PluginUpdate V2',
        'Plugin-Update',
        'Plugin_Update',
        'Update123',
        'My Plugin Name',
        'Plugin-Update_V2 Test',
      ]

      validNames.forEach((name) => {
        const config = {
          name,
          sensorType: 'motion',
          failureSensorType: 'motion',
          platform: 'HomebridgeUpdater',
        }

        const validate = ajv.compile(schema)
        const valid = validate(config)

        expect(valid, `Expected "${name}" to be valid, but got errors: ${JSON.stringify(validate.errors)}`).toBe(true)
      })
    })

    it('should reject names with periods and other invalid characters', () => {
      const invalidNames = [
        'Plugin Update V2.0', // Period - the reported issue
        'Plugin.Update', // Period
        'Plugin@Update', // @ symbol
        'Plugin#Update', // # symbol
        'Plugin$Update', // $ symbol
        'Plugin%Update', // % symbol
        'Plugin&Update', // & symbol
        'Plugin*Update', // * symbol
        'Plugin+Update', // + symbol
        'Plugin=Update', // = symbol
        'Plugin/Update', // slash character
        'Plugin\\Update', // \ backslash
        'Plugin|Update', // | pipe
        'Plugin<Update>', // < > brackets
        'Plugin[Update]', // [ ] square brackets
        'Plugin{Update}', // { } curly brackets
        'Plugin(Update)', // ( ) parentheses
      ]

      invalidNames.forEach((name) => {
        const config = {
          name,
          sensorType: 'motion',
          platform: 'HomebridgeUpdater',
        }

        const validate = ajv.compile(schema)
        const valid = validate(config)

        expect(valid, `Expected "${name}" to be invalid, but validation passed`).toBe(false)
      })
    })

    it('should reject empty names', () => {
      const config = {
        name: '',
        sensorType: 'motion',
        platform: 'HomebridgeUpdater',
      }

      const validate = ajv.compile(schema)
      const valid = validate(config)

      expect(valid).toBe(false)
    })

    it('should reject names that are too long', () => {
      const longName = 'A'.repeat(65) // 65 characters, exceeds maxLength of 64
      const config = {
        name: longName,
        sensorType: 'motion',
        platform: 'HomebridgeUpdater',
      }

      const validate = ajv.compile(schema)
      const valid = validate(config)

      expect(valid).toBe(false)
    })

    it('should accept names at the maximum length', () => {
      const maxLengthName = 'A'.repeat(64) // Exactly 64 characters
      const config = {
        name: maxLengthName,
        sensorType: 'motion',
        failureSensorType: 'motion',
        platform: 'HomebridgeUpdater',
      }

      const validate = ajv.compile(schema)
      const valid = validate(config)

      expect(valid).toBe(true)
    })
  })
  it('accepts window settings and rejects malformed times and weekdays', () => {
    const validate = ajv.compile(schema)
    const base = { name: 'Updates', sensorType: 'motion', failureSensorType: 'motion' }
    expect(validate({ ...base, autoUpdateWindowsEnabled: false })).toBe(true)
    expect(validate({ ...base, autoUpdateWindowsEnabled: false, autoUpdateWindows: [] })).toBe(true)
    expect(validate({
      ...base,
      autoUpdateWindowsEnabled: true,
      autoUpdateWindows: [
        {
          days: [0, 6],
          start: '23:00',
          end: '02:00',
        },
      ],
    })).toBe(true)
    for (const window of [
      {
        days: [7],
        start: '03:00',
        end: '05:00',
      },
      { days: [], start: '03:00', end: '05:00' },
      {
        days: [0],
        start: '24:00',
        end: '05:00',
      },
    ]) {
      expect(validate({
        ...base,
        autoUpdateWindows: [window],
      })).toBe(false)
    }
  })

  /**
   * Without the Homebridge UI the plugin cannot see which plugins have updates,
   * so a setting to install them another way never had anything to install.
   */
  it('does not offer the direct npm updates setting, which had no effect', () => {
    const file = fs.readFileSync(path.resolve(__dirname, '../config.schema.json'), 'utf8')
    expect(file).not.toContain('allowDirectNpmUpdates')
  })
})
