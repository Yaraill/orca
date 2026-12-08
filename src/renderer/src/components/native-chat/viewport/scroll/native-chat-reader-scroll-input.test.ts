// @vitest-environment happy-dom
import { renderHook } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { readNativeChatVisualFrameMessage } from '../../../../../../shared/native-chat/visuals/native-chat-visual-shell'
import {
  isTrailingScrollbarPress,
  useNativeChatReaderScrollInput
} from './native-chat-reader-scroll-input'

function transcriptAt(scrollTop: number): HTMLDivElement {
  const element = document.createElement('div')
  Object.defineProperties(element, {
    scrollTop: { value: scrollTop },
    scrollHeight: { value: 3000 },
    clientHeight: { value: 500 }
  })
  return element
}

function forwardedInput(scrollTop: number) {
  const callbacks = {
    onReaderScroll: vi.fn(),
    onTakeScroll: vi.fn(),
    onLeaveEnd: vi.fn(),
    onScrollGesture: vi.fn(),
    onReaderAct: vi.fn()
  }
  const scrollRef = { current: transcriptAt(scrollTop) }
  const { result } = renderHook(() => useNativeChatReaderScrollInput(scrollRef, callbacks))
  return { callbacks, forward: result.current.forwardedGesture }
}

it('reads a press inside a visual as its own reader input', () => {
  expect(
    readNativeChatVisualFrameMessage(
      { channel: 'c', type: 'orca-visual-reader-scroll', input: 'press' },
      'c'
    )
  ).toEqual({ kind: 'reader-scroll', input: 'press' })
})

// Why: a press in a visual's frame never reaches the transcript's handlers, so a chat still following
// its end would be pulled to the end by the next row while the reader selects text in the visual.
it('lets a press forwarded from a visual leave the end like a press on chat text', () => {
  const { callbacks, forward } = forwardedInput(1000)
  forward({ kind: 'content-press' })
  expect(callbacks.onReaderAct).toHaveBeenCalledOnce()
  expect(callbacks.onLeaveEnd).toHaveBeenCalledOnce()
  expect(callbacks.onScrollGesture).not.toHaveBeenCalled()
  // A press does not scroll, so it starts no scroll takeover.
  expect(callbacks.onReaderScroll).not.toHaveBeenCalled()
  expect(callbacks.onTakeScroll).not.toHaveBeenCalled()
})

it('keeps following when the press lands with the chat at its end', () => {
  const { callbacks, forward } = forwardedInput(2500)
  forward({ kind: 'content-press' })
  expect(callbacks.onReaderAct).toHaveBeenCalledOnce()
  expect(callbacks.onLeaveEnd).not.toHaveBeenCalled()
  expect(callbacks.onScrollGesture).toHaveBeenCalledWith({ kind: 'content-press' })
})

// Why: scrollbar-gutter: stable both-edges exposes the scroll element on both sides; only a press
// on the trailing scrollbar edge should detach follow-end.
it('counts only a press at the trailing scrollbar edge as a scrollbar press', () => {
  const scroller = transcriptAt(2500)
  document.body.appendChild(scroller)
  try {
    Object.defineProperties(scroller, {
      offsetWidth: { value: 700, configurable: true },
      clientWidth: { value: 670, configurable: true }
    })
    scroller.getBoundingClientRect = () => new DOMRect(0, 0, 700, 500)
    const child = document.createElement('div')
    scroller.appendChild(child)

    expect(isTrailingScrollbarPress(scroller, scroller, 694)).toBe(true)
    expect(isTrailingScrollbarPress(scroller, scroller, 2)).toBe(false)
    expect(isTrailingScrollbarPress(child, scroller, 694)).toBe(false)

    scroller.style.direction = 'rtl'
    expect(isTrailingScrollbarPress(scroller, scroller, 6)).toBe(true)
    expect(isTrailingScrollbarPress(scroller, scroller, 694)).toBe(false)

    scroller.style.direction = 'ltr'
    scroller.style.scrollbarGutter = 'stable both-edges'
    Object.defineProperties(scroller, {
      offsetWidth: { value: 700, configurable: true },
      clientWidth: { value: 676, configurable: true }
    })
    expect(isTrailingScrollbarPress(scroller, scroller, 680)).toBe(false)
    expect(isTrailingScrollbarPress(scroller, scroller, 690)).toBe(true)
  } finally {
    scroller.remove()
  }
})
