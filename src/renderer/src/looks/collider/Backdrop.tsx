import '@fontsource-variable/unbounded'
import './look.css'
import { useEffect, useRef, useState } from 'react'
import DecryptedText from '../../bits/DecryptedText'
import { getScene, useScene, type Scene } from '../../lib/scene'
import type { HeadlineProps } from '../index'

/**
 * Collider: a control room looking into a chamber. Each project is a body of
 * energy: a ring of light in its colour (the ring is a multi-body take on
 * React Bits' Orb). One WebGL pass draws space, up to four bodies and the
 * collision burst; the bodies are steered from the scene and pinned to real
 * DOM anchors (the logo, the donut, the score) so they follow the layout.
 */

const N = 4

const VERT = `attribute vec2 p; void main(){ gl_Position = vec4(p,0.,1.); }`

const FRAG = `
precision highp float;
uniform vec2 uRes;
uniform float uTime;
uniform vec3 uPos[${N}];   // xy: centre (height units, y up), z: radius
uniform vec4 uCol[${N}];   // rgb, a: brightness
uniform float uStars;      // 0–1 density and glow of the field
uniform float uFloor;      // 0–1 light rising from below
uniform vec3 uHaze;        // ambient tint
uniform vec4 uBurst;       // xy: origin, z: age 0–1, w: strength
uniform vec3 uBurstCol;
uniform float uMark;      // instrument marks: 1 all, <0.9 dashes only, 0 none

float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
vec2 hash2(vec2 p){ return fract(sin(vec2(dot(p, vec2(127.1,311.7)), dot(p, vec2(269.5,183.3)))) * 43758.5453); }

vec3 hash33(vec3 p3){
  p3 = fract(p3 * vec3(0.1031, 0.11369, 0.13787));
  p3 += dot(p3, p3.yxz + 19.19);
  return -1.0 + 2.0 * fract(vec3(p3.x + p3.y, p3.x + p3.z, p3.y + p3.z) * p3.zyx);
}
float snoise3(vec3 p){
  const float K1 = 0.333333333; const float K2 = 0.166666667;
  vec3 i = floor(p + (p.x + p.y + p.z) * K1);
  vec3 d0 = p - (i - (i.x + i.y + i.z) * K2);
  vec3 e = step(vec3(0.0), d0 - d0.yzx);
  vec3 i1 = e * (1.0 - e.zxy);
  vec3 i2 = 1.0 - e.zxy * (1.0 - e);
  vec3 d1 = d0 - (i1 - K2);
  vec3 d2 = d0 - (i2 - K1);
  vec3 d3 = d0 - 0.5;
  vec4 h = max(0.6 - vec4(dot(d0,d0), dot(d1,d1), dot(d2,d2), dot(d3,d3)), 0.0);
  vec4 n = h*h*h*h * vec4(dot(d0, hash33(i)), dot(d1, hash33(i+i1)), dot(d2, hash33(i+i2)), dot(d3, hash33(i+1.0)));
  return dot(vec4(31.316), n);
}

float stars(vec2 p, float cells, float density, float t){
  vec2 g = p * cells;
  vec2 id = floor(g);
  vec2 f = fract(g) - 0.5;
  float h = hash(id);
  if (h > density) return 0.;
  vec2 o = (hash2(id + 7.3) - 0.5) * 0.7;
  float d = length(f - o);
  float mag = pow(hash(id + 3.1), 5.0);
  float tw = 0.7 + 0.3 * sin(t * (0.6 + h * 9.0) + h * 40.0);
  return (exp(-d * d * 520.0) * (0.25 + mag * 1.6) + exp(-d * 14.0) * mag * 0.12) * tw;
}

vec3 body(vec2 p, vec3 ps, vec4 cl, float seed, float t){
  if (cl.a < 0.003 || ps.z < 0.0005) return vec3(0.);
  float r = ps.z;
  vec2 q = p - ps.xy;
  float len = length(q);
  if (len > r * 4.5) return vec3(0.);
  float ang = atan(q.y, q.x);
  vec2 dir = q / max(len, 1e-4);

  float n = snoise3(vec3(dir * 0.62, t * 0.16 + seed * 9.0));
  float rr = r * (1.0 + 0.024 * n);
  float d = len - rr;
  float w = r * 0.016;

  // the ring: a hot hairline with a soft falloff, tighter on the inside
  float core = w / (abs(d) + w);
  float halo = exp(-max(d, 0.) / (r * 0.55)) * 0.32 + exp(-max(d, 0.) / (r * 0.12)) * 0.4;
  float inner = exp(min(d, 0.) / (r * 0.16)) * 0.55 + pow(clamp(len / rr, 0., 1.), 4.0) * 0.16;
  float lum = core * core * 1.25 + (d > 0. ? halo : inner);
  // a body this small reads as a point of light, not a ring
  lum += exp(-len * len / (r * r * 0.5)) * 1.6 * smoothstep(0.03, 0.012, r);

  // colour drifts around the rim
  float sw = cos(ang + t * 0.12 + seed * 3.0) * 0.5 + 0.5;
  vec3 c2 = mix(cl.rgb, cl.gbr, 0.35);
  vec3 c = mix(cl.rgb, c2, sw * 0.55);
  c = mix(c, vec3(1.), core * core * 0.6);

  // a mote travelling the ring
  float oa = t * 0.3 + seed * 2.4;
  vec2 hp = ps.xy + rr * vec2(cos(oa), sin(oa));
  float hd = length(p - hp);
  lum += (r * 0.02) / (hd * hd / (r * 0.06) + r * 0.02) * 0.9 * core;

  // instrument marks: a dashed outer circle and four cardinal ticks
  float mark = 0.;
  if (seed < 1.5) {
    float ro = r * 1.26;
    float dash = step(0.5, fract(ang * 28.647));
    mark = smoothstep(0.0016, 0., abs(len - ro)) * dash * 0.2;
    float card = smoothstep(0.0022, 0.0006, abs(q.y)) * step(0., len - r * 1.2) * smoothstep(r * 1.34, r * 1.33, len);
    mark += card * 0.55 * step(0.9, uMark);
    mark *= smoothstep(0.02, 0.09, r) * min(1., uMark * 1.6);
  }

  return (c * lum + vec3(0.75, 0.82, 1.0) * mark) * cl.a;
}

void main(){
  vec2 frag = gl_FragCoord.xy;
  vec2 p = (frag - 0.5 * uRes) / uRes.y;
  float t = uTime;

  // space: never pure black, lifted toward the top, tinted by what's in the chamber
  float up = smoothstep(-0.6, 0.6, p.y);
  vec3 col = mix(vec3(0.010, 0.011, 0.018), vec3(0.020, 0.024, 0.040), up);
  float neb = snoise3(vec3(p * 1.1 + vec2(t * 0.008, 0.), t * 0.02)) * 0.5 + 0.5;
  float neb2 = snoise3(vec3(p * 2.7 - vec2(0., t * 0.006), 4.0 + t * 0.015)) * 0.5 + 0.5;
  col += uHaze * (neb * neb * 0.07 + neb2 * 0.018);
  col += vec3(0.05, 0.06, 0.11) * neb * neb2 * 0.22;

  // star field, two depths with a hint of drift
  float dens = 0.10 + 0.34 * uStars;
  float s = stars(p + vec2(t * 0.0016, 0.), 46.0, dens, t) + stars(p * 1.9 + vec2(-t * 0.0032, 3.7), 46.0, dens * 0.8, t * 1.3) * 0.55;
  col += vec3(0.82, 0.88, 1.0) * s * (0.4 + 0.55 * uStars);

  // light rising from the floor as the day's work lands
  float fl = exp(-(p.y + 0.5) * 3.6) * uFloor;
  col += (uHaze * 0.5 + vec3(0.03, 0.035, 0.06)) * fl * (0.75 + 0.25 * neb);

  for (int i = 0; i < ${N}; i++) col += body(p, uPos[i], uCol[i], float(i) + 1.0, t);

  // the collision
  if (uBurst.w > 0.001) {
    vec2 q = p - uBurst.xy;
    float len = length(q);
    float a = uBurst.z;
    float ang = atan(q.y, q.x);
    float R = (1.0 - pow(1.0 - a, 3.0)) * 1.5;
    float wv = 0.012 + 0.09 * a;
    float fade = (1.0 - a) * (1.0 - a);
    float shock = exp(-pow((len - R) / wv, 2.0)) * fade;
    float shock2 = exp(-pow((len - R * 0.62) / (wv * 0.5), 2.0)) * fade * 0.45;
    float flash = exp(-a * 4.2);
    float rays = pow(snoise3(vec3(cos(ang) * 9.0, sin(ang) * 9.0, 2.0)) * 0.5 + 0.5, 4.0) * exp(-len * 1.7) * exp(-a * 2.6) * 3.2;
    float corez = exp(-len * len * 26.0) * flash * 1.8 + exp(-len * 3.0) * fade * 0.22;
    vec3 bc = mix(uBurstCol, vec3(1.), 0.35);
    col += (bc * (shock * 1.7 + shock2 + rays) + mix(bc, vec3(1.), 0.6) * corez) * uBurst.w;
  }

  // vignette, then dither so the gradients don't band
  float vig = smoothstep(1.25, 0.2, length(p * vec2(0.82, 1.0)));
  col *= 0.35 + 0.65 * vig;
  col += (hash(frag + fract(t) * 91.7) - 0.5) * 0.014;
  gl_FragColor = vec4(max(col, 0.), 1.);
}
`

interface Body {
  x: number
  y: number
  r: number
  c: [number, number, number]
  b: number
}

const WHITE: [number, number, number] = [0.86, 0.9, 1]
const UP: [number, number, number] = [0.36, 0.92, 0.8]
const DOWN: [number, number, number] = [1, 0.42, 0.48]

const rgb = (hex: string): [number, number, number] => {
  const h = hex.replace('#', '')
  const n = parseInt(h.length === 3 ? h.replace(/./g, '$&$&') : h, 16)
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}

/** Centre and size of an element in shader space (height units, origin centre, y up). */
function anchor(sel: string): { x: number; y: number; w: number; h: number } | null {
  const el = document.querySelector(sel)
  if (!el) return null
  const b = el.getBoundingClientRect()
  if (!b.width) return null
  const H = window.innerHeight
  return { x: (b.left + b.width / 2 - window.innerWidth / 2) / H, y: (H / 2 - (b.top + b.height / 2)) / H, w: b.width / H, h: b.height / H }
}

/** Where every body should be for this scene. */
function layout(s: Scene, t: number, out: Body[]): { stars: number; floor: number; mark: number } {
  const e = s.energy
  const focus = s.color ? rgb(s.color) : WHITE
  const cols = s.colors.slice(0, N).map(rgb)
  for (const b of out) b.b = 0
  let stars = 0.35
  let floor = 0
  let mark = 1

  if (s.phase === 'center') {
    const a = anchor('.center .hero .logo') ?? { x: 0, y: 0.3, w: 0, h: 0 }
    const calm = Math.min(1, Math.max(0, (e - 0.28) / 0.34))
    Object.assign(out[0], { x: a.x, y: a.y - 0.055, r: 0.235 + 0.03 * calm, c: focus, b: 0.34 + 0.6 * calm })
    stars = 0.2
  } else if (s.phase === 'plan' || s.phase === 'review') {
    const a = anchor('.screen .logo') ?? { x: -0.5, y: 0.33, w: 0, h: 0 }
    Object.assign(out[0], { x: a.x, y: a.y, r: Math.max(0.05, a.w * 0.9), c: focus, b: 0.8 })
    stars = 0.25
  } else if (s.phase === 'brief') {
    const a = anchor('.donut') ?? { x: -0.44, y: 0, w: 0.42, h: 0.42 }
    const n = Math.max(1, cols.length)
    for (let i = 0; i < n; i++) {
      const th = t * 0.11 + (i / n) * Math.PI * 2
      const k = n === 1 ? 0 : 0.032
      Object.assign(out[i], { x: a.x + Math.cos(th) * k, y: a.y + Math.sin(th) * k, r: a.w * 0.6 + i * 0.01, c: cols[i] ?? WHITE, b: 0.44 })
    }
    stars = 0.4
    mark = 0.6
  } else if (s.phase === 'today' || s.phase === 'gate') {
    // the bodies wait far off, upper right, closing in as the work lands
    const n = cols.length
    for (let i = 0; i < n; i++) {
      const th = t * 0.05 + (i / Math.max(1, n)) * Math.PI * 2
      const k = 0.07 * (1 - 0.6 * s.progress)
      Object.assign(out[i], { x: 0.0 + Math.cos(th) * k * 1.6, y: 0.355 + Math.sin(th) * k * 0.45, r: 0.018 + 0.012 * s.progress, c: cols[i], b: 0.5 + 0.4 * s.progress })
    }
    stars = 0.3 + 0.7 * s.progress
    floor = 0.25 + 0.75 * s.progress
  } else if (s.phase === 'reveal') {
    if (s.delta === null) {
      // held: everything drawn to one tight point
      const a = anchor('.measuring') ?? { x: 0, y: 0, w: 0, h: 0 }
      const n = Math.max(1, cols.length)
      for (let i = 0; i < n; i++) {
        const th = t * 1.1 + (i / n) * Math.PI * 2
        const k = 0.012 + 0.006 * Math.sin(t * 2.3 + i)
        Object.assign(out[i], { x: a.x + Math.cos(th) * k, y: a.y + 0.11 + Math.sin(th) * k, r: 0.03 + 0.004 * Math.sin(t * 3 + i * 2), c: cols[i] ?? WHITE, b: 1.1 })
      }
      stars = 0.15
    } else {
      // after the burst: one wide, quiet arc the day sits inside
      const c = s.delta >= 0 ? UP : DOWN
      const size = 0.5 + 0.5 * Math.min(1, Math.abs(s.delta) / (s.delta >= 0 ? 1 : 0.5))
      const ax = window.innerWidth / window.innerHeight / 2
      Object.assign(out[0], { x: ax + 0.13, y: 0.74, r: 0.5 + 0.1 * size, c, b: 0.34 + 0.2 * size + Math.max(0, e - 1) * 0.4 })
      mark = 0.6
      stars = 0.55 + 0.45 * size
      floor = 0.2
    }
  } else if (s.phase === 'closed') {
    // embers along the floor
    const n = cols.length || 1
    for (let i = 0; i < n; i++) {
      Object.assign(out[i], { x: (i - (n - 1) / 2) * 0.16 + Math.sin(t * 0.13 + i * 2) * 0.02, y: -0.415 + Math.sin(t * 0.21 + i) * 0.008, r: 0.009, c: cols[i] ?? WHITE, b: 0.75 + 0.25 * Math.sin(t * 0.9 + i * 1.7) })
    }
    stars = 0.5
    floor = 0.35
  } else {
    stars = 0.55
  }
  return { stars, floor, mark }
}

function Chamber() {
  const canvas = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const el = canvas.current!
    const gl = el.getContext('webgl', { antialias: false, premultipliedAlpha: false, powerPreference: 'low-power' })
    if (!gl) return
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!
      gl.shaderSource(s, src)
      gl.compileShader(s)
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(s))
      return s
    }
    const prog = gl.createProgram()!
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT))
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG))
    gl.linkProgram(prog)
    gl.useProgram(prog)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    const loc = gl.getAttribLocation(prog, 'p')
    gl.enableVertexAttribArray(loc)
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0)
    const U = (n: string) => gl.getUniformLocation(prog, n)
    const u = { res: U('uRes'), time: U('uTime'), pos: U('uPos'), col: U('uCol'), stars: U('uStars'), floor: U('uFloor'), haze: U('uHaze'), burst: U('uBurst'), burstCol: U('uBurstCol'), mark: U('uMark') }

    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const mk = (): Body => ({ x: 0, y: 0.3, r: 0.02, c: [...WHITE], b: 0 })
    const cur = Array.from({ length: N }, mk)
    const tgt = Array.from({ length: N }, mk)
    const pos = new Float32Array(N * 3)
    const col = new Float32Array(N * 4)
    const haze = [0, 0, 0]
    let stars = 0.3
    let floor = 0
    let mark = 1
    const burst = { x: 0, y: 0, at: -1e9, c: WHITE, k: 0 }
    let prev = { phase: getScene().phase, delta: getScene().delta }
    let first = true
    let raf = 0
    let last = performance.now()
    const start = last

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5)
      el.width = Math.floor(window.innerWidth * dpr)
      el.height = Math.floor(window.innerHeight * dpr)
      gl.viewport(0, 0, el.width, el.height)
    }
    resize()
    window.addEventListener('resize', resize)

    const frame = (now: number) => {
      const t = reduce ? 12 : (now - start) / 1000
      const s = getScene()
      const L = layout(s, t, tgt)

      // the score landing in the reveal is the collision
      if (s.phase === 'reveal' && s.delta !== null && prev.phase === 'reveal' && prev.delta === null && !reduce) {
        burst.x = cur[0].x
        burst.y = cur[0].y
        burst.at = now
        burst.c = s.delta >= 0 ? UP : DOWN
        burst.k = 0.55 + 0.45 * Math.min(1, Math.abs(s.delta) / (s.delta >= 0 ? 1 : 0.5))
        // the merged body starts where the point was and swells outward
        for (let i = 1; i < N; i++) cur[i].b = 0
      }
      prev = { phase: s.phase, delta: s.delta }

      // time-based easing so a slow frame rate doesn't slow the choreography
      const dt = Math.min(0.1, (now - last) / 1000)
      last = now
      // right after a collision the merged body swells out slowly
      const settling = now - burst.at < 3800 ? 0.4 : 1
      const k = first || reduce ? 1 : 1 - Math.exp(-dt * 3.6 * settling)
      const hz = [0, 0, 0]
      let hw = 0
      for (let i = 0; i < N; i++) {
        const c = cur[i]
        const g = tgt[i]
        // a body that is fading out stays put; one fading in arrives from where it is going
        if (g.b > 0.001) {
          const kk = c.b < 0.02 && !first ? 1 : k
          c.x += (g.x - c.x) * kk
          c.y += (g.y - c.y) * kk
          c.r += (g.r - c.r) * (c.b < 0.02 ? 1 : k * 0.8)
          for (let j = 0; j < 3; j++) c.c[j] += (g.c[j] - c.c[j]) * (c.b < 0.02 ? 1 : k)
        }
        c.b += (g.b - c.b) * k
        pos.set([c.x, c.y, c.r], i * 3)
        col.set([c.c[0], c.c[1], c.c[2], c.b], i * 4)
        for (let j = 0; j < 3; j++) hz[j] += c.c[j] * c.b
        hw += c.b
      }
      for (let j = 0; j < 3; j++) haze[j] += ((hw > 0.01 ? hz[j] / hw : 0.35) * Math.min(1, 0.35 + hw) - haze[j]) * k
      stars += (L.stars - stars) * k
      floor += (L.floor - floor) * k
      mark += (L.mark - mark) * k
      first = false

      const age = (now - burst.at) / 3800
      gl.uniform2f(u.res, el.width, el.height)
      gl.uniform1f(u.time, t)
      gl.uniform3fv(u.pos, pos)
      gl.uniform4fv(u.col, col)
      gl.uniform1f(u.stars, stars)
      gl.uniform1f(u.floor, floor)
      gl.uniform1f(u.mark, mark)
      gl.uniform3f(u.haze, haze[0], haze[1], haze[2])
      gl.uniform4f(u.burst, burst.x, burst.y, Math.min(1, Math.max(0, age)), age >= 0 && age < 1 ? burst.k : 0)
      gl.uniform3f(u.burstCol, burst.c[0], burst.c[1], burst.c[2])
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)

    // pointer position for the card spotlight
    const move = (ev: PointerEvent) => {
      const root = document.documentElement
      root.style.setProperty('--mx', `${ev.clientX}px`)
      root.style.setProperty('--my', `${ev.clientY}px`)
    }
    window.addEventListener('pointermove', move, { passive: true })

    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', resize)
      window.removeEventListener('pointermove', move)
      gl.getExtension('WEBGL_lose_context')?.loseContext()
    }
  }, [])

  return <canvas ref={canvas} className="chamber" />
}

const PHASE: Record<Scene['phase'], string> = {
  setup: 'Standby',
  center: 'Centering',
  plan: 'Loading',
  brief: 'Briefing',
  today: 'Run',
  gate: 'Run open',
  review: 'Readout',
  reveal: 'Collision',
  closed: 'Chamber closed',
  projects: 'Bodies',
  history: 'Log',
  settings: 'Controls',
  blank: 'Standby'
}

/** Frame, rules and readouts: the glass between you and the chamber. */
function Hud() {
  const s = useScene()
  const [clock, setClock] = useState(() => new Date())
  useEffect(() => {
    const i = window.setInterval(() => setClock(new Date()), 20_000)
    return () => window.clearInterval(i)
  }, [])
  const bodies = s.color ? 1 : s.colors.length
  const hh = String(clock.getHours()).padStart(2, '0')
  const mm = String(clock.getMinutes()).padStart(2, '0')
  return (
    <div className="hud mono">
      <i className="hud-c tl" />
      <i className="hud-c tr" />
      <i className="hud-c bl" />
      <i className="hud-c br" />
      <div className="hud-rule" />
      <div className="hud-read left">
        <span>
          <b>{PHASE[s.phase]}</b>
        </span>
        <span>
          T {hh}:{mm}
        </span>
      </div>
      <div className="hud-read right">
        {bodies > 0 && (
          <span>
            Bodies <b>{String(bodies).padStart(2, '0')}</b>
          </span>
        )}
        {(s.phase === 'today' || s.phase === 'gate') && (
          <span>
            Yield <b>{Math.round(s.progress * 100)}%</b>
          </span>
        )}
        {s.delta !== null && (s.phase === 'reveal' || s.phase === 'closed') && (
          <span>
            Δ <b>{s.delta >= 0 ? '+' : '−'}{Math.abs(s.delta).toFixed(2)}</b>
          </span>
        )}
      </div>
    </div>
  )
}

export default function Backdrop() {
  return (
    <>
      <Chamber />
      <Hud />
    </>
  )
}

/** Names resolve out of noise, like a reading locking in. */
export function Headline({ text, className }: HeadlineProps) {
  const reduce = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  if (reduce) return <h1 className={className}>{text}</h1>
  return (
    <h1 className={className}>
      <DecryptedText key={text} text={text} animateOn="view" sequential revealDirection="start" speed={46} characters="01·+×/—|" encryptedClassName="scrambling" />
    </h1>
  )
}
