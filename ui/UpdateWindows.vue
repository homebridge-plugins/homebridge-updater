<script setup lang="ts">
/** The Settings tab: an editor for the update windows, and below it the form of the Homebridge UI for all other settings. */
import type { AutoUpdateWindow } from '../src/configTypes.js'

import { ButtonRow, changeConfig, CheckBox, FormField, getHost, NoticeBox, readConfig, request, showError, UiCard } from '@bwp91/plugin-ui-kit'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import { applyGeneralSettings, readWindows, schemaWithoutWindows, windowValidationError, withoutWindows } from './windows.js'

const props = defineProps<{ active: boolean }>()

const dayNames = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
]

const isEnabled = ref(false)
const windows = ref<AutoUpdateWindow[]>([])
const timezone = ref('unavailable (uses the Homebridge server clock)')
const isLoaded = ref(false)
const pendingWrites = ref(0)
const writeFailed = ref(false)

let form: { end: () => void } | undefined

const problem = computed(() => windowValidationError({ autoUpdateWindows: windows.value, autoUpdateWindowsEnabled: isEnabled.value }))
const message = computed(() => problem.value || (writeFailed.value
  ? 'Could not update configuration. Edit a field to retry before saving.'
  : pendingWrites.value > 0
    ? 'Updating configuration. Please wait before saving.'
    : ''))

/** Writes to the settings that Save will store. Save stays off until that is done. */
async function write(change: (config: Record<string, any>) => void): Promise<void> {
  pendingWrites.value += 1
  try {
    await changeConfig(change)
    writeFailed.value = false
  } catch (error) {
    writeFailed.value = true
    showError(error, 'Could not update configuration')
  } finally {
    pendingWrites.value -= 1
  }
}

function windowsChanged(): void {
  if (problem.value) {
    return
  }
  // A copy, as the user can go on typing while this one is written
  const copy = JSON.parse(JSON.stringify(windows.value))
  const enabled = isEnabled.value
  write((config) => {
    config.autoUpdateWindowsEnabled = enabled
    config.autoUpdateWindows = copy
  })
}

function hasDay(window: AutoUpdateWindow, day: number): boolean {
  return Array.isArray(window.days) && window.days.includes(day)
}

function toggleDay(window: AutoUpdateWindow, day: number): void {
  const days = Array.isArray(window.days)
    ? window.days.filter(x => Number.isInteger(x) && x >= 0 && x <= 6 && x !== day)
    : []
  window.days = (hasDay(window, day)
    ? days
    : [...days, day]).sort((a, b) => a - b)
  windowsChanged()
}

function addWindow(): void {
  windows.value.push({ days: [], start: '03:00', end: '05:00' })
  windowsChanged()
}

function removeWindow(index: number): void {
  windows.value.splice(index, 1)
  windowsChanged()
}

async function openForm(): Promise<void> {
  const host = getHost()
  const schema = schemaWithoutWindows(await host.getPluginConfigSchema())
  const config = await readConfig() ?? {}
  // The user can be on another tab by now
  if (!props.active) {
    return
  }
  closeForm()
  const newForm = host.createForm(schema as Parameters<typeof host.createForm>[0], withoutWindows(config))
  newForm.onChange((data: Record<string, any>) => {
    write(current => applyGeneralSettings(current, data, Object.keys(schema.schema.properties)))
  })
  form = newForm
}

function closeForm(): void {
  form?.end()
  form = undefined
}

watch([
  () => props.active,
  message,
  isLoaded,
], ([active, text, loaded]) => {
  if (active && loaded) {
    if (text) {
      getHost().disableSaveButton?.()
    } else {
      getHost().enableSaveButton?.()
    }
  }
})

watch(() => props.active, (active) => {
  if (active) {
    openForm().catch(showError)
  } else {
    closeForm()
  }
}, { immediate: true })

onMounted(async () => {
  try {
    const config = await readConfig() ?? {}
    isEnabled.value = config.autoUpdateWindowsEnabled === true
    windows.value = readWindows(config)
    isLoaded.value = true
  } catch (error) {
    showError(error)
  }
  try {
    timezone.value = await request('/timezone') || timezone.value
  } catch {
    // The text already says that it is not known
  }
})

onBeforeUnmount(closeForm)
</script>

<template>
  <UiCard title="Update Windows">
    <p class="uk-hint">
      Timezone: {{ timezone }}. Checks still run at startup and five minutes past each hour. Overnight windows belong to the
      starting weekday. Existing installations and required service restarts can finish after a window closes.
    </p>
    <CheckBox v-model="isEnabled" label="Restrict automatic updates to these windows" class="mb-3" @update:model-value="windowsChanged" />
    <UiCard v-for="(window, index) in windows" :key="index" :title="`Window ${index + 1}`">
      <div class="days">
        <CheckBox v-for="(name, day) in dayNames" :key="day" :label="name" :model-value="hasDay(window, day)" @update:model-value="toggleDay(window, day)" />
      </div>
      <div class="uk-fields">
        <FormField v-slot="{ id }" label="Start Time">
          <input :id="id" v-model="window.start" type="time" class="form-control" required @input="windowsChanged">
        </FormField>
        <FormField v-slot="{ id }" label="End Time">
          <input :id="id" v-model="window.end" type="time" class="form-control" required @input="windowsChanged">
        </FormField>
      </div>
      <ButtonRow>
        <button type="button" class="btn btn-danger" @click="removeWindow(index)">
          Remove Window {{ index + 1 }}
        </button>
      </ButtonRow>
    </UiCard>
    <NoticeBox v-if="message" kind="warning">
      {{ message }}
    </NoticeBox>
    <ButtonRow>
      <button type="button" class="btn btn-primary" @click="addWindow">
        Add Window
      </button>
    </ButtonRow>
  </UiCard>
</template>

<style scoped>
.days {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 20px;
  margin-bottom: 12px;
}
</style>
