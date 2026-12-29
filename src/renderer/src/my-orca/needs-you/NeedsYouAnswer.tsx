import { useMemo, useRef } from 'react'
import { useLatestHandler } from '@/lib/use-latest-handler'
import { LinkActionPopover } from '@/components/link-actions/LinkActionPopover'
import { NativeChatPaneFileDropSurface } from '@/components/native-chat/attachments/intake/NativeChatPaneFileDropSurface'
import { NativeChatFileLinkExistenceContext } from '@/components/native-chat/links/actions/native-chat-file-link-existence'
import {
  NativeChatLinkActionRequestContext,
  NativeChatLinkClickContext
} from '@/components/native-chat/links/actions/native-chat-link-click-context'
import { NativeChatLinkPeekProvider } from '@/components/native-chat/links/previews/native-chat-link-peek-context'
import {
  NativeChatMarkdownImageOwnerContext,
  type NativeChatMarkdownImageOwner
} from '@/components/native-chat/media/images/native-chat-markdown-image-owner'
import { NativeChatTextAttachmentScope } from '@/components/native-chat/media/text/NativeChatTextAttachments'
import { BotItemActivityList } from '@/components/bots/items/activity/BotItemActivityList'
import {
  BotItemBotNamesContext,
  useBotItemHostOwnership
} from '@/components/bots/items/BotItemAssigneeMenu'
import { BotItemActivityLoading } from '@/components/bots/items/BotItemLoading'
import { BotItemReadFailed } from '@/components/bots/items/BotItemReadFailed'
import { useBotItemOffline } from '@/components/bots/items/bot-item-offline-context'
import {
  BotItemCommentBox,
  type BotItemCommentBoxHandle
} from '@/components/bots/items/comments/BotItemCommentBox'
import { revealBotItemComment } from '@/components/bots/items/comments/bot-item-comment-reveal'
import { useBotItemCommentAttachments } from '@/components/bots/items/comments/use-bot-item-comment-attachments'
import { useBotItemPendingComments } from '@/components/bots/items/comments/use-bot-item-pending-comments'
import {
  useBotItemViewFileContext,
  useBotItemWebLinkSource
} from '@/components/bots/items/links/bot-item-link-context'
import { useBotItemLinkHost } from '@/components/bots/items/links/bot-item-link-opened'
import { botItemOtherDraftsScope } from '@/components/bots/items/questions/bot-item-other-drafts'
import { useBotItemQuestionSteps } from '@/components/bots/items/questions/use-bot-item-question-steps'
import { useBotItemView } from '@/components/bots/items/use-bot-item-view'
import { runtimeTargetEnvironmentId } from '@/runtime/rpc/targets/runtime-client-target'
import type { Bot } from '#shared/bot-types'
import type { BotItem } from '#shared/bots/items/bot-items'
import type { BotItemHeldAnswer } from '#shared/bots/items/bot-item-held-answers'
import { botItemEarlyQuestion } from '#shared/bots/items/bot-item-question-view'
import { needsYouEvents } from './needs-you-list'

/** The item page's question card and comment box, wired to its own send path (see BotItemBody). */
export function NeedsYouAnswer({
  bot: viewBot,
  listed,
  onAnswered
}: {
  bot: Bot
  listed: BotItem
  onAnswered: () => void
}): React.JSX.Element {
  const view = useBotItemView(viewBot, listed.uid, listed)
  const item = view.item ?? listed
  const offline = useBotItemOffline()
  const { botNames, owningBot: bot } = useBotItemHostOwnership(viewBot, item.owner.botId)
  const root = useRef<HTMLDivElement | null>(null)
  const comment = useRef<BotItemCommentBoxHandle | null>(null)
  const fileContext = useBotItemViewFileContext(bot)
  const runtimeContext = fileContext?.runtimeContext
  const fileLinkContext = fileContext?.fileLinkContext ?? null
  const attachTo = useMemo(
    () =>
      runtimeContext?.worktreeId
        ? {
            worktreeId: runtimeContext.worktreeId,
            runtimeEnvironmentId: runtimeTargetEnvironmentId(runtimeContext.target)
          }
        : null,
    [runtimeContext]
  )
  const { session } = useBotItemCommentAttachments(viewBot, item, attachTo)
  const pending = useBotItemPendingComments(
    viewBot,
    item.uid,
    view.events,
    session && { ...session, worktreeId: attachTo?.worktreeId }
  )
  const send = useLatestHandler(((text, paths = [], ...rest) => {
    pending.send(text, paths, view.events.at(-1)?.id ?? item.lastEventId, ...rest)
    onAnswered()
  }) satisfies Parameters<typeof useBotItemQuestionSteps>[3])
  const early = view.eventsRead ? null : botItemEarlyQuestion(item)
  const events = early ?? view.events
  const { steps, sent, quick, fromBox, answerNone, answerWaiting, waitingLine, replyMark } =
    useBotItemQuestionSteps(viewBot, item, events, send, pending.shown, view.eventsRead)
  const quickReplies = useMemo(
    () => ({
      send: quick,
      sendDisabled: offline,
      edit: (text: string) => {
        answerWaiting()
        comment.current?.fill(text)
      },
      restore: (answer: BotItemHeldAnswer, plain?: boolean) => {
        ;(plain ? answerNone : answerWaiting)()
        return comment.current?.restore(answer, plain) ?? false
      },
      type: (words?: string) => {
        answerWaiting()
        comment.current?.answer(words)
      },
      steps,
      sent,
      otherDraftsScope: (askId: string) => botItemOtherDraftsScope(viewBot, item.uid, askId)
    }),
    [quick, offline, answerNone, answerWaiting, steps, sent, viewBot, item.uid]
  )
  const imageOwner = useMemo(
    (): NativeChatMarkdownImageOwner => ({
      fileLinkContext,
      runtimeContext: runtimeContext ?? null,
      isVisible: true
    }),
    [fileLinkContext, runtimeContext]
  )
  const links = useBotItemLinkHost(fileLinkContext, root, useBotItemWebLinkSource(bot.hostId))
  const reveal = (eventId: string): void => revealBotItemComment(root.current, eventId, 'focus')
  const activity = (): React.ReactNode => {
    if (view.eventsRead || early) {
      return (
        <BotItemBotNamesContext value={botNames}>
          <BotItemActivityList
            bot={bot}
            item={{ ...item, links: [] }}
            events={early ?? needsYouEvents(item, view.events)}
            early={early !== null}
            pending={pending}
            quickReplies={quickReplies}
          />
        </BotItemBotNamesContext>
      )
    }
    return view.failed ? (
      <BotItemReadFailed part="activity" onRetry={view.retry} />
    ) : (
      <BotItemActivityLoading />
    )
  }
  return (
    <div
      ref={root}
      className="@container/item-pane flex min-w-0 flex-col px-2 [--bot-item-gutter:0px]"
      {...links.paneProps}
    >
      <NativeChatMarkdownImageOwnerContext value={imageOwner}>
        <NativeChatTextAttachmentScope enabled>
          <NativeChatPaneFileDropSurface className="flex min-w-0 flex-col">
            <NativeChatLinkPeekProvider fileLinkContext={fileLinkContext} hostId={bot.hostId}>
              <NativeChatFileLinkExistenceContext value={fileContext?.existence ?? null}>
                <NativeChatLinkClickContext value={links.onLinkClick}>
                  <NativeChatLinkActionRequestContext value={links.linkActionHost}>
                    {activity()}
                  </NativeChatLinkActionRequestContext>
                </NativeChatLinkClickContext>
              </NativeChatFileLinkExistenceContext>
            </NativeChatLinkPeekProvider>
            <LinkActionPopover
              request={links.linkActionRequest}
              onClose={links.closeLinkActions}
              onOpenSettings={links.onOpenSettings}
            />
            <BotItemCommentBox
              ref={comment}
              bot={viewBot}
              item={item}
              attachTo={attachTo}
              question={waitingLine ? { ...waitingLine, asker: item.owner.name ?? bot.name } : null}
              replyMark={replyMark}
              onShowQuestion={reveal}
              onHeld={reveal}
              onSend={fromBox}
            />
          </NativeChatPaneFileDropSurface>
        </NativeChatTextAttachmentScope>
      </NativeChatMarkdownImageOwnerContext>
    </div>
  )
}
