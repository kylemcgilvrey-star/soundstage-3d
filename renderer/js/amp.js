// How loud everything really is, and what that does: to the speakers, which strain, heat up and distort when pushed, and to your
// hearing, which loses the bass first when it gets quiet.
import { powerOf, TYPES } from './speakers.js'; import { subDesign } from './sub.js';
export const USUAL = 80;      // dB at your seat for a full surround setup in a living room, with the amp at 0
// The loudest peak a speaker can make, in dB at one metre, and how much it loses from its coil getting hot (Sound on Sound measured 3 to 5 dB for small ones).
const LIMIT = { monitor: [110, 3], monitor8: [116, 2.9], nearfield: [111, 3.5], book: [111, 3.8], tower: [116, 3.2], sat: [108, 4.9], centre: [113, 3.3], ceiling: [107, 4.5], sub: [118, 3.3], horn: [132, 2.5], radio: [97, 5], array: [151, 2], array8: [147, 2] };
export const limitOf = s => { const [max, heat] = LIMIT[s.type] || LIMIT.monitor; return { max: max + (s.type === 'sub' ? subDesign(s).loud : 0), heat }; };
// What a speaker's own volume and the amp ask of it. A full-scale peak from an ordinary recording is 101 dB at a metre from a floor tower.
export const askedOf = (s, amp = 0) => 101 + powerOf(s) + (s.fit || 0) + s.vol + amp;
// The share of its limit that the peaks reach: 1 is all it has got.
export const strain = (s, amp) => 10 ** ((askedOf(s, amp) - limitOf(s).max) / 20);
export const driveOf = (s, amp) => ({ drive: strain(s, amp), low: Math.max(30, (s.hp || TYPES[s.type].hp) * 1.3), heat: limitOf(s).heat });

// Headphones can't safely play a concert at its true level, and nobody would hear a whisper-quiet room. So the real changes in level are kept up to a point.
// Beyond that they are hinted at in the way your ears would notice them: `hidden` is the part you don't get as plain volume.
export const heardAt = level => { const d = level - USUAL; return d > 0 ? 5 * (1 - Math.exp(-d / 5)) : d > -18 ? d : -18 + (d + 18) * .6; };
export const hiddenAt = level => level - USUAL - heardAt(level);
// Equal loudness: at low levels deep notes fade much sooner than voices, and at high levels they catch up. Figures follow ISO 226, with the loud side held back.
export const earTone = level => { const h = hiddenAt(level), quiet = Math.max(0, Math.min(1, (USUAL - level) / 40)); return { bass: h > 0 ? Math.min(2.5, h * .12) : Math.max(-10, h * .3 - 4 * quiet), treble: h > 0 ? 0 : Math.max(-3, h * .06 - 1.5 * quiet) }; };
const LIKE = [[35, 'a whisper'], [48, 'a quiet library'], [58, 'soft background music'], [68, 'a conversation'], [77, 'a TV in the evening'], [84, 'music played loud'], [91, 'a home cinema turned up'], [97, 'a bar with a live band'], [104, 'a concert'], [112, 'the front row at a big concert'], [999, 'too loud to be safe in real life']];
export const likeAt = level => LIKE.find(([to]) => level < to)[1];
