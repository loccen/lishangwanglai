import { pinyin } from 'pinyin-pro'

import type { GiftRecord } from '../types'

export const directoryLetters = [
  'A',
  'B',
  'C',
  'D',
  'E',
  'F',
  'G',
  'H',
  'I',
  'J',
  'K',
  'L',
  'M',
  'N',
  'O',
  'P',
  'Q',
  'R',
  'S',
  'T',
  'U',
  'V',
  'W',
  'X',
  'Y',
  'Z',
  '#',
] as const

export type DirectoryLetter = (typeof directoryLetters)[number]

export interface DirectorySection {
  letter: DirectoryLetter
  records: GiftRecord[]
}

const pinyinCache = new Map<string, { full: string; letter: DirectoryLetter }>()

function getNameKeys(name: string): { full: string; letter: DirectoryLetter } {
  const cached = pinyinCache.get(name)
  if (cached) {
    return cached
  }

  const full = pinyin(name, {
    toneType: 'none',
    type: 'array',
  })
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean)
    .join('')

  const first = full[0]?.toUpperCase() ?? '#'
  const letter = /^[A-Z]$/.test(first) ? (first as DirectoryLetter) : '#'
  const keys = { full, letter }
  pinyinCache.set(name, keys)
  return keys
}

function compareRecordPosition(left: GiftRecord, right: GiftRecord): number {
  if (left.sourcePage !== right.sourcePage) {
    return left.sourcePage - right.sourcePage
  }
  return left.sourceIndex - right.sourceIndex
}

function compareDirectoryRecord(left: GiftRecord, right: GiftRecord): number {
  const leftKeys = getNameKeys(left.name)
  const rightKeys = getNameKeys(right.name)

  const leftLetterIndex = directoryLetters.indexOf(leftKeys.letter)
  const rightLetterIndex = directoryLetters.indexOf(rightKeys.letter)
  if (leftLetterIndex !== rightLetterIndex) {
    return leftLetterIndex - rightLetterIndex
  }

  const nameCompare = leftKeys.full.localeCompare(rightKeys.full, 'zh-CN')
  if (nameCompare !== 0) {
    return nameCompare
  }

  return compareRecordPosition(left, right)
}

export function getDirectoryLetter(name: string): DirectoryLetter {
  return getNameKeys(name).letter
}

export function buildDirectorySections(records: GiftRecord[], onlyPending: boolean): DirectorySection[] {
  const filtered = onlyPending ? records.filter((record) => record.reviewPending) : records
  const sorted = [...filtered].sort(compareDirectoryRecord)
  const groups = new Map<DirectoryLetter, GiftRecord[]>()

  for (const record of sorted) {
    const letter = getDirectoryLetter(record.name)
    const current = groups.get(letter)
    if (current) {
      current.push(record)
    } else {
      groups.set(letter, [record])
    }
  }

  return directoryLetters
    .map((letter) => {
      const items = groups.get(letter)
      if (!items?.length) {
        return null
      }
      return {
        letter,
        records: items,
      }
    })
    .filter((section): section is DirectorySection => section !== null)
}
