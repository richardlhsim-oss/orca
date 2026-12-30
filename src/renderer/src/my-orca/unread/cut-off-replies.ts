import { nativeChatTurnFoldRow } from '#shared/native-chat/transcript/folding/native-chat-turn-fold'
import type { NativeChatMessage } from '#shared/native-chat/native-chat-types'

/** Replies the owner's next message cut off. The journal keeps both in one turn, so only their order
 *  shows it: words with no step after them, then the owner's message. A tool step right after that
 *  message means the words announced the step, which is a progress line. */
export function cutOffReplies(messages: readonly NativeChatMessage[]): ReadonlySet<string> {
  const cutOff = new Set<string>()
  let isAfterWords = false
  let wordsBeforeOwner: string | undefined
  let lastId = ''
  for (const message of messages) {
    if (message.role === 'reasoning' || message.role === 'system') {
      continue
    }
    if (message.role === 'user' && !message.from) {
      if (isAfterWords) {
        cutOff.add(lastId)
        wordsBeforeOwner = lastId
      }
      isAfterWords = false
      continue
    }
    const { replyEnd } = nativeChatTurnFoldRow(message, undefined, undefined)
    if (wordsBeforeOwner !== undefined && replyEnd === undefined) {
      cutOff.delete(wordsBeforeOwner)
    }
    wordsBeforeOwner = undefined
    isAfterWords = replyEnd === 'words'
    lastId = message.id
  }
  return cutOff
}
