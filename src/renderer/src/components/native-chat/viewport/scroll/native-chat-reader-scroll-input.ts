// Input owns departure from following; layout and application writes also produce scroll events.

import { createContext, useCallback, useMemo } from 'react'
import {
  isModifiedScrollKey,
  readerGestureDirection,
  readerGestureLeavesEnd,
  type ReaderGesture
} from './native-chat-autoscroll'
import {
  nativeChatFindGeometry,
  nativeChatFindScrollDelta
} from '../find/native-chat-find-visibility'

// Wide enough for an overlay scrollbar, which takes no layout space on macOS.
const SCROLLBAR_HIT_PX = 16

/** The scroll node's own gutters and padding also target it; only a press at its trailing scrollbar edge counts. */
export function isTrailingScrollbarPress(
  target: EventTarget | null,
  scroller: HTMLElement,
  clientX: number
): boolean {
  if (target !== scroller) {
    return false
  }
  const rect = scroller.getBoundingClientRect()
  const style = typeof getComputedStyle === 'function' ? getComputedStyle(scroller) : null
  const gutters = scroller.offsetWidth - scroller.clientWidth
  // stable both-edges reserves the scrollbar's width on each side.
  const scrollbar = style?.scrollbarGutter?.includes('both-edges') ? gutters / 2 : gutters
  const hitWidth = Math.max(SCROLLBAR_HIT_PX, scrollbar)
  const distanceFromTrailingEdge =
    style?.direction === 'rtl' ? clientX - rect.left : rect.right - clientX
  return distanceFromTrailingEdge <= hitWidth
}

const READER_SCROLL_KEYS = new Set([
  'ArrowUp',
  'ArrowDown',
  'PageUp',
  'PageDown',
  'Home',
  'End',
  ' '
])

function isEditableTarget(target: EventTarget): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || target.closest('input, textarea, select') !== null)
  )
}

/** Nested scroll areas own gestures until they can chain into the transcript. */
function gestureReachesTranscript(
  target: EventTarget,
  transcript: HTMLElement,
  direction: -1 | 0 | 1
): boolean {
  if (!(target instanceof Element) || !transcript.contains(target)) {
    return false
  }
  for (
    let element: Element | null = target;
    element && element !== transcript;
    element = element.parentElement
  ) {
    const style = getComputedStyle(element)
    if (style.overflowY !== 'auto' && style.overflowY !== 'scroll') {
      continue
    }
    const canMove =
      direction < 0
        ? element.scrollTop > 0
        : element.scrollTop < element.scrollHeight - element.clientHeight
    if (
      canMove ||
      style.overscrollBehaviorY === 'contain' ||
      style.overscrollBehaviorY === 'none'
    ) {
      return false
    }
  }
  return true
}

function gestureLeavesEnd(gesture: ReaderGesture, transcript: HTMLElement): boolean {
  return readerGestureLeavesEnd(gesture, {
    scrollTop: transcript.scrollTop,
    scrollHeight: transcript.scrollHeight,
    clientHeight: transcript.clientHeight
  })
}

type ReaderScrollCallbacks = {
  onReaderScroll: () => void
  /** The same gesture, for whatever was still moving the transcript to yield to it. */
  onTakeScroll?: () => void
  onLeaveEnd: () => void
  onScrollGesture: (gesture: ReaderGesture) => void
  /** A press or key on the content (opening a row, say): the view becomes the reader's again. */
  onReaderAct?: () => void
}

export type NativeChatReaderScrollInputHandlers = Pick<
  React.HTMLAttributes<HTMLDivElement>,
  'onWheel' | 'onTouchMove' | 'onKeyDown' | 'onPointerDown' | 'tabIndex' | 'role'
>

/** Invalidate pending navigation on input, and detach only when the transcript can move away. */
export function nativeChatReaderScrollInputHandlers({
  onReaderAct,
  onReaderScroll,
  onLeaveEnd,
  onScrollGesture
}: ReaderScrollCallbacks): NativeChatReaderScrollInputHandlers {
  const report = (gesture: ReaderGesture, event: React.SyntheticEvent<HTMLDivElement>): void => {
    const transcript = event.currentTarget
    if (gestureReachesTranscript(event.target, transcript, readerGestureDirection(gesture))) {
      if (gesture.kind !== 'content-press' && gesture.kind !== 'touch-drag') {
        onReaderScroll()
      }
      if (gestureLeavesEnd(gesture, transcript)) {
        onLeaveEnd()
      } else {
        onScrollGesture(gesture)
      }
    }
  }
  return {
    tabIndex: 0,
    role: 'region',
    onWheel: (event) => {
      if (event.ctrlKey || event.deltaY === 0) {
        return
      }
      report({ kind: 'wheel', deltaY: event.deltaY, zoom: event.ctrlKey }, event)
    },
    // A drag has no direction to check against nested scrollers, so it always ends pending navigation.
    onTouchMove: (event) => {
      onReaderScroll()
      report({ kind: 'touch-drag' }, event)
    },
    onKeyDown: (event) => {
      onReaderAct?.()
      if (!READER_SCROLL_KEYS.has(event.key) || isEditableTarget(event.target)) {
        return
      }
      if (
        !isModifiedScrollKey(event) &&
        !event.defaultPrevented &&
        !event.nativeEvent.isComposing
      ) {
        report({ kind: 'key', key: event.key, shift: event.shiftKey }, event)
      }
    },
    // Only a press at the scroller's trailing scrollbar edge is a scrollbar press; gutters and content do not scroll.
    onPointerDown: (event) => {
      if (isTrailingScrollbarPress(event.target, event.currentTarget, event.clientX)) {
        report({ kind: 'scrollbar-press' }, event)
        return
      }
      onReaderAct?.()
      report({ kind: 'content-press' }, event)
    }
  }
}

/** Forward gestures swallowed by embedded surfaces before reaching the transcript. */
export const NativeChatForwardedGestureContext = createContext<
  ((gesture: ReaderGesture) => void) | null
>(null)

export function useNativeChatReaderScrollInput(
  scrollRef: React.RefObject<HTMLElement | null>,
  {
    onReaderScroll: onScrollInput,
    onTakeScroll,
    onLeaveEnd,
    onScrollGesture,
    onReaderAct
  }: ReaderScrollCallbacks
): {
  scrollerProps: NativeChatReaderScrollInputHandlers
  railWheel: (deltaY: number) => void
  /** A gesture from a surface the transcript's own handlers never hear: reported where the view is now. */
  forwardedGesture: (gesture: ReaderGesture) => void
  /** A find step moves the transcript for the reader, so it ends following like a gesture. */
  revealFindMatch: (match: Range, bar: DOMRectReadOnly | null) => void
} {
  const onReaderScroll = useCallback(() => {
    onScrollInput()
    onTakeScroll?.()
  }, [onScrollInput, onTakeScroll])
  const scrollerProps = useMemo(
    () =>
      nativeChatReaderScrollInputHandlers({
        onReaderAct,
        onReaderScroll,
        onLeaveEnd,
        onScrollGesture
      }),
    [onReaderAct, onScrollGesture, onLeaveEnd, onReaderScroll]
  )
  const forwardedGesture = useCallback(
    (gesture: ReaderGesture) => {
      if (gesture.kind === 'content-press') {
        // The same as a press on the transcript's own content: the view becomes the reader's.
        onReaderAct?.()
        const transcript = scrollRef.current
        if (transcript && gestureLeavesEnd(gesture, transcript)) {
          onLeaveEnd()
        } else {
          onScrollGesture(gesture)
        }
        return
      }
      onReaderScroll()
      onScrollGesture(gesture)
    },
    [onLeaveEnd, onReaderAct, onScrollGesture, onReaderScroll, scrollRef]
  )
  // Reported before the rail moves the transcript, so the gesture reads where it started.
  const railWheel = useCallback(
    (deltaY: number) => {
      if (deltaY !== 0) {
        onReaderScroll()
        const transcript = scrollRef.current
        if (transcript && gestureLeavesEnd({ kind: 'wheel', deltaY, zoom: false }, transcript)) {
          onLeaveEnd()
        }
      }
    },
    [onLeaveEnd, onReaderScroll, scrollRef]
  )
  const revealFindMatch = useCallback(
    (match: Range, bar: DOMRectReadOnly | null) => {
      const transcript = scrollRef.current
      if (!transcript) {
        return
      }
      const geometry = nativeChatFindGeometry(transcript)
      geometry.scrollIntoBoxes(match)
      if (geometry.inView(match, bar)) {
        return
      }
      const delta = nativeChatFindScrollDelta(
        match.getBoundingClientRect(),
        transcript.getBoundingClientRect(),
        bar
      )
      const maxScrollTop = transcript.scrollHeight - transcript.clientHeight
      const target = Math.min(Math.max(transcript.scrollTop + delta, 0), maxScrollTop)
      // A scroll that cannot move fires no scroll event, so nothing would re-arm following.
      if (Math.abs(target - transcript.scrollTop) < 1) {
        return
      }
      onReaderScroll()
      onLeaveEnd()
      transcript.scrollTop = target
    },
    [onLeaveEnd, onReaderScroll, scrollRef]
  )
  return { scrollerProps, railWheel, forwardedGesture, revealFindMatch }
}
