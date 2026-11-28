const drawings = {
  sound: '<path d="M11 5 6 9H3v6h3l5 4zM15 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/>',
  mute: '<path d="M11 5 6 9H3v6h3l5 4zM16 9l6 6m0-6-6 6"/>',
  settings: '<path d="m9.5 3-.6 2.1-1.8 1-2.1-.6-2.1 3.6 1.5 1.6v2.1l-1.5 1.6L5 18l2.1-.6 1.8 1 .6 2.1h4.2l.6-2.1 1.8-1 2.1.6 2.1-3.6-1.5-1.6v-2.1l1.5-1.6L18.2 5.5l-2.1.6-1.8-1-.6-2.1z"/><circle cx="11.65" cy="11.75" r="3"/>',
  play: '<path fill="currentColor" stroke="none" d="M5 3.5 21 12 5 20.5z"/>',
  arrow: '<path d="M3 12h16m-6-6 6 6-6 6"/>',
  keyboard: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M6 9h1m3 0h1m3 0h1m3 0h.2M6 12h1m3 0h1m3 0h1m3 0h.2M8 15.5h8"/>',
  weather: '<path d="M10 5a2.4 2.4 0 0 1 4.8 0v8.1a4.7 4.7 0 1 1-4.8 0zM12.4 8v8m4.8-10h2m-2 3h1.5"/><circle cx="12.4" cy="17.4" r="1.1"/>',
  surface: '<path d="m2 11 6-7 5 5 3-3 6 7M3 15c4 1.5 6-1.5 10 0s6-1.5 9 0M3 19c4 1.5 6-1.5 10 0s6-1.5 9 0"/>',
  sunset: '<path d="M2 15h20M4 19h16M7 14a5 5 0 0 1 10 0M12 3v3M3.5 7l2.2 2M20.5 7l-2.2 2"/>',
  camera: '<path d="M3 7h4l2-3h6l2 3h4v13H3z"/><circle cx="12" cy="13" r="3.2"/>',
  pause: '<path stroke-width="3" d="M8 5v14M16 5v14"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>'
};

export function icon(name) {
  return '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round">'+drawings[name]+'</svg>';
}
