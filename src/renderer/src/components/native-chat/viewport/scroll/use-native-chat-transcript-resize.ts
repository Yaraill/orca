import { useEffect, type RefObject } from 'react'
import { geometryOf, shrunkIntoEndBand, type ScrollGeometry } from './native-chat-autoscroll'

export function useNativeChatTranscriptResize({
  scrollRef,
  contentRef,
  isVisibleRef,
  previousGeometryRef,
  observeResize,
  followingRef,
  isReaderHolding,
  isAlignPending,
  onReturnToEnd,
  scrollToEndWhenMeasurable,
  syncScrollState
}: {
  scrollRef: RefObject<HTMLDivElement | null>
  contentRef: RefObject<HTMLDivElement | null>
  isVisibleRef: RefObject<boolean>
  previousGeometryRef: RefObject<ScrollGeometry | null>
  observeResize: (geometry: ScrollGeometry) => void
  followingRef: RefObject<boolean>
  isReaderHolding: () => boolean
  isAlignPending: () => boolean
  onReturnToEnd?: () => void
  scrollToEndWhenMeasurable: () => void
  syncScrollState: () => ScrollGeometry | null
}) {
  useEffect(() => {
    const element = scrollRef.current
    if (!element || typeof ResizeObserver === 'undefined') {
      return
    }
    const observer = new ResizeObserver(() => {
      if (!isVisibleRef.current) {
        return
      }
      const geometry = geometryOf(element)
      if (
        !followingRef.current &&
        !isReaderHolding() &&
        !isAlignPending() &&
        shrunkIntoEndBand(previousGeometryRef.current, geometry)
      ) {
        followingRef.current = true
        onReturnToEnd?.()
      }
      observeResize(geometry)
      // Growth, an opened row included, keeps a following reader at the end.
      if (followingRef.current) {
        scrollToEndWhenMeasurable()
      }
      syncScrollState()
    })
    // Observe content growth as well as viewport reflows; fixed viewport size misses streaming height changes.
    observer.observe(element)
    if (contentRef.current) {
      observer.observe(contentRef.current)
      // Its padded frame's border box too: end room a floating worker pill reserves is padding.
      const frame = contentRef.current.parentElement
      if (frame && frame !== element) {
        observer.observe(frame, { box: 'border-box' })
      }
    }
    return () => observer.disconnect()
  }, [
    contentRef,
    scrollRef,
    scrollToEndWhenMeasurable,
    syncScrollState,
    isVisibleRef,
    previousGeometryRef,
    observeResize,
    followingRef,
    isReaderHolding,
    isAlignPending,
    onReturnToEnd
  ])
}
