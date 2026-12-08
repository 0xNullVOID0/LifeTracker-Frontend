export function niceStep(span: number, scale: 'co2' | 'decimal'): number {
  if (scale === 'co2') {
    if (span <= 150) return 50
    if (span <= 400) return 100
    return 200
  }
  if (span <= 2) return 0.5
  if (span <= 8) return 1
  return 2
}

export function snapDomain(min: number, max: number, step: number, floor = 0): [number, number] {
  const lo = Math.max(floor, Math.floor(min / step) * step)
  const hi = Math.ceil(max / step) * step
  if (lo === hi) return [Math.max(floor, lo - step), hi + step]
  return [lo, hi]
}

export function axisTicks(lo: number, hi: number, step: number): number[] {
  const ticks: number[] = []
  const start = Math.round(lo / step) * step
  for (let value = start; value <= hi + step / 2; value += step) {
    ticks.push(Math.round(value / step) * step)
  }
  return ticks
}

export function formatClimateTick(value: number, scale: 'co2' | 'decimal'): string {
  if (scale === 'co2') return String(Math.round(value))
  return value.toFixed(1)
}
