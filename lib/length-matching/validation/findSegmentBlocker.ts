import { doBoundsOverlap } from "@tscircuit/math-utils"
import { getMinimumSegmentDistance } from "../../route-geometry"
import type { LayerGeometry } from "./createMeanderClearanceQuery"
import { doesSegmentTouchBounds } from "./doesSegmentTouchBounds"
import { getPointToSegmentDistance } from "./getPointToSegmentDistance"
import { getSegmentBounds, type Segment } from "./getSegmentBounds"

/** Whether one specific piece of copper is too close to a segment. */
export type BlockerTest = (segment: Segment) => boolean

type SegmentBlockerInput = {
  segment: Segment
  layer: LayerGeometry
  obstacleMargin: number
  /** Pads of this connection may touch the segment. */
  terminalConnectionName?: string
}

/** Find copper that is too close to a segment, as a test for that copper. */
export const findSegmentBlocker = ({
  segment,
  layer,
  obstacleMargin,
  terminalConnectionName,
}: SegmentBlockerInput): BlockerTest | null => {
  const { start, end } = segment
  const segmentBounds = getSegmentBounds(segment, obstacleMargin)
  for (const obstacle of layer.getObstaclesNear(segmentBounds)) {
    if (!doBoundsOverlap(segmentBounds, obstacle.bounds)) continue
    if (
      terminalConnectionName !== undefined &&
      obstacle.connectedTo.includes(terminalConnectionName)
    )
      continue
    if (doesSegmentTouchBounds(segment, obstacle.inflatedBounds))
      return (tested) => doesSegmentTouchBounds(tested, obstacle.inflatedBounds)
  }
  for (const wire of layer.getWiresNear(segmentBounds)) {
    if (!doBoundsOverlap(segmentBounds, wire.bounds)) continue
    if (
      getMinimumSegmentDistance(start, end, wire.start, wire.end) <
      wire.clearance
    )
      return (tested) =>
        getMinimumSegmentDistance(
          tested.start,
          tested.end,
          wire.start,
          wire.end,
        ) < wire.clearance
  }
  for (const via of layer.getViasNear(segmentBounds)) {
    if (!doBoundsOverlap(segmentBounds, via.bounds)) continue
    if (
      via.allowEndpoint &&
      (Math.hypot(via.x - start.x, via.y - start.y) <= 1e-8 ||
        Math.hypot(via.x - end.x, via.y - end.y) <= 1e-8)
    )
      continue
    if (getPointToSegmentDistance(via, segment) < via.clearance)
      return (tested) => getPointToSegmentDistance(via, tested) < via.clearance
  }
  return null
}
