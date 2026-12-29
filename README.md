<p align="center">
   <a href="https://github.com/homebridge-plugins/homebridge-updater"><img alt="homebridge-updater" src="https://raw.githubusercontent.com/homebridge-plugins/homebridge-updater/latest/branding/Homebridge_x_Updater.png" width="600px"></a>
</p>
<span align="center">

## homebridge-updater

Homebridge plugin that surfaces available Homebridge and plugin updates as HomeKit sensors

[![npm](https://img.shields.io/npm/v/@homebridge-plugins/homebridge-updater/latest?label=latest)](https://www.npmjs.com/package/@homebridge-plugins/homebridge-updater)
[![npm](https://img.shields.io/npm/v/@homebridge-plugins/homebridge-updater/beta?label=beta)](https://github.com/homebridge/homebridge/wiki/How-to-Install-Alternate-Plugin-Versions)<br>
[![certified-by-homebridge](https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/homebridge/plugins/latest/assets/badges/@homebridge-plugins/homebridge-updater.json&style=flat)](https://github.com/homebridge/plugins/wiki/Certified-by-Homebridge)<br>
[![npm](https://img.shields.io/npm/dt/@homebridge-plugins/homebridge-updater)](https://www.npmjs.com/package/@homebridge-plugins/homebridge-updater)
[![Discord](https://img.shields.io/discord/432663330281226270?color=728ED5&logo=discord&label=hb-discord)](https://discord.gg/bHjKNkN)

</span>

### Plugin Information

- This plugin checks for updates to Homebridge and your installed plugins, and exposes the result to HomeKit. The plugin:
  - asks your Homebridge UI which updates are available - no account or device is required
  - lets you choose which HomeKit sensor type represents "an update is available" (for example a motion, contact or occupancy sensor)
  - uses Matter instead of HomeKit sensors when Matter is turned on in Homebridge `v2` (turn off **Enable Matter support** to keep the HomeKit sensors)

### Prerequisites

- To use this plugin, you will need to already have:
  - [Node](https://nodejs.org): latest version of `v22`, `v24` or `v26` - any other major version is not supported.
  - [Homebridge](https://homebridge.io): `v1.11.4` or later, or `v2` - refer to link for more information and installation instructions.
  - [Homebridge UI](https://github.com/homebridge/homebridge-config-ui-x): needed to find and install Homebridge and plugin updates.

### Setup

- [Installation](https://github.com/homebridge-plugins/homebridge-updater/wiki/Installation)
- [Configuration](https://github.com/homebridge-plugins/homebridge-updater/wiki/Configuration)
- [Beta Version](https://github.com/homebridge-plugins/homebridge-updater/wiki/Beta-Version)
- [Node Version](https://github.com/homebridge-plugins/homebridge-updater/wiki/Node-Version)

### Features

- A HomeKit sensor that trips when a Homebridge or plugin update is available
- Your choice of sensor type for the indicator
- A separate sensor that reports when an automatic update or restart fails (only added when automatic updates are on)
- Scheduled, automatic re-checks
- Optional automatic updates for Homebridge, the Homebridge UI, plugins, Node.js and npm (off by default)
- Optional time windows for automatic updates - see [How It Works](https://github.com/homebridge-plugins/homebridge-updater/wiki/How-It-Works#automatic-update-windows)

### Help/About

- [Common Errors](https://github.com/homebridge-plugins/homebridge-updater/wiki/Common-Errors)
- [Support Request](https://github.com/homebridge-plugins/homebridge-updater/issues/new/choose)
- [Changelog](https://github.com/homebridge-plugins/homebridge-updater/blob/latest/CHANGELOG.md)

### Credits

- To David Maher (Sunoo): the original creator of this plugin.
- To the creators/contributors of [Homebridge](https://homebridge.io) who make this plugin possible.

### Disclaimer

- This plugin is a personal project that I maintain in my free time.
- Use this plugin entirely at your own risk - please see licence for more information.

### Automatic update windows

Open the plugin's **Settings** page. The **Update windows** editor appears above
the general settings and displays the server timezone when available. Settings
still load if timezone information cannot be retrieved. Enable the restriction,
click **Add window**, select weekdays, and enter start/end times. Use **Remove
window** to delete an entry, then click Homebridge's **Save** button. Invalid
enabled schedules block saving with an inline explanation. Disabling the
restriction lets you save an empty list. Malformed windows are shown for repair
or removal. No JSON editing is required.

Enable `autoUpdateWindowsEnabled` to restrict automatic installations to one or
more windows. Checks continue at startup and five minutes past every hour;
opening a window does not trigger an additional check. Outside a window, available
updates still appear on the sensor and are reconsidered at the next normal check.
Choose windows that contain at least one hourly check (for example 03:00–05:00).

Add these settings to the existing HomebridgeUpdater platform entry, or use the
plugin settings form:

```json
{
  "autoUpdateWindowsEnabled": true,
  "autoUpdateWindows": [
    { "days": [0, 3], "start": "03:00", "end": "05:00" },
    { "days": [5], "start": "23:00", "end": "02:00" }
  ]
}
```

Days are Sunday `0` through Saturday `6`. Times use 24-hour `HH:MM` in the
Homebridge server's local timezone (the container timezone for Docker). A Friday
23:00–02:00 window ends Saturday morning. Multiple windows are combined; overlapping
windows are allowed. Start is inclusive and end is exclusive. Equal start/end
times are invalid. An enabled empty or malformed schedule blocks automatic
installations and reports a failure; disabling scheduling preserves prior behavior.

The window is checked before each package starts. An installation already started,
including any required Homebridge/UI service restarts, may finish after closing.
The UI API queues installations, so the window controls submission to the UI;
queued work may begin or finish later. Missed windows are not replayed outside the
schedule. Local daylight-saving changes follow the server clock: skipped times
are missed and repeated times are eligible again, subject to existing retry guards.

Windows apply to all enabled automatic update categories, including Node.js and npm
on installations that enable those options. For Docker, leave Node.js/npm automatic
updates disabled and manage the runtime through image updates. Existing package
selection, ignored-plugin settings, major-version filtering and retry guards still
apply. Scheduling never enables an update category by itself.

Concurrent checks share the active result. Checks normally have a ten-minute
time limit; an active `hb-service update-node` installation is allowed to finish
without being terminated by that limit. A timed-out check cannot submit further
updates or overwrite a later result.

Automatic-update failures are tracked by target and remain reported while that
target is still out of date. A successful check confirming that a target is current
clears its failure, including after a manual update and outside update windows.
A failed Node.js update lookup clears at the next successful lookup. Resolving one
failure does not clear other unresolved failures.
