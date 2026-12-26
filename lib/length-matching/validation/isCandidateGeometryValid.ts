import { isPointInsideBounds } from "@tscircuit/math-utils"
import type { RoutePoint } from "../../types"
import { getLogicalConnectionName } from "../connection-routes"
import {
  type ClearanceInput,
  createMeanderClearanceQuery,
  type MeanderClearanceQuery,
} from "./createMeanderClearanceQuery"
import { findSegmentBlocker } from "./findSegmentBlocker"
import { isRetainedSegment } from "./isRetainedSegment"

/** Check candidate bounds, obstacle clearance, and clearance from other connections. */
export const isCandidateGeometryValid = (
  input: ClearanceInput & { meanderPoints: RoutePoint[] },
  getLayerGeometry: MeanderClearanceQuery = createMeanderClearanceQuery(input),
): boolean => {
  const { bounds, meanderPoints } = input
  if (
    bounds &&
    meanderPoints.some((point) => !isPointInsideBounds(point, bounds))
  )
    return false
  const connectionName = getLogicalConnectionName(input.route)
  const obstacleMargin = input.route.traceThickness / 2 + input.obstacleMargin
  const hasNewGeometry = meanderPoints.some(
    (point) =>
      !isRetainedSegment({ start: point, end: point }, getLayerGeometry),
  )
  for (let index = 0; index < meanderPoints.length - 1; index++) {
    const start = meanderPoints[index]!
    const end = meanderPoints[index + 1]!
    const segment = { start, end }
    const isTerminalLead = index === 0 || index === meanderPoints.length - 2
    const blocker = findSegmentBlocker({
      segment,
      layer: getLayerGeometry(start.z),
      obstacleMargin,
      terminalConnectionName: isTerminalLead ? connectionName : undefined,
    })
    if (!blocker) continue
    // Unchanged straight leads retain their existing clearance state.
    if (hasNewGeometry && isRetainedSegment(segment, getLayerGeometry)) continue
    return false
  }
  return true
}
