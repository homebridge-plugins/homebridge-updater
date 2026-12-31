import { basicFields, definePluginUi, devicesTab, settingsTab, supportTab } from '@bwp91/plugin-ui-kit'

import logo from '../branding/Homebridge_x_Updater.svg'
import UpdateWindows from './UpdateWindows.vue'

export default definePluginUi({
  name: 'homebridge-updater',
  logo: { src: logo, width: '60%' },
  firstConfig: { name: 'PluginUpdate' },
  tabs: [
    // This tab makes the settings form itself, as the update windows have an editor of their own above it
    settingsTab({ component: UpdateWindows, keep: true, settingsForm: false }),
    devicesTab({ fields: basicFields }),
    supportTab(),
  ],
})
