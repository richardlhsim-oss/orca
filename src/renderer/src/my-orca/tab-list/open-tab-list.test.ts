import { describe, expect, it } from 'vitest'
import type { TabBarItem } from '@/components/tab-bar/model/tab-bar-item-model'
import type { ClientHostedBrowserRow } from '#shared/browser/client-hosting/client-hosted-browser-rows'
import { openTabList } from './open-tab-list'

// oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the list reads only the ids.
const tab = (id: string) => ({ id }) as TabBarItem
// oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the list reads only the ids.
const hosted = (browserPageId: string) => ({ browserPageId }) as ClientHostedBrowserRow

describe('openTabList', () => {
  it('lists tabs in strip order, then hosted pages, with only the current one marked', () => {
    const list = openTabList([tab('home'), tab('zeta'), tab('alpha')], [hosted('page')], 'zeta')
    expect(list.map(({ id, isCurrent }) => [id, isCurrent])).toEqual([
      ['home', false],
      ['zeta', true],
      ['alpha', false],
      ['page', false]
    ])
  })
})
