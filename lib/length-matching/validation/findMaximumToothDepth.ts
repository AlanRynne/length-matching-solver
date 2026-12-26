import { type Bounds, isPointInsideBounds } from "@tscircuit/math-utils"
import { getSegmentLength } from "../../route-geometry"
import type { HighDensityRoute, RoutePoint } from "../../types"
import { MEANDER_CURVE_SEGMENT_COUNT } from "../candidate/createMeanderReplacement"
import type { SegmentCandidate } from "../internal-types"
import type { MeanderClearanceQuery } from "./createMeanderClearanceQuery"
import { type BlockerTest, findSegmentBlocker } from "./findSegmentBlocker"
import { isRetainedSegment } from "./isRetainedSegment"

type ToothPiece = { start: RoutePoint; end: RoutePoint }
type ToothBlocker = { pieceIndex: number; isBlocked: BlockerTest }
type MaximumToothDepthInput = {
  candidate: SegmentCandidate
  toothIndex: number
  route: HighDensityRoute
  bounds?: Bounds
  obstacleMargin: number
  getLayerGeometry: MeanderClearanceQuery
}

/** Depths are multiples of maximumDepth / DEPTH_STEP_COUNT. */
const DEPTH_STEP_COUNT = 2 ** 32
const POINTS_PER_CORNER = MEANDER_CURVE_SEGMENT_COUNT + 1
const TOOTH_PIECE_COUNT = 4 * POINTS_PER_CORNER - 1

/**
 * Find the deepest clear depth of one tooth on an otherwise straight segment.
 *
 * Between the depths where a corner radius stops growing, every tooth point
 * moves linearly with depth and every piece keeps its direction. One piece is
 * then too close to one convex blocker over a single interval of depths. Start
 * at the maximum depth and jump below that interval for each blocker found.
 */
export const findMaximumToothDepth = ({
  candidate,
  toothIndex,
  route,
  bounds,
  obstacleMargin,
  getLayerGeometry,
}: MaximumToothDepthInput): number => {
  const origin = route.route[candidate.segmentIndex]!
  const target = route.route[candidate.segmentIndex + 1]!
  const segmentLength = getSegmentLength(origin, target)
  const tangentX = (target.x - origin.x) / segmentLength
  const tangentY = (target.y - origin.y) / segmentLength
  const isPositiveSide =
    candidate.placement === "balanced"
      ? toothIndex % 2 === 1
      : candidate.placement === "positive"
  const side = isPositiveSide ? 1 : -1
  const toothWidth = candidate.toothPitch / 2
  const entry =
    (segmentLength - (candidate.toothCount - 0.5) * candidate.toothPitch) / 2 +
    toothIndex * candidate.toothPitch
  const exit = entry + toothWidth
  const exitLead = segmentLength - exit
  const depthStep = candidate.maximumDepth / DEPTH_STEP_COUNT
  const layer = getLayerGeometry(origin.z)

  /** Match the corner rounding in createMeanderReplacement. */
  const getToothPoint = (pointIndex: number, depth: number): RoutePoint => {
    const corner = Math.floor(pointIndex / POINTS_PER_CORNER)
    const progress =
      (pointIndex % POINTS_PER_CORNER) / MEANDER_CURVE_SEGMENT_COUNT
    const lead = corner === 0 ? entry : corner === 3 ? exitLead : toothWidth
    const radius = Math.min(lead, depth) / 2
    const before = (1 - progress) ** 2 * radius
    const after = progress ** 2 * radius
    let along = corner < 2 ? entry : exit
    let outward = corner === 1 || corner === 2 ? depth : 0
    if (corner % 2 === 0) along -= before
    else along += after
    if (corner === 0) outward += after
    else if (corner === 1) outward -= before
    else if (corner === 2) outward -= after
    else outward += before
    return {
      x: origin.x + tangentX * along - tangentY * side * outward,
      y: origin.y + tangentY * along + tangentX * side * outward,
      z: origin.z,
    }
  }
  const getToothPiece = (pieceIndex: number, depth: number): ToothPiece => ({
    start: getToothPoint(pieceIndex, depth),
    end: getToothPoint(pieceIndex + 1, depth),
  })
  const findBlocker = (depth: number): ToothBlocker | null => {
    let start = getToothPoint(0, depth)
    for (let pieceIndex = 0; pieceIndex < TOOTH_PIECE_COUNT; pieceIndex++) {
      const end = getToothPoint(pieceIndex + 1, depth)
      const piece = { start, end }
      start = end
      if (bounds && !isPointInsideBounds(end, bounds)) {
        const isBlocked: BlockerTest = (tested) =>
          !isPointInsideBounds(tested.end, bounds)
        return { pieceIndex, isBlocked }
      }
      const isBlocked = findSegmentBlocker({
        segment: piece,
        layer,
        obstacleMargin,
      })
      if (isBlocked && !isRetainedSegment(piece, getLayerGeometry))
        return { pieceIndex, isBlocked }
    }
    return null
  }

  // Tooth points change speed where a corner radius reaches its limit.
  const speedChangeDepths = [toothWidth, entry, exitLead]
  let step = DEPTH_STEP_COUNT
  while (step > 0) {
    const depth = step * depthStep
    const blocker = findBlocker(depth)
    if (!blocker) return depth
    const isBlockedAtStep = (testedStep: number): boolean =>
      blocker.isBlocked(
        getToothPiece(blocker.pieceIndex, testedStep * depthStep),
      )
    let clearStep = 0
    for (const speedChangeDepth of speedChangeDepths)
      if (speedChangeDepth < depth)
        clearStep = Math.max(
          clearStep,
          Math.min(step - 1, Math.ceil(speedChangeDepth / depthStep)),
        )
    if (isBlockedAtStep(clearStep)) {
      step = clearStep - 1
      continue
    }
    let blockedStep = step
    while (blockedStep - clearStep > 1) {
      const testedStep = Math.floor((clearStep + blockedStep) / 2)
      if (isBlockedAtStep(testedStep)) blockedStep = testedStep
      else clearStep = testedStep
    }
    step = clearStep
  }
  return 0
}
