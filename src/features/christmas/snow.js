// Canvas snow. `drift` is the quiet background fall; `flurry` is the short
// gust that crosses the screen when a member switches Christmas on.
const MODES = {
  drift: { areaPerFlake: 17000, most: 80, fall: 26, wind: 7, size: 1 },
  flurry: { areaPerFlake: 6500, most: 170, fall: 230, wind: 330, size: 1.35 },
}
const PHONE_WIDTH = 900

export function flakeCount(width, height, mode = 'drift') {
  const { areaPerFlake, most } = MODES[mode]
  // Phones get about a third as many flakes at most.
  const limit = width <= PHONE_WIDTH ? Math.round(most / 3) : most
  return Math.min(limit, Math.round((width * height) / areaPerFlake))
}

export function makeFlake(width, height, mode = 'drift', random = Math.random) {
  const { fall, wind, size } = MODES[mode]
  const depth = 0.35 + random() * 0.65
  const flurry = mode === 'flurry'
  return {
    // A flurry starts off to the left and is carried across.
    x: flurry ? (random() * 1.5 - 1.5) * width : random() * width,
    y: flurry ? (random() * 1.3 - 0.5) * height : random() * height,
    radius: (1 + depth * 2.4) * size,
    crystal: depth > 0.82,
    fall: fall * depth * (0.8 + random() * 0.4),
    wind: wind * depth,
    sway: 6 + random() * 12,
    phase: random() * Math.PI * 2,
    alpha: 0.45 + depth * 0.5,
  }
}

export function moveFlake(flake, seconds, width, height, mode = 'drift') {
  flake.phase += seconds * 0.7
  flake.x +=
    (flake.wind + Math.sin(flake.phase) * flake.sway) * Math.min(seconds, 0.05)
  flake.y += flake.fall * Math.min(seconds, 0.05)
  if (mode === 'flurry') return flake
  const edge = flake.radius * 3
  if (flake.y > height + edge) flake.y = -edge
  if (flake.x > width + edge) flake.x = -edge
  if (flake.x < -edge) flake.x = width + edge
  return flake
}

function drawFlake(context, flake) {
  context.globalAlpha = flake.alpha
  if (!flake.crystal) {
    context.beginPath()
    context.arc(flake.x, flake.y, flake.radius, 0, Math.PI * 2)
    context.fill()
    return
  }
  const reach = flake.radius * 1.9
  context.beginPath()
  for (let arm = 0; arm < 3; arm += 1) {
    const angle = flake.phase * 0.4 + (arm * Math.PI) / 3
    const dx = Math.cos(angle) * reach
    const dy = Math.sin(angle) * reach
    context.moveTo(flake.x - dx, flake.y - dy)
    context.lineTo(flake.x + dx, flake.y + dy)
  }
  context.stroke()
}

/** Runs until the returned function is called. Browsers pause animation frames
 *  in hidden tabs, so nothing is drawn there. */
export function startSnow(canvas, mode = 'drift') {
  const context = canvas.getContext('2d')
  if (!context) return () => {}
  let width = 0
  let height = 0
  let flakes = []
  let frame = 0
  let last = 0

  // The colour comes from CSS so it follows Light and Dark.
  const recolour = () => {
    const { color } = getComputedStyle(canvas)
    context.fillStyle = color
    context.strokeStyle = color
    context.lineWidth = 1.3
    context.lineCap = 'round'
  }
  const resize = () => {
    const ratio = Math.min(globalThis.devicePixelRatio || 1, 2)
    width = canvas.clientWidth
    height = canvas.clientHeight
    canvas.width = Math.round(width * ratio)
    canvas.height = Math.round(height * ratio)
    context.setTransform(ratio, 0, 0, ratio, 0, 0)
    recolour()
    const count = flakeCount(width, height, mode)
    flakes = flakes.slice(0, count)
    while (flakes.length < count) flakes.push(makeFlake(width, height, mode))
  }
  const tick = (time) => {
    const seconds = last ? (time - last) / 1000 : 0
    last = time
    context.clearRect(0, 0, width, height)
    for (const flake of flakes) {
      moveFlake(flake, seconds, width, height, mode)
      drawFlake(context, flake)
    }
    frame = requestAnimationFrame(tick)
  }

  const sizes = new ResizeObserver(resize)
  const themes = new MutationObserver(recolour)
  sizes.observe(canvas)
  themes.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme'],
  })
  resize()
  frame = requestAnimationFrame(tick)
  return () => {
    cancelAnimationFrame(frame)
    sizes.disconnect()
    themes.disconnect()
  }
}
