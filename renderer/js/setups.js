import { dealParts } from './feeds.js'; import { item, settle, seatOn } from './furniture.js';
import { face } from './brir.js';
// Speaker models, room looks and ready-made layouts.
export { TYPES } from './speakers.js'; import { stock, TYPES as KINDS } from './speakers.js';
export const COLORS = ['#ff6b57', '#7cd0ff', '#ffd166', '#b6f09c', '#f7a8d8', '#c6b3ff', '#ffb27a', '#8ff0df'];
let n = 0; export const newId = () => 's' + Date.now().toString(36) + (n++).toString(36);
export const speaker = (name, type, x, y, z, o = {}) => ({
  id: newId(), name, type, x, y, z, autoAim: true, yaw: 0, pitch: 0, ...stock(type), vol: 0, fit: 0, delay: 0, flip: false, mute: false, solo: false,
  eq: [0, 0, 0, 0, 0], feed: 'auto', mix: [1, 1, 1, 1, 1, 1, 1, 1], color: COLORS[0], motion: { kind: 'still', speed: 4, size: 1 }, ...o,
});
export const ROOMS = {
  studio: { name: 'Treated studio', w: 5.4, d: 6.4, h: 2.8, left: 'foam', right: 'foam', front: 'foam', back: 'curtain', floor: 'wood', ceiling: 'tile', echo: .8 },
  living: { name: 'Living room', w: 5.6, d: 6.6, h: 2.6, left: 'curtain', right: 'plaster', front: 'plaster', back: 'plaster', floor: 'carpet', ceiling: 'plaster', echo: .2 },
  cinema: { name: 'Home cinema', w: 6.5, d: 8.5, h: 3.1, left: 'curtain', right: 'curtain', front: 'curtain', back: 'curtain', floor: 'carpet', ceiling: 'tile', echo: .8 },
  screen: { name: 'Quiet screening room', w: 6.5, d: 7.5, h: 2.9, left: 'curtain', right: 'curtain', front: 'curtain', back: 'curtain', floor: 'carpet', ceiling: 'tile', echo: .4 },
  club: { name: 'Club', w: 11, d: 14, h: 4.5, left: 'brick', right: 'brick', front: 'curtain', back: 'seats', floor: 'concrete', ceiling: 'tile', echo: .8 },
  hall: { name: 'Concert hall', w: 18, d: 26, h: 11, left: 'wood', right: 'wood', front: 'wood', back: 'seats', floor: 'seats', ceiling: 'plaster', echo: .9 },
  garage: { name: 'Concrete garage', w: 6, d: 7, h: 2.7, left: 'concrete', right: 'concrete', front: 'concrete', back: 'plaster', floor: 'concrete', ceiling: 'plaster', echo: .4 },
  open: { name: 'Open air', w: 14, d: 14, h: 6, left: 'open', right: 'open', front: 'open', back: 'open', floor: 'carpet', ceiling: 'open', echo: 1 },
};
export const emptyRoom = k => { const { name, ...room } = ROOMS[k]; return { ...room, key: 'E:' + k }; };
// Which room this is, so that each one can be kept the way you left it. Rooms from before 1.13 are recognised by their size and walls. Any other is your own.
export const roomKey = r => { if (r.key) return r.key; const same = o => ['w', 'd', 'h', 'left', 'right', 'front', 'back', 'floor', 'ceiling'].every(x => o[x] === r[x]); for (const k in FURNISHED) if (same(FURNISHED[k].make().room)) return 'F:' + k; for (const k in ROOMS) if (same(ROOMS[k])) return 'E:' + k; return 'my'; };
export const isRoomKey = k => k === 'my' || typeof k === 'string' && (/^S:.{1,50}$/.test(k) || k.startsWith('F:') && Object.hasOwn(FURNISHED, k.slice(2)) || k.startsWith('E:') && Object.hasOwn(ROOMS, k.slice(2)));
// Furnished rooms to start from. Each is [size and surfaces, furniture as [kind, x, z, turned by, changes], which seat is yours].
const furnish = (key, name, shell, list, seat) => ({ name, make: () => { const room = { ...shell, key: 'F:' + key, echo: .8, modes: 1, mine: true, items: [] }; room.items = list.map(([k, x, z, yaw = 0, o = {}]) => settle(item(k, x, z, yaw, o), room)); return { room, seat: seatOn(room.items[seat]) }; } });
const home = { left: 'plaster', right: 'plaster', front: 'plaster', back: 'plaster', floor: 'wood', ceiling: 'plaster' };
export const FURNISHED = {
  lounge: furnish('lounge', 'Living room', { w: 5.2, d: 6.1, h: 2.6, ...home }, [['couch', 0, 1.3, 180], ['rug', 0, -.2], ['coffee', 0, .1], ['tvstand', 0, -2.75], ['armchair', -1.9, .3, 115], ['bookshelf', 2.3, 2.4, -90], ['window', -2.6, .4], ['curtains', -2.6, .4, 0, { w: 2.2 }], ['doorway', 2.6, -1.6], ['plant', 2.1, -2.5], ['picture', 0, 3.05]], 0),
  gaming: furnish('gaming', 'Gaming room', { w: 3.4, d: 4, h: 2.45, ...home, floor: 'carpet' }, [['gaming', 0, -.55, 180], ['desk', 0, -1.4], ['bed', 1, 1, 180, { w: 1.2, d: 2 }], ['bookshelf', -1.5, 1.2, 90], ['panel', -1.7, -.7], ['panel', 1.7, -.7], ['window', -.6, 2], ['door', 1.2, -2]], 0),
  bedroom: furnish('bedroom', 'Bedroom', { w: 3.8, d: 4.3, h: 2.5, ...home, floor: 'carpet' }, [['bed', 0, 1, 180], ['cabinet', -1.5, -1.8], ['walltv', .5, -2.1], ['window', 1.9, .2], ['curtains', 1.9, .2], ['door', -1.9, -.8], ['rug', 0, -.7]], 0),
  theatre: furnish('theatre', 'Home theatre', { w: 4.6, d: 6.4, h: 2.6, ...home, floor: 'carpet', ceiling: 'tile' }, [['recliner', 0, .9, 180], ['recliner', -1.05, .9, 180], ['recliner', 1.05, .9, 180], ['walltv', 0, -3.2, 0, { w: 2.6, h: 1.46, y: .7 }], ['panel', -2.3, -.9, 0, { w: 1.2 }], ['panel', 2.3, -.9, 0, { w: 1.2 }], ['trap', -2, -2.9], ['trap', 2, -2.9], ['curtains', 0, 3.2, 0, { w: 4.4 }], ['door', 2.3, 2.3]], 0),
};
export const SURFACE_LABEL = { left: 'Left wall', right: 'Right wall', front: 'Front wall', back: 'Back wall', floor: 'Floor', ceiling: 'Ceiling' };
// az: degrees clockwise from straight ahead. y is height.
const ring = (list, r, me) => list.map(([name, type, az, y, o = {}], i) => { const a = az * Math.PI / 180, d = o.r || r; const { r: _, ...rest } = o; return speaker(name, type, +(me.x + Math.sin(a) * d).toFixed(2), y, +(me.z - Math.cos(a) * d).toFixed(2), { color: COLORS[i % COLORS.length], fit: -KINDS[type].power, ...rest }); });
const make = (roomKey, me, r, list) => () => { const room = emptyRoom(roomKey); const listener = { x: 0, y: 1.2, z: .3, yaw: 0, ...me }; return dealParts({ room, listener, speakers: ring(list, r, listener).map(s => s.motion.kind === 'still' ? face(s, listener) : { ...s, autoAim: 'always' }) }); };
// For films and games: whatever is on the left stays on the left, with speech in the middle and the surroundings behind.
const lr = right => mix => ({ feed: 'custom', mix: right ? [mix[0], mix[1], mix[3], mix[2], mix[5], mix[4], mix[7], mix[6]] : mix }), front = r => lr(r)([.2, .9, .95, 0, .85, 0, .25, 0]), side = r => lr(r)([0, 0, .3, 0, .5, 0, .95, 0]), rear = r => lr(r)([0, 0, .15, 0, .25, 0, 1.05, 0]);
export const LAYOUTS = {
  band: { name: 'Band around you', make: make('living', {}, 2, [['Vocals', 'monitor', 0, 1.25, { feed: 'vocals' }], ['Drums', 'tower', 38, 1, { feed: 'drums' }], ['Bass', 'tower', -38, 1, { feed: 'bass' }], ['Left instruments', 'monitor', -80, 1.3, { feed: 'sideL' }], ['Right instruments', 'monitor', 80, 1.3, { feed: 'sideR' }], ['Ambience left', 'sat', -140, 1.9, { feed: 'roomL' }], ['Ambience right', 'sat', 140, 1.9, { feed: 'roomR' }], ['Subwoofer', 'sub', -17, .23, { r: 2.7, vol: -3 }]]) },
  s51: { name: '5.1 surround', make: make('living', {}, 2.1, [['Front left', 'tower', -30, 1], ['Centre', 'centre', 0, .95], ['Front right', 'tower', 30, 1], ['Surround left', 'book', -112, 1.35], ['Surround right', 'book', 112, 1.35], ['Subwoofer', 'sub', -50, .23, { r: 2.9, vol: -3 }]]) },
  s714: { name: '7.1.4 with height', make: make('cinema', {}, 2.5, [['Front left', 'tower', -30, 1], ['Centre', 'centre', 0, .95], ['Front right', 'tower', 30, 1], ['Side left', 'book', -90, 1.4], ['Side right', 'book', 90, 1.4], ['Rear left', 'book', -142, 1.4], ['Rear right', 'book', 142, 1.4], ['Top front left', 'ceiling', -40, 3.02, { r: 1.9 }], ['Top front right', 'ceiling', 40, 3.02, { r: 1.9 }], ['Top rear left', 'ceiling', -140, 3.02, { r: 1.9 }], ['Top rear right', 'ceiling', 140, 3.02, { r: 1.9 }], ['Subwoofer', 'sub', 12, .23, { r: 3.4, vol: -2 }]]) },
  live: { name: 'Films and games 7.1', make: make('screen', {}, 2.2, [['Front left', 'tower', -30, 1.2, front(0)], ['Centre', 'centre', 0, 1.2, { feed: 'custom', mix: [1.3, .5, .1, .1, 0, 0, 0, 0] }], ['Front right', 'tower', 30, 1.2, front(1)], ['Side left', 'book', -95, 1.2, side(0)], ['Side right', 'book', 95, 1.2, side(1)], ['Rear left', 'book', -142, 1.2, rear(0)], ['Rear right', 'book', 142, 1.2, rear(1)], ['Subwoofer', 'sub', 12, .23, { r: 2.2 }]]) },
  stereo: { name: 'Studio stereo', make: make('studio', { z: .1 }, 1.6, [['Left', 'monitor', -30, 1.2, { feed: 'left' }], ['Right', 'monitor', 30, 1.2, { feed: 'right' }]]) },
  quad: { name: 'Four corners', make: make('living', {}, 2.4, [['Front left', 'monitor', -45, 1.2], ['Front right', 'monitor', 45, 1.2], ['Rear left', 'monitor', -135, 1.2], ['Rear right', 'monitor', 135, 1.2]]) },
  dome: { name: 'Dome', make: make('cinema', { z: 0 }, 2.4, [...[0, 60, 120, 180, 240, 300].map((a, i) => ['Ring ' + (i + 1), 'monitor', a, 1.2]), ...[45, 135, 225, 315].map((a, i) => ['Top ' + (i + 1), 'sat', a, 2.7, { r: 1.5 }]), ['Subwoofer', 'sub', 25, .23, { r: 3, vol: -2 }]]) },
  concert: { name: 'Live concert', make: make('hall', { z: 5 }, 9, [['Stage left', 'horn', -32, 3.2, { vol: 10 }], ['Stage right', 'horn', 32, 3.2, { vol: 10 }], ['Centre fill', 'horn', 0, 2, { vol: 7 }], ['Hall left', 'book', -110, 3, { r: 6, vol: 5, feed: 'roomL' }], ['Hall right', 'book', 110, 3, { r: 6, vol: 5, feed: 'roomR' }], ['Subwoofer', 'sub', 8, .5, { r: 9, vol: 9 }]]) },
  orbit: { name: 'Orbiting vocals', make: make('studio', { z: 0 }, 1.8, [['Left', 'monitor', -40, 1.2, { feed: 'sideL' }], ['Right', 'monitor', 40, 1.2, { feed: 'sideR' }], ['Circling voice', 'sat', 0, 1.5, { feed: 'vocals', motion: { kind: 'circle', speed: 5, size: 1 } }], ['Drums behind', 'monitor', 180, 1, { feed: 'custom', mix: [0, 1, 1, 1, 0, 0, 0, 0] }], ['Air left', 'sat', -110, 2.2, { feed: 'roomL' }], ['Air right', 'sat', 110, 2.2, { feed: 'roomR' }], ['Subwoofer', 'sub', 0, .23, { r: 2.4, vol: -3 }]]) },
};
export const fresh = () => ({ version: 2, raw: false, space: 40, trueTone: false, layout: LAYOUTS.band.name, ...LAYOUTS.band.make(), song: { vocals: 0, instruments: 0, drums: 0, ambience: 0, bassline: 0, bass: 0, clarity: 0, highs: 0, cutoff: 0 }, phones: { ears: 'studio', head: 100, strength: 140, fix: false, model: '', bass: 0, treble: 0 }, volume: 80, level: true, autoGain: 1, compare: false });
