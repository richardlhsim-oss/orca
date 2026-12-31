import { expect, it } from 'vitest'
import { highlightedTab, tabBeside, tabNameMatches } from './tab-search'

it('finds any part of a name, whatever the capitals', () => {
  const names = ['Home', 'Service Orders', 'home budget', 'ÉTUDE']
  const found = (query: string): string[] => names.filter((name) => tabNameMatches(name, query))
  expect(found('HOME')).toEqual(['Home', 'home budget'])
  expect(found(' order ')).toEqual(['Service Orders'])
  expect(found('étude')).toEqual(['ÉTUDE'])
  expect(found('')).toEqual(names)
  expect(found('x')).toEqual([])
})

it('highlights the first match until another is moved to, and again once that one is gone', () => {
  expect(highlightedTab(['a', 'b'], null)).toBe('a')
  expect(highlightedTab(['a', 'b'], 'b')).toBe('b')
  expect(highlightedTab(['c'], 'b')).toBe('c')
  expect(highlightedTab([], 'b')).toBeNull()
})

it('moves one match at a time and stops at the ends', () => {
  expect(tabBeside(['a', 'b'], 'a', 1)).toBe('b')
  expect(tabBeside(['a', 'b'], 'b', 1)).toBeNull()
  expect(tabBeside(['a', 'b'], 'a', -1)).toBeNull()
  expect(tabBeside([], null, 1)).toBeNull()
})
