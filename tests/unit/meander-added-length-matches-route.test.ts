import { expect, test } from "bun:test"
import { getMeanderAddedLength } from "../../lib/length-matching/candidate/getMeanderAddedLength"
import { replaceSegmentWithMeander } from "../../lib/length-matching/candidate/replaceSegmentWithMeander"
import { getRouteLength } from "../../lib/route-geometry"
import type { HighDensityRoute } from "../../lib/types"

test("calculates the same added length as the built meander route", () => {
  const route: HighDensityRoute = {
    connectionName: "main",
    traceThickness: 0.1,
    viaDiameter: 0.3,
    route: [
      { x: -2, y: 1, z: 0 },
      { x: 1, y: 2, z: 0 },
      { x: 7, y: 10, z: 0 },
      { x: 9, y: 10, z: 0 },
    ],
    vias: [],
  }
  const originalLength = getRouteLength(route)
  const depthProfiles = [
    [0, 0, 0, 0],
    [3, 3, 3, 3],
    // Shallow teeth, where the depth limits every corner radius.
    [0.1, 0.2, 0.05, 0.3],
    // Left out teeth widen the gap next to their neighbors.
    [0, 2.5, 0, 2.5],
    [4, 0, 0, 0.7],
    [0.9, 1.4, 5, 0],
  ]
  // The larger pitch leaves leads that are shorter than a tooth is wide.
  for (const toothPitch of [0.6, 2, 2.8]) {
    for (const toothDepths of depthProfiles) {
      const input = {
        route,
        segmentIndex: 1,
        toothCount: 4,
        toothPitch,
        toothDepths,
        placement: "balanced" as const,
      }
      const builtLength =
        getRouteLength({ ...route, route: replaceSegmentWithMeander(input) }) -
        originalLength
      expect(getMeanderAddedLength(input)).toBeCloseTo(builtLength, 11)
    }
  }
})
