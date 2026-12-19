import { createStore } from './createStore'
import { loadJson, saveJson } from '../services/shared/storage'

export type ShowerProvider = 'qzxy' | 'equ'

const K_SHOWER_PROVIDER = 'lnu.settings.showerProvider'

export interface SettingsState {
  showerProvider: ShowerProvider
}

function loadShowerProvider(): ShowerProvider {
  const saved = loadJson<string>(K_SHOWER_PROVIDER, 'qzxy')
  return saved === 'equ' ? 'equ' : 'qzxy'
}

export const settingsStore = createStore<SettingsState>({
  showerProvider: loadShowerProvider()
})

export function setShowerProvider(provider: ShowerProvider): void {
  if (settingsStore.getState().showerProvider === provider) return
  settingsStore.setState({ showerProvider: provider })
  saveJson(K_SHOWER_PROVIDER, provider)
}
