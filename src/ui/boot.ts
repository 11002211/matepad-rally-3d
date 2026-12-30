import { defaultRace, modes, randomTrack, trackIds, tracks, type Mode, type TrackId } from '../config/modes'
import {
  canOpenPanel, getEffectiveCredits, isTrackUnlocked, saveSettings,
  type Career, type Profile, type Settings,
} from '../config/settings'
import type { Telemetry } from '../engine/loop'
import { icon } from './icons'
import { landscape } from './landscape'
import './boot.css'

function trackCard(id: TrackId) {
  const track = tracks[id]
  const art = encodeURIComponent(landscape(id))
  return `<button class="card" data-track="${id}" style="--accent:${track.accent}">
    <img class="landscape" src="data:image/svg+xml;charset=utf-8,${art}" alt="">
    <svg class="map" viewBox="0 0 100 62" aria-hidden="true">
      <path d="${track.route}" fill="none" stroke="white" stroke-width="4.5" stroke-linejoin="round"/>
      <circle r="5.5" fill="var(--accent)" stroke="white" stroke-width="2" />
    </svg>
    <span class="access"></span>
    <strong>${track.label}</strong>
    <span class="badges">${Object.keys(track.mix).map(s => `<span>${s}</span>`).join('')}</span>
  </button>`
}

export function mountBoot(root: HTMLElement, settings: Settings, career: Career) {
  let selected: TrackId = 'mixedRally'
  let mode: Mode = 'race'
  const available = (id: TrackId) => isTrackUnlocked(settings, career, id)
  root.innerHTML = `
    <header>
      <div class="brand"><i></i>MatePad Rally <em>3D</em></div>
      <span id="test" hidden>Test Mode</span>
      <span class="balance">${icon('credit')}<b id="credits"></b> CR</span>
      <div class="profiles" role="group" aria-label="Frame rate profile">
        <button data-profile="balanced60">60 FPS</button>
        <button data-profile="high120">90–120 FPS</button>
      </div>
      <button id="settings" aria-label="Settings">${icon('settings')}</button>
    </header>
    <section class="detail" aria-label="Selected track">
      <div class="eyebrow" id="number"></div>
      <h1></h1>
      <div id="stats"></div>
      <div class="modes" role="group" aria-label="Mode">
        <button data-mode="race">${icon('race')}${modes.race}</button>
        <button data-mode="freeRoam">${icon('freeRoam')}${modes.freeRoam}</button>
      </div>
    </section>
    <div class="loading" role="status"><progress max="100"></progress><span></span></div>
    <section class="tracks" aria-label="Tracks">
      <div class="row"><h2>Track selection</h2>
        <button id="random">${icon('dice')} Random</button>
      </div>
      <div class="cards">${trackIds.map(trackCard).join('')}</div>
    </section>
    <dialog aria-labelledby="panel-title">
      <div class="row"><h2 id="panel-title"></h2>
        <button id="close" aria-label="Close">${icon('close')}</button>
      </div>
      <div id="panel"></div>
    </dialog>
    <p id="notice" role="status" hidden></p>`

  const el = (selector: string) => root.querySelector<HTMLElement>(selector)!
  const dialog = root.querySelector('dialog')!
  const panel = el('#panel')
  const test = el('#test')
  const cards = root.querySelectorAll<HTMLButtonElement>('.card')
  const profiles = root.querySelectorAll<HTMLButtonElement>('[data-profile]')
  const modeButtons = root.querySelectorAll<HTMLButtonElement>('[data-mode]')
  for (const card of cards) {
    const path = card.querySelector('path')!
    const start = path.getPointAtLength(0)
    const dot = card.querySelector('circle')!
    dot.setAttribute('cx', String(start.x))
    dot.setAttribute('cy', String(start.y))
    card.onclick = () => {
      const id = card.dataset.track as TrackId
      if (available(id)) select(id)
      else openSettings(id)
    }
  }

  function select(id: TrackId) {
    selected = id
    const track = tracks[id]
    el('#number').textContent = `Track 0${trackIds.indexOf(id) + 1}`
    el('h1').textContent = track.label
    el('h1').classList.toggle('long', track.label.length > 12)
    el('#stats').innerHTML = `
      <span>${icon('route')}${track.lengthKm} km</span>
      <span>${icon('hill')}${track.elevation}</span>
      ${mode === 'race' ? `<span>${icon('race')}${defaultRace.laps} laps</span>
      <span>${icon('car')}${defaultRace.totalVehicles} cars</span>` : ''}`
    for (const button of modeButtons) {
      button.setAttribute('aria-pressed', String(button.dataset.mode === mode))
    }
    for (const card of cards) {
      const key = card.dataset.track as TrackId
      const locked = !available(key)
      card.setAttribute('aria-pressed', String(key === id))
      card.setAttribute('aria-label', tracks[key].label + (locked ? ', locked' : ''))
      card.querySelector('.access')!.innerHTML = locked ? icon('lock') : key === id ? icon('check') : ''
    }
  }

  function refresh() {
    const credits = getEffectiveCredits(settings, career)
    el('#credits').textContent = credits.toLocaleString('en-US')
    test.hidden = !settings.testMode
    for (const button of profiles) {
      button.setAttribute('aria-pressed', String(button.dataset.profile === settings.graphics.profile))
    }
    select(available(selected) ? selected : 'mixedRally')
  }

  function persist() {
    if (!saveSettings(settings)) {
      el('#notice').hidden = false
      el('#notice').textContent = 'Storage unavailable. Settings apply to this session only.'
    }
    refresh()
  }

  function openSettings(locked?: TrackId | 'random') {
    el('#panel-title').textContent = !locked ? 'Settings'
      : locked === 'random' ? 'Random track' : 'Track locked'
    const message = !locked ? '' : locked === 'random'
      ? 'Only one track is unlocked. Enable Test Mode to pick another at random.'
      : `${tracks[locked].label} · ${tracks[locked].price.toLocaleString('en-US')} CR`
    panel.innerHTML = `
      ${message ? `<p>${message}</p>` : ''}
      <label>Test Mode<input type="checkbox" role="switch" ${settings.testMode ? 'checked' : ''}></label>
      <p>Try all vehicles, tracks, weather and modes with unlimited credits.
      Your saved career stays separate.</p>
      <details id="debug"><summary>${icon('gauge')} Debug</summary><output></output></details>
      <details id="features"><summary>Features</summary>
        <p>WebGL2 · ACES Filmic · Belfast Sunset HDRI · Clearcoat PBR</p>
        <p>Scene preview only. Driving arrives in a later phase.</p>
      </details>`
    function updatePanels() {
      el('#debug').hidden = !canOpenPanel(settings, 'debug')
      el('#features').hidden = !canOpenPanel(settings, 'features')
    }
    updatePanels()
    const input = panel.querySelector('input')!
    input.onchange = () => {
      settings.testMode = input.checked
      persist()
      updatePanels()
      if (locked && settings.testMode) {
        if (locked === 'random') shuffle()
        else select(locked)
        dialog.close()
      }
    }
    dialog.showModal()
  }

  el('#settings').onclick = () => openSettings()
  el('#close').onclick = () => dialog.close()
  for (const button of profiles) {
    button.onclick = () => {
      settings.graphics.profile = button.dataset.profile as Profile
      persist()
    }
  }
  for (const button of modeButtons) {
    button.onclick = () => {
      mode = button.dataset.mode as Mode
      select(selected)
    }
  }
  function shuffle() {
    const next = randomTrack(trackIds.filter(id => id !== selected && available(id)))
    if (next) select(next)
    else openSettings('random')
  }
  el('#random').onclick = shuffle

  const loading = el('.loading')
  function progress(percent: number) {
    root.querySelector('progress')!.value = percent
    el('.loading span').textContent = percent === 100 ? 'WebGL2 ready' : `Loading scene · ${percent}%`
    if (percent === 100) loading.classList.add('ready')
  }
  function telemetry(stats: Telemetry, dpr: number) {
    if (!dialog.open || !settings.testMode) return
    el('output').textContent = `${stats.fps.toFixed(0)} FPS · ${stats.smoothedMs.toFixed(1)} ms · ${dpr.toFixed(2)} DPR`
  }
  function error(message: string) {
    loading.classList.remove('ready')
    loading.textContent = message
  }

  refresh()
  progress(5)
  return { progress, telemetry, error }
}
