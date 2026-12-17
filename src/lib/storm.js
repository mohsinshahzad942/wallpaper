// Storm renderer: realistic rain, splashes, runoff on the button,
// headlight glow and a lightning strike with thunder.
//
// Rain realism comes from:
//  - depth: every drop has a depth z (0 = far, 1 = near). Near drops fall
//    faster, are longer (motion blur), wider, brighter and slightly softer.
//    Most drops are far away, like real rain.
//  - perspective ground: each drop lands at a screen height that matches its
//    depth on the road, so far drops splash near the horizon and near drops
//    splash low on screen (the nearest pass the camera without landing).
//  - splashes: a flattened ripple ring plus a small crown of droplets that
//    arc under gravity, both scaled by depth.
//  - wind: a slow, swaying wind made of layered sines tilts all streaks,
//    with near drops reacting a little more (parallax).
//  - gusts: every few seconds a front of strong wind sweeps across the
//    screen, bending the rain as it passes, carrying blown spray streaks
//    and a pale sheet of wind-driven rain, and pushing the mist along.
//  - streaks are tapered sprites (transparent tail, bright leading bead)
//    instead of flat lines, and pick up light when the lightning flashes.
//  - a faint low mist drifts across the road.

const IMG_W = 1536
const IMG_H = 1024
const HORIZON = 610 // y of the road's vanishing area in the background image

const lerp = (a, b, t) => a + (b - a) * t
const rand = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a))

function makeStreakSprite() {
  const sw = 16
  const sh = 128
  const c = document.createElement('canvas')
  c.width = sw
  c.height = sh
  const ctx = c.getContext('2d')
  const img = ctx.createImageData(sw, sh)
  for (let y = 0; y < sh; y++) {
    const t = y / (sh - 1) // 0 = tail (top), 1 = head (bottom)
    // soft fade-in tail, mostly even body, slightly brighter rounded head
    const ss = (a, b, v) => {
      const x = Math.min(1, Math.max(0, (v - a) / (b - a)))
      return x * x * (3 - 2 * x)
    }
    let along = ss(0, 0.55, t) * (0.8 + 0.2 * t)
    along *= 1 - ss(0.94, 1, t) * 0.7
    for (let x = 0; x < sw; x++) {
      const dx = (x - (sw - 1) / 2) / 2.2
      const across = Math.exp(-dx * dx)
      const a = Math.min(1, along * across)
      const i = (y * sw + x) * 4
      img.data[i] = 205
      img.data[i + 1] = 228
      img.data[i + 2] = 248
      img.data[i + 3] = Math.round(a * 255)
    }
  }
  ctx.putImageData(img, 0, 0)
  return c
}

function makeMistSprite() {
  const s = 256
  const c = document.createElement('canvas')
  c.width = s
  c.height = s
  const ctx = c.getContext('2d')
  const q = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2)
  q.addColorStop(0, 'rgba(160,190,210,0.55)')
  q.addColorStop(0.5, 'rgba(140,170,195,0.2)')
  q.addColorStop(1, 'rgba(120,150,180,0)')
  ctx.fillStyle = q
  ctx.fillRect(0, 0, s, s)
  return c
}

// Jagged lightning path from (x0,y0) to (x1,y1) by midpoint displacement.
function boltPath(x0, y0, x1, y1, spread, depth) {
  if (depth === 0) return [[x0, y0], [x1, y1]]
  const mx = (x0 + x1) / 2 + rand(-spread, spread)
  const my = (y0 + y1) / 2 + rand(-spread, spread) * 0.25
  const a = boltPath(x0, y0, mx, my, spread / 2, depth - 1)
  const b = boltPath(mx, my, x1, y1, spread / 2, depth - 1)
  return a.concat(b.slice(1))
}

export function createStorm(canvas, getButtonRect) {
  const g = canvas.getContext('2d')
  const reduce = matchMedia('(prefers-reduced-motion: reduce)')
  const streak = makeStreakSprite()
  const mistSprite = makeMistSprite()

  let w = 0
  let h = 0
  let dpr = 1
  let drops = []
  let splashes = [] // ripples on the ground
  let spray = [] // crown droplets
  let runoff = [] // water on / dripping off the button
  let mist = []
  let gusts = [] // fronts of strong wind sweeping across the scene
  let wisps = [] // wind-blown spray carried by a gust
  let nextGust = 2500
  let hover = false
  let strikeAt = 0
  let bolts = []
  let audio = null
  let last = 0
  let raf = 0

  const layout = () => {
    const sc = Math.max(w / IMG_W, h / IMG_H)
    const iw = IMG_W * sc
    const ih = IMG_H * sc
    return { sc, iw, ih, ox: (w - iw) / 2, oy: (h - ih) / 2 }
  }

  function newDrop(d, spawnAnywhere) {
    const z = Math.pow(Math.random(), 1.6) // most rain is far away
    const { oy, sc } = layout()
    const horizon = oy + HORIZON * sc
    d.z = z
    d.speed = lerp(7, 30, z) * rand(0.9, 1.1)
    d.len = d.speed * lerp(1.6, 2.6, z)
    d.wid = lerp(0.6, 2.2, z)
    d.alpha = lerp(0.16, 0.42, z) * rand(0.7, 1)
    // ground contact in perspective; the nearest drops fall past the camera
    d.land = z > 0.9 ? h + d.len + 40 : lerp(horizon + 6, h * 1.08, Math.pow(z / 0.9, 1.35))
    d.x = rand(-0.15 * w, 1.15 * w)
    d.y = spawnAnywhere ? rand(-d.len, d.land) : rand(-h * 0.25, 0) - d.len
    return d
  }

  function resize() {
    w = innerWidth
    h = innerHeight
    dpr = Math.min(devicePixelRatio || 1, 2)
    canvas.width = Math.round(w * dpr)
    canvas.height = Math.round(h * dpr)
    canvas.style.width = w + 'px'
    canvas.style.height = h + 'px'
    const count = Math.round(Math.min(1500, (w * h) / 900))
    drops = Array.from({ length: count }, () => newDrop({}, true))
    splashes = []
    spray = []
    wisps = []
    const { oy, sc } = layout()
    const horizon = oy + HORIZON * sc
    mist = Array.from({ length: 7 }, () => ({
      x: rand(-0.2 * w, 1.2 * w),
      y: rand(horizon - 40 * sc, h),
      r: rand(260, 520) * Math.max(sc, 0.5),
      v: rand(0.08, 0.25),
      a: rand(0.05, 0.11),
    }))
  }

  function wind(t) {
    // slow sway + gusts; negative = blowing to the left, as in the photo
    return (
      -0.2 +
      0.07 * Math.sin(t * 0.00027) +
      0.05 * Math.sin(t * 0.00091 + 1.7) +
      0.035 * Math.sin(t * 0.0023 + 0.4) * Math.max(0, Math.sin(t * 0.00019))
    )
  }

  // extra leftward wind at screen x from any gust passing through
  function gustAt(x) {
    let v = 0
    for (const q of gusts) {
      const d = (x - q.x) / q.width
      v += q.str * Math.exp(-d * d)
    }
    return v
  }

  function splash(x, y, z) {
    if (splashes.length < 700) {
      splashes.push({ x, y, r: 0, max: lerp(1.5, 13, z) * rand(0.7, 1.2), life: 1, z })
    }
    if (z > 0.25 && spray.length < 900) {
      const n = 1 + Math.floor(rand(z * 4))
      for (let i = 0; i < n; i++) {
        spray.push({
          x,
          y,
          vx: rand(-1, 1) * lerp(0.4, 2.2, z) - gustAt(x) * 2.5 * z,
          vy: -rand(0.6, 1.4) * lerp(0.8, 3.4, z),
          size: lerp(0.4, 1.4, z),
          floor: y,
          life: 1,
          z,
        })
      }
    }
  }

  function lamp(x, y, rx, ry, color) {
    g.save()
    g.translate(x, y)
    g.scale(rx, ry)
    const q = g.createRadialGradient(0, 0, 0, 0, 0, 1)
    q.addColorStop(0, color)
    q.addColorStop(1, 'transparent')
    g.fillStyle = q
    g.fillRect(-1, -1, 2, 2)
    g.restore()
  }

  function strike() {
    strikeAt = performance.now()
    const r = getButtonRect()
    if (!r) return
    const x = r.left + r.width / 2
    const top = rand(-0.1, 0.25) * w + x * 0.6
    const main = boltPath(top, -10, x, r.top, 140, 6)
    bolts = [{ pts: main, main: true }]
    // a couple of forks breaking off the main channel
    for (let i = 0; i < 2 + Math.floor(rand(2)); i++) {
      const p = main[Math.floor(rand(0.2, 0.7) * main.length)]
      const ex = p[0] + rand(-1, 1) * 160
      const ey = p[1] + rand(60, 180)
      bolts.push({ pts: boltPath(p[0], p[1], ex, ey, 60, 4), main: false })
    }
    try {
      audio ??= new AudioContext()
      audio.resume()
      const len = audio.sampleRate * 3
      const buf = audio.createBuffer(1, len, audio.sampleRate)
      const a = buf.getChannelData(0)
      let v = 0
      for (let i = 0; i < len; i++) {
        v = 0.9 * v + 0.1 * (Math.random() * 2 - 1)
        const crack = i < len * 0.04 ? 1.6 : 1
        const roll = 1 + 0.5 * Math.sin(i / (audio.sampleRate * 0.23))
        a[i] = v * crack * roll * Math.exp(-i / (len * 0.25))
      }
      const s = audio.createBufferSource()
      const f = audio.createBiquadFilter()
      const gain = audio.createGain()
      s.buffer = buf
      f.type = 'lowpass'
      f.frequency.value = 170
      gain.gain.value = 0.85
      s.connect(f).connect(gain).connect(audio.destination)
      s.start(audio.currentTime + 0.12)
    } catch {
      /* audio is optional */
    }
  }

  function frame(t) {
    raf = requestAnimationFrame(frame)
    const k = last ? Math.min(2.5, (t - last) / 16.667) : 1
    last = t
    const still = reduce.matches

    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    g.clearRect(0, 0, w, h)
    const r = getButtonRect() || { left: -1e4, right: -1e4, top: -1e4, bottom: -1e4, width: 0 }
    const { iw, ih } = layout()

    // lightning brightness: main flash plus a second flicker
    const ds = t - strikeAt
    const flash = strikeAt && ds < 900 ? Math.exp(-ds / 135) + 0.55 * Math.exp(-(((ds - 210) / 45) ** 2)) : 0

    // hazard indicators: blink only in the side-mirror repeaters
    // (positions measured on the 1536x1024 photo, mirrors at y≈665)
    const blink = still ? 1 : 0.5 + 0.5 * Math.tanh(5 * Math.sin(t / 245))
    for (const ix of [590, 932]) {
      const x = w / 2 + ((ix - IMG_W / 2) / IMG_W) * iw
      const y = h / 2 + ((665 - IMG_H / 2) / IMG_H) * ih
      lamp(x, y, iw * 0.022, ih * 0.016, `rgba(255,128,20,${blink * 0.42})`)
      lamp(x, y, iw * 0.0075, ih * 0.0032, `rgba(255,196,70,${blink})`)
      lamp(x, y + ih * 0.004, iw * 0.0035, ih * 0.0016, `rgba(255,240,200,${blink * 0.9})`)
    }

    // headlights only light up on the "Flash headlights" strike
    if (strikeAt && ds < 470) {
      const a = Math.max(0, 1 - ds / 470)
      for (const side of [-1, 1]) {
        const x = w / 2 + side * 0.098 * iw
        const y = h / 2 + 0.237 * ih
        lamp(x - side * iw * 0.014, y + ih * 0.005, iw * 0.09, ih * 0.062, `rgba(207,233,255,${a * 0.68})`)
        lamp(x - side * iw * 0.014, y + ih * 0.005, iw * 0.024, ih * 0.009, `rgba(255,255,255,${a})`)
        lamp(x, y + ih * 0.105, iw * 0.04, ih * 0.13, `rgba(190,219,255,${a * 0.48})`)
      }
    }

    // gusts: every few seconds a front of strong wind sweeps right-to-left
    if (!still) {
      if (t > nextGust) {
        const width = rand(0.22, 0.38) * w
        gusts.push({ x: w + width * 1.6, v: rand(0.75, 1.25) * (w / 2600), width, str: rand(0.4, 0.75) })
        nextGust = t + rand(3500, 8500)
      }
      for (const q of gusts) {
        q.x -= q.v * k * 16.667
        // spray torn off the rain and carried sideways by the gust
        let n = q.str * 5 * k
        while (n > 0 && wisps.length < 450) {
          if (Math.random() < n) {
            const y = h * Math.pow(Math.random(), 0.6)
            wisps.push({
              x: q.x + rand(-0.7, 0.7) * q.width,
              y,
              vx: -rand(9, 18) * q.str,
              vy: rand(1.5, 4),
              len: rand(50, 170),
              wid: rand(2, 7),
              a: rand(0.04, 0.11) * q.str * 1.6,
              life: 1,
            })
          }
          n -= 1
        }
      }
      gusts = gusts.filter((q) => q.x > -q.width * 1.6)
    }

    // the gust as a whole: a pale sheet of blown rain moving across
    for (const q of gusts) {
      g.globalAlpha = q.str * 0.16 * (1 + flash)
      g.drawImage(mistSprite, q.x - q.width * 1.2, h * 0.35, q.width * 2.4, h * 0.9)
      g.globalAlpha = q.str * 0.1 * (1 + flash)
      g.drawImage(mistSprite, q.x - q.width, h * 0.05, q.width * 2, h * 0.55)
    }
    g.globalAlpha = 1

    // low mist drifting over the road, pushed faster by gusts
    for (const m of mist) {
      if (!still) {
        m.x -= (m.v + gustAt(m.x) * 7) * k
        if (m.x < -m.r) m.x = w + m.r
      }
      g.globalAlpha = m.a * (1 + flash * 1.5)
      g.drawImage(mistSprite, m.x - m.r, m.y - m.r * 0.35, m.r * 2, m.r * 0.7)
    }
    g.globalAlpha = 1

    // ground ripples (flattened ellipses for perspective)
    for (const s of splashes) {
      if (!still) {
        s.r += (s.max - s.r) * 0.22 * k
        s.life -= 0.06 * k
      }
      if (s.life <= 0) continue
      g.strokeStyle = `rgba(190,220,245,${s.life * lerp(0.15, 0.4, s.z) * (1 + flash * 2)})`
      g.lineWidth = lerp(0.4, 1.1, s.z)
      g.beginPath()
      g.ellipse(s.x, s.y, s.r, s.r * 0.26, 0, 0, Math.PI * 2)
      g.stroke()
    }
    splashes = splashes.filter((s) => s.life > 0)

    // crown droplets thrown up by impacts
    g.fillStyle = 'rgb(200,228,250)'
    for (const p of spray) {
      if (!still) {
        p.vy += 0.22 * k * lerp(0.6, 1, p.z)
        p.x += p.vx * k
        p.y += p.vy * k
        p.life -= 0.035 * k
        if (p.y > p.floor + 1) p.life = 0
      }
      if (p.life <= 0) continue
      g.globalAlpha = Math.min(1, p.life * lerp(0.3, 0.75, p.z) * (1 + flash))
      g.beginPath()
      g.ellipse(p.x, p.y, p.size * 0.8, p.size * 1.15, 0, 0, Math.PI * 2)
      g.fill()
    }
    g.globalAlpha = 1
    spray = spray.filter((p) => p.life > 0)

    // falling rain
    const wd = wind(t)
    for (const d of drops) {
      const vx = (wd - gustAt(d.x) * lerp(0.7, 1.2, d.z)) * d.speed * lerp(0.85, 1.15, d.z)
      const vy = d.speed
      if (!still) {
        const oldY = d.y
        d.x += vx * k
        d.y += vy * k
        // drops passing in front of the button land on it
        if (d.z > 0.45 && oldY < r.top + 5 && d.y >= r.top + 5 && d.x > r.left + 12 && d.x < r.right - 12) {
          runoff.push({ x: d.x, y: r.top + 5, k: 0, u: d.x < r.left + r.width / 2 ? -1 : 1 })
          splash(d.x, r.top + 4, 0.35)
          newDrop(d, false)
          continue
        }
        if (d.y >= d.land) {
          if (d.land < h + 5 && Math.random() < 0.85) splash(d.x, d.land, d.z)
          newDrop(d, false)
          continue
        }
      }
      const ang = Math.atan2(vx, vy)
      const cos = Math.cos(ang)
      const sin = Math.sin(ang)
      // sprite tail points opposite to the motion, head sits at (x, y)
      g.setTransform(dpr * cos, -dpr * sin, dpr * sin, dpr * cos, dpr * d.x, dpr * d.y)
      g.globalAlpha = Math.min(1, d.alpha * (1 + flash * 2.2))
      const sw = d.wid * 3.2
      g.drawImage(streak, -sw / 2, -d.len, sw, d.len)
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    g.globalAlpha = 1

    // wind-blown spray streaks
    for (const p of wisps) {
      if (!still) {
        p.x += p.vx * k
        p.y += p.vy * k
        p.life -= 0.022 * k
      }
      if (p.life <= 0) continue
      const ang = Math.atan2(p.vx, p.vy)
      const c = Math.cos(ang)
      const sn = Math.sin(ang)
      g.setTransform(dpr * c, -dpr * sn, dpr * sn, dpr * c, dpr * p.x, dpr * p.y)
      g.globalAlpha = p.a * Math.sin(Math.PI * p.life) * (1 + flash * 2)
      g.drawImage(streak, -p.wid / 2, -p.len, p.wid, p.len)
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    g.globalAlpha = 1
    wisps = wisps.filter((p) => p.life > 0 && p.x > -200)

    // water running over the button while hovered, then dripping off
    if (!still && hover && Math.random() < 0.65 * k) {
      runoff.push({ x: r.left + 20 + Math.random() * (r.width - 40), y: r.top + 5, k: 0, u: Math.random() < 0.5 ? -1 : 1 })
    }
    for (const d of runoff) {
      if (!d.k) {
        const ox = d.x
        if (!still) {
          d.x += d.u * (0.8 + (d.y - r.top) * 0.035) * k
          d.y += 0.64 * k
        }
        if (d.x < r.left + 7 || d.x > r.right - 7 || d.y > r.bottom - 5) d.k = 1
        g.strokeStyle = 'rgba(197,234,255,0.5)'
        g.lineWidth = 1.5
        g.beginPath()
        g.moveTo(ox - d.u * 4, d.y - 6)
        g.quadraticCurveTo(ox, d.y - 3, d.x, d.y)
        g.stroke()
      } else {
        if (!still) {
          d.k += 0.21 * k
          d.y += d.k * k
          d.x += d.u * 0.48 * k
        }
        // a falling drip stretches into a short, fading streak
        const fade = Math.max(0, 1 - (d.y - r.bottom) / (h * 0.6))
        const len = Math.min(16, 2 + d.k * 1.6)
        g.globalAlpha = 0.55 * fade
        g.drawImage(streak, d.x - 2, d.y - len, 4, len)
        g.globalAlpha = 1
      }
    }
    runoff = runoff.filter((d) => d.y < h + 15)

    // lightning
    if (strikeAt && ds < 420) {
      const a = Math.exp(-ds / 135) + 0.5 * Math.exp(-(((ds - 210) / 45) ** 2))
      g.fillStyle = `rgba(174,211,255,${Math.min(0.35, a * 0.27)})`
      g.fillRect(0, 0, w, h)
      g.lineJoin = 'round'
      g.lineCap = 'round'
      for (const b of bolts) {
        const widths = b.main ? [17, 6, 1.8] : [8, 3, 0.9]
        for (let i = 0; i < 3; i++) {
          g.beginPath()
          b.pts.forEach(([x, y], j) => (j ? g.lineTo(x, y) : g.moveTo(x, y)))
          g.strokeStyle = `rgba(${i === 2 ? '248,253,255' : '100,175,255'},${Math.min(1, a) * (i === 2 ? 1 : 0.24) * (b.main ? 1 : 0.7)})`
          g.lineWidth = widths[i]
          g.stroke()
        }
      }
    }
  }

  resize()
  addEventListener('resize', resize)
  raf = requestAnimationFrame(frame)

  return {
    strike,
    setHover: (v) => {
      hover = v
    },
    destroy() {
      cancelAnimationFrame(raf)
      removeEventListener('resize', resize)
      audio?.close?.()
    },
  }
}
