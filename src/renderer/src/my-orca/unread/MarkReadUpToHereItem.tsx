import { CheckCheck } from 'lucide-react'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { useTranslate } from '@/i18n/use-translate'

export function MarkReadUpToHereItem({
  readUpTo
}: {
  readUpTo: (() => void) | null | undefined
}): React.JSX.Element | null {
  const t = useTranslate()
  return readUpTo === undefined ? null : (
    <DropdownMenuItem disabled={readUpTo === null} onSelect={() => readUpTo?.()}>
      <CheckCheck />
      {t('myOrca.unread.readUpToHere', 'Mark as read up to here')}
    </DropdownMenuItem>
  )
}
