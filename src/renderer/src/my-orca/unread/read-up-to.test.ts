// @vitest-environment happy-dom
import { expect, it } from 'vitest'
import { readNativeChatContextMenuTarget } from '@/components/native-chat/pane/actions/native-chat-context-menu-target'
import { offerReadUpTo } from './read-up-to'

const sources = { root: null, composer: null, messageList: null, linkContext: null }

it('finds a room reply from the text inside it, which the bot’s own chat draws', () => {
  const scroller = document.createElement('div')
  scroller.innerHTML = `
    <section data-native-chat-message-id="turn">
      <div data-native-chat-message-id="message-in-the-bots-chat"><h2>Words</h2></div>
    </section>`
  document.body.append(scroller)
  const marked: string[] = []
  const stop = offerReadUpTo(scroller, (row: unknown) => {
    const id = typeof row === 'object' && row !== null && 'id' in row ? row.id : row
    return id === 'turn' ? () => void marked.push('turn') : undefined
  })
  readNativeChatContextMenuTarget(scroller.querySelector('h2'), sources).readUpTo?.()
  stop()
  expect(marked).toEqual(['turn'])
})
