// What the finger closing in hands.js is told about single guns: tilt and yaw of the firing hand, up, back (how deep the web sits), and changes to either hand's start (r, l, p).
export const HOLD = {
  wr30: { tilt: 1.15, sz: 0.05 },
  pm9k: { stock: false, l: { F: [0.42, -0.1, -0.9], N: [0.95, 0, 0.3], at: [-0.06, -0.005, -0.192], thumb: [-0.02, 0.025, -0.244] } },
  ax7: { l: { F: [0.42, -0.1, -0.9], N: [0.95, 0, 0.3], at: [-0.06, -0.035, -0.2], thumb: [-0.02, -0.005, -0.253] } },
  sx10: { cup: true, under: true, stock: false },
  knife: { tilt: -0.25, up: -0.012, back: 0.021, yaw: 0.45, r: { straight: false, spread: [2, 0, -1, -2], sink: 0.006, thumb: [-0.02, -0.02, -0.012] } },
};
