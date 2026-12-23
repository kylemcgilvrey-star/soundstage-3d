// The finishing touches on the 3D picture: soft shading where things meet, smooth edges and film-like colour.
import * as T from '../vendor/three.module.js';
const vert = 'varying vec2 v; void main() { v = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const depthOf = 'uniform sampler2D deep; uniform mat4 inv; uniform vec2 px; vec3 spot(vec2 q) { vec4 p = inv * vec4(vec3(q, texture2D(deep, q).x) * 2. - 1., 1.); return p.xyz / p.w; }';
const AO = `varying vec2 v; uniform mat4 proj; uniform float reach; ${depthOf}
void main() {
  float d = texture2D(deep, v).x; if (d >= 1.) { gl_FragColor = vec4(1.); return; } vec3 p = spot(v);
  vec3 r = spot(v + vec2(px.x, 0.)) - p, l = p - spot(v - vec2(px.x, 0.)), u = spot(v + vec2(0., px.y)) - p, b = p - spot(v - vec2(0., px.y));
  vec3 n = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(u.z) < abs(b.z) ? u : b)); p += n * .004 * max(1., -p.z * .2);
  float turn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) * 6.2831853, dark = 0.;
  for (int i = 0; i < SAMPLES; i++) { float k = (float(i) + .5) / float(SAMPLES), a = turn + float(i) * 2.3999632, z = 1. - k; vec3 q = vec3(cos(a) * sqrt(1. - z * z), sin(a) * sqrt(1. - z * z), z); vec3 t = normalize(abs(n.y) < .9 ? cross(vec3(0., 1., 0.), n) : cross(vec3(1., 0., 0.), n));
    vec3 s = p + (t * q.x + cross(n, t) * q.y + n * q.z) * reach * mix(.08, 1., fract(k * 7.13 + turn * .159)); vec4 c = proj * vec4(s, 1.); vec2 g = c.xy / c.w * .5 + .5; if (g.x < 0. || g.y < 0. || g.x > 1. || g.y > 1.) continue; float z0 = spot(g).z, gap = z0 - s.z; dark += step(.006, gap) * smoothstep(0., 1., reach * 1.4 / max(abs(p.z - z0), .0001)); }
  gl_FragColor = vec4(vec3(1. - dark / float(SAMPLES)), 1.);
}`;
const SMOOTH = `varying vec2 v; uniform sampler2D ao; uniform vec2 way; ${depthOf} void main() { float z = spot(v).z, sum = 0., all = 0.; for (int i = -4; i <= 4; i++) { vec2 q = v + way * float(i); float w = exp(-float(i * i) * .08) * exp(-abs(spot(q).z - z) * 14.); sum += texture2D(ao, q).x * w; all += w; } gl_FragColor = vec4(vec3(sum / all), 1.); }`;
const LAST = `varying vec2 v; uniform sampler2D pic, ao; uniform float power; void main() { vec4 c = texture2D(pic, v); float a = pow(texture2D(ao, v).x, power); vec3 near = mix(vec3(a), vec3(1.), c.rgb * .25 * (1. - a)); vec2 e = v - .5; gl_FragColor = vec4(c.rgb * near * (1. - dot(e, e) * .28), 1.);
  #include <tonemapping_fragment>
  float grey = dot(gl_FragColor.rgb, vec3(.2126, .7152, .0722)); gl_FragColor.rgb = pow(max(vec3(0.), mix(vec3(grey), gl_FragColor.rgb, 1.22)), vec3(1.12)) * 1.04;
  #include <colorspace_fragment>
}`;
export class Picture {
  constructor(r) {
    this.r = r; this.cam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1); const pass = (fragmentShader, uniforms, defines = {}, toneMapped = false) => new T.ShaderMaterial({ vertexShader: vert, fragmentShader, uniforms, defines, depthTest: false, depthWrite: false, toneMapped }), u = v => ({ value: v });
    const base = () => ({ deep: u(null), inv: u(new T.Matrix4()), px: u(new T.Vector2()) }); this.ao = pass(AO, { ...base(), proj: u(new T.Matrix4()), reach: u(.42) }, { SAMPLES: 16 }); this.soft = pass(SMOOTH, { ...base(), ao: u(null), way: u(new T.Vector2()) }); this.last = pass(LAST, { pic: u(null), ao: u(null), power: u(1.5) }, {}, true);
    this.quad = new T.Mesh(new T.PlaneGeometry(2, 2), this.ao); this.quad.frustumCulled = false; this.scene = new T.Scene(); this.scene.add(this.quad);
  }
  size(w, h) {
    if (this.w === w && this.h === h) return; this.free(); this.w = w; this.h = h; const half = [Math.ceil(w / 2), Math.ceil(h / 2)], plain = () => new T.WebGLRenderTarget(...half, { depthBuffer: false });
    this.main = new T.WebGLRenderTarget(w, h, { type: T.HalfFloatType, samples: 4, depthTexture: new T.DepthTexture(w, h) }); this.a = plain(); this.b = plain();
  }
  free() { for (const t of [this.main, this.a, this.b]) { t?.depthTexture?.dispose(); t?.dispose(); } this.w = 0; }
  run(material, to) { this.quad.material = material; this.r.setRenderTarget(to); this.r.render(this.scene, this.cam); }
  draw(scene, cam) {
    const r = this.r, s = r.getDrawingBufferSize(new T.Vector2()); this.size(s.x, s.y); r.setRenderTarget(this.main); r.render(scene, cam); const auto = r.shadowMap.autoUpdate; r.shadowMap.autoUpdate = false;
    for (const m of [this.ao, this.soft]) { m.uniforms.deep.value = this.main.depthTexture; m.uniforms.inv.value.copy(cam.projectionMatrixInverse); m.uniforms.px.value.set(1 / this.w, 1 / this.h); } this.ao.uniforms.proj.value.copy(cam.projectionMatrix); this.run(this.ao, this.a);
    this.soft.uniforms.ao.value = this.a.texture; this.soft.uniforms.way.value.set(2 / this.w, 0); this.run(this.soft, this.b); this.soft.uniforms.ao.value = this.b.texture; this.soft.uniforms.way.value.set(0, 2 / this.h); this.run(this.soft, this.a);
    this.last.uniforms.pic.value = this.main.texture; this.last.uniforms.ao.value = this.a.texture; this.run(this.last, null); r.shadowMap.autoUpdate = auto;
  }
}
