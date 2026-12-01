import '@fontsource/instrument-serif/400.css'
import '@fontsource/instrument-serif/400-italic.css'
import './look.css'
import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import Aurora from '../bits/Aurora'
import BlurText from '../bits/BlurText'
import Noise from '../bits/Noise'
import { getScene, useScene, type Scene } from '../lib/scene'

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
  dawn: sky('#050819', '#1d1a45', '#8f4a5a', [0.5, -0.1], '#ff9460', 0.8, 0.6, 0.45, '#7a4470'),
  morning: sky('#6ea6e2', '#bcd9f1', '#fcebd2', [-0.03, 0.62], '#fff1cf', 0.95, 0, 0.55, '#ffffff'),
  high: sky('#3f8de3', '#a3ccf3', '#eaf3fb', [0.5, 1.04], '#ffffff', 1.0, 0, 0.35, '#ffffff'),
  noon: sky('#4b93e3', '#aad1f4', '#eff5fa', [0.64, 1.0], '#ffffff', 0.9, 0, 0.45, '#ffffff'),
  golden: sky('#6c94d8', '#f2cdb0', '#ffbd84', [0.9, 0.16], '#ffdca6', 0.7, 0, 0.6, '#ffe6cf'),
  dusk: sky('#090b26', '#33204c', '#9c4550', [0.84, -0.1], '#ff7446', 0.8, 0.4, 0.45, '#6d3560'),
  night: sky('#02030a', '#070b20', '#111839', [0.5, -0.4], '#5a6cc0', 0.15, 1, 0.2, '#1b2450'),
  deep: sky('#010207', '#05081a', '#0c1230', [0.5, -0.4], '#5a6cc0', 0.1, 0.85, 0.15, '#161d42'),
  calm: sky('#0a0d19', '#151a2c', '#293047', [0.5, -0.5], '#8ea0cc', 0.25, 0.22, 0.4, '#394162')
} satisfies Record<string, Sky>

function target(s: Scene): Sky {
  const tint = s.color ? hex(s.color) : null
  switch (s.phase) {
    case 'setup':
    case 'center': {
      // the sun sits a little lower while you write
      const d = SKIES.dawn
      const lift = Math.min(1, s.energy / 0.62)
      return {
        ...d,
        hor: tint ? mix(d.hor, tint, 0.22) : d.hor,
        sunCol: tint ? mix(d.sunCol, tint, 0.4) : d.sunCol,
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
    case 'review': {
      const d = SKIES.dusk
      return tint ? { ...d, hor: mix(d.hor, tint, 0.22) } : d
    }
    case 'reveal':
      return SKIES.night
    case 'closed':
      return SKIES.deep
    default:
      return SKIES.calm
  }
}

const VERT = `attribute vec2 p; void main(){ gl_Position = vec4(p,0.,1.); }`

const FRAG = `
precision highp float;
uniform vec2 uRes;
uniform float uTime;
uniform vec3 uZen, uMid, uHor, uSunCol, uHazeCol;
uniform vec2 uSun;
uniform float uSunAmt, uStars, uHaze;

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
  gl_FragColor = vec4(max(col, 0.), 1.);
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
      hazeCol: U('uHazeCol'), sun: U('uSun'), sunAmt: U('uSunAmt'), stars: U('uStars'), haze: U('uHaze')
    }

    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const first = target(getScene())
    const cur: Sky = { ...first, zen: [...first.zen], mid: [...first.mid], hor: [...first.hor], sun: [...first.sun], sunCol: [...first.sunCol], hazeCol: [...first.hazeCol] }
    const ptr = { x: 0, y: 0, cx: 0, cy: 0 }
    const onMove = (e: PointerEvent) => {
      ptr.x = e.clientX / window.innerWidth - 0.5
      ptr.y = e.clientY / window.innerHeight - 0.5
    }
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5)
      el.width = Math.floor(window.innerWidth * dpr)
      el.height = Math.floor(window.innerHeight * dpr)
      gl.viewport(0, 0, el.width, el.height)
    }
    resize()
    window.addEventListener('resize', resize)
    window.addEventListener('pointermove', onMove)

    let raf = 0
    const start = performance.now()
    let last = start
    const frame = (now: number) => {
      const tg = target(getScene())
      // time-based easing: the sky settles in about a second at any frame rate
      const k = reduce ? 1 : 1 - Math.exp(-Math.min(0.1, (now - last) / 1000) * 3.4)
      last = now
      for (const key of ['zen', 'mid', 'hor', 'sunCol', 'hazeCol'] as const) for (let i = 0; i < 3; i++) cur[key][i] += (tg[key][i] - cur[key][i]) * k
      cur.sun[0] += (tg.sun[0] - cur.sun[0]) * k
      cur.sun[1] += (tg.sun[1] - cur.sun[1]) * k
      cur.sunAmt += (tg.sunAmt - cur.sunAmt) * k
      cur.stars += (tg.stars - cur.stars) * k
      cur.haze += (tg.haze - cur.haze) * k
      ptr.cx += (ptr.x - ptr.cx) * 0.04
      ptr.cy += (ptr.y - ptr.cy) * 0.04
      gl.uniform2f(u.res, el.width, el.height)
      gl.uniform1f(u.time, reduce ? 20 : (now - start) / 1000)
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
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => {
      cancelAnimationFrame(raf)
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
  const size = d === null ? 0 : Math.min(1, Math.abs(d) / (up ? 1 : 0.5))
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
  return (
    <>
      <SkyCanvas />
      <NightLights scene={scene} />
      {createPortal(<Noise opacity={0.04} fps={10} blendMode="overlay" contrast={0.7} fixed zIndex={30} className="dl-grain" />, document.body)}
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
