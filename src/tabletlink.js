// Lays the pause, settings and manual screens on the tablet that tablet.js draws.
import { quadMatrix } from './tablet.js';

export function initTablet(ui, game) {
  ui.onTablet = () => game.state === 'play' && ['pause', 'settings', 'how'].includes(ui.scr);
  game.remotes ||= { on: null, ray: () => null, damage() {} }; // remote gadgets are not connected yet
  ui.shopOnTab = () => false; // the shop stays on its usual panel
  ui.shopMouse ||= () => {};
  game.defusing ||= () => false;
  ui.tabletAt = (corners, alpha) => {
    const el = ui.screens.firstElementChild;
    if (!el) return;
    const on = corners && ui.onTablet();
    el.style.transformOrigin = '0 0';
    el.style.transform = on ? quadMatrix(innerWidth, innerHeight, corners) : '';
    el.style.opacity = on ? alpha : '';
  };
}
