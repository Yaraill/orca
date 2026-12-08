// @vitest-environment happy-dom
import { act, renderHook } from '@testing-library/react'
import type { UIEvent } from 'react'
import { expect, it, vi } from 'vitest'
import { useNativeChatTranscriptScroll } from './use-native-chat-transcript-scroll'

function createScroller(initialScrollTop = 2500): HTMLDivElement {
  const element = document.createElement('div')
  Object.defineProperties(element, {
    clientHeight: { value: 500, configurable: true },
    scrollHeight: { value: 3000, configurable: true },
    scrollTop: { value: initialScrollTop, writable: true, configurable: true }
  })
  return element
}

function fakeScrollEvent(): UIEvent<HTMLDivElement> {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: minimal UIEvent wrapper for scroll handler tests.
  return { nativeEvent: new Event('scroll') } as unknown as UIEvent<HTMLDivElement>
}

// Why: on touchscreens, the browser fires pointercancel when it takes over a touch pan for native
// scrolling; clearing reader input there would make the next scroll frame snap back to the end.
it('keeps upward touch scroll from snapping back after pointercancel and detaches past the threshold', () => {
  const scroller = createScroller(2500)
  const content = document.createElement('div')
  const scrollToEnd = vi.fn()
  const scrollRef = { current: scroller }
  const contentRef = { current: content }

  const { result } = renderHook(() =>
    useNativeChatTranscriptScroll({
      scrollRef,
      contentRef,
      itemCount: 20,
      isWorking: false,
      showsTailRow: false,
      isVisible: true,
      alignToViewportTop: () => {},
      isAlignPending: () => false,
      scrollToEnd,
      restoreScrollOffset: () => {},
      consumeProgrammaticScroll: () => false,
      reconcileReaderScroll: () => {},
      transcriptKey: 'chat-touch'
    })
  )

  scrollToEnd.mockClear()

  act(() => {
    scroller.dispatchEvent(new Event('pointerdown'))
    scroller.dispatchEvent(new Event('touchstart'))
    window.dispatchEvent(new Event('pointercancel'))
    scroller.scrollTop = 2480
    result.current.onScroll(fakeScrollEvent())
  })
  expect(scrollToEnd).not.toHaveBeenCalled()

  act(() => {
    scroller.scrollTop = 2400
    result.current.onScroll(fakeScrollEvent())
  })
  expect(scrollToEnd).not.toHaveBeenCalled()
  expect(result.current.isFollowingEnd()).toBe(false)
})

// Why: clicking the trailing scrollbar edge without dragging leaves no scroll/scrollend event;
// releasing the pointer at the end must re-arm follow-end while an active drag stays detached.
it('re-arms follow-end on pointerup at the end without dragging, and stays detached after dragging away', () => {
  const scroller = createScroller(2500)
  const content = document.createElement('div')
  const scrollRef = { current: scroller }
  const contentRef = { current: content }

  const { result } = renderHook(() =>
    useNativeChatTranscriptScroll({
      scrollRef,
      contentRef,
      itemCount: 20,
      isWorking: false,
      showsTailRow: false,
      isVisible: true,
      alignToViewportTop: () => {},
      isAlignPending: () => false,
      scrollToEnd: () => {},
      restoreScrollOffset: () => {},
      consumeProgrammaticScroll: () => false,
      reconcileReaderScroll: () => {},
      transcriptKey: 'chat-thumb'
    })
  )

  act(() => {
    scroller.dispatchEvent(new Event('pointerdown'))
    result.current.readerLeavesEnd()
  })
  expect(result.current.isFollowingEnd()).toBe(false)

  act(() => {
    window.dispatchEvent(new Event('pointerup'))
  })
  expect(result.current.isFollowingEnd()).toBe(true)

  // Dragging away past the threshold before releasing stays detached.
  act(() => {
    scroller.dispatchEvent(new Event('pointerdown'))
    result.current.readerLeavesEnd()
    scroller.scrollTop = 2200
    result.current.onScroll(fakeScrollEvent())
    window.dispatchEvent(new Event('pointerup'))
  })
  expect(result.current.isFollowingEnd()).toBe(false)
})
