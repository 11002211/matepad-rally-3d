const paths = {
  settings: '<path d="m10 2-.6 2.4-2.2 1.3-2.4-.6-2 3.6 1.8 1.8v3L2.8 15.3l2 3.6 2.4-.6 2.2 1.3L10 22h4l.6-2.4 2.2-1.3 2.4.6 2-3.6-1.8-1.8v-3l1.8-1.8-2-3.6-2.4.6-2.2-1.3L14 2Z"/><circle cx="12" cy="12" r="3.5"/>',
  credit: '<circle cx="12" cy="12" r="10"/><path d="M15 8h-5l-2 8h5" stroke-width="2.6"/>',
  race: '<path d="M4 22V3h16v12H4"/><path fill="currentColor" stroke="none" d="M4 3h4v4H4zm8 0h4v4h-4zM8 7h4v4H8zm8 0h4v4h-4zM4 11h4v4H4zm8 0h4v4h-4z"/>',
  freeRoam: '<circle cx="12" cy="12" r="10"/><path d="m17 7-3 7-7 3 3-7z" fill="currentColor"/>',
  route: '<circle cx="5" cy="18" r="3"/><circle cx="19" cy="6" r="3"/><path d="M8 18h10a3 3 0 0 0 0-6H6a3 3 0 0 1 0-6h10"/>',
  hill: '<path d="m2 20 8-16 4 8 3-5 5 13Zm5-10 3 2 3-2"/>',
  car: '<path d="m4 10 2-5h12l2 5 2 2v6H2v-6l2-2h16M5 18v2m14-2v2M5 14h2m10 0h2"/>',
  dice: '<rect x="3" y="3" width="18" height="18" rx="4"/><path stroke-width="3" d="M8 8h.01M12 12h.01M16 16h.01M8 16h.01M16 8h.01"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3"/>',
  check: '<path stroke-width="3" d="m5 12 5 5 9-10"/>',
  close: '<path d="m5 5 14 14M5 19 19 5"/>',
  gauge: '<path d="M3 18a10 10 0 1 1 18 0H3Zm9-4 5-6"/><circle cx="12" cy="14" r="1.5"/>',
}

export function icon(name: keyof typeof paths) {
  return `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]}</svg>`
}
