import { expect, test } from "bun:test"
import { type Bounds, doBoundsOverlap } from "@tscircuit/math-utils"
import { createBoundsGrid } from "../../../lib/length-matching/validation/createBoundsGrid"

test("a bounds grid finds every item that a full scan finds", () => {
  // Integer coordinates make many bounds touch exactly, including at cell edges.
  let seed = 1
  const nextInteger = (limit: number): number => {
    seed = (seed * 48271) % 2147483647
    return seed % limit
  }
  const createBounds = (): Bounds => {
    const minX = nextInteger(70) - 10
    const minY = nextInteger(70) - 10
    return {
      minX,
      minY,
      maxX: minX + nextInteger(20),
      maxY: minY + nextInteger(20),
    }
  }
  for (const itemCount of [0, 1, 4, 5, 40, 200]) {
    const items = Array.from({ length: itemCount }, () => ({
      bounds: createBounds(),
    }))
    const getItemsNear = createBoundsGrid(items)
    for (let query = 0; query < 200; query++) {
      const bounds = createBounds()
      const expected = items.filter((item) =>
        doBoundsOverlap(bounds, item.bounds),
      )
      const found = getItemsNear(bounds).filter((item) =>
        doBoundsOverlap(bounds, item.bounds),
      )
      expect(new Set(found)).toEqual(new Set(expected))
    }
  }
})
