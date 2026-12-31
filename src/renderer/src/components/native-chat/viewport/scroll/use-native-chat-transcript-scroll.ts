import { useNativeChatViewDisconnect } from '../../pane/ownership/use-native-chat-view-disconnect'
import { useNativeChatReaderReturn } from './use-native-chat-reader-return'
import { useNativeChatTranscriptResize } from './use-native-chat-transcript-resize'
import { useNativeChatForwardedScroll } from './use-native-chat-forwarded-scroll'

import { useCallback, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import type { UIEventHandler } from 'react'
import {
  distanceFromBottom,
  geometryOf,
  hasMeasurableViewport,
  isNearBottom,
  NATIVE_CHAT_FOLLOW_REARM_PX,
  nextFollowingEnd,
  shouldShowJumpToLatest,
  type ReaderGesture,
  type ScrollGeometry
} from './native-chat-autoscroll'
import type {
  NativeChatTranscriptScroll,
  NativeChatTranscriptScrollOptions
} from './native-chat-transcript-scroll-types'
import { followedChats } from '@/my-orca/stay-put/followed-chats'
import { createFollowStops } from '@/my-orca/stay-put/follow-target'
import { announceLeftEnd } from '@/my-orca/stay-put/left-end'
import { useStayPut } from '@/my-orca/stay-put/use-stay-put'
import {
  nativeChatRowDrawnAbove,
  type NativeChatAlignEdge
} from '../virtualization/use-native-chat-viewport-align'
import { nextKeyedTranscriptState } from '../keyed-transcript-state'

const JUMP_SETTLES_MS = 700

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
  transcriptKey,
  isLoaded = true,
  unreadStarts,
  startOfRow,
  onAppScroll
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
  const readerReturn = useNativeChatReaderReturn(
    scrollRef,
    followingRef,
    previousGeometryRef,
    takePendingApplicationGeometry
  )
  const { performApplicationScroll, observeVisibility } = readerReturn
  const detachedScrollTopRef = useRef<number | null>(null)
  const isVisibleRef = useRef(isVisible)
  const previousIsVisibleRef = useRef(isVisible)
  const previousDistanceFromEndRef = useRef(Number.POSITIVE_INFINITY)

  const syncScrollState = useCallback(
    (knownGeometry?: ScrollGeometry): ScrollGeometry | null => {
      if (followingRef.current) {
        detachedScrollTopRef.current = null
        setShowJump(false)
        return knownGeometry ?? null
      }
      const element = scrollRef.current
      if (!isVisibleRef.current || !hasMeasurableViewport(element)) {
        return null
      }
      const geometry = knownGeometry ?? geometryOf(element)
      detachedScrollTopRef.current = geometry.scrollTop
      setShowJump(shouldShowJumpToLatest(false, geometry))
      return geometry
    },
    [scrollRef, setShowJump]
  )

  const leaveEnd = useCallback(() => {
    followingRef.current = false
    onLeaveEnd?.()
    const element = scrollRef.current
    if (element) {
      previousDistanceFromEndRef.current = distanceFromBottom(geometryOf(element))
    }
    // Replace a pending virtualizer target before the browser applies the gesture.
    reconcileReaderScroll(true)
    syncScrollState()
    announceLeftEnd(element)
  }, [onLeaveEnd, reconcileReaderScroll, scrollRef, syncScrollState])

  const followFreelyUntilRef = useRef(0)
  const [stops] = useState(createFollowStops)
  const isOpeningRef = useRef<() => boolean>(() => true)
  /** Moves towards the end; true once an unread message stopped it. */
  const moveToEnd = useCallback(
    (wanted?: number): boolean => {
      const element = scrollRef.current
      if (!element) {
        return false
      }
      const before = element.scrollTop
      const passesUnread =
        isOpeningRef.current() || performance.now() < followFreelyUntilRef.current
      const target = stops.target({
        scrollTop: before,
        end: element.scrollHeight - element.clientHeight,
        wanted,
        starts: passesUnread ? [] : (unreadStarts?.() ?? [])
      })
      if (target.stops || wanted !== undefined) {
        restoreScrollOffset(target.offset)
      } else {
        scrollToEnd()
      }
      onAppScroll?.(Math.abs(element.scrollTop - before))
      return target.stops
    },
    [onAppScroll, restoreScrollOffset, scrollRef, scrollToEnd, stops, unreadStarts]
  )

  const { clearForwardedScroll, observeForwardedMovement, forwardedGesture, deferPinIfForwarding } =
    useNativeChatForwardedScroll({
      scrollRef,
      isVisibleRef,
      followingRef,
      previousGeometryRef,
      isAlignPending,
      performApplicationScroll,
      scrollToEnd: moveToEnd,
      reconcileReaderScroll,
      readerLeavesEnd: leaveEnd
    })

  const readerLeavesEnd = useCallback(() => {
    clearForwardedScroll()
    leaveEnd()
  }, [clearForwardedScroll, leaveEnd])

  const holdPlaceRef = useRef(() => {})
  const stopFollowing = useCallback(() => {
    if (followingRef.current) {
      holdPlaceRef.current()
      readerLeavesEnd()
    }
  }, [readerLeavesEnd])
  const { hand, place, opening } = useStayPut({
    scrollRef,
    contentRef,
    isVisible,
    isLoaded,
    transcriptKey,
    stopFollowing
  })
  useLayoutEffect(() => {
    isOpeningRef.current = opening.isOpen
    holdPlaceRef.current = () => place.remember(scrollRef.current, contentRef.current)
  }, [contentRef, opening, place, scrollRef])
  /** The browser moved the view because the end came closer: put it back. */
  const keepPlace = useCallback(() => {
    const isLanding = place.isLanding() && !hand.isMoving()
    if (!isVisibleRef.current || followingRef.current || (!isLanding && isAlignPending())) {
      return
    }
    if (!hand.isMoving()) {
      place.restore(
        scrollRef.current,
        (offset) => performApplicationScroll(() => restoreScrollOffset(offset)),
        (row, top) =>
          performApplicationScroll(() =>
            alignToViewportTop(row, 'start', nativeChatRowDrawnAbove(row) - top)
          ),
        startOfRow
      )
    }
    if (!isLanding) {
      place.trimRoom(scrollRef.current)
      place.remember(scrollRef.current, contentRef.current)
    }
  }, [
    alignToViewportTop,
    contentRef,
    hand,
    isAlignPending,
    performApplicationScroll,
    place,
    restoreScrollOffset,
    scrollRef,
    startOfRow
  ])

  const followTo = useCallback(
    (offset?: number) => {
      if (
        !isVisibleRef.current ||
        !hasMeasurableViewport(scrollRef.current) ||
        deferPinIfForwarding()
      ) {
        return false
      }
      clearForwardedScroll()
      place.dropRoom(scrollRef.current)
      let stopped = false
      performApplicationScroll(() => {
        stopped = moveToEnd(offset)
      })
      if (stopped) {
        opening.done()
        readerLeavesEnd()
        place.remember(scrollRef.current, contentRef.current)
        place.land()
      }
      return !stopped
    },
    [
      clearForwardedScroll,
      contentRef,
      deferPinIfForwarding,
      moveToEnd,
      opening,
      performApplicationScroll,
      place,
      readerLeavesEnd,
      scrollRef
    ]
  )

  const onScroll = useCallback<UIEventHandler<HTMLDivElement>>(
    (event) => {
      const element = scrollRef.current
      if (!isVisibleRef.current || !hasMeasurableViewport(element)) {
        return
      }
      keepPlace()
      const geometry = geometryOf(element)
      const pendingApplicationGeometry = takePendingApplicationGeometry?.() ?? null
      if (pendingApplicationGeometry) {
        previousGeometryRef.current = pendingApplicationGeometry
      }
      const previous = previousGeometryRef.current
      const programmatic = consumeProgrammaticScroll(event.nativeEvent, previous)
      observeForwardedMovement(geometry, programmatic)
      const wasFollowing = followingRef.current
      // Only the owner's own hand reaching the bottom starts following.
      const settling = isAlignPending() || (!wasFollowing && !hand.isMoving())
      followingRef.current =
        (!settling && !wasFollowing && !programmatic && hand.arrives(geometry.scrollTop)) ||
        nextFollowingEnd({
          following: wasFollowing,
          programmatic,
          geometry,
          previous,
          previousDistanceFromEnd: previousDistanceFromEndRef.current,
          settling
        })
      if (wasFollowing !== followingRef.current) {
        opening.done()
        stops.begin()
      }
      if (wasFollowing && !followingRef.current) {
        clearForwardedScroll()
        onLeaveEnd?.()
      }
      reconcileReaderScroll(false)
      previousDistanceFromEndRef.current = distanceFromBottom(geometry)
      syncScrollState(geometry)
      if (readerReturn.readerReturned(geometry, programmatic)) {
        onReturnToEnd?.()
      }
      if (
        followingRef.current &&
        previous !== null &&
        !programmatic &&
        !settling &&
        !isNearBottom(geometry, NATIVE_CHAT_FOLLOW_REARM_PX)
      ) {
        followTo()
      }
    },
    [
      clearForwardedScroll,
      consumeProgrammaticScroll,
      hand,
      isAlignPending,
      keepPlace,
      observeForwardedMovement,
      onLeaveEnd,
      onReturnToEnd,
      opening,
      readerReturn,
      reconcileReaderScroll,
      scrollRef,
      stops,
      followTo,
      syncScrollState,
      takePendingApplicationGeometry
    ]
  )

  const scrollToBottom = useCallback(() => {
    if (!isVisibleRef.current) {
      return
    }
    clearForwardedScroll()
    // Going to the latest passes unread messages; rows there are still measured on arrival.
    followFreelyUntilRef.current = performance.now() + JUMP_SETTLES_MS
    followingRef.current = true
    stops.begin()
    followTo()
    setShowJump(false)
    onReturnToEnd?.()
  }, [clearForwardedScroll, onReturnToEnd, followTo, setShowJump, stops])

  const recordReaderScroll = useCallback(
    (gesture?: ReaderGesture) => {
      readerReturn.recordReaderScroll()
      if (!gesture) {
        return
      }
      const element = scrollRef.current
      hand.note(
        gesture,
        element && !followingRef.current ? element.scrollHeight - element.clientHeight : undefined
      )
      // Scrolling down with nothing left below fires no scroll event.
      if (hasMeasurableViewport(element) && hand.arrives(element.scrollTop)) {
        opening.done()
        followingRef.current = true
        stops.begin()
        followTo()
        setShowJump(false)
        onReturnToEnd?.()
      }
    },
    [followTo, hand, onReturnToEnd, opening, readerReturn, scrollRef, setShowJump, stops]
  )

  const stay = useCallback(() => {
    opening.done()
    hand.rest()
    place.remember(scrollRef.current, contentRef.current)
    readerLeavesEnd()
  }, [contentRef, hand, opening, place, readerLeavesEnd, scrollRef])

  const repinIfFollowing = useCallback(() => {
    if (followingRef.current) {
      followTo()
    }
  }, [followTo])

  const scrollMessageToTop = useCallback(
    (element: HTMLElement, edge?: NativeChatAlignEdge, inset?: number) => {
      clearForwardedScroll()
      opening.done()
      place.dropRoom(scrollRef.current)
      hand.rest()
      followingRef.current = false
      onLeaveEnd?.()
      alignToViewportTop(element, edge, inset)
      announceLeftEnd(scrollRef.current)
      onAppScroll?.(Number.POSITIVE_INFINITY)
      // Only a reader coming back lands a row by an inset; a folded member keeps clear of the top.
      if (
        edge !== 'start' ||
        inset === undefined ||
        element.hasAttribute('data-native-chat-bot-fold-member')
      ) {
        return
      }
      if (followedChats.comeBack(transcriptKey)) {
        const scroller = scrollRef.current
        if (scroller) {
          const above = scroller.getBoundingClientRect().top - scroller.scrollTop
          stops.sort(unreadStarts?.() ?? [], element.getBoundingClientRect().top - above + inset)
        }
        followingRef.current = true
        onReturnToEnd?.()
        followTo()
        return
      }
      place.expect(scrollRef.current, element, nativeChatRowDrawnAbove(element) - inset)
      keepPlace()
    },
    [
      alignToViewportTop,
      clearForwardedScroll,
      followTo,
      hand,
      keepPlace,
      onAppScroll,
      onLeaveEnd,
      onReturnToEnd,
      opening,
      place,
      scrollRef,
      stops,
      transcriptKey,
      unreadStarts
    ]
  )

  const committedTranscriptKeyRef = useRef(transcriptKey)
  const noteFollowing = (): void =>
    followedChats.leave(
      committedTranscriptKeyRef.current,
      followingRef.current && !opening.isOpen()
    )
  useNativeChatViewDisconnect(() => {
    noteFollowing()
    previousIsVisibleRef.current = isVisibleRef.current = false
    observeVisibility(false, false)
    takePendingApplicationGeometry?.()
  })

  const leaveChat = useEffectEvent(noteFollowing)
  useLayoutEffect(() => {
    const swapped = committedTranscriptKeyRef.current !== transcriptKey
    if (swapped) {
      leaveChat()
    }
    committedTranscriptKeyRef.current = transcriptKey
    if (swapped) {
      opening.reset()
      stops.begin()
      place.dropRoom(scrollRef.current)
      followingRef.current = true
      detachedScrollTopRef.current = null
      previousGeometryRef.current = null
      previousDistanceFromEndRef.current = Number.POSITIVE_INFINITY
      takePendingApplicationGeometry?.()
    }
    if (isVisible !== previousIsVisibleRef.current || swapped) {
      clearForwardedScroll()
      if (!isVisible) {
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
      if (revealed && detachedScrollTopRef.current !== null) {
        const offset = detachedScrollTopRef.current
        performApplicationScroll(() => restoreScrollOffset(offset))
      }
      syncScrollState()
      return
    }
    followTo()
  }, [
    clearForwardedScroll,
    isVisible,
    itemCount,
    isWorking,
    opening,
    performApplicationScroll,
    place,
    observeVisibility,
    restoreScrollOffset,
    scrollRef,
    showsTailRow,
    stops,
    followTo,
    syncScrollState,
    takePendingApplicationGeometry,
    transcriptKey
  ])

  useNativeChatTranscriptResize({
    scrollRef,
    contentRef,
    isVisibleRef,
    observeResize: readerReturn.observeResize,
    animateGrowth: isWorking && itemCount === undefined,
    followingRef,
    followTo,
    keepPlace,
    syncScrollState
  })

  return {
    showJump,
    recordReaderScroll,
    onScroll,
    scrollToBottom,
    stay,
    readerAtEnd: readerReturn.readerAtEnd,
    repinIfFollowing,
    scrollMessageToTop,
    readerLeavesEnd,
    isFollowingEnd: readerReturn.isFollowingEnd,
    forwardedGesture
  }
}
