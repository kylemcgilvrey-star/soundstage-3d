// Follows your head with the camera. The picture is looked at in head-worker.js, on this PC, and thrown away.
// Directions here are [left, up, front]. A "head" matrix turns a direction as your seat sees it into one as your head sees it.
const RAD = Math.PI / 180, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = a => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

// Roughly how many degrees lie between two head matrices.
export const apart = (a, b) => { let s = 0; for (let i = 0; i < 3; i++) for (let k = 0; k < 3; k++) s += (a[i][k] - b[i][k]) ** 2; return Math.sqrt(s / 2) / RAD; };
// From degrees: yaw to the left, pitch up, roll towards the right shoulder.
export function headMatrix({ yaw = 0, pitch = 0, roll = 0 }) {
  const cy = Math.cos(yaw * RAD), sy = Math.sin(yaw * RAD), cp = Math.cos(pitch * RAD), sp = Math.sin(pitch * RAD), cr = Math.cos(roll * RAD), sr = Math.sin(roll * RAD), front = [sy * cp, sp, cy * cp], l0 = [cy, 0, -sy], u0 = [-sy * sp, cp, -cy * sp];
  return [l0.map((v, i) => v * cr + u0[i] * sr), u0.map((v, i) => v * cr - l0[i] * sr), front];
}
export function headAngles([left, , front]) {
  const yaw = Math.atan2(front[0], front[2]), pitch = Math.asin(Math.max(-1, Math.min(1, front[1]))), l0 = [Math.cos(yaw), 0, -Math.sin(yaw)], u0 = cross(front, l0); return { yaw: yaw / RAD, pitch: pitch / RAD, roll: Math.atan2(dot(left, u0), dot(left, l0)) / RAD };
}

// Steady when you hold still, quick when you move (the "one euro" filter), and it looks slightly ahead to make up for the camera's delay.
const LEAD = .045;
class Smooth {
  next(v, dt) {
    if (this.v === undefined) { this.v = this.raw = v; this.speed = 0; return v; } const k = f => 1 - Math.exp(-2 * Math.PI * f * dt); this.speed += ((v - this.raw) / dt - this.speed) * k(3); this.raw = v; this.v += (v - this.v) * k(.9 + .09 * Math.abs(this.speed));
    const s = Math.abs(this.speed), sure = Math.min(1, Math.max(0, (s - 12) / 30)); return this.v + this.speed * LEAD * sure;
  }
}

// Turns the camera's readings into how far your head is turned from its resting position.
export class HeadFollower {
  constructor({ amount = 1, flip = false } = {}) { this.amount = amount; this.flip = flip; this.recentre(); this.out = { yaw: 0, pitch: 0, roll: 0 }; }
  recentre() { this.rest = null; this.sum = null; this.count = 0; this.axes = [new Smooth(), new Smooth(), new Smooth()]; }
  // m: the face's 4 by 4 matrix from the camera (columns first), or null if no face was found. t: seconds.
  update(m, t) {
    const dt = Math.min(.2, Math.max(.004, t - (this.t ?? t - .033))); this.t = t;
    if (!m) {      // lost, perhaps because you looked far to the side: hold on, then ease back to the front
      const gone = t - (this.seen ?? t); if (gone > 2.5) { const k = Math.exp(-dt / .5); for (const a in this.out) this.out[a] *= k; this.axes = [new Smooth(), new Smooth(), new Smooth()]; } return { ...this.out, found: gone < .4 && this.seen !== undefined, ready: !!this.rest };
    }
    this.seen = t; const now = [0, 4, 8].map(i => unit([m[i], m[i + 1], m[i + 2]]));      // where the face's left, up and front point, as the camera sees it
    if (!this.rest) {
      this.sum = this.sum ? this.sum.map((c, i) => c.map((v, k) => v + now[i][k])) : now; if (++this.count < 12) return { ...this.out, found: true, ready: false };
      const front = unit(this.sum[2]), left = unit(cross(this.sum[1], front)); this.rest = [left, cross(front, left), front];
    }
    const a = headAngles(now.map(v => this.rest.map(r => dot(r, v)))); if (this.flip) { a.yaw *= -1; a.roll *= -1; }
    const v = [a.yaw, a.pitch, a.roll].map((x, i) => this.axes[i].next(x, dt)); this.out = { yaw: Math.max(-170, Math.min(170, v[0] * this.amount)), pitch: Math.max(-85, Math.min(85, v[1])), roll: v[2] }; return { ...this.out, found: true, ready: true };
  }
}

// Every camera, real ones first. Phone and virtual cameras often show an empty picture until their own program runs.
const VIRTUAL = /iriun|droidcam|epoccam|camo|ivcam|virtual|obs|manycam|xsplit|splitcam|snap camera|ndi/i;
export const cameras = async () => { const all = (await navigator.mediaDevices.enumerateDevices().catch(() => [])).filter(d => d.kind === 'videoinput' && d.deviceId), late = d => +VIRTUAL.test(d.label); return all.sort((a, b) => late(a) - late(b)); };
const REASONS = { NotFoundError: 'No camera was found. Connect one and try again.', NotAllowedError: 'Windows is not letting apps use the camera. Allow “desktop apps” in the camera privacy settings, then try again.', NotReadableError: 'The camera is busy. Close the other program that is using it, then try again.' };
// Opens the camera you picked, and only that one. With none picked, or if it is unplugged, the first one that opens.
// Asks for the camera with "exact": with "ideal" the browser may hand over a different one.
async function openStream(deviceId) {
  const list = await cameras(), mine = list.find(d => d.deviceId === deviceId), ask = id => navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 }, ...(id ? { deviceId: { exact: id } } : {}) } }); let err;
  for (const d of mine ? [mine] : list.length ? list : [{}]) try { return await ask(d.deviceId); } catch (e) { err ||= e; if (e.name === 'NotAllowedError') break; }
  throw Object.assign(new Error((mine ? mine.label + ': ' : '') + (REASONS[err.name] || 'The camera could not be opened. ' + err.message)), { privacy: err.name === 'NotAllowedError' });
}
// Opens the camera and calls onPose about 30 times a second. Rejects with a message meant for people.
export async function openCamera(deviceId, onPose, onEnd) {
  const stream = await openStream(deviceId);
  const track = stream.getVideoTracks()[0], worker = new Worker(new URL('./head-worker.js', import.meta.url)); let open = true;
  const close = () => { open = false; worker.terminate(); track.onended = null; stream.getTracks().forEach(t => t.stop()); };
  try {
    await new Promise((ok, no) => {
      const late = setTimeout(() => no(new Error('The face finder took too long to start.')), 40000); worker.onerror = e => { e.preventDefault(); clearTimeout(late); no(new Error('The face finder could not start. ' + (e.message || ''))); if (open) onEnd(e.message); };
      worker.onmessage = ({ data: d }) => { if (d.ready) { clearTimeout(late); ok(); } else if (d.error) { clearTimeout(late); no(new Error('The face finder could not start. ' + d.error)); if (open) onEnd(d.error); } else if (open) onPose(d.face, d.t, d.ms); };
      const { readable } = new MediaStreamTrackProcessor({ track, maxBufferSize: 1 }); worker.postMessage({ readable }, [readable]);
    });
  } catch (e) { open = false; close(); throw e; }
  track.onended = () => { if (open) onEnd(); }; return { stream, close, name: track.label, id: track.getSettings().deviceId };
}
