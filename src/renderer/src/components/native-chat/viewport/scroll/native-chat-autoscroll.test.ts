import { expect, it } from 'vitest'
import { followsAfterHold, nextFollowingEnd, type ScrollGeometry } from './native-chat-autoscroll'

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
      settling: false,
      hasReaderInput: true,
      readerHolding: false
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
        settling: false,
        hasReaderInput: true,
        readerHolding: false
      })
    ).toBe(false)

    // No input, programmatic writes, settling jumps, null previous, and extent changes stay pinned.
    expect(
      nextFollowingEnd({
        following: true,
        programmatic: false,
        geometry: movedUp,
        previous: atEnd,
        settling: false,
        hasReaderInput: false,
        readerHolding: false
      })
    ).toBe(true)
    expect(
      nextFollowingEnd({
        following: true,
        programmatic: true,
        geometry: movedUp,
        previous: atEnd,
        settling: false,
        hasReaderInput: true,
        readerHolding: false
      })
    ).toBe(true)
    expect(
      nextFollowingEnd({
        following: true,
        programmatic: false,
        geometry: movedUp,
        previous: atEnd,
        settling: true,
        hasReaderInput: true,
        readerHolding: false
      })
    ).toBe(true)
    expect(
      nextFollowingEnd({
        following: true,
        programmatic: false,
        geometry: movedUp,
        previous: null,
        settling: false,
        hasReaderInput: true,
        readerHolding: false
      })
    ).toBe(true)
    expect(
      nextFollowingEnd({
        following: true,
        programmatic: false,
        geometry: { scrollTop: movedUp.scrollTop, scrollHeight: 2900, clientHeight: 500 },
        previous: atEnd,
        settling: false,
        hasReaderInput: true,
        readerHolding: false
      })
    ).toBe(true)
    expect(
      nextFollowingEnd({
        following: true,
        programmatic: false,
        geometry: { scrollTop: movedUp.scrollTop, scrollHeight: 3000, clientHeight: 600 },
        previous: atEnd,
        settling: false,
        hasReaderInput: true,
        readerHolding: false
      })
    ).toBe(true)
  }
})

// Why: returning toward the end re-arms inside the 48px Jump band once nothing is held, while
// upward moves stay detached and held gestures wait until release to decide.
it('re-arms follow-end only when returning into the end band without a hold, or on hold release', () => {
  const cases: [previousDistance: number, distance: number, holding: boolean, expected: boolean][] =
    [
      [100, 30, false, true],
      [100, 48, false, true],
      [100, 49, false, false],
      [122, 28.5, false, true],
      [32, 31.5, false, false],
      [32, 31, false, false],
      [20, 30, false, false],
      [0, 10, false, false],
      [0, 40, false, false],
      [120, 30, true, false],
      [120, 4, true, true],
      [0, 3, false, true]
    ]

  for (const [previousDistance, distance, readerHolding, expected] of cases) {
    expect(
      nextFollowingEnd({
        following: false,
        programmatic: false,
        geometry: geometryAt(distance),
        previous: geometryAt(previousDistance),
        settling: false,
        hasReaderInput: true,
        readerHolding
      })
    ).toBe(expected)
  }

  expect(followsAfterHold(geometryAt(0), false)).toBe(true)
  expect(followsAfterHold(geometryAt(30), false)).toBe(false)
  expect(followsAfterHold(geometryAt(30), true)).toBe(true)
  expect(followsAfterHold(geometryAt(50), true)).toBe(false)
})

// Why: collapsing a bottom fold shrinks content from outside the Jump band back into it; re-arm
// when unheld, but stay detached when already inside the band or while holding.
it('re-arms follow-end when content shrinks from outside the Jump band into it', () => {
  const expanded: ScrollGeometry = { scrollTop: 1040, scrollHeight: 2112, clientHeight: 592 }
  const collapsedClamped: ScrollGeometry = {
    scrollTop: 1008,
    scrollHeight: 1632,
    clientHeight: 592
  }
  expect(
    nextFollowingEnd({
      following: false,
      programmatic: false,
      geometry: collapsedClamped,
      previous: expanded,
      settling: false,
      hasReaderInput: true,
      readerHolding: false
    })
  ).toBe(true)
  expect(
    nextFollowingEnd({
      following: false,
      programmatic: false,
      geometry: collapsedClamped,
      previous: expanded,
      settling: false,
      hasReaderInput: true,
      readerHolding: true
    })
  ).toBe(false)
  expect(
    nextFollowingEnd({
      following: false,
      programmatic: false,
      geometry: { scrollTop: 2470, scrollHeight: 2980, clientHeight: 500 },
      previous: geometryAt(30),
      settling: false,
      hasReaderInput: false,
      readerHolding: false
    })
  ).toBe(false)
})
