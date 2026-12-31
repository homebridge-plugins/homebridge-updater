import type { Sample } from '@bwp91/plugin-ui-kit/testing'

import schema from '../config.schema.json'

/** Made-up data for the tests and for `npm run ui:preview`. */
export default {
  accessories: [
    {
      UUID: '1',
      displayName: 'Plugin Updates',
      context: {},
      services: [
        {
          constructorName: 'AccessoryInformation',
          characteristics: [
            { displayName: 'Serial Number', value: 'U-1' },
            { displayName: 'Model', value: 'Updater' },
            { displayName: 'Firmware Revision', value: '3.2.2' },
          ],
        },
      ],
    },
  ],
  config: {
    name: 'PluginUpdate',
    autoUpdateWindowsEnabled: true,
    autoUpdateWindows: [
      {
        days: [0, 3],
        start: '03:00',
        end: '05:00',
      },
    ],
    checkHomebridgeUpdates: true,
  },
  requests: {
    '/timezone': () => 'Europe/London',
  },
  schema,
} satisfies Sample
