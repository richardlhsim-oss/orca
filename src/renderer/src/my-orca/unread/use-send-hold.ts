import { useState } from 'react'

/** After a send from further up, the view may end up at the bottom by itself (the composer shrinks).
 *  Until the owner scrolls, that must not start following. */
export function useSendHold(): { hold: () => void; release: () => void; held: () => boolean } {
  const [hold] = useState(() => {
    let holding = false
    return {
      hold: () => {
        holding = true
      },
      release: () => {
        holding = false
      },
      held: () => holding
    }
  })
  return hold
}
