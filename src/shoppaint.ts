/** Painted window displays and glass lettering, one pair per trade. Drawn to scale: 6.4 m wide, 3.2 m high, a door is 2.1 m and a person 1.75 m. */
export const KINDS = ['cafe', 'bar', 'restaurant', 'bakery', 'clothes', 'shoes', 'pharmacy', 'optician', 'hair', 'market', 'bank', 'books', 'office', 'tech', 'hotel', 'bike', 'jewel', 'wine', 'butcher', 'tools'] as const;
export type Kind = (typeof KINDS)[number];
export const WIDE = 6.4, HIGH = 3.2;
type G = CanvasRenderingContext2D;
const LOOK: Record<Kind, { frame: string; ink: string }> = {
  cafe: { frame: '#3a2a20', ink: '#f6e7cf' }, bar: { frame: '#1d2326', ink: '#ffcf7a' }, restaurant: { frame: '#4a2f25', ink: '#fff3df' }, bakery: { frame: '#8a5a33', ink: '#fff1d6' },
  clothes: { frame: '#23272b', ink: '#ffffff' }, shoes: { frame: '#2b2f33', ink: '#ffffff' }, pharmacy: { frame: '#dfe6e3', ink: '#1f9d58' }, optician: { frame: '#e6e8ea', ink: '#1b5f8c' },
  hair: { frame: '#26262a', ink: '#f4c9c4' }, market: { frame: '#e9ece8', ink: '#d1372c' }, bank: { frame: '#c9ced1', ink: '#1d4f91' }, books: { frame: '#6b2f2a', ink: '#fff0d8' },
  office: { frame: '#8e979b', ink: '#e9eef0' }, tech: { frame: '#1b1f24', ink: '#7fd0ff' }, hotel: { frame: '#5b4a35', ink: '#f2d9a4' }, bike: { frame: '#23392f', ink: '#d9f27a' },
  jewel: { frame: '#1f2030', ink: '#ecd394' }, wine: { frame: '#3c1d27', ink: '#f3dcb4' }, butcher: { frame: '#e8e3dc', ink: '#b3282d' }, tools: { frame: '#d8dadb', ink: '#e0701a' },
};
export const frameOf = (k: Kind) => LOOK[k].frame;

const disc = (g: G, x: number, y: number, r: number, c: string, ry = r) => { g.fillStyle = c; g.beginPath(); g.ellipse(x, y, r, ry, 0, 0, 7); g.fill(); };
const bar = (g: G, x: number, y: number, w: number, h: number, c: string) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
const line = (g: G, pts: number[], w: number, c: string) => { g.strokeStyle = c; g.lineWidth = w; g.lineCap = g.lineJoin = 'round'; g.beginPath(); for (let i = 0; i < pts.length; i += 2) i ? g.lineTo(pts[i], pts[i + 1]) : g.moveTo(pts[i], pts[i + 1]); g.stroke(); };
const shape = (g: G, pts: number[], c: string | CanvasGradient) => { g.fillStyle = c; g.beginPath(); for (let i = 0; i < pts.length; i += 2) i ? g.lineTo(pts[i], pts[i + 1]) : g.moveTo(pts[i], pts[i + 1]); g.closePath(); g.fill(); };
const F = HIGH; // the floor, in canvas metres from the top

/** A dressed figure, 1.75 m tall. */
function figure(g: G, x: number, coat: string, legs: string, skin: string, dress = false) {
  const y = F - 0.18; disc(g, x, y - 1.62, 0.1, skin, 0.13); bar(g, x - 0.04, y - 1.52, 0.08, 0.1, skin);
  if (dress) shape(g, [x - 0.19, y - 1.42, x + 0.19, y - 1.42, x + 0.13, y - 1.02, x + 0.33, y - 0.45, x - 0.33, y - 0.45, x - 0.13, y - 1.02], coat);
  else { shape(g, [x - 0.23, y - 1.42, x + 0.23, y - 1.42, x + 0.19, y - 0.82, x - 0.19, y - 0.82], coat); shape(g, [x - 0.18, y - 0.84, x + 0.18, y - 0.84, x + 0.16, y, x + 0.04, y, x, y - 0.7, x - 0.04, y, x - 0.16, y], legs); }
  line(g, [x - 0.22, y - 1.36, x - 0.3, y - 1.08, x - 0.24, y - 0.84], 0.085, coat); line(g, [x + 0.22, y - 1.36, x + 0.31, y - 1.08, x + 0.27, y - 0.84], 0.085, coat);
  if (dress) { line(g, [x - 0.08, y - 0.46, x - 0.08, y], 0.07, skin); line(g, [x + 0.08, y - 0.46, x + 0.08, y], 0.07, skin); }
}

/** What stands just behind the glass. */
export function display(g: G, k: Kind) {
  if (k !== 'clothes' && k !== 'bike') return; // the rest is real furniture, see shoprooms.ts
  switch (k) {
    case 'clothes': figure(g, 0.8, '#b8323f', '#22262b', '#e9dccb'); figure(g, 1.75, '#2f5d73', '', '#e9dccb', true); figure(g, 2.75, '#d8c7a5', '#4b4038', '#e9dccb'); figure(g, 3.9, '#e7b7b0', '', '#e9dccb', true); break;
    case 'bike': { const y = F - 0.4; for (const [x, c] of [[1.2, '#d94834'], [3.4, '#2f7fae']] as const) { for (const d of [-0.52, 0.52]) { g.strokeStyle = '#191c1e'; g.lineWidth = 0.05; g.beginPath(); g.arc(x + d, y, 0.34, 0, 7); g.stroke(); g.lineWidth = 0.008; for (let i = 0; i < 9; i++) line(g, [x + d, y, x + d + Math.cos(i * 0.7) * 0.33, y + Math.sin(i * 0.7) * 0.33], 0.008, '#9aa3a7'); } line(g, [x - 0.52, y, x - 0.12, y, x + 0.36, y - 0.52, x - 0.24, y - 0.5, x - 0.12, y], 0.05, c); line(g, [x - 0.52, y, x - 0.24, y - 0.5, x - 0.27, y - 0.64], 0.045, c); line(g, [x + 0.52, y, x + 0.34, y - 0.66, x + 0.48, y - 0.7], 0.045, '#22282b'); bar(g, x - 0.4, y - 0.68, 0.26, 0.05, '#22282b'); } break; }
  }
}

/** Frame, door and the painting on the glass. */
export function glasswork(g: G, k: Kind) {
  const L = LOOK[k], w = 0.07, ink = L.ink, D = 5.12; g.clearRect(0, 0, WIDE, HIGH);
  // painted ornament: a soft band and the sign of the trade
  g.globalAlpha = 0.9; g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.globalAlpha = 0.8; emblem(g, k, 4.45, F - 1.75, ink); g.globalAlpha = 1;
  g.globalAlpha = 0.28; for (let x = 0.12; x < 5; x += 0.16) disc(g, x, F - 0.36, 0.035, '#fff'); g.globalAlpha = 1; // dots so nobody walks into the glass
  // opening hours by the door
  bar(g, D + 0.3, F - 1.62, 0.26, 0.34, '#fbfaf5'); for (let i = 0; i < 6; i++) bar(g, D + 0.33, F - 1.57 + i * 0.045, i ? 0.19 - (i % 3) * 0.03 : 0.12, 0.016, i ? '#7b8488' : '#2a3134');
  // frame: posts, transom at door height, sill, door leaf 0.95 by 2.1 m with a handle at hip height
  const f = L.frame; bar(g, 0, 0, WIDE, 0.1, f); for (const x of [0, 2.5, 5.05, WIDE - w]) bar(g, x, 0, w, HIGH, f); bar(g, 0, HIGH - 2.18, WIDE, 0.045, f); bar(g, 0, F - 0.2, D, 0.2, f); bar(g, 0, F - 0.21, D, 0.015, '#ffffff55');
  bar(g, D, F - 2.12, 1.21, 0.06, f); bar(g, D, F - 2.12, 0.08, 2.12, f); bar(g, D + 1.12, F - 2.12, 0.09, 2.12, f); bar(g, D, F - 0.12, 1.2, 0.12, f); line(g, [D + 0.17, F - 1.28, D + 0.17, F - 0.82], 0.035, '#d5d9da');
}
function emblem(g: G, k: Kind, x: number, y: number, c: string) {
  g.strokeStyle = c; g.fillStyle = c; g.lineWidth = 0.028; g.lineCap = 'round'; const arc = (a: number, b: number, r: number, s: number, e: number) => { g.beginPath(); g.arc(x + a, y + b, r, s, e); g.stroke(); }, L = (...p: number[]) => line(g, p.map((v, i) => v + (i % 2 ? y : x)), 0.028, c);
  if (k === 'cafe') { g.beginPath(); g.arc(x, y, 0.17, 0, Math.PI); g.fill(); arc(0.19, 0.05, 0.06, -1.5, 1.5); L(-0.26, 0.22, 0.26, 0.22); for (const d of [-0.08, 0.05]) { g.beginPath(); g.moveTo(x + d, y - 0.05); g.bezierCurveTo(x + d - 0.08, y - 0.14, x + d + 0.08, y - 0.18, x + d, y - 0.28); g.stroke(); } }
  else if (k === 'bakery') { L(0, 0.25, 0, -0.25); for (let i = 0; i < 5; i++) for (const s of [-1, 1]) disc(g, x + s * 0.075, y - 0.2 + i * 0.085, 0.032, c, 0.055); }
  else if (k === 'pharmacy') { bar(g, x - 0.07, y - 0.22, 0.14, 0.44, c); bar(g, x - 0.22, y - 0.07, 0.44, 0.14, c); }
  else if (k === 'optician') { arc(-0.17, 0, 0.13, 0, 7); arc(0.17, 0, 0.13, 0, 7); L(-0.04, 0, 0.04, 0); }
  else if (k === 'hair') { L(-0.16, -0.22, 0.1, 0.12); L(0.16, -0.22, -0.1, 0.12); arc(-0.13, 0.17, 0.06, 0, 7); arc(0.13, 0.17, 0.06, 0, 7); }
  else if (k === 'bar' || k === 'wine') { for (const d of k === 'bar' ? [-0.15, 0.15] : [0]) { shape(g, [x + d - 0.13, y - 0.22, x + d + 0.13, y - 0.22, x + d, y + 0.02], c); L(d, 0, d, 0.2); L(d - 0.09, 0.2, d + 0.09, 0.2); } }
  else if (k === 'restaurant' || k === 'butcher') { L(-0.12, -0.22, -0.12, 0.22); L(-0.19, -0.22, -0.19, -0.08); L(-0.05, -0.22, -0.05, -0.08); L(-0.19, -0.08, -0.05, -0.08); shape(g, [x + 0.09, y - 0.22, x + 0.19, y - 0.12, x + 0.17, y + 0.03, x + 0.09, y + 0.03], c); L(0.1, 0, 0.1, 0.22); }
  else if (k === 'jewel') { shape(g, [x - 0.2, y - 0.06, x - 0.1, y - 0.18, x + 0.1, y - 0.18, x + 0.2, y - 0.06, x, y + 0.2], c); }
  else if (k === 'bike') { arc(-0.17, 0.06, 0.13, 0, 7); arc(0.17, 0.06, 0.13, 0, 7); L(-0.17, 0.06, -0.05, -0.12, 0.1, -0.12, 0.17, 0.06); }
  else if (k === 'hotel') for (let i = -1; i <= 1; i++) { g.beginPath(); for (let j = 0; j < 10; j++) { const r = j % 2 ? 0.04 : 0.095, a = -1.57 + j * 0.628; g.lineTo(x + i * 0.24 + Math.cos(a) * r, y + Math.sin(a) * r); } g.fill(); }
  else if (k !== 'office') { L(-0.2, 0, -0.06, 0.13, 0.2, -0.16); }
}

const ROOM: Record<Kind, [wall: string, floor: string, wood: string]> = {
  cafe: ['#cdb393', '#7a5a3e', '#5d3f2a'], bar: ['#4c4038', '#3a2a22', '#2c1f19'], restaurant: ['#d8c3a5', '#80573a', '#69452f'], bakery: ['#ead9b8', '#a88a66', '#9a6a3c'], clothes: ['#e9e5de', '#b9a78d', '#8d8d8a'], shoes: ['#ddd8ce', '#a18c72', '#7b6a58'], pharmacy: ['#eef3ef', '#c9cfca', '#f5f6f3'],
  optician: ['#eceff0', '#b8b0a4', '#cfd6d8'], hair: ['#e4d7d2', '#8c8480', '#55504e'], market: ['#e8ebe6', '#c3c3bb', '#aeb4b1'], bank: ['#dfe5e9', '#8d979c', '#4a6c93'], books: ['#dccaa9', '#8a6547', '#7b5236'], office: ['#e2e4e1', '#8e9698', '#a78a68'], tech: ['#d5dbe0', '#7f868b', '#31383e'], hotel: ['#cfb891', '#8f7350', '#5f452e'],
  bike: ['#c8cdc6', '#87897f', '#4d574f'], jewel: ['#4a4560', '#3d3448', '#2d2838'], wine: ['#8f6f58', '#5f4433', '#4a2f22'], butcher: ['#f2f0ea', '#bdb6aa', '#d6dadb'], tools: ['#d9d8cf', '#96968f', '#b4642c'],
};
export const colours = (k: Kind) => ({ frame: LOOK[k].frame, ink: LOOK[k].ink, wall: ROOM[k][0], floor: ROOM[k][1] });
