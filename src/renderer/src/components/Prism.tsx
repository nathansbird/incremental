import { createContext, useContext, useEffect, useRef, type ReactNode } from 'react'

/**
 * A single full-window WebGL layer: a white beam enters from the upper left,
 * strikes a glass prism, and disperses into a spectral fan that falls onto the
 * content like stage light. Screens steer it via usePrism().
 */

export interface PrismState {
  /** 0–1 overall brightness */
  intensity: number
  /** prism position in screen fractions (0,0 top-left) */
  x: number
  y: number
  /** fan half-angle in radians */
  spread: number
  /** rotate the fan; 0 points straight down */
  angle: number
}

const DEFAULT: PrismState = { intensity: 0.5, x: 0.5, y: 0.1, spread: 0.55, angle: 0 }

const Ctx = createContext<{ set: (s: Partial<PrismState>) => void } | null>(null)

export function usePrism(s: Partial<PrismState>) {
  const ctx = useContext(Ctx)
  const key = JSON.stringify(s)
  useEffect(() => {
    ctx?.set(s)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctx, key])
}

const VERT = `attribute vec2 p; void main(){ gl_Position = vec4(p,0.,1.); }`

const FRAG = `
precision highp float;
uniform vec2 uRes;
uniform float uTime;
uniform float uI;
uniform vec2 uO;
uniform float uSpread;
uniform float uAngle;

float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
float noise(float x){ float i=floor(x); float f=fract(x); return mix(hash(vec2(i,0.)), hash(vec2(i+1.,0.)), f*f*(3.-2.*f)); }

vec3 hsv(float h, float s, float v){
  vec3 k = clamp(abs(mod(h * 6. + vec3(0., 4., 2.), 6.) - 3.) - 1., 0., 1.);
  return v * mix(vec3(1.), k * k * (3. - 2. * k), s);
}

// red → violet, slightly compressed so both ends stay luminous
vec3 spectral(float x){
  x = clamp(x, 0., 1.);
  vec3 c = hsv(0.98 - x * 0.8, 0.82, 1.);
  float edge = smoothstep(0., 0.12, x) * smoothstep(1., 0.86, x);
  return c * (0.55 + 0.45 * edge);
}

float sdTri(vec2 p, float r){
  const float k = 1.7320508;
  p.x = abs(p.x) - r;
  p.y = p.y + r / k;
  if (p.x + k * p.y > 0.) p = vec2(p.x - k * p.y, -k * p.x - p.y) / 2.;
  p.x -= clamp(p.x, -2. * r, 0.);
  return -length(p) * sign(p.y);
}

void main(){
  vec2 frag = gl_FragCoord.xy;
  vec2 p = (frag - 0.5 * uRes) / uRes.y;
  vec2 o = (uO - 0.5) * vec2(uRes.x / uRes.y, 1.);
  o.y = -o.y;
  float t = uTime;

  vec3 col = vec3(0.);

  // dispersed fan
  vec2 v = p - o;
  float r = length(v);
  float ca = cos(uAngle), sa = sin(uAngle);
  vec2 vr = vec2(ca * v.x - sa * v.y, sa * v.x + ca * v.y);
  float a = atan(vr.x, -vr.y);
  float u = a / uSpread;                       // -1..1 across the fan
  float inFan = smoothstep(1.0, 0.62, abs(u)) * step(0., -vr.y + 0.02);
  // fine striations plus slow, broad bands
  float fine = pow(noise(a * 140. + t * 0.05), 2.2);
  float broad = noise(a * 11. - t * 0.06 + 3.);
  float streak = 0.28 + 0.5 * fine + 0.45 * broad;
  float breathe = 0.88 + 0.12 * sin(t * 0.3 + a * 2.);
  float fall = (exp(-r * 1.9) + 0.18 * exp(-r * 0.55)) * smoothstep(0.0, 0.05, r);
  vec3 fan = spectral(u * 0.5 + 0.5) * inFan * streak * breathe * fall;
  // white core where the colors still overlap near the prism
  fan += vec3(1.) * exp(-r * 11.) * smoothstep(0.45, 0., abs(u)) * 0.45;
  col += fan * 1.05;

  // incoming beam from the upper-left
  vec2 src = o + normalize(vec2(-1.0, 0.55)) * 2.5;
  vec2 ba = o - src;
  float h = clamp(dot(p - src, ba) / dot(ba, ba), 0., 1.);
  float d = length(p - src - ba * h);
  float beam = exp(-d * d * 9000.) * 0.9 + exp(-d * 160.) * 0.12;
  beam *= smoothstep(0.0, 0.6, h) * (0.85 + 0.15 * noise(h * 30. - t * 2.));
  col += vec3(0.95, 0.97, 1.0) * beam;

  // the prism: thin glass edges and a faint interior
  float tri = sdTri((p - o) * vec2(1., -1.) + vec2(0., -0.006), 0.034);
  float edge = exp(-abs(tri) * 900.) * 0.9 + exp(-abs(tri) * 120.) * 0.08;
  col += vec3(0.9, 0.95, 1.) * edge;
  col += vec3(0.6, 0.7, 1.0) * 0.05 * smoothstep(0.002, -0.01, tri);

  col *= uI;

  // vignette + grain
  float vig = smoothstep(1.35, 0.25, length(p * vec2(0.8, 1.)));
  col *= vig;
  col += (hash(frag + fract(t) * 91.7) - 0.5) * 0.018;

  gl_FragColor = vec4(max(col, 0.), 1.);
}
`

export function PrismProvider({ children }: { children: ReactNode }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const target = useRef<PrismState>({ ...DEFAULT })
  const ctxValue = useRef({ set: (s: Partial<PrismState>) => Object.assign(target.current, s) })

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
    const buf = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, buf)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    const loc = gl.getAttribLocation(prog, 'p')
    gl.enableVertexAttribArray(loc)
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0)
    const U = (n: string) => gl.getUniformLocation(prog, n)
    const uRes = U('uRes'), uTime = U('uTime'), uI = U('uI'), uO = U('uO'), uSpread = U('uSpread'), uAngle = U('uAngle')

    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const cur: PrismState = { ...target.current, intensity: 0 }
    let raf = 0
    const start = performance.now()
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5)
      el.width = Math.floor(window.innerWidth * dpr)
      el.height = Math.floor(window.innerHeight * dpr)
      gl.viewport(0, 0, el.width, el.height)
    }
    resize()
    window.addEventListener('resize', resize)

    const frame = (now: number) => {
      const k = 0.035
      const tg = target.current
      cur.intensity += (tg.intensity - cur.intensity) * k
      cur.x += (tg.x - cur.x) * k
      cur.y += (tg.y - cur.y) * k
      cur.spread += (tg.spread - cur.spread) * k
      cur.angle += (tg.angle - cur.angle) * k
      gl.uniform2f(uRes, el.width, el.height)
      gl.uniform1f(uTime, reduce ? 12 : (now - start) / 1000)
      gl.uniform1f(uI, cur.intensity)
      gl.uniform2f(uO, cur.x, cur.y)
      gl.uniform1f(uSpread, cur.spread)
      gl.uniform1f(uAngle, cur.angle)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', resize)
    }
  }, [])

  return (
    <Ctx.Provider value={ctxValue.current}>
      <canvas ref={canvas} className="prism" aria-hidden />
      {children}
    </Ctx.Provider>
  )
}
