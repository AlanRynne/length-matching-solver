import type { RoutePoint } from "../../types"
import type { SegmentCandidate } from "../internal-types"
import {
  type ClearanceInput,
  createMeanderClearanceQuery,
} from "./createMeanderClearanceQuery"
import { findMaximumToothDepth } from "./findMaximumToothDepth"
import { isCandidateGeometryValid } from "./isCandidateGeometryValid"

type MeanderFit = ClearanceInput & { candidate: SegmentCandidate }
export type MeanderGeometryValidator = {
  isGeometryValid: (meanderPoints: RoutePoint[]) => boolean
  /** Deepest clear depth of one tooth while every other tooth is flat. */
  getMaximumToothDepth: (toothIndex: number) => number
}

/** Share one clearance query across all tooth and profile searches of this fit. */
export const createMeanderGeometryValidator = ({
  candidate,
  ...input
}: MeanderFit): MeanderGeometryValidator => {
  const getLayerGeometry = createMeanderClearanceQuery(input, candidate)
  const obstacleMargin = input.route.traceThickness / 2 + input.obstacleMargin
  return {
    isGeometryValid: (meanderPoints: RoutePoint[]): boolean =>
      isCandidateGeometryValid({ ...input, meanderPoints }, getLayerGeometry),
    getMaximumToothDepth: (toothIndex: number): number =>
      findMaximumToothDepth({
        candidate,
        toothIndex,
        route: input.route,
        bounds: input.bounds,
        obstacleMargin,
        getLayerGeometry,
      }),
  }
}
