import { expect, test } from "bun:test"
import { createMeanderReplacement } from "../../../lib/length-matching/candidate/createMeanderReplacement"
import type { SegmentCandidate } from "../../../lib/length-matching/internal-types"
import { createMeanderGeometryValidator } from "../../../lib/length-matching/validation/createMeanderGeometryValidator"
import type { HighDensityRoute, Obstacle } from "../../../lib/types"

test("finds the deepest clear tooth depth that a dense scan finds", () => {
  const createRoute = (
    connectionName: string,
    points: [number, number][],
  ): HighDensityRoute => ({
    connectionName,
    traceThickness: 0.1,
    viaDiameter: 0.3,
    route: points.map(([x, y]) => ({ x, y, z: 0 })),
    vias: [],
  })
  const createPad = (x: number, y: number, size: number): Obstacle => ({
    type: "rect",
    layers: ["top"],
    center: { x, y },
    width: size,
    height: size,
    connectedTo: [],
  })
  const route = createRoute("main", [
    [0, 0],
    [10, 0],
  ])
  const candidate: SegmentCandidate = {
    routeIndex: 0,
    segmentIndex: 0,
    segmentLength: 10,
    toothCount: 1,
    maximumDepth: 4,
    minimumHeight: 0,
    toothPitch: 2,
    placement: "positive",
    heightProfile: "uniform",
  }
  const viaRoute = createRoute("via", [
    [4.6, 2.5],
    [4.6, 2.5],
  ])
  viaRoute.vias = [{ x: 4.6, y: 2.5 }]
  const wire = createRoute("wire", [
    [2, 2],
    [8, 3],
  ])
  const scenes = [
    { obstacles: [], neighbors: [] },
    { obstacles: [createPad(5, 3, 1)], neighbors: [] },
    // The tooth fits around a small pad, so clear depths have a gap.
    { obstacles: [createPad(5, 1, 0.2)], neighbors: [] },
    {
      obstacles: [createPad(5, 1, 0.2), createPad(5, 3.5, 1)],
      neighbors: [],
    },
    { obstacles: [], neighbors: [wire] },
    { obstacles: [], neighbors: [viaRoute] },
    {
      obstacles: [],
      neighbors: [],
      bounds: { minX: -1, maxX: 11, minY: -1, maxY: 2.2 },
    },
  ]
  const scanStep = 0.001
  const depths = scenes.map(({ obstacles, neighbors, bounds }) => {
    const { isGeometryValid, getMaximumToothDepth } =
      createMeanderGeometryValidator({
        candidate,
        route,
        routedRoutes: [route, ...neighbors],
        obstacles,
        obstacleMargin: 0.1,
        layerCount: 2,
        bounds,
      })
    let scanned = candidate.maximumDepth
    while (
      scanned > 0 &&
      !isGeometryValid(
        createMeanderReplacement({
          ...candidate,
          route,
          toothDepths: [scanned],
        }),
      )
    )
      scanned -= scanStep
    const depth = getMaximumToothDepth(0)
    const deepestTooth = createMeanderReplacement({
      ...candidate,
      route,
      toothDepths: [depth],
    })
    expect(isGeometryValid(deepestTooth)).toBe(true)
    expect(depth).toBeGreaterThanOrEqual(scanned)
    expect(depth - scanned).toBeLessThanOrEqual(scanStep)
    return depth
  })
  expect(depths[0]).toBe(4)
  expect(depths[2]).toBe(4)
  for (const index of [1, 3, 4, 5, 6]) {
    expect(depths[index]).toBeGreaterThan(0)
    expect(depths[index]).toBeLessThan(4)
  }
})
