import { getRouteLength } from "../../route-geometry"
import type { HighDensityRoute, RoutePoint } from "../../types"
import type {
  MeanderHeightProfile,
  RegressionAttempt,
  RegressionAttemptOutcome,
  SegmentCandidate,
} from "../internal-types"
import { getMeanderQualityScore } from "../meander-quality"
import { createMeanderReplacement } from "./createMeanderReplacement"
import { getMeanderAddedLength } from "./getMeanderAddedLength"
import { replaceSegmentWithMeander } from "./replaceSegmentWithMeander"

const DEPTH_SEARCH_ITERATIONS = 32
const ADDED_LENGTH_ROUNDING = 1e-10

type FittedDepthProfile = {
  toothDepths: number[]
  depthLevel: number
  /** Copper stops this profile before it reaches the target length. */
  isBlocked: boolean
}

/** Fit a scale factor over clearance-limited tooth depths and predict a route. */
export const evaluateMeanderCandidate = (input: {
  candidate: SegmentCandidate
  route: HighDensityRoute
  connectionName: string
  targetAddedLength: number
  lengthTolerance: number
  isGeometryValid: (meanderPoints: RoutePoint[]) => boolean
  getMaximumToothDepth: (toothIndex: number) => number
  getCenterlineDistanceCost?: (meanderPoints: RoutePoint[]) => number | null
}): RegressionAttempt => {
  const getToothHeightWeights = (profile: {
    toothCount: number
    heightProfile: MeanderHeightProfile
  }): number[] => {
    if (profile.heightProfile !== "tapered")
      return Array<number>(profile.toothCount).fill(1)
    const weights = Array.from(
      { length: profile.toothCount },
      (_, toothIndex) =>
        Math.sin((Math.PI * (toothIndex + 1)) / (profile.toothCount + 1)),
    )
    const maximumWeight = Math.max(...weights)
    return weights.map((weight) => weight / maximumWeight)
  }
  const findCappedDepthProfileForTargetLength = (profile: {
    maximumToothDepths: number[]
    toothHeightWeights: number[]
    originalLength: number
    targetAddedLength: number
  }): FittedDepthProfile => {
    const getToothDepths = (depthLevel: number): number[] =>
      profile.maximumToothDepths.map((maximumDepth, toothIndex) =>
        Math.min(
          maximumDepth,
          depthLevel * profile.toothHeightWeights[toothIndex]!,
        ),
      )
    const isTooShort = (toothDepths: number[]): boolean => {
      const missingLength =
        profile.targetAddedLength -
        getMeanderAddedLength({
          ...input.candidate,
          route: input.route,
          toothDepths,
        })
      if (Math.abs(missingLength) > ADDED_LENGTH_ROUNDING)
        return missingLength > 0
      // Rounding could flip the result this close to the target.
      const route = replaceSegmentWithMeander({
        ...input.candidate,
        route: input.route,
        toothDepths,
      })
      return (
        getRouteLength({ ...input.route, route }) - profile.originalLength <
        profile.targetAddedLength
      )
    }
    const isClear = (toothDepths: number[]): boolean =>
      input.isGeometryValid(
        createMeanderReplacement({
          ...input.candidate,
          route: input.route,
          toothDepths,
        }),
      )
    const findDepthLevels = (
      isAllowed: (toothDepths: number[]) => boolean,
    ): { lower: number; upper: number } => {
      let lower = 0
      let upper = input.candidate.maximumDepth
      for (
        let iteration = 0;
        iteration < DEPTH_SEARCH_ITERATIONS;
        iteration++
      ) {
        const depthLevel = (lower + upper) / 2
        if (isAllowed(getToothDepths(depthLevel))) lower = depthLevel
        else upper = depthLevel
      }
      return { lower, upper }
    }
    let levels = findDepthLevels(isTooShort)
    let isBlocked = false
    if (levels.lower > 0 && !isClear(getToothDepths(levels.lower))) {
      levels = findDepthLevels(
        (toothDepths) => isTooShort(toothDepths) && isClear(toothDepths),
      )
      isBlocked = isTooShort(getToothDepths(levels.upper))
    }
    const depthLevel = isBlocked
      ? levels.lower
      : (levels.lower + levels.upper) / 2
    return { depthLevel, toothDepths: getToothDepths(depthLevel), isBlocked }
  }
  const originalLength = getRouteLength(input.route)
  const maximumToothDepths = Array.from(
    { length: input.candidate.toothCount },
    (_, toothIndex) => input.getMaximumToothDepth(toothIndex),
  )
  const toothHeightWeights = getToothHeightWeights(input.candidate)
  const maximumDepthLevel = input.candidate.maximumDepth
  const maximumProfile = maximumToothDepths.map((maximumDepth, toothIndex) =>
    Math.min(maximumDepth, maximumDepthLevel * toothHeightWeights[toothIndex]!),
  )
  const sampleScaleFactors: [number, number] = [0.25, 0.75]
  const firstSampleDepths = maximumProfile.map(
    (maximumDepth) => maximumDepth * sampleScaleFactors[0],
  )
  const secondSampleDepths = maximumProfile.map(
    (maximumDepth) => maximumDepth * sampleScaleFactors[1],
  )
  const firstSampleRoute = replaceSegmentWithMeander({
    ...input.candidate,
    route: input.route,
    toothDepths: firstSampleDepths,
  })
  const secondSampleRoute = replaceSegmentWithMeander({
    ...input.candidate,
    route: input.route,
    toothDepths: secondSampleDepths,
  })
  const sampleAddedLengths: [number, number] = [
    getRouteLength({ ...input.route, route: firstSampleRoute }) -
      originalLength,
    getRouteLength({ ...input.route, route: secondSampleRoute }) -
      originalLength,
  ]
  const maximumScaleRoute = replaceSegmentWithMeander({
    ...input.candidate,
    route: input.route,
    toothDepths: maximumProfile,
  })
  const maximumAddedLength =
    getRouteLength({ ...input.route, route: maximumScaleRoute }) -
    originalLength
  const slope =
    (sampleAddedLengths[1] - sampleAddedLengths[0]) /
    (sampleScaleFactors[1] - sampleScaleFactors[0])
  const intercept = sampleAddedLengths[0] - slope * sampleScaleFactors[0]
  const regressionPredictedScaleFactor =
    slope > 0 && Number.isFinite(slope)
      ? (input.targetAddedLength - intercept) / slope
      : 0
  const matchedAddedLength = Math.min(
    input.targetAddedLength,
    maximumAddedLength,
  )
  const fittedProfile: FittedDepthProfile =
    input.targetAddedLength > 0 && matchedAddedLength > 0
      ? findCappedDepthProfileForTargetLength({
          maximumToothDepths,
          toothHeightWeights,
          originalLength,
          targetAddedLength: matchedAddedLength,
        })
      : {
          depthLevel: regressionPredictedScaleFactor * maximumDepthLevel,
          toothDepths: maximumProfile.map((maximumDepth) =>
            Math.max(0, maximumDepth * regressionPredictedScaleFactor),
          ),
          isBlocked: false,
        }
  const predictedScaleFactor = fittedProfile.depthLevel / maximumDepthLevel
  const predictedToothDepths = fittedProfile.toothDepths
  const predictedRoute = replaceSegmentWithMeander({
    ...input.candidate,
    route: input.route,
    toothDepths: predictedToothDepths,
  })
  const addedLength =
    getRouteLength({ ...input.route, route: predictedRoute }) - originalLength
  // A blocked profile can still be one part of a multi-segment match.
  const resultingError = fittedProfile.isBlocked
    ? 0
    : Math.abs(matchedAddedLength - addedLength)
  const meanderPoints = createMeanderReplacement({
    ...input.candidate,
    route: input.route,
    toothDepths: predictedToothDepths,
  })
  let centerlineDistanceCost: number | null = 0
  if (input.getCenterlineDistanceCost)
    centerlineDistanceCost = input.getCenterlineDistanceCost(meanderPoints)
  if (
    centerlineDistanceCost !== null &&
    (!Number.isFinite(centerlineDistanceCost) || centerlineDistanceCost < 0)
  )
    throw new Error(
      "LengthMatchingSolver: meander centerline distance cost must be a non-negative finite number",
    )
  const scaleIsValid =
    Number.isFinite(predictedScaleFactor) &&
    predictedScaleFactor > 0 &&
    predictedScaleFactor <= 1
  const minimumHeightIsValid = predictedToothDepths.every(
    (toothDepth) =>
      toothDepth === 0 || toothDepth >= input.candidate.minimumHeight,
  )
  const geometryIsValid = input.isGeometryValid(meanderPoints)
  let invalidReason: RegressionAttempt["invalidReason"] = null
  if (centerlineDistanceCost === null)
    invalidReason = "no-paired-same-layer-geometry"
  else if (!scaleIsValid) invalidReason = "invalid-scale"
  else if (resultingError > input.lengthTolerance)
    invalidReason = "target-error"
  else if (!geometryIsValid) invalidReason = "invalid-geometry"
  else if (!minimumHeightIsValid) invalidReason = "below-minimum-height"
  let outcome: RegressionAttemptOutcome
  if (invalidReason) outcome = { valid: false, invalidReason }
  else outcome = { valid: true, invalidReason: null }
  const attempt: RegressionAttempt = {
    ...input.candidate,
    connectionName: input.connectionName,
    maximumToothDepths,
    sampleScaleFactors,
    sampleAddedLengths,
    slope,
    intercept,
    predictedScaleFactor,
    predictedToothDepths,
    predictedRoute,
    addedLength,
    maximumAddedLength,
    resultingError,
    testedSegment: [
      { ...input.route.route[input.candidate.segmentIndex]! },
      { ...input.route.route[input.candidate.segmentIndex + 1]! },
    ],
    meanderPoints,
    centerlineDistanceCost,
    qualityScore: 0,
    ...outcome,
  }
  return { ...attempt, qualityScore: getMeanderQualityScore(attempt) }
}
