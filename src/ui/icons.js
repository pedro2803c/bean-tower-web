// BEAN TOWER — biblioteca oficial de ícones (SVG inline).
// Estilo: cartoon ilustrado, contorno Night Ink grosso, volume com brilho e sombra interna.
// Uso no HTML: <i class="ico" data-icon="heart"></i>  ·  no JS: icon('heart')
const INK = '#21152F';
const S = `stroke="${INK}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"`;
const shine = (d) => `<path d="${d}" fill="#fff" opacity=".45"/>`;

const PATHS = {
  heart: `<path ${S} fill="#E83C43" d="M12 20.5s-8-4.8-8-10.4A4.4 4.4 0 0 1 12 7.6a4.4 4.4 0 0 1 8 2.5c0 5.6-8 10.4-8 10.4z"/>${shine('M7.2 8.4c1.3-.8 2.8-.4 3.3.6-.9-.2-2 .1-2.6.9z')}`,
  bolt: `<path ${S} fill="#FFC629" d="M13.5 2.5 5 13.5h5.5L9 21.5l9.5-12H13z"/><path d="M13.5 2.5 12 9h1z" fill="#FF7626" opacity=".7"/>${shine('M12.6 4.6 8 11h1.6z')}`,
  coin: `<circle ${S} cx="12" cy="12" r="9" fill="#FFC629"/><circle cx="12" cy="12" r="5.8" fill="none" stroke="#FF7626" stroke-width="1.6"/><path d="M9.8 12.2 12 9.5l2.2 2.7-2.2 2.6z" fill="#FF7626"/>${shine('M6.5 9c.8-2 2.6-3.2 4.4-3.3-1.5.8-2.6 2-3.1 3.6z')}`,
  gem: `<path ${S} fill="#852FE0" d="M6 4h12l4 5.5L12 21 2 9.5z"/><path d="M2 9.5h20M9 4 7.5 9.5 12 21l4.5-11.5L15 4" fill="none" stroke="${INK}" stroke-width="1.2"/>${shine('M7.5 5 6 9h2.5z')}`,
  star: `<path ${S} fill="#FFC629" d="m12 2.6 2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17l-5.7 3.1 1.2-6.4-4.7-4.4 6.4-.8z"/>${shine('M10.6 6.2 9.4 9l-2.6.4z')}`,
  shield: `<path ${S} fill="#E83C43" d="M12 2.5 20 5v6.5c0 5-3.6 8.4-8 10-4.4-1.6-8-5-8-10V5z"/><path d="M12 5.5 17.5 7v4.6c0 3.4-2.4 5.9-5.5 7.1z" fill="#FFC629" stroke="${INK}" stroke-width="1.3"/>`,
  chest: `<path ${S} fill="#B4632A" d="M3 10h18v10H3z"/><path ${S} fill="#852FE0" d="M3 10c0-4 3-6 9-6s9 2 9 6z"/><path d="M3 10h18" stroke="#FFC629" stroke-width="2.4"/><rect ${S} x="10" y="9" width="4" height="5" rx="1" fill="#FFC629"/>`,
  key: `<circle ${S} cx="7.5" cy="9" r="4.5" fill="#FFC629"/><circle cx="7.5" cy="9" r="1.6" fill="${INK}"/><path ${S} fill="#FFC629" d="M11 11.5 20 20.5l-2 1-1.5-1.5-1.5 1.5-1.5-1.5 1.5-1.5-3-3z"/>`,
  skull: `<path ${S} fill="#F4EEFF" d="M12 3c4.6 0 8 3.2 8 7.4 0 2.6-1.4 4.4-3 5.4V19H7v-3.2c-1.6-1-3-2.8-3-5.4C4 6.2 7.4 3 12 3z"/><circle cx="8.8" cy="11" r="2" fill="${INK}"/><circle cx="15.2" cy="11" r="2" fill="${INK}"/><path d="M11 15h2M10 19v-2M14 19v-2" stroke="${INK}" stroke-width="1.6"/>`,
  crown: `<path ${S} fill="#FFC629" d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z"/><circle cx="12" cy="13.5" r="1.6" fill="#E83C43" stroke="${INK}" stroke-width="1"/>${shine('M5.5 11.5 6.5 17H8z')}`,
  play: `<path ${S} fill="#fff" d="M7 4.5v15l12-7.5z"/>`,
  pause: `<rect ${S} x="5.5" y="4.5" width="4.5" height="15" rx="1.2" fill="#fff"/><rect ${S} x="14" y="4.5" width="4.5" height="15" rx="1.2" fill="#fff"/>`,
  sound: `<path ${S} fill="#fff" d="M3.5 9.5h4L13 5v14l-5.5-4.5h-4z"/><path d="M16 8.5c1.6 1.8 1.6 5.2 0 7M18.6 6c3 3.3 3 8.7 0 12" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/>`,
  mute: `<path ${S} fill="#fff" d="M3.5 9.5h4L13 5v14l-5.5-4.5h-4z"/><path d="m16 9 5 6m0-6-5 6" stroke="#E83C43" stroke-width="2.6" stroke-linecap="round"/>`,
  close: `<path d="M6 6l12 12M18 6 6 18" stroke="${INK}" stroke-width="5" stroke-linecap="round"/><path d="M6 6l12 12M18 6 6 18" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/>`,
  refresh: `<path d="M19 12a7 7 0 1 1-2.1-5" fill="none" stroke="${INK}" stroke-width="5" stroke-linecap="round"/><path d="M19 12a7 7 0 1 1-2.1-5" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/><path ${S} fill="#fff" d="M20.5 3.5v6h-6z"/>`,
  home: `<path ${S} fill="#fff" d="M3.5 11 12 3.5l8.5 7.5H18v9h-4v-5h-4v5H6v-9z"/>`,
  help: `<circle ${S} cx="12" cy="12" r="9" fill="#852FE0"/><path d="M9.3 9.4a2.8 2.8 0 1 1 3.9 2.6c-.8.4-1.2 1-1.2 1.9" fill="none" stroke="#fff" stroke-width="2.3" stroke-linecap="round"/><circle cx="12" cy="17" r="1.3" fill="#fff"/>`,
  bulb: `<path ${S} fill="#FFC629" d="M12 2.8a6.2 6.2 0 0 0-3.6 11.3c.7.6 1.1 1.4 1.1 2.3h5c0-.9.4-1.7 1.1-2.3A6.2 6.2 0 0 0 12 2.8z"/><path ${S} fill="#B9AFC9" d="M9.5 16.4h5v2.2a2.5 2.5 0 0 1-5 0z"/>${shine('M9 6.6c.6-1.2 1.7-1.9 2.8-2-.9.6-1.5 1.4-1.8 2.4z')}`,
  // ferramentas
  rock: `<path ${S} fill="#9A8F80" d="M5 9.5 9 4.5l7 .5 4.5 5.5-1.5 7-6.5 3L5 18z"/><path d="M9 4.5 11 10l-6-.5M11 10l5.5-5M11 10l1.5 10.5M11 10l8.5 7.5" fill="none" stroke="${INK}" stroke-width="1" opacity=".5"/>${shine('M9.6 5.6 7 9l2.8.2z')}`,
  scissors: `<circle ${S} cx="6.5" cy="17.5" r="3" fill="#E83C43"/><circle ${S} cx="17.5" cy="17.5" r="3" fill="#E83C43"/><path ${S} fill="#E8E3F0" d="M8.3 15.2 17 3.5l1.2 1.1-7.6 12.4zM15.7 15.2 7 3.5 5.8 4.6l7.6 12.4z"/>`,
  spikes: `<path ${S} fill="#8D8794" d="M2.5 19.5h19v2h-19z"/><path ${S} fill="#E8E3F0" d="M3.5 19.5 6 8l2.5 11.5zM9.5 19.5 12 4l2.5 15.5zM15.5 19.5 18 8l2.5 11.5z"/><path d="M12 4 11 12" stroke="#E83C43" stroke-width="1.6"/>`,
  sneeze: `<path ${S} fill="#C8FF9A" d="M6 15.5a3.5 3.5 0 0 1 .6-6.9 5 5 0 0 1 9.3-1.3 4 4 0 0 1 2.6 7.5 3 3 0 0 1-3.5 2.7H8.5A3 3 0 0 1 6 15.5z"/><circle cx="20" cy="18.5" r="1.4" fill="#C8FF9A" stroke="${INK}" stroke-width="1.2"/><circle cx="17" cy="21" r="1" fill="#C8FF9A" stroke="${INK}" stroke-width="1"/>${shine('M8 9.4c.7-1.6 2.2-2.6 3.8-2.6-1.3.6-2.3 1.6-2.7 2.8z')}`,
  enemy: `<ellipse ${S} cx="12" cy="13" rx="7" ry="8.5" fill="#E83C43"/><path d="M7.5 9.5l3 1.5M16.5 9.5l-3 1.5" stroke="${INK}" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="14.2" r="3" fill="#FF7626" stroke="${INK}" stroke-width="1.6"/><path d="M9 18.5c2 1 4 1 6 0" stroke="${INK}" stroke-width="1.6" fill="none" stroke-linecap="round"/>`,
};

export function icon(name, cls = '') {
  const p = PATHS[name];
  if (!p) return '';
  return `<svg class="svg-ico ${cls}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${p}</svg>`;
}

/** Troca todos os <i data-icon="..."> dentro de root pelo SVG correspondente. */
export function hydrateIcons(root = document) {
  for (const el of root.querySelectorAll('[data-icon]')) {
    if (el.dataset.hydrated) continue;
    el.innerHTML = icon(el.dataset.icon);
    el.dataset.hydrated = '1';
  }
}

export const ICON_NAMES = Object.keys(PATHS);
