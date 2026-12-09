import { expect, it } from 'vitest'
import { nextFollowingEnd, type ScrollGeometry } from './native-chat-autoscroll'

const atEnd: ScrollGeometry = { scrollTop: 2500, scrollHeight: 3000, clientHeight: 500 }

function geometryAt(distanceFromEnd: number): ScrollGeometry {
  return { scrollTop: 2500 - distanceFromEnd, scrollHeight: 3000, clientHeight: 500 }
}

// Why: browser-driven upward scrolls (touch, selection, focus reveal) fire without a wheel/key
// gesture; gating geometry release on reader input past 4px preserves that without dropping follow
// during layout shrink/regrow churn.
it('detaches follow-end on an unmarked upward scroll past 4px only with reader input and unchanged extent', () => {
  expect(
    nextFollowingEnd({
      following: true,
      programmatic: false,
      geometry: geometryAt(4),
      previous: atEnd,
      previousDistanceFromEnd: 0,
      settling: false,
      hasReaderInput: true
    })
  ).toBe(true)

  for (const distance of [5, 10, 20, 30, 45, 50, 120]) {
    const movedUp = geometryAt(distance)
    expect(
      nextFollowingEnd({
        following: true,
        programmatic: false,
        geometry: movedUp,
        previous: atEnd,
        previousDistanceFromEnd: 0,
        settling: false,
        hasReaderInput: true
      })
    ).toBe(false)

    // No input, programmatic writes, settling jumps, null previous, and extent changes stay pinned.
    expect(
      nextFollowingEnd({
        following: true,
        programmatic: false,
        geometry: movedUp,
        previous: atEnd,
        previousDistanceFromEnd: 0,
        settling: false,
        hasReaderInput: false
      })
    ).toBe(true)
    expect(
      nextFollowingEnd({
        following: true,
        programmatic: true,
        geometry: movedUp,
        previous: atEnd,
        previousDistanceFromEnd: 0,
        settling: false,
        hasReaderInput: true
      })
    ).toBe(true)
    expect(
      nextFollowingEnd({
        following: true,
        programmatic: false,
        geometry: movedUp,
        previous: atEnd,
        previousDistanceFromEnd: 0,
        settling: true,
        hasReaderInput: true
      })
    ).toBe(true)
    expect(
      nextFollowingEnd({
        following: true,
        programmatic: false,
        geometry: movedUp,
        previous: null,
        previousDistanceFromEnd: 0,
        settling: false,
        hasReaderInput: true
      })
    ).toBe(true)
    expect(
      nextFollowingEnd({
        following: true,
        programmatic: false,
        geometry: { scrollTop: movedUp.scrollTop, scrollHeight: 2900, clientHeight: 500 },
        previous: atEnd,
        previousDistanceFromEnd: 0,
        settling: false,
        hasReaderInput: true
      })
    ).toBe(true)
    expect(
      nextFollowingEnd({
        following: true,
        programmatic: false,
        geometry: { scrollTop: movedUp.scrollTop, scrollHeight: 3000, clientHeight: 600 },
        previous: atEnd,
        previousDistanceFromEnd: 0,
        settling: false,
        hasReaderInput: true
      })
    ).toBe(true)
  }
})

// Why: detached readers re-arm only when closing onto the 4px end band, never on upward drift or
// while reading inside the 48px Jump threshold.
it('re-arms follow-end only when returning into the 4px end band', () => {
  const cases: [previousDistance: number, distance: number, expected: boolean][] = [
    [100, 0, true],
    [100, 4, true],
    [100, 5, false],
    [100, 30, false],
    [100, 48, false],
    [32, 31.5, false],
    [20, 30, false],
    [0, 3, false],
    [0, 10, false],
    [4, 4, true]
  ]

  for (const [previousDistance, distance, expected] of cases) {
    expect(
      nextFollowingEnd({
        following: false,
        programmatic: false,
        geometry: geometryAt(distance),
        previous: geometryAt(previousDistance),
        previousDistanceFromEnd: previousDistance,
        settling: false,
        hasReaderInput: true
      })
    ).toBe(expected)
  }
})
