// Small line drawings for the in-game display and the shop. One pen: 24 units square, two thick, round ends.
const P = {
  hp: '<path d="M9.2 3.5h5.6v5.7h5.7v5.6h-5.7v5.7H9.2v-5.7H3.5V9.2h5.7z"/>',
  med: '<rect x="3" y="7.5" width="18" height="12" rx="2"/><path d="M9 7.5V5h6v2.5M12 10.7v5.6M9.2 13.5h5.6"/>',
  plate: '<path d="M12 3l7.5 2.8V12c0 4.6-3.2 7.6-7.5 9-4.3-1.4-7.5-4.4-7.5-9V5.8z"/>',
  frag: '<circle cx="10.5" cy="14.5" r="6.3"/><path d="M8.5 8.4V4.8h4v3.6M12.5 5.3h3.6l2.7 4.4"/>',
  smoke: '<rect x="6.5" y="8.5" width="8.5" height="12.5" rx="1.5"/><path d="M8.7 8.5V5h4v3.5M12.7 5.4h3.4l2.2 4M6.5 13h8.5M6.5 16.7h8.5"/>',
  charge: '<rect x="3" y="9.5" width="18" height="10.5" rx="1.5"/><path d="M8.2 9.5V20M15.8 9.5V20M12 9.5V7c0-2.4 3.4-1.6 3.4-4"/>',
  food: '<ellipse cx="12" cy="6.3" rx="7" ry="2.8"/><path d="M5 6.3v11.4c0 1.6 3.1 2.8 7 2.8s7-1.2 7-2.8V6.3M5 12c0 1.6 3.1 2.8 7 2.8s7-1.2 7-2.8"/>',
  water: '<path d="M12 3.2c3.6 4.3 6 7.5 6 10.9a6 6 0 0 1-12 0c0-3.4 2.4-6.6 6-10.9z"/>',
  warm: '<path d="M9.4 13.8V5.6a2.6 2.6 0 0 1 5.2 0v8.2a4.4 4.4 0 1 1-5.2 0zM12 9.5v7.6"/>',
  bags: '<rect x="2.5" y="13" width="9" height="6.5" rx="3"/><rect x="12.5" y="13" width="9" height="6.5" rx="3"/><rect x="7.5" y="5" width="9" height="6.5" rx="3"/>',
  wall: '<rect x="3" y="5" width="18" height="14" rx="1"/><path d="M3 12h18M9 5v14M15 5v14"/>',
  ammo: '<path d="M4 20V10.5C4 7 5.2 4.6 6.2 4c1 .6 2.2 3 2.2 6.5V20zM10 20v-9.500c0-3.500 1.200-5.900 2.200-6.500 1 .6 2.200 3 2.200 6.500V20zM16 20v-9.500c0-3.500 1.200-5.900 2.200-6.500 1 .6 2.200 3 2.200 6.500V20z"/>',
  gun: '<path d="M2.500 8.500h19v3.300h-7l-1.200 3.200h-3.500L8.600 19.500H5l1.700-7.700H2.500z"/>',
  car: '<path d="M2.800 16.500v-4.300l3-1L8 7h6.800l3 4.200 3.400 1v4.300M9.500 16.500h5"/><circle cx="7" cy="16.800" r="2.300"/><circle cx="17" cy="16.800" r="2.300"/>',
  heli: '<path d="M4 4.500h15M11.500 4.500V8M5 14c0-3.600 2.700-6 6.500-6 3.300 0 5 1.800 5.300 3.800l4.700-1v3l-5.500 2.700H8c-2 0-3-1-3-2.500zM6.500 20h10"/>',
  tank: '<path d="M5 12.500h14l2 2.800-2 3.700H5l-2-3.700zM7.500 12.500V8.200h7.200v4.300M14.700 9.800h7"/>',
  wind: '<path d="M12 20.500V4M6 10l6-6 6 6"/>',
};
export const icon = (k) => (P[k] ? `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${P[k]}</svg>` : '');
