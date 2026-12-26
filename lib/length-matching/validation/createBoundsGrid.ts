import type { Bounds } from "@tscircuit/math-utils"

type Bounded = { bounds: Bounds }
type BoundsGridQuery<T extends Bounded> = (bounds: Bounds) => readonly T[]

const MAX_CELLS_PER_AXIS = 32

/** Bucket items by bounds. A query returns every overlapping item, possibly
 * more than once, plus nearby items that the caller must still reject. */
export const createBoundsGrid = <T extends Bounded>(
  items: T[],
): BoundsGridQuery<T> => {
  if (items.length <= 4) return (): readonly T[] => items
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const { bounds } of items) {
    minX = Math.min(minX, bounds.minX)
    minY = Math.min(minY, bounds.minY)
    maxX = Math.max(maxX, bounds.maxX)
    maxY = Math.max(maxY, bounds.maxY)
  }
  const size = Math.min(MAX_CELLS_PER_AXIS, items.length)
  const scaleX = size / (maxX - minX || 1)
  const scaleY = size / (maxY - minY || 1)
  // Clamping is monotonic, so overlapping bounds always share a cell.
  const getCell = (offset: number): number =>
    Math.max(0, Math.min(size - 1, Math.floor(offset)))
  const cells: T[][] = Array.from({ length: size * size }, () => [])
  for (const item of items) {
    const { bounds } = item
    const lastX = getCell((bounds.maxX - minX) * scaleX)
    const lastY = getCell((bounds.maxY - minY) * scaleY)
    for (let y = getCell((bounds.minY - minY) * scaleY); y <= lastY; y++)
      for (let x = getCell((bounds.minX - minX) * scaleX); x <= lastX; x++)
        cells[y * size + x]!.push(item)
  }
  return (bounds: Bounds): readonly T[] => {
    const firstX = getCell((bounds.minX - minX) * scaleX)
    const lastX = getCell((bounds.maxX - minX) * scaleX)
    const firstY = getCell((bounds.minY - minY) * scaleY)
    const lastY = getCell((bounds.maxY - minY) * scaleY)
    if (firstX === lastX && firstY === lastY)
      return cells[firstY * size + firstX]!
    const nearby: T[] = []
    for (let y = firstY; y <= lastY; y++)
      for (let x = firstX; x <= lastX; x++)
        for (const item of cells[y * size + x]!) nearby.push(item)
    return nearby
  }
}
