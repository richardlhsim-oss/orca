const followed = new Set<string>()

/** Chats left while the owner was following them, so coming back goes on following. */
export const followedChats = {
  leave: (chat: string | undefined, isFollowed: boolean): void => {
    if (chat !== undefined) {
      followed.delete(chat)
      if (isFollowed) {
        followed.add(chat)
      }
    }
  },
  comeBack: (chat: string | undefined): boolean => chat !== undefined && followed.delete(chat)
}
