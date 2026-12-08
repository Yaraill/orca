import { useCallback, useEffect, useRef, type RefObject } from 'react'
import {
  distanceFromBottom,
  geometryOf,
  hasMeasurableViewport,
  nextFollowingEnd,
  type ScrollGeometry
} from './native-chat-autoscroll'

const READER_INPUT_WINDOW_MS = 250

/** Tracks active pointer/touch drags, recent keyboard/focus input, and settled near-end re-arm on the scroller. */
export function useNativeChatReaderInputActivity({
  scrollRef,
  isVisibleRef,
  followingRef,
  previousGeometryRef,
  previousDistanceFromEndRef,
  isAlignPending,
  syncScrollState,
  onReturnToEnd
}: {
  scrollRef: RefObject<HTMLDivElement | null>
  isVisibleRef: RefObject<boolean>
  followingRef: RefObject<boolean>
  previousGeometryRef: RefObject<ScrollGeometry | null>
  previousDistanceFromEndRef: RefObject<number>
  isAlignPending: () => boolean
  syncScrollState: () => ScrollGeometry | null
  onReturnToEnd?: () => void
}): {
  hasReaderInput: () => boolean
  setLastScrollProgrammatic: (programmatic: boolean) => void
  clearReaderInput: () => void
} {
  const pointerHeldRef = useRef(false)
  const touchHeldRef = useRef(false)
  const recentInputAtRef = useRef(0)
  const lastScrollProgrammaticRef = useRef(false)

  const clearReaderInput = useCallback(() => {
    pointerHeldRef.current = false
    touchHeldRef.current = false
    recentInputAtRef.current = 0
    lastScrollProgrammaticRef.current = false
  }, [])

  const setLastScrollProgrammatic = useCallback((programmatic: boolean) => {
    lastScrollProgrammaticRef.current = programmatic
  }, [])

  const hasReaderInput = useCallback((): boolean => {
    if (pointerHeldRef.current || touchHeldRef.current) {
      return true
    }
    return (
      recentInputAtRef.current > 0 &&
      performance.now() - recentInputAtRef.current <= READER_INPUT_WINDOW_MS
    )
  }, [])

  useEffect(() => {
    const element = scrollRef.current
    if (!element) {
      return
    }
    const rearmIfSettledNearEnd = (): void => {
      if (
        !isVisibleRef.current ||
        !hasMeasurableViewport(element) ||
        followingRef.current ||
        lastScrollProgrammaticRef.current ||
        isAlignPending()
      ) {
        return
      }
      const geometry = geometryOf(element)
      if (
        nextFollowingEnd({
          following: false,
          programmatic: false,
          geometry,
          previous: previousGeometryRef.current,
          previousDistanceFromEnd: previousDistanceFromEndRef.current,
          settling: false,
          hasReaderInput: hasReaderInput(),
          settled: true
        })
      ) {
        followingRef.current = true
        previousDistanceFromEndRef.current = distanceFromBottom(geometry)
        syncScrollState()
        onReturnToEnd?.()
      }
    }
    const onPointerDown = (): void => {
      pointerHeldRef.current = true
    }
    const onPointerRelease = (): void => {
      const wasPointerHeld = pointerHeldRef.current
      pointerHeldRef.current = false
      if (wasPointerHeld && !followingRef.current) {
        recentInputAtRef.current = performance.now()
        rearmIfSettledNearEnd()
      }
    }
    const onPointerCancel = (): void => {
      if (pointerHeldRef.current) {
        pointerHeldRef.current = false
        recentInputAtRef.current = performance.now()
      }
    }
    const onTouchStartOrMove = (): void => {
      touchHeldRef.current = true
      recentInputAtRef.current = performance.now()
    }
    const onTouchEnd = (): void => {
      if (touchHeldRef.current) {
        touchHeldRef.current = false
        recentInputAtRef.current = performance.now()
      }
    }
    const onWindowBlur = (): void => {
      touchHeldRef.current = false
      onPointerRelease()
    }
    const onKeyDown = (): void => {
      recentInputAtRef.current = performance.now()
    }
    const onFocusIn = (event: FocusEvent): void => {
      if (!pointerHeldRef.current && event.target !== element) {
        recentInputAtRef.current = performance.now()
      }
    }
    element.addEventListener('pointerdown', onPointerDown, { passive: true })
    element.addEventListener('touchstart', onTouchStartOrMove, { passive: true })
    element.addEventListener('touchmove', onTouchStartOrMove, { passive: true })
    element.addEventListener('keydown', onKeyDown, { passive: true })
    element.addEventListener('focusin', onFocusIn, { passive: true })
    element.addEventListener('scrollend', rearmIfSettledNearEnd, { passive: true })
    window.addEventListener('pointerup', onPointerRelease, { passive: true })
    window.addEventListener('pointercancel', onPointerCancel, { passive: true })
    window.addEventListener('touchend', onTouchEnd, { passive: true })
    window.addEventListener('touchcancel', onTouchEnd, { passive: true })
    window.addEventListener('blur', onWindowBlur, { passive: true })
    return () => {
      element.removeEventListener('pointerdown', onPointerDown)
      element.removeEventListener('touchstart', onTouchStartOrMove)
      element.removeEventListener('touchmove', onTouchStartOrMove)
      element.removeEventListener('keydown', onKeyDown)
      element.removeEventListener('focusin', onFocusIn)
      element.removeEventListener('scrollend', rearmIfSettledNearEnd)
      window.removeEventListener('pointerup', onPointerRelease)
      window.removeEventListener('pointercancel', onPointerCancel)
      window.removeEventListener('touchend', onTouchEnd)
      window.removeEventListener('touchcancel', onTouchEnd)
      window.removeEventListener('blur', onWindowBlur)
    }
  }, [
    followingRef,
    hasReaderInput,
    isAlignPending,
    isVisibleRef,
    onReturnToEnd,
    previousDistanceFromEndRef,
    previousGeometryRef,
    scrollRef,
    syncScrollState
  ])

  return { hasReaderInput, setLastScrollProgrammatic, clearReaderInput }
}
