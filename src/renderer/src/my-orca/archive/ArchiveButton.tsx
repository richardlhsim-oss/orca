import type { SyntheticEvent } from 'react'
import { Archive } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { translate } from '@/i18n/i18n'
import { useTranslate } from '@/i18n/use-translate'
import { archive, canArchive, restore, type Archived } from './archive-store'

const stop = (event: SyntheticEvent): void => event.stopPropagation()

function archiveWithUndo(row: Archived): void {
  archive(row)
  toast(translate('myOrca.archive.done', 'Archived'), {
    id: `archived-${row.key}`,
    description: row.name,
    action: { label: translate('common.undo', 'Undo'), onClick: () => restore(row.key) }
  })
}

/** A row's archive button, for the place where its other controls show on hover or keyboard focus. */
export function archiveButton(row: Archived): React.JSX.Element | null {
  return canArchive() ? <ArchiveButton row={row} /> : null
}

function ArchiveButton({ row }: { row: Archived }): React.JSX.Element {
  const t = useTranslate()
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost-on-accent"
          size="icon-xs"
          data-my-orca-archive=""
          aria-label={t('myOrca.archive.label', 'Archive {{name}}', { name: row.name })}
          className="relative"
          onClick={(event) => {
            event.stopPropagation()
            // The next row moves under the pointer, so a double-click's second half must not archive it.
            if (event.detail <= 1) {
              archiveWithUndo(row)
            }
          }}
          onDoubleClick={stop}
          onMouseDown={stop}
          onPointerDown={stop}
          onKeyDown={stop}
        >
          <Archive />
        </Button>
      </TooltipTrigger>
      <TooltipContent side="right" sideOffset={8}>
        {t('myOrca.archive.action', 'Archive')}
      </TooltipContent>
    </Tooltip>
  )
}
