import { expect, it } from 'vitest'
import {
  NATIVE_CHAT_BOTTOM_THRESHOLD_PX,
  nextFollowingEnd,
  shouldShowJumpToLatest,
  type ScrollGeometry
} from './native-chat-autoscroll'

const atEnd: ScrollGeometry = { scrollTop: 2500, scrollHeight: 3000, clientHeight: 500 }

// Why: browser-driven upward scrolls (selection autoscroll, focus reveal) fire without a wheel/key
// gesture; gating geometry release on reader input preserves that fix without dropping follow during
// same-frame layout shrink/regrow churn.
it('detaches follow-end on an unmarked upward scroll only with active reader input and unchanged extent', () => {
  const movedUpPastThreshold: ScrollGeometry = {
    scrollTop: 2500 - (NATIVE_CHAT_BOTTOM_THRESHOLD_PX + 12),
    scrollHeight: 3000,
    clientHeight: 500
  }

  expect(
    nextFollowingEnd({
      following: true,
      programmatic: false,
      geometry: movedUpPastThreshold,
      previous: atEnd,
      previousDistanceFromEnd: 0,
      settling: false,
      hasReaderInput: true
    })
  ).toBe(false)

  // Same-frame shrink/regrow with zero reader input must keep following.
  expect(
    nextFollowingEnd({
      following: true,
      programmatic: false,
      geometry: movedUpPastThreshold,
      previous: atEnd,
      previousDistanceFromEnd: 0,
      settling: false,
      hasReaderInput: false
    })
  ).toBe(true)

  // Programmatic writes, settling jumps, null previous, within-threshold moves, and extent changes stay pinned.
  expect(
    nextFollowingEnd({
      following: true,
      programmatic: true,
      geometry: movedUpPastThreshold,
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
      geometry: movedUpPastThreshold,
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
      geometry: movedUpPastThreshold,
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
      geometry: {
        scrollTop: 2500 - NATIVE_CHAT_BOTTOM_THRESHOLD_PX,
        scrollHeight: 3000,
        clientHeight: 500
      },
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
      geometry: { scrollTop: 2400, scrollHeight: 2900, clientHeight: 500 },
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
      geometry: { scrollTop: 2400, scrollHeight: 3000, clientHeight: 600 },
      previous: atEnd,
      previousDistanceFromEnd: 0,
      settling: false,
      hasReaderInput: true
    })
  ).toBe(true)
})

// Why: Jump to latest and follow re-arm share one threshold so a reader can never settle with no
// Jump button offered while follow-end is off.
it('re-arms follow-end whenever a detached reader scroll settles without Jump to latest', () => {
  // Closing toward the end inside the former 5-48px dead zone re-arms immediately.
  for (const distance of [0, 4, 10, 24, 40, NATIVE_CHAT_BOTTOM_THRESHOLD_PX]) {
    const geometry: ScrollGeometry = {
      scrollTop: 2500 - distance,
      scrollHeight: 3000,
      clientHeight: 500
    }
    expect(shouldShowJumpToLatest(false, geometry)).toBe(false)
    expect(
      nextFollowingEnd({
        following: false,
        programmatic: false,
        geometry,
        previous: { scrollTop: 2400, scrollHeight: 3000, clientHeight: 500 },
        previousDistanceFromEnd: 100,
        settling: false,
        hasReaderInput: true
      })
    ).toBe(true)
  }

  // Invariant: once a reader gesture settles (including a small upward move like ArrowUp), either
  // follow-end is true or Jump to latest is offered.
  for (const distance of [0, 1, 10, 40, NATIVE_CHAT_BOTTOM_THRESHOLD_PX, 49, 120]) {
    const geometry: ScrollGeometry = {
      scrollTop: 2500 - distance,
      scrollHeight: 3000,
      clientHeight: 500
    }
    const next = nextFollowingEnd({
      following: false,
      programmatic: false,
      geometry,
      previous: atEnd,
      previousDistanceFromEnd: 0,
      settling: false,
      hasReaderInput: true,
      settled: true
    })
    const jumpShown = shouldShowJumpToLatest(next, geometry)
    expect(next || jumpShown).toBe(true)
    expect(next).toBe(distance <= NATIVE_CHAT_BOTTOM_THRESHOLD_PX)
  }
})
