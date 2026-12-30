import { entries as vehicles, type GarageId } from './economy'
import { modes, tracks, trackIds, type Mode, type TrackId, type Weather } from './modes'

export type Profile = 'balanced60' | 'high120'
type Quality = 'off' | 'low' | 'medium' | 'high'
export interface Settings {
  graphics: {
    pcMode: boolean
    profile: Profile
    minDpr: number
    maxDpr: number
    shadows: Quality
    foliage: 'auto' | 'high' | 'medium' | 'low'
    reflections: Quality
  }
  physics: { damage: 'off' | 'visual' | 'realistic' }
  controls: { sensitivity: number; maxWheelAngleDeg: number; deadzone: number }
  gameplay: {
    difficulty: 'competitive' | 'pro' | 'legend'
    speedLines: boolean
    ghostCar: boolean
    rivalMarkers: boolean
    haptics: boolean
    cameraFov: number
    shakeIntensity: number
  }
  audio: { master: number; engine: number; sfx: number; ambient: number }
  testMode: boolean
}

export interface Career {
  credits: number
  ownedVehicles: GarageId[]
  selectedVehicleId: GarageId
  unlockedTracks: TrackId[]
}

const settingsKey = 'matepad-rally:settings:v1'
const careerKey = 'matepad-rally:career:v1'

function read(key: string) {
  try {
    return record(JSON.parse(localStorage.getItem(key) ?? '{}'))
  } catch {
    return {}
  }
}

function write(key: string, data: Settings | Career) {
  try {
    localStorage.setItem(key, JSON.stringify(data))
    return true
  } catch {
    return false
  }
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? value as Record<string, unknown> : {}
}

function choice<const T extends string>(value: unknown, fallback: T, ...others: T[]): T {
  return others.includes(value as T) ? value as T : fallback
}

function bounded(value: unknown, fallback: number, min = 0, max = 1) {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(max, Math.max(min, value)) : fallback
}

export function loadSettings(): Settings {
  const data = read(settingsKey)
  const gfx = record(data.graphics)
  const controls = record(data.controls)
  const gameplay = record(data.gameplay)
  const audio = record(data.audio)
  const minDpr = bounded(gfx.minDpr, 0.75, 0.75, 1)
  return {
    graphics: {
      pcMode: gfx.pcMode===true,
      profile: choice(gfx.profile, 'balanced60', 'high120'),
      minDpr, maxDpr: bounded(gfx.maxDpr, 1, minDpr, 1),
      shadows: choice(gfx.shadows, 'medium', 'off', 'low', 'high'),
      foliage: choice(gfx.foliage,'auto','high','medium','low'),
      reflections: choice(gfx.reflections, 'high', 'off', 'low', 'medium'),
    },
    physics: { damage: choice(record(data.physics).damage, 'visual', 'off', 'realistic') },
    controls: {
      sensitivity: bounded(controls.sensitivity, 1, 0.1, 3),
      maxWheelAngleDeg: bounded(controls.maxWheelAngleDeg, 135, 90, 1080),
      deadzone: bounded(controls.deadzone, 0.04, 0, 0.3),
    },
    gameplay: {
      difficulty: choice(gameplay.difficulty, 'competitive', 'pro', 'legend'),
      speedLines: gameplay.speedLines!==false,
      ghostCar: gameplay.ghostCar!==false,
      rivalMarkers: gameplay.rivalMarkers!==false,
      haptics: gameplay.haptics!==false,
      cameraFov: bounded(gameplay.cameraFov, 65, 40, 100),
      shakeIntensity: bounded(gameplay.shakeIntensity, 0.35),
    },
    audio: {
      master: bounded(audio.master, 0.8), engine: bounded(audio.engine, 1),
      sfx: bounded(audio.sfx, 0.9), ambient: bounded(audio.ambient, 0.6),
    },
    testMode: data.testMode === true,
  }
}

export function saveSettings(settings: Settings) {
  return write(settingsKey, settings)
}

export function loadCareer(): Career {
  const data = read(careerKey)
  const ownedVehicles = (Object.keys(vehicles) as GarageId[]).filter(id =>
    !vehicles[id].price || (Array.isArray(data.ownedVehicles) && data.ownedVehicles.includes(id)))
  const unlockedTracks = trackIds.filter(id =>
    !tracks[id].price || (Array.isArray(data.unlockedTracks) && data.unlockedTracks.includes(id)))
  const selected = data.selectedVehicleId as GarageId
  return {
    credits: Math.floor(bounded(data.credits, 0, 0, Number.MAX_SAFE_INTEGER)),
    ownedVehicles, unlockedTracks,
    selectedVehicleId: ownedVehicles.includes(selected) ? selected : 'compact',
  }
}

// All future economy writes go through this guard. Test selections stay in session state.
export function saveCareer(settings: Settings, career: Career) {
  return !settings.testMode && write(careerKey, career)
}

export function getEffectiveCredits(settings: Settings, career: Career) {
  return settings.testMode ? Infinity : career.credits
}

export function isVehicleUnlocked(settings: Settings, career: Career, id: GarageId) {
  return settings.testMode || career.ownedVehicles.includes(id)
}

export function isTrackUnlocked(settings: Settings, career: Career, id: TrackId) {
  return settings.testMode || career.unlockedTracks.includes(id)
}

export function isWeatherUnlocked(settings: Settings, career: Career, weather: Weather) {
  return settings.testMode || career.unlockedTracks.some(id => tracks[id].weather === weather)
}

export function isModeUnlocked(settings: Settings, mode: Mode) {
  // Both launch modes are free.
  return settings.testMode || Object.hasOwn(modes, mode)
}

export function canOpenPanel(settings: Settings, panel: 'settings' | 'debug' | 'features') {
  return panel === 'settings' || settings.testMode
}
