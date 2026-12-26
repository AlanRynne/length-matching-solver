import { expect, test } from "bun:test"
import { evaluateMeanderCandidate } from "../../lib/length-matching/candidate/evaluateMeanderCandidate"
import type { SegmentCandidate } from "../../lib/length-matching/internal-types"
import { createMeanderGeometryValidator } from "../../lib/length-matching/validation/createMeanderGeometryValidator"
import type { HighDensityRoute, Obstacle } from "../../lib/types"

test("keeps a meander that copper stops short of the target length", () => {
  const route: HighDensityRoute = {
    connectionName: "main",
    traceThickness: 0.1,
    viaDiameter: 0.3,
    route: [
      { x: 0, y: 0, z: 0 },
      { x: 10, y: 0, z: 0 },
    ],
    vias: [],
  }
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
  // The tooth is clear below the first pad and between the pads.
  const obstacles = [2, 4].map(
    (y): Obstacle => ({
      type: "rect",
      layers: ["top"],
      center: { x: 5, y },
      width: 0.4,
      height: 0.4,
      connectedTo: [],
    }),
  )
  const attempt = evaluateMeanderCandidate({
    candidate,
    route,
    connectionName: "main",
    targetAddedLength: 3,
    lengthTolerance: 0.01,
    ...createMeanderGeometryValidator({
      candidate,
      route,
      routedRoutes: [route],
      obstacles,
      obstacleMargin: 0.1,
      layerCount: 2,
    }),
  })
  expect(attempt.maximumToothDepths[0]).toBeCloseTo(3.65, 6)
  expect(attempt.predictedToothDepths[0]).toBeCloseTo(1.65, 6)
  expect(attempt.invalidReason).toBeNull()
})
