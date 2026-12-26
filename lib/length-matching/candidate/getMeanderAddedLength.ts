import { getSegmentLength } from "../../route-geometry"
import {
  MEANDER_CURVE_SEGMENT_COUNT,
  type MeanderGeometryInput,
} from "./createMeanderReplacement"

/** Chord length of one rounded corner, per unit of corner radius. */
const CORNER_LENGTH_PER_RADIUS = Array.from(
  { length: MEANDER_CURVE_SEGMENT_COUNT },
  (_, segment): number => {
    const start = segment / MEANDER_CURVE_SEGMENT_COUNT
    const end = (segment + 1) / MEANDER_CURVE_SEGMENT_COUNT
    return Math.hypot(end ** 2 - start ** 2, (1 - start) ** 2 - (1 - end) ** 2)
  },
).reduce((total, length) => total + length, 0)

/**
 * Calculate how much length a meander adds without building its points.
 *
 * A square tooth adds twice its depth. Rounding a corner replaces two straight
 * runs of one radius each with the corner's chords. The result matches the
 * route built by createMeanderReplacement up to floating-point rounding.
 */
export const getMeanderAddedLength = (input: MeanderGeometryInput): number => {
  const segmentLength = getSegmentLength(
    input.route.route[input.segmentIndex]!,
    input.route.route[input.segmentIndex + 1]!,
  )
  const toothWidth = input.toothPitch / 2
  const leadLength =
    (segmentLength - (input.toothCount - 0.5) * input.toothPitch) / 2
  let totalDepth = 0
  let totalRadius = 0
  let previousExit = 0
  let previousDepth = Infinity
  for (let toothIndex = 0; toothIndex < input.toothCount; toothIndex++) {
    const depth = input.toothDepths[toothIndex]!
    // createMeanderReplacement leaves out teeth without depth.
    if (depth === 0) continue
    const entry = leadLength + toothIndex * input.toothPitch
    const gap = entry - previousExit
    // The gap before a tooth is shared by the corners at both of its ends.
    if (previousDepth !== Infinity)
      totalRadius += Math.min(gap, previousDepth) / 2
    totalRadius += Math.min(gap, depth) / 2 + Math.min(toothWidth, depth)
    totalDepth += depth
    previousExit = entry + toothWidth
    previousDepth = depth
  }
  if (previousDepth !== Infinity)
    totalRadius += Math.min(segmentLength - previousExit, previousDepth) / 2
  return 2 * totalDepth - (2 - CORNER_LENGTH_PER_RADIUS) * totalRadius
}
