import '@fontsource-variable/bricolage-grotesque/wdth.css'
import '@fontsource/instrument-serif/400.css'
import '@fontsource/instrument-serif/400-italic.css'
import { useEffect, useRef } from 'react'
import SplitText from '../../bits/SplitText'
import { getScene, type Scene } from '../../lib/scene'
import type { HeadlineProps } from '../index'
import './look.css'

/**
 * Silk: every project is a material. One full-window shader draws a slow,
 * folded cloth lit from the upper left. Four colour slots are woven across it;
 * a single project fills them with its own tonal family, a working day weaves
 * the projects together. Everything eases, so rooms dissolve into each other.
 */

type RGB = [number, number, number]

const hex = (h: string): RGB => {
  const n = parseInt(h.replace('#', ''), 16)
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}

const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]

/** Rotate hue by `deg`, keeping it a neighbour of the original. */
function shift(c: RGB, deg: number): RGB {
  const a = (deg * Math.PI) / 180
  const cs = Math.cos(a)
  const sn = Math.sin(a)
  const k = (1 - cs) / 3
  const s = Math.sqrt(1 / 3) * sn
  const m = [cs + k, k - s, k + s, k + s, cs + k, k - s, k - s, k + s, cs + k]
  return [
    Math.min(1, Math.max(0, c[0] * m[0] + c[1] * m[1] + c[2] * m[2])),
    Math.min(1, Math.max(0, c[0] * m[3] + c[1] * m[4] + c[2] * m[5])),
    Math.min(1, Math.max(0, c[0] * m[6] + c[1] * m[7] + c[2] * m[8]))
  ]
}

const INK: RGB = [0.075, 0.08, 0.095]
const GRAPHITE: RGB = [0.3, 0.315, 0.35]
const GOLD: RGB = [0.96, 0.62, 0.22]
const EMBER: RGB = [0.93, 0.33, 0.2]
const STEEL: RGB = [0.2, 0.36, 0.6]

/** One colour becomes a tonal family: itself, a deeper fold, and two near neighbours. */
const family = (c: RGB): RGB[] => [c, mix(shift(c, -12), [0, 0, 0], 0.3), shift(c, 10), mix(c, [1, 1, 1], 0.12)]

interface Look {
  slots: RGB[]
  /** overall light on the cloth */
  exposure: number
  /** how fast the folds travel */
  speed: number
  /** 0 = desaturated, 1 = full colour */
  sat: number
  /** width and strength of the specular sheen: 0 matte silk, 1 liquid chrome */
  chrome: number
}

function lookFor(s: Scene): Look {
  const e = Math.min(s.energy, 1)
  const burst = Math.max(0, s.energy - 1)
  const look: Look = { slots: family(GRAPHITE), exposure: 0.42 + 0.5 * e + 0.5 * burst, speed: 0.35 + 0.8 * e + burst, sat: 1, chrome: 0.15 }
  const focus = s.color ? hex(s.color) : null
  const weave = s.colors.map(hex)

  switch (s.phase) {
    case 'center':
    case 'plan':
    case 'review':
      if (focus) look.slots = family(focus)
      break
    case 'brief':
    case 'today':
      if (weave.length === 1) look.slots = family(weave[0])
      else if (weave.length === 2) look.slots = [weave[0], weave[1], mix(weave[0], weave[1], 0.5), weave[1]]
      else if (weave.length === 3) look.slots = [weave[0], weave[1], weave[2], weave[1]]
      else if (weave.length >= 4) look.slots = weave.slice(0, 4)
      if (s.phase === 'today') {
        look.sat = 0.5 + 0.5 * s.progress
        look.exposure = 0.5 + 0.45 * s.progress
      } else look.exposure = 0.85
      break
    case 'reveal':
      if (s.delta === null) {
        look.slots = [INK, mix(INK, [0, 0, 0], 0.5), mix(INK, GRAPHITE, 0.25), INK]
        look.chrome = 1
        look.exposure = 0.9
      } else if (s.delta >= 0) {
        const heat = Math.min(1, 0.45 + s.delta * 0.7)
        look.slots = [mix(INK, GOLD, heat), mix(INK, EMBER, heat), mix(INK, [0.8, 0.42, 0.1], heat), mix(INK, [0.78, 0.3, 0.12], heat)]
        look.chrome = 0.35
      } else {
        look.slots = [STEEL, mix(STEEL, INK, 0.6), shift(STEEL, 20), mix(STEEL, INK, 0.3)]
        look.chrome = 0.4
        look.sat = 0.7
      }
      break
    case 'closed':
    case 'gate': {
      const tint = s.delta === null ? GRAPHITE : s.delta >= 0 ? GOLD : STEEL
      look.slots = family(mix(INK, tint, 0.3))
      look.chrome = 0.55
      look.exposure = 0.7
      break
    }
    default:
      look.chrome = 0.3
      look.exposure = 0.6
  }
  return look
}

const VERT = `attribute vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }`

const FRAG = `
precision highp float;
uniform vec2 uRes;
uniform float uTime;
uniform vec3 uC0, uC1, uC2, uC3;
uniform float uExp, uSat, uChrome;
uniform vec2 uPtr;

float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

// height of the cloth: long diagonal folds, warped so they never repeat
float cloth(vec2 p, float t){
  p += 0.16 * vec2(sin(p.y * 1.9 + t * 0.21), cos(p.x * 1.4 - t * 0.17));
  p += 0.05 * vec2(sin(p.y * 4.6 - t * 0.31 + p.x * 1.5), cos(p.x * 4.1 + t * 0.26));
  float h = sin(p.x * 3.4 + 1.5 * sin(p.y * 1.3 + t * 0.14) + t * 0.1);
  h += 0.5 * sin(p.x * 7.3 - p.y * 2.1 + 1.2 * sin(p.y * 2.7 - t * 0.19) - t * 0.13);
  h += 0.2 * sin(p.x * 13. + p.y * 5. + 2.2 * sin(p.x * 2.1 + p.y + t * 0.2));
  return h;
}

vec3 weave(float m){
  m = clamp(m, 0., 1.) * 3.;
  vec3 c = mix(uC0, uC1, smoothstep(0., 1., m));
  c = mix(c, uC2, smoothstep(1., 2., m));
  return mix(c, uC3, smoothstep(2., 3., m));
}

void main(){
  vec2 frag = gl_FragCoord.xy;
  vec2 uv = (frag - 0.5 * uRes) / uRes.y;
  float t = uTime;

  // lay the cloth on a diagonal, and let the pointer press a soft dent in it
  vec2 q = mat2(0.82, -0.57, 0.57, 0.82) * uv * 1.15;
  vec2 d = uv - uPtr;
  q += d * 0.1 * exp(-dot(d, d) * 5.);

  float e = 0.006;
  float h = cloth(q, t);
  vec2 g = vec2(cloth(q + vec2(e, 0.), t) - h, cloth(q + vec2(0., e), t) - h) / e;
  vec3 n = normalize(vec3(-g * 0.42, 1.));

  vec3 L = normalize(vec3(-0.62, 0.5, 0.6));
  vec3 H = normalize(L + vec3(0., 0., 1.));
  // wrap the light so faces turned away still glow, then add contrast
  float diff = clamp(dot(n, L) * 0.62 + 0.38, 0., 1.);
  float ndh = clamp(dot(n, H), 0., 1.);

  // which thread shows: broad, slow drift across the room
  float m = 0.5 + 0.5 * sin(q.x * 0.9 - q.y * 1.3 + 0.9 * sin(q.y * 1.1 + t * 0.07) + h * 0.3 + t * 0.05);
  vec3 base = weave(m);
  float lum = dot(base, vec3(0.299, 0.587, 0.114));
  base = mix(vec3(lum), base, uSat);

  // folds fall toward black; faces carry the colour
  float shade = smoothstep(0.08, 1., diff);
  shade = shade * shade;
  vec3 deep = base * base * vec3(1.05, 0.8, 0.9);
  vec3 col = mix(deep, base, shade) * (0.06 + 1.05 * shade);
  // valleys keep a saturated ember instead of going grey
  col += deep * 0.1 * (1. - shade);

  // sheen: a soft satin band, tightening to chrome
  float satin = pow(ndh, mix(26., 120., uChrome));
  vec3 sheen = mix(base, vec3(1.), 0.22 + 0.72 * uChrome);
  col += sheen * satin * mix(0.42, 0.9, uChrome);

  col *= uExp;

  // keep the edges quiet for the chrome and the step dots
  float vig = smoothstep(1.25, 0.2, length(uv * vec2(0.72, 1.)));
  col *= mix(0.4, 1., vig);
  col *= 1. - 0.5 * smoothstep(0.34, 0.5, abs(uv.y));

  // soft shoulder so highlights never clip to paper white
  col = col / (1. + col * 0.35);
  col += (hash(frag + fract(t) * 71.3) - 0.5) * 0.022;

  gl_FragColor = vec4(max(col, 0.), 1.);
}
`

function SilkCanvas() {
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
    const uRes = U('uRes'), uTime = U('uTime'), uExp = U('uExp'), uSat = U('uSat'), uChrome = U('uChrome'), uPtr = U('uPtr')
    const uC = [U('uC0'), U('uC1'), U('uC2'), U('uC3')]

    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const first = lookFor(getScene())
    const cur: Look = { ...first, slots: first.slots.map((c) => [...c] as RGB), exposure: 0 }
    const ptr = { x: 0, y: 0, tx: 0, ty: 0 }
    let clock = 40 // start mid-flow so the first frame already has folds
    let last = performance.now()
    let raf = 0

    const resize = () => {
      // the cloth is all low frequencies: render under native and let the GPU upscale
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5) * 0.75
      el.width = Math.floor(window.innerWidth * dpr)
      el.height = Math.floor(window.innerHeight * dpr)
      gl.viewport(0, 0, el.width, el.height)
    }
    resize()
    window.addEventListener('resize', resize)

    const move = (e: PointerEvent) => {
      ptr.tx = (e.clientX - window.innerWidth / 2) / window.innerHeight
      ptr.ty = (window.innerHeight / 2 - e.clientY) / window.innerHeight
    }
    window.addEventListener('pointermove', move)

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      const tg = lookFor(getScene())
      const k = reduce ? 1 : 1 - Math.exp(-dt * 2.2)
      for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) cur.slots[i][j] += (tg.slots[i][j] - cur.slots[i][j]) * k
      cur.exposure += (tg.exposure - cur.exposure) * k
      cur.speed += (tg.speed - cur.speed) * k
      cur.sat += (tg.sat - cur.sat) * k
      cur.chrome += (tg.chrome - cur.chrome) * k
      ptr.x += (ptr.tx - ptr.x) * k
      ptr.y += (ptr.ty - ptr.y) * k
      if (!reduce) clock += dt * cur.speed

      gl.uniform2f(uRes, el.width, el.height)
      gl.uniform1f(uTime, clock)
      gl.uniform1f(uExp, cur.exposure)
      gl.uniform1f(uSat, cur.sat)
      gl.uniform1f(uChrome, cur.chrome)
      gl.uniform2f(uPtr, ptr.x, ptr.y)
      cur.slots.forEach((c, i) => gl.uniform3f(uC[i], c[0], c[1], c[2]))
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', resize)
      window.removeEventListener('pointermove', move)
      gl.getExtension('WEBGL_lose_context')?.loseContext()
    }
  }, [])

  return <canvas ref={canvas} className="silk-canvas" />
}

const GLASS = '.today-card, .choice-opt, .project-form, .center .stage, .plan .col, .review-grid > *, .setting'

/** Pointer niceties: a sheen that follows the cursor across glass, and buttons that lean toward it. */
function usePointerEffects() {
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let lit: HTMLElement | null = null
    let pulled: HTMLElement[] = []
    const move = (e: PointerEvent) => {
      const pane = (e.target as Element | null)?.closest?.<HTMLElement>(GLASS) ?? null
      if (lit && lit !== pane) lit.style.removeProperty('--lit')
      if (pane) {
        const r = pane.getBoundingClientRect()
        pane.style.setProperty('--mx', `${e.clientX - r.left}px`)
        pane.style.setProperty('--my', `${e.clientY - r.top}px`)
        pane.style.setProperty('--lit', '1')
      }
      lit = pane
      const next: HTMLElement[] = []
      document.querySelectorAll<HTMLElement>('.btn-primary:not(:disabled), .btn-ghost:not(:disabled)').forEach((b) => {
        const r = b.getBoundingClientRect()
        const dx = e.clientX - (r.left + r.width / 2)
        const dy = e.clientY - (r.top + r.height / 2)
        if (Math.abs(dx) < r.width / 2 + 44 && Math.abs(dy) < r.height / 2 + 44) {
          b.style.translate = `${dx * 0.22}px ${dy * 0.3}px`
          next.push(b)
        }
      })
      pulled.filter((b) => !next.includes(b)).forEach((b) => (b.style.translate = ''))
      pulled = next
    }
    window.addEventListener('pointermove', move)
    return () => {
      window.removeEventListener('pointermove', move)
      lit?.style.removeProperty('--lit')
      pulled.forEach((b) => (b.style.translate = ''))
    }
  }, [])
}

export default function Backdrop() {
  usePointerEffects()
  return (
    <>
      <SilkCanvas />
      <div className="silk-scrim" />
    </>
  )
}

/** Letters rise out of a mask, one after another, like a title card. */
export function Headline({ text, className }: HeadlineProps) {
  return (
    <SplitText
      key={text}
      tag="h1"
      text={text}
      className={className}
      trigger="load"
      splitType="chars"
      mask
      delay={28}
      duration={1.1}
      ease="expo.out"
      from={{ yPercent: 112 }}
      to={{ yPercent: 0 }}
      textAlign="inherit"
    />
  )
}
