// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest'
import {
  botItemCommentDraftScope,
  returnBotItemCommentDraft
} from '@/components/bots/items/comments/bot-item-comment-draft'
import { readNativeChatDraftCache } from '@/store/native-chat/drafts/native-chat-draft-views'
import {
  loadCollapsedItems,
  loadNeedsYouSort,
  saveCollapsedItems,
  saveNeedsYouSort
} from './needs-you-preferences'

beforeEach(() => localStorage.clear())

describe('what the Needs you list remembers', () => {
  it('keeps the sort and collapsed items across a restart', () => {
    expect(loadNeedsYouSort()).toBe('recent')
    saveNeedsYouSort('title')
    saveCollapsedItems({ 'uid-1': 'e1' })
    expect(loadNeedsYouSort()).toBe('title')
    expect(loadCollapsedItems()).toEqual({ 'uid-1': 'e1' })
  })

  it('keeps a half-typed reply with its item, apart from any row that shows it', () => {
    const bot = { hostId: 'local', id: 'bot-a' } as const
    returnBotItemCommentDraft(bot, 'uid-1', 'half a rep')
    expect(readNativeChatDraftCache(botItemCommentDraftScope(bot, 'uid-1'))).toBe('half a rep')
    expect(readNativeChatDraftCache(botItemCommentDraftScope(bot, 'uid-2'))).toBe('')
  })

  it('starts expanded when the stored value is damaged', () => {
    localStorage.setItem('my-orca.needs-you.collapsed', '{"uid-1":')
    expect(loadCollapsedItems()).toEqual({})
  })
})
