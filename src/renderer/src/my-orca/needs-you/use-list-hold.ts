import { useEffect, useRef, useState } from 'react'

const ANSWER_SHOWN_MS = 3000

/** Holds the list still while the owner types in it, and briefly after an answer so it shows as sent. */
export function useListHold(): {
  held: boolean
  answered: () => void
  listProps: {
    onInput: () => void
    onBlur: (event: React.FocusEvent<HTMLElement>) => void
  }
} {
  const [typing, setTyping] = useState(false)
  const [answering, setAnswering] = useState(false)
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])
  return {
    held: typing || answering,
    answered: () => {
      setTyping(false)
      setAnswering(true)
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => setAnswering(false), ANSWER_SHOWN_MS)
    },
    listProps: {
      onInput: () => setTyping(true),
      onBlur: (event) => {
        // Switching to another window keeps the reply being typed.
        if (document.hasFocus() && !event.currentTarget.contains(event.relatedTarget)) {
          setTyping(false)
        }
      }
    }
  }
}
