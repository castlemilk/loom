import { artworkRadius as archiveCardRadius, hubClearance as clearance } from './geometry.js'

type Hub = { x: number; y: number };
const cell = (coordinate: number) => Math.floor(coordinate / clearance);
const key = (column: number, row: number) => `${column}:${row}`;

/** Move card centers out of the hub footprints in the published layout. */
export function separateArchiveCards(points: Float32Array, fixed: Uint8Array) {
  const grid = new Map<string, Hub[]>();
  for (let i = 0; i < fixed.length * 4; i += 4) {
    const [x, y, radius] = [points[i], points[i + 1], points[i + 3]];
    if (radius === archiveCardRadius) continue;
    const address = key(cell(x), cell(y));
    const hubs = grid.get(address);
    if (hubs) hubs.push({ x, y });
    else grid.set(address, [{ x, y }]);
  }

  const coveringHub = (x: number, y: number) => {
    const column = cell(x), row = cell(y);
    let nearest: Hub | undefined;
    let distance = Infinity;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (const hub of grid.get(key(column + dx, row + dy)) ?? []) {
          const ax = Math.abs(x - hub.x), ay = Math.abs(y - hub.y);
          if (ax >= clearance || ay >= clearance) continue;
          const squared = ax * ax + ay * ay;
          if (squared < distance) {
            nearest = hub;
            distance = squared;
          }
        }
      }
    }
    return nearest;
  };

  for (let index = 0; index < fixed.length; index++) {
    const i = index * 4;
    if (fixed[index] || points[i + 3] !== archiveCardRadius) continue;
    let x = points[i], y = points[i + 1];
    let hub = coveringHub(x, y);
    if (!hub) continue;
    // Keep the card on its original bearing from the hub. If two centers are
    // identical, choose a repeatable direction from the record order.
    const angle = x === hub.x && y === hub.y ? index * 2.399963 : Math.atan2(y - hub.y, x - hub.x);
    const dx = Math.cos(angle), dy = Math.sin(angle);
    while (hub) {
      const tx = dx === 0 ? Infinity : (hub.x + Math.sign(dx) * clearance - x) / dx;
      const ty = dy === 0 ? Infinity : (hub.y + Math.sign(dy) * clearance - y) / dy;
      const step = Math.min(tx, ty) + 1;
      x += step * dx;
      y += step * dy;
      hub = coveringHub(x, y);
    }
    points[i] = x;
    points[i + 1] = y;
  }
}
