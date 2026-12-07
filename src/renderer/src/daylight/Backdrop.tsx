import '@fontsource/instrument-serif/400.css'
import '@fontsource/instrument-serif/400-italic.css'
import './look.css'
import { useEffect, useRef } from 'react'
import Aurora from '../bits/Aurora'
import BlurText from '../bits/BlurText'
import { isFocused, onAmbient, wake } from '../lib/ambient'
import { getScene, useScene, type Scene } from '../lib/scene'
import { MAX_DELTA, MIN_DELTA } from '../../../shared/score'

/**
 * Daylight: the backdrop is a sky, and the sky is the clock. Centering happens
 * before dawn, planning in clear morning, the working day slides from noon to
 * golden hour as work gets done, review is dusk, and the score lands at night.
 * The stylesheet flips ink/paper with the light via [data-phase].
 */

type RGB = [number, number, number]

interface Sky {
  zen: RGB
  mid: RGB
  hor: RGB
  /** sun position in screen fractions, y up; may sit below the horizon */
  sun: [number, number]
  sunCol: RGB
  sunAmt: number
  stars: number
  haze: number
  hazeCol: RGB
}

const hex = (h: string): RGB => {
  const n = parseInt(h.slice(1), 16)
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const sky = (zen: string, mid: string, hor: string, sun: [number, number], sunCol: string, sunAmt: number, stars: number, haze: number, hazeCol: string): Sky => ({
  zen: hex(zen),
  mid: hex(mid),
  hor: hex(hor),
  sun,
  sunCol: hex(sunCol),
  sunAmt,
  stars,
  haze,
  hazeCol: hex(hazeCol)
})

const SKIES = {
  dawn: sky('#060a1c', '#1c2148', '#6e5a7c', [0.5, -0.1], '#c99a8e', 0.8, 0.6, 0.4, '#5a4a74'),
  morning: sky('#7d9fcc', '#b9cde4', '#e6dfda', [-0.03, 0.62], '#f6ecdc', 0.85, 0, 0.55, '#eef2f8'),
  high: sky('#5a8ccc', '#a8c4e4', '#e2ebf4', [0.5, 1.04], '#f4f8ff', 0.9, 0, 0.35, '#eef3fa'),
  noon: sky('#5f90cf', '#adc9e6', '#e6edf4', [0.64, 1.0], '#f6f8fc', 0.82, 0, 0.45, '#eef2f8'),
  golden: sky('#6f8cc4', '#d6c6c2', '#efc29c', [0.9, 0.16], '#f4d6b0', 0.6, 0, 0.6, '#ecdcd2'),
  dusk: sky('#0a0f2a', '#2a2a55', '#74587e', [0.84, -0.1], '#d98a72', 0.8, 0.4, 0.45, '#4e3e68'),
  night: sky('#03050e', '#0a1026', '#182246', [0.5, -0.4], '#6a7cc4', 0.15, 1, 0.2, '#1e2a56'),
  deep: sky('#02030a', '#070b1e', '#111a38', [0.5, -0.4], '#5a6cc0', 0.1, 0.85, 0.15, '#19223f'),
  calm: sky('#0b0f1c', '#161c30', '#2a3350', [0.5, -0.5], '#90a2cc', 0.25, 0.22, 0.4, '#3a4466')
} satisfies Record<string, Sky>

function target(s: Scene): Sky {
  switch (s.phase) {
    case 'setup':
    case 'morning':
    case 'center': {
      // the sun sits a little lower while you write
      const d = SKIES.dawn
      const lift = Math.min(1, s.energy / 0.62)
      return {
        ...d,
        sun: [0.5, lerp(-0.2, -0.1, lift)],
        sunAmt: lerp(0.4, 0.62, lift)
      }
    }
    case 'plan':
      return SKIES.morning
    case 'brief':
      return SKIES.high
    case 'today': {
      const p = s.progress * s.progress * (3 - 2 * s.progress)
      const a = SKIES.noon
      const b = SKIES.golden
      return {
        zen: mix(a.zen, b.zen, p),
        mid: mix(a.mid, b.mid, p),
        hor: mix(a.hor, b.hor, p),
        sun: [lerp(a.sun[0], b.sun[0], p), lerp(a.sun[1], b.sun[1], p)],
        sunCol: mix(a.sunCol, b.sunCol, p),
        sunAmt: lerp(a.sunAmt, b.sunAmt, p),
        stars: 0,
        haze: lerp(a.haze, b.haze, p),
        hazeCol: mix(a.hazeCol, b.hazeCol, p)
      }
    }
    case 'gate':
    case 'review':
      return SKIES.dusk
    case 'reveal':
      return SKIES.night
    case 'closed':
      return SKIES.deep
    default:
      return SKIES.calm
  }
}

const GRAIN = 0.04
const PARALLAX_FPS = 60

const VERT = `attribute vec2 p; void main(){ gl_Position = vec4(p,0.,1.); }`

const FRAG = `
precision highp float;
uniform vec2 uRes;
uniform float uTime;
uniform vec3 uZen, uMid, uHor, uSunCol, uHazeCol;
uniform vec2 uSun;
uniform float uSunAmt, uStars, uHaze, uCell;

float hash(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), f.x), f.y);
}
float fbm(vec2 p){
  float a = 0.5, s = 0.;
  for (int i = 0; i < 4; i++) { s += a * noise(p); p = p * 2.03 + 17.; a *= 0.5; }
  return s;
}
float starfield(vec2 q, float density, float t){
  vec2 g = q * density;
  vec2 id = floor(g);
  vec2 f = fract(g) - 0.5;
  float h = hash(id);
  vec2 o = (vec2(hash(id + 7.1), hash(id + 3.3)) - 0.5) * 0.7;
  float d = length(f - o);
  float s = smoothstep(0.07, 0., d) * step(0.82, h);
  return s * (0.55 + 0.45 * sin(t * (0.6 + h * 2.4) + h * 40.)) * (0.4 + 0.6 * hash(id + 1.7));
}

void main(){
  vec2 uv = gl_FragCoord.xy / uRes;
  float asp = uRes.x / uRes.y;
  vec2 q = vec2(uv.x * asp, uv.y);
  float t = uTime;

  // three-stop sky, bent a little toward the sun
  float bend = (uv.x - uSun.x) * 0.06 * uSunAmt;
  float y = clamp(uv.y + bend * (1. - uv.y), 0., 1.);
  vec3 col = mix(uHor, uMid, smoothstep(0., 0.42, y));
  col = mix(col, uZen, smoothstep(0.28, 1., y));

  // sun: tight core, wide bloom, and a horizon band when it sits low
  vec2 sp = vec2(uSun.x * asp, uSun.y);
  float d = length(q - sp);
  float bloom = exp(-d * d * 7.) * 0.5 + exp(-d * 2.6) * 0.22 + exp(-d * d * 180.) * 0.5;
  float band = exp(-abs(uv.y - max(uSun.y, 0.)) * 11.) * exp(-abs(uv.x - uSun.x) * 1.5) * smoothstep(0.35, -0.05, uSun.y) * 0.5;
  // screen toward the sun colour rather than adding, so it glows without clipping
  col = mix(col, uSunCol, clamp((bloom + band) * uSunAmt, 0., 0.92));

  // slow haze in long horizontal drifts
  float h1 = fbm(vec2(q.x * 1.3 + t * 0.012, uv.y * 5.5 - t * 0.004));
  float h2 = fbm(vec2(q.x * 0.6 - t * 0.008 + 9., uv.y * 2.4));
  float haze = smoothstep(0.42, 0.82, h1 * 0.65 + h2 * 0.5) * smoothstep(0.95, 0.12, uv.y);
  col = mix(col, uHazeCol, haze * uHaze * 0.55);

  // stars thin out toward the horizon
  float st = starfield(q, 70., t) + starfield(q + 3.7, 130., t * 1.3) * 0.7;
  col += vec3(0.86, 0.9, 1.) * st * uStars * smoothstep(0.08, 0.6, uv.y);

  // soft vignette, then dither so the gradient never bands
  col *= 1. - 0.16 * pow(length((uv - 0.5) * vec2(1.1, 1.)), 2.2);
  col += (fract(sin(dot(gl_FragCoord.xy + fract(t) * 37., vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.012;

  // film grain: one value per cell, reshuffled ten times a second, overlaid like a print
  float gt = mod(floor(t * 10.), 4096.);
  vec2 gc = floor(gl_FragCoord.xy / uCell) + floor(vec2(hash(vec2(gt, 1.)), hash(vec2(gt, 2.))) * 256.);
  float gs = clamp(0.5 + (hash(gc) + hash(gc + 191.7) - 1.) * 1.27, 0., 1.);
  col = clamp(col, 0., 1.);
  col = mix(col, mix(2. * col * gs, 1. - 2. * (1. - col) * (1. - gs), step(0.5, col)), ${GRAIN.toFixed(3)});
  gl_FragColor = vec4(col, 1.);
}
`

function SkyCanvas() {
  const canvas = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const el = canvas.current!
    const gl = el.getContext('webgl', { antialias: false, premultipliedAlpha: false })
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
    const u = {
      res: U('uRes'), time: U('uTime'), zen: U('uZen'), mid: U('uMid'), hor: U('uHor'), sunCol: U('uSunCol'),
      hazeCol: U('uHazeCol'), sun: U('uSun'), sunAmt: U('uSunAmt'), stars: U('uStars'), haze: U('uHaze'), cell: U('uCell')
    }

    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const first = target(getScene())
    const cur: Sky = { ...first, zen: [...first.zen], mid: [...first.mid], hor: [...first.hor], sun: [...first.sun], sunCol: [...first.sunCol], hazeCol: [...first.hazeCol] }
    const ptr = { x: 0, y: 0, cx: 0, cy: 0 }
    const onMove = (e: PointerEvent) => {
      if (!isFocused()) return
      ptr.x = e.clientX / window.innerWidth - 0.5
      ptr.y = e.clientY / window.innerHeight - 0.5
      wake()
    }
    let time = reduce ? 20 : 0
    let cell = 1
    const paint = () => {
      gl.uniform2f(u.res, el.width, el.height)
      gl.uniform1f(u.cell, cell)
      gl.uniform1f(u.time, time)
      gl.uniform3fv(u.zen, cur.zen)
      gl.uniform3fv(u.mid, cur.mid)
      gl.uniform3fv(u.hor, cur.hor)
      gl.uniform3fv(u.sunCol, cur.sunCol)
      gl.uniform3fv(u.hazeCol, cur.hazeCol)
      gl.uniform2f(u.sun, cur.sun[0] - ptr.cx * 0.03, cur.sun[1] + ptr.cy * 0.02)
      gl.uniform1f(u.sunAmt, cur.sunAmt)
      gl.uniform1f(u.stars, cur.stars)
      gl.uniform1f(u.haze, cur.haze)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    }
    // sizing a canvas clears it, so it is repainted at once rather than on the next tick
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5)
      cell = Math.max(1, Math.round(dpr))
      el.width = Math.floor(window.innerWidth * dpr)
      el.height = Math.floor(window.innerHeight * dpr)
      gl.viewport(0, 0, el.width, el.height)
      paint()
    }
    resize()
    window.addEventListener('resize', resize)
    window.addEventListener('pointermove', onMove)

    const start = performance.now()
    let last = start
    let settled = false
    const frame = (now: number) => {
      const tg = target(getScene())
      // the first frame of a transition follows a long ambient gap; easing across that gap would pop
      const dt = Math.min(settled ? 1 / 60 : 0.1, (now - last) / 1000)
      last = now
      // time-based easing: the sky settles in about a second at any frame rate
      const k = reduce ? 1 : 1 - Math.exp(-dt * 3.4)
      const kp = 1 - Math.exp(-dt * 4.9)
      let gap = 0
      const ease = (from: number, to: number, rate: number) => {
        gap = Math.max(gap, Math.abs(to - from))
        return from + (to - from) * rate
      }
      for (const key of ['zen', 'mid', 'hor', 'sunCol', 'hazeCol'] as const) for (let i = 0; i < 3; i++) cur[key][i] = ease(cur[key][i], tg[key][i], k)
      cur.sun[0] = ease(cur.sun[0], tg.sun[0], k)
      cur.sun[1] = ease(cur.sun[1], tg.sun[1], k)
      cur.sunAmt = ease(cur.sunAmt, tg.sunAmt, k)
      cur.stars = ease(cur.stars, tg.stars, k)
      cur.haze = ease(cur.haze, tg.haze, k)
      const shifting = gap >= 0.002
      gap = 0
      ptr.cx = ease(ptr.cx, ptr.x, kp)
      ptr.cy = ease(ptr.cy, ptr.y, kp)
      const drifting = gap >= 0.01
      const still = !shifting && !drifting
      const frozen = reduce && still && settled
      settled = still
      if (frozen) return false
      if (!reduce) time = (now - start) / 1000
      paint()
      return shifting ? true : drifting ? PARALLAX_FPS : false
    }
    const stop = onAmbient(frame)
    return () => {
      stop()
      window.removeEventListener('resize', resize)
      window.removeEventListener('pointermove', onMove)
    }
  }, [])

  return <canvas ref={canvas} className="dl-sky" />
}

/** The score, written in the sky. Green-to-violet when the day compounded, a low ember when it didn't. */
function NightLights({ scene }: { scene: Scene }) {
  const night = scene.phase === 'reveal' || scene.phase === 'closed'
  const d = scene.delta
  if (!night) return null
  const up = (d ?? 0) >= 0
  const size = d === null ? 0 : Math.min(1, Math.abs(d) / (up ? MAX_DELTA : -MIN_DELTA))
  const burst = scene.phase === 'reveal' && scene.energy > 1.2
  const settle = scene.phase === 'closed' ? 0.55 : 1
  return (
    <div className="dl-aurora" style={{ opacity: d === null ? 0 : (0.3 + 0.5 * size) * settle }}>
      <Aurora
        colorStops={up ? ['#35f0a0', '#58c8ff', '#a77bff'] : ['#ff6b7d', '#8a4fd8', '#2a1e5c']}
        amplitude={0.7 + size * 0.5}
        blend={0.5}
        speed={burst ? 1.6 : 0.5}
        height={up ? 0.26 + size * 0.12 : 0.2}
        glow={burst ? 1.0 : 0.45}
        brightness={burst ? 1.3 : 0.8}
        layers={2}
        mouseInteraction={false}
        intro={false}
        dpr={1}
      />
    </div>
  )
}

export default function Backdrop() {
  const scene = useScene()
  const burst = scene.phase === 'reveal' && scene.energy > 1.2
  useEffect(() => wake(burst ? 1600 : 0), [scene, burst])
  return (
    <>
      <SkyCanvas />
      <NightLights scene={scene} />
    </>
  )
}

/** Headlines develop like a print: letters come up out of blur, left to right. */
interface HeadlineProps {
  text: string
  className?: string
}

export function Headline({ text, className }: HeadlineProps) {
  return (
    <h1 className="dl-headline">
      <BlurText key={text} text={text} className={className} animateBy="letters" direction="bottom" trigger="load" delay={22} stepDuration={0.34} blur={14} distance={18} />
    </h1>
  )
}
