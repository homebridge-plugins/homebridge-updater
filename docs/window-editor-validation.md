# Window editor validation

Test build: `3.1.16-windows.2`.

## Environment

- Official Homebridge UI `5.30.2`, standalone on localhost only.
- Official Node.js `26.15.0` darwin-arm64, SHA-256 checked against Node's published checksums.
- Disposable Homebridge storage and account; no connection to the NAS and no bridge process or automatic installations.

## Browser checks

Performed through the real Homebridge plugin configuration modal, with its custom UI iframe and configuration APIs:

1. Open Settings and confirm the displayed server timezone and existing numeric weekday selections.
2. Add a second window. Confirm Save is disabled until at least one weekday is selected.
3. Configure Sunday/Wednesday 03:00–05:00 and Friday 23:00–02:00.
4. Change the general plugin name while editing windows, then Save.
5. Reload the full browser page and reopen the editor. Confirm both windows, weekdays, times and the changed name persist.
6. Set an equal start/end time. Confirm inline validation and disabled Save; restore a valid end time.
7. Visit My Devices and return to Settings. Confirm all drafts and the general plugin name remain.
8. Remove the first window, Save, reload, and reopen. Confirm only the Friday overnight window remains, renumbered Window 1.
9. Remove the final window while restrictions are enabled. Confirm Save is disabled. Disable restrictions and confirm the empty list can be saved.
10. Inspect the isolated configuration file to confirm clearing the list and disabling restrictions persisted without enabling automatic updates.

## Automated checks

Unit tests cover validation, preserving window data during general setting edits,
serializing simultaneous configuration writes, retaining other config blocks,
and retrying a failed write. Existing scheduler and plugin tests are also run.

## Limits

These checks validate the editor and persistence on macOS with the same UI and
Node versions shown on the user's NAS. They do not execute plugin installations
or verify NAS-specific service behavior.
