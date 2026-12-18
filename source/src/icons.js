// ---- icons: 24x24 svg bodies in currentColor, icon(name) returns svg, iconsMount fills [data-ic]
const ICONS = {
  // weapons and items
  shield: '<path d="M12 2l8 3v6c0 5-3.400 9-8 11-4.600-2-8-6-8-11V5z"/>',
  gun: '<path fill-rule="evenodd" d="M12 4a8 8 0 100 16 8 8 0 000-16zm0 2.500a5.500 5.500 0 110 11 5.500 5.500 0 010-11z"/><path d="M11 1h2v6h-2zM11 17h2v6h-2zM1 11h6v2H1zM17 11h6v2h-6z"/><circle cx="12" cy="12" r="1.700"/>',
  mine: '<circle cx="12" cy="12" r="6"/><path d="M11 1h2v5h-2zM11 18h2v5h-2zM1 11h5v2H1zM18 11h5v2h-5zM4.200 5.600l1.400-1.400 3.200 3.200-1.400 1.400zM18.400 4.200l1.400 1.400-3.200 3.200-1.400-1.400zM4.200 18.400l3.200-3.200 1.400 1.400-3.200 3.200zM15.200 16.600l1.400-1.400 3.200 3.200-1.400 1.400z"/>',
  boost: '<path d="M2 5h4.500l6 7-6 7H2l6-7zM11.500 5H16l6 7-6 7h-4.500l6-7z"/>',
  rocket: '<path d="M12 1c3 3 4.500 6.500 4.500 10.500V17h-9v-5.500C7.500 7.500 9 4 12 1zM7 13l-3.500 4v4.500L7 19zM17 13l3.500 4v4.500L17 19zM10 18.500h4L12 23z"/>',
  shell: '<path d="M8.500 22h7v-2.500h-7zM8.500 18h7V9.500c0-3-1.500-5.800-3.500-7.500-2 1.700-3.500 4.500-3.500 7.500z"/>',
  spikes: '<path d="M1.500 21l4-12 4 12zM8 21l4-17 4 17zM14.500 21l4-12 4 12z"/>',
  oil: '<path d="M12 2c4 5 7 8.500 7 12.500a7 7 0 01-14 0C5 10.500 8 7 12 2z"/>',
  ammo: '<path fill-rule="evenodd" d="M3 8h18v13H3zm2.500 2.500v8h13v-8zM8 3h8v3.500H8z"/><path d="M8 12h2v5H8zM11 12h2v5h-2zM14 12h2v5h-2z"/>',
  repair: '<path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6z"/>',
  // car parts
  power: '<path d="M13.500 1L4 14h6.500L9 23l10-13.500h-6.500z"/>',
  tyre: '<path fill-rule="evenodd" d="M12 2a10 10 0 100 20 10 10 0 000-20zm0 5a5 5 0 110 10 5 5 0 010-10z"/><circle cx="12" cy="12" r="2"/>',
  spring: '<path d="M6 2h12v2.200H6zM6 19.800h12V22H6zM7 5.200l10 2.300v2.200L7 7.400zM7 9.800l10 2.300v2.200L7 12zM7 14.400l10 2.300v2.200L7 16.600z"/>',
  speed: '<path fill-rule="evenodd" d="M12 4a10 10 0 00-8.700 15h17.400A10 10 0 0012 4zm0 3a7 7 0 016.700 9H5.300A7 7 0 0112 7z"/><path d="M10.800 15.200l5.400-6.200 1.300 1-4.200 7z"/>',
  paint: '<path d="M4 3h12v6H4zM17 5h3.500v7.500h-8V15H14v7H9v-7h1.500v-4.500h8V7H17z"/>',
  // race and shop
  flag: '<path d="M5 2h2.200v20H5zM8.200 3h11.300l-3 4.500 3 4.500H8.200z"/>',
  players: '<circle cx="8.500" cy="7.500" r="4"/><path d="M1 20.500c0-5 3-7.500 7.500-7.500s7.500 2.500 7.500 7.500z"/><path d="M14.300 10.900a4 4 0 100-6.800 6.500 6.500 0 010 6.800zM15.600 13.200c2 1.500 3.200 4 3.200 7.300H23c0-4.700-2.700-7.300-7.400-7.300z"/>',
  gear: '<path fill-rule="evenodd" d="M10.0 4.7L10.2 1.4L13.8 1.4L14.0 4.7L15.7 5.4L18.2 3.2L20.8 5.8L18.6 8.3L19.3 10.0L22.6 10.2L22.6 13.8L19.3 14.0L18.6 15.7L20.8 18.2L18.2 20.8L15.7 18.6L14.0 19.3L13.8 22.6L10.2 22.6L10.0 19.3L8.3 18.6L5.8 20.8L3.2 18.2L5.4 15.7L4.7 14.0L1.4 13.8L1.4 10.2L4.7 10.0L5.4 8.3L3.2 5.8L5.8 3.2L8.3 5.4zM12 8.200a3.800 3.800 0 100 7.600 3.800 3.800 0 000-7.600z"/>',
  trophy: '<path d="M7 2h10v7a5 5 0 01-10 0zM2 4h4v2H4v2a2 2 0 002 2v2a4 4 0 01-4-4zM18 4h4v4a4 4 0 01-4 4v-2a2 2 0 002-2V6h-2zM11 14h2v4.500h-2zM7 19h10v3H7z"/>',
  star: '<path d="M12 2l3 6.500 7 .900-5.200 4.800 1.400 7L12 17.700l-6.200 3.500 1.400-7L2 9.400l7-.900z"/>',
  coin: '<path fill-rule="evenodd" d="M12 2a10 10 0 100 20 10 10 0 000-20zm0 3a7 7 0 110 14 7 7 0 010-14z"/><path d="M11 8h2v8h-2z"/>',
  cart: '<path fill-rule="evenodd" d="M1.500 3h4l.900 4H22l-2.600 9.500H8.200L5 5H1.500zm5.400 6l1.200 5.500h9.800L19.400 9z"/><circle cx="10" cy="20" r="2"/><circle cx="17.500" cy="20" r="2"/>',
  lock: '<path fill-rule="evenodd" d="M7 10V7a5 5 0 0110 0v3h2v12H5V10zm2 0h6V7a3 3 0 00-6 0z"/>',
  check: '<path d="M3 12.500l2.500-2.500 4 4 9-9L21 7.500 9.500 19z"/>',
  close: '<path d="M5.500 3.500L12 10l6.500-6.500 2 2L14 12l6.500 6.500-2 2L12 14l-6.500 6.500-2-2L10 12 3.500 5.500z"/>',
  left: '<path d="M15 3l2.500 2.500L11 12l6.500 6.500L15 21l-9-9z"/>',
  right: '<path d="M9 3L6.500 5.500 13 12l-6.500 6.500L9 21l9-9z"/>',
  sound: '<path d="M3 9h4l6-5v16l-6-5H3zM15.500 8a5 5 0 010 8v-2.300a2.800 2.800 0 000-3.400z"/>',
  coffee: '<path fill-rule="evenodd" d="M3 9h14v1.500h1.500a3.500 3.500 0 010 7H16.700A6 6 0 0111.500 21h-3A5.500 5.500 0 013 15.500zm14 3.500v3h1.500a1.500 1.500 0 000-3z"/><path d="M6 2h2v5H6zM9.500 2h2v5h-2zM13 2h2v5h-2z"/>',
  install: '<path d="M10.700 3h2.600v9.600l3.600-3.600 1.800 1.800L12 17.500l-6.700-6.700 1.800-1.800 3.600 3.600zM4 18.500h16V21H4z"/>',
  down: '<path d="M3 9l2.500-2.500L12 13l6.500-6.500L21 9l-9 9z"/>',
  up: '<path d="M3 15l2.500 2.500L12 11l6.500 6.500L21 15l-9-9z"/>',
  hand: '<path fill-rule="evenodd" d="M12 2a10 10 0 100 20 10 10 0 000-20zm0 2.500a7.500 7.500 0 110 15 7.500 7.500 0 010-15zM9 7h3.800a3.400 3.400 0 010 6.800H11.300V17H9zm2.300 2.200v2.400h1.400a1.200 1.200 0 000-2.400z"/>',
  cam: '<path fill-rule="evenodd" d="M2 6h5l1.500-2.500h7L17 6h5v14H2zm10 2.500a4.500 4.500 0 100 9 4.500 4.500 0 000-9z"/>',
  pause: '<path d="M6 4h4.200v16H6zM13.800 4H18v16h-4.200z"/>',
  play: '<path d="M7 4.500v15l12.500-7.500z"/>',
  music: '<path d="M9 3h11v3.500h-9V17.500a3.500 3.500 0 11-2-3.200z"/>',
};
const icon = (name) => '<svg viewBox="0 0 24 24" aria-hidden="true">' + (ICONS[name] || '') + '</svg>';
function iconsMount(root = document) { for (const e of root.querySelectorAll('[data-ic]')) if (!e.firstChild) e.innerHTML = icon(e.dataset.ic); }
iconsMount();
