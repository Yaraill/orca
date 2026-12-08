import { useNativeChatViewDisconnect } from '../../pane/ownership/use-native-chat-view-disconnect'
import { useNativeChatReaderReturn } from './use-native-chat-reader-return'
import { useNativeChatReaderInputActivity } from './use-native-chat-reader-input-activity'
import { useNativeChatTranscriptResize } from './use-native-chat-transcript-resize'
import { useNativeChatForwardedScroll } from './use-native-chat-forwarded-scroll'

import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import type { UIEventHandler } from 'react'
import {
  geometryOf,
  hasMeasurableViewport,
  isNearBottom,
  NATIVE_CHAT_FOLLOW_REARM_PX,
  nextFollowingEnd,
  readerGestureDirection,
  shouldShowJumpToLatest,
  type ReaderGesture,
  type ScrollGeometry
} from './native-chat-autoscroll'
import type {
  NativeChatTranscriptScroll,
  NativeChatTranscriptScrollOptions
} from './native-chat-transcript-scroll-types'
import type { NativeChatAlignEdge } from '../virtualization/use-native-chat-viewport-align'
import { nextKeyedTranscriptState } from '../keyed-transcript-state'

export function useNativeChatTranscriptScroll({
  scrollRef,
  contentRef,
  itemCount,
  isWorking,
  showsTailRow,
  isVisible,
  alignToViewportTop,
  isAlignPending,
  scrollToEnd,
  restoreScrollOffset,
  consumeProgrammaticScroll,
  takePendingApplicationGeometry,
  reconcileReaderScroll,
  onLeaveEnd,
  onReturnToEnd,
  transcriptKey
}: NativeChatTranscriptScrollOptions): NativeChatTranscriptScroll {
  const [showJumpState, setShowJumpState] = useState({ key: transcriptKey, value: false })
  const showJump = showJumpState.key === transcriptKey ? showJumpState.value : false
  const setShowJump = useCallback(
    (shown: boolean) =>
      setShowJumpState((previous) => nextKeyedTranscriptState(previous, transcriptKey, shown)),
    [transcriptKey]
  )
  const followingRef = useRef(true)
  const previousGeometryRef = useRef<ScrollGeometry | null>(null)
  const readerReturn = useNativeChatReaderReturn(scrollRef, followingRef, previousGeometryRef)
  const { performApplicationScroll, observeVisibility, readerAtEnd } = readerReturn
  const detachedScrollTopRef = useRef<number | null>(null)
  const isVisibleRef = useRef(isVisible)
  const previousIsVisibleRef = useRef(isVisible)

  const syncScrollState = useCallback((): ScrollGeometry | null => {
    const element = scrollRef.current
    if (!isVisibleRef.current || !hasMeasurableViewport(element)) {
      return null
    }
    const geometry = geometryOf(element)
    detachedScrollTopRef.current = followingRef.current ? null : geometry.scrollTop
    setShowJump(shouldShowJumpToLatest(followingRef.current, geometry))
    return geometry
  }, [scrollRef, setShowJump])

  const {
    hasReaderInput,
    isReaderHolding,
    noteReaderInput,
    noteForwardedTouch,
    setClosingOnEnd,
    setLastScrollProgrammatic,
    clearReaderInput
  } = useNativeChatReaderInputActivity({
    scrollRef,
    isVisibleRef,
    followingRef,
    isAlignPending,
    syncScrollState,
    onReturnToEnd
  })

  const leaveEnd = useCallback(() => {
    followingRef.current = false
    setLastScrollProgrammatic(false)
    onLeaveEnd?.()
    // Replace a pending virtualizer target before the browser applies the gesture.
    reconcileReaderScroll(true)
    syncScrollState()
  }, [onLeaveEnd, reconcileReaderScroll, setLastScrollProgrammatic, syncScrollState])

  const { clearForwardedScroll, observeForwardedMovement, forwardedGesture, deferPinIfForwarding } =
    useNativeChatForwardedScroll({
      scrollRef,
      isVisibleRef,
      followingRef,
      previousGeometryRef,
      isAlignPending,
      performApplicationScroll,
      scrollToEnd,
      reconcileReaderScroll,
      readerLeavesEnd: leaveEnd
    })

  const readerLeavesEnd = useCallback(() => {
    clearForwardedScroll()
    leaveEnd()
  }, [clearForwardedScroll, leaveEnd])

  const scrollToEndWhenMeasurable = useCallback(() => {
    if (isVisibleRef.current && hasMeasurableViewport(scrollRef.current)) {
      if (deferPinIfForwarding()) {
        return
      }
      clearForwardedScroll()
      performApplicationScroll(scrollToEnd)
    }
  }, [clearForwardedScroll, deferPinIfForwarding, performApplicationScroll, scrollRef, scrollToEnd])

  const onScroll = useCallback<UIEventHandler<HTMLDivElement>>(
    (event) => {
      const element = scrollRef.current
      if (!isVisibleRef.current || !hasMeasurableViewport(element)) {
        return
      }
      const geometry = geometryOf(element)
      const pendingApplicationGeometry = takePendingApplicationGeometry?.() ?? null
      if (pendingApplicationGeometry) {
        previousGeometryRef.current = pendingApplicationGeometry
      }
      const previous = previousGeometryRef.current
      const programmatic = consumeProgrammaticScroll(event.nativeEvent, previous)
      setLastScrollProgrammatic(programmatic)
      observeForwardedMovement(geometry, programmatic)
      const wasFollowing = followingRef.current
      const readerInput = hasReaderInput()
      const intent = {
        following: wasFollowing,
        programmatic,
        geometry,
        previous,
        settling: isAlignPending(),
        hasReaderInput: readerInput,
        readerHolding: isReaderHolding()
      }
      followingRef.current = nextFollowingEnd(intent)
      setClosingOnEnd(
        intent.readerHolding &&
          !followingRef.current &&
          nextFollowingEnd({ ...intent, readerHolding: false })
      )
      if (wasFollowing && !followingRef.current) {
        clearForwardedScroll()
        onLeaveEnd?.()
      }
      reconcileReaderScroll(false)
      syncScrollState()
      if (readerReturn.readerReturned(geometry, programmatic)) {
        onReturnToEnd?.()
      }
      if (
        wasFollowing &&
        followingRef.current &&
        !programmatic &&
        !isAlignPending() &&
        !readerInput &&
        !isNearBottom(geometry, NATIVE_CHAT_FOLLOW_REARM_PX)
      ) {
        scrollToEndWhenMeasurable()
      }
    },
    [
      clearForwardedScroll,
      consumeProgrammaticScroll,
      hasReaderInput,
      isAlignPending,
      isReaderHolding,
      observeForwardedMovement,
      onLeaveEnd,
      onReturnToEnd,
      readerReturn,
      reconcileReaderScroll,
      scrollRef,
      scrollToEndWhenMeasurable,
      setClosingOnEnd,
      setLastScrollProgrammatic,
      syncScrollState,
      takePendingApplicationGeometry
    ]
  )

  const scrollToBottom = useCallback(
    (reason?: 'send') => {
      if (!isVisibleRef.current) {
        return
      }
      clearForwardedScroll()
      followingRef.current = true
      scrollToEndWhenMeasurable()
      setShowJump(false)
      onReturnToEnd?.(reason)
    },
    [clearForwardedScroll, onReturnToEnd, scrollToEndWhenMeasurable, setShowJump]
  )

  const scrollMessageToTop = useCallback(
    (element: HTMLElement, edge?: NativeChatAlignEdge, inset?: number) => {
      clearForwardedScroll()
      followingRef.current = false
      setLastScrollProgrammatic(true)
      onLeaveEnd?.()
      alignToViewportTop(element, edge, inset)
    },
    [alignToViewportTop, clearForwardedScroll, onLeaveEnd, setLastScrollProgrammatic]
  )

  useNativeChatViewDisconnect(() => {
    previousIsVisibleRef.current = isVisibleRef.current = false
    clearReaderInput()
    observeVisibility(false, false)
    takePendingApplicationGeometry?.()
  })

  const committedTranscriptKeyRef = useRef(transcriptKey)
  useLayoutEffect(() => {
    const swapped = committedTranscriptKeyRef.current !== transcriptKey
    committedTranscriptKeyRef.current = transcriptKey
    if (swapped) {
      followingRef.current = true
      detachedScrollTopRef.current = null
      previousGeometryRef.current = null
      clearReaderInput()
      takePendingApplicationGeometry?.()
    }
    if (isVisible !== previousIsVisibleRef.current || swapped) {
      clearForwardedScroll()
      if (!isVisible) {
        clearReaderInput()
        takePendingApplicationGeometry?.()
      }
    }
    const revealed = (isVisible && !previousIsVisibleRef.current) || (isVisible && swapped)
    isVisibleRef.current = isVisible
    previousIsVisibleRef.current = isVisible
    observeVisibility(isVisible, revealed)
    if (!isVisible) {
      return
    }
    if (!followingRef.current) {
      if (revealed) {
        if (detachedScrollTopRef.current !== null) {
          const offset = detachedScrollTopRef.current
          performApplicationScroll(() => restoreScrollOffset(offset))
        }
        followingRef.current = readerAtEnd(NATIVE_CHAT_FOLLOW_REARM_PX)
      }
      syncScrollState()
      return
    }
    scrollToEndWhenMeasurable()
  }, [
    clearForwardedScroll,
    clearReaderInput,
    isVisible,
    itemCount,
    isWorking,
    performApplicationScroll,
    readerAtEnd,
    observeVisibility,
    restoreScrollOffset,
    showsTailRow,
    scrollToEndWhenMeasurable,
    syncScrollState,
    takePendingApplicationGeometry,
    transcriptKey
  ])

  useNativeChatTranscriptResize({
    scrollRef,
    contentRef,
    isVisibleRef,
    observeResize: readerReturn.observeResize,
    followingRef,
    scrollToEndWhenMeasurable,
    syncScrollState
  })

  // A report from a surface the transcript never hears is the reader's input for the scroll it explains.
  const forwardedReaderGesture = useCallback(
    (gesture: ReaderGesture) => {
      if (gesture.kind === 'touch-drag') {
        noteForwardedTouch()
      } else if (readerGestureDirection(gesture) < 0) {
        noteReaderInput()
      }
      forwardedGesture(gesture)
    },
    [forwardedGesture, noteForwardedTouch, noteReaderInput]
  )

  return {
    showJump,
    recordReaderScroll: readerReturn.recordReaderScroll,
    onScroll,
    scrollToBottom,
    readerAtEnd: readerReturn.readerAtEnd,
    scrollMessageToTop,
    readerLeavesEnd,
    isFollowingEnd: readerReturn.isFollowingEnd,
    forwardedGesture: forwardedReaderGesture
  }
}
