import type { FileDiff } from '../src/github/diff'
import { chunkDiffs, formatChunkForPrompt } from '../src/utils/chunker'

const createFile = (filename: string, patch: string, additions = 1, deletions = 0): FileDiff => ({
  filename,
  status: 'modified',
  additions,
  deletions,
  patch,
  language: 'TypeScript',
})

describe('chunkDiffs', () => {
  test('returns a single chunk for a small total diff', () => {
    const chunks = chunkDiffs(
      [
        createFile('src/a.ts', '@@ -1 +1 @@\n+const a = 1'),
        createFile('src/b.ts', '@@ -1 +1 @@\n+const b = 2'),
      ],
      1000,
    )

    expect(chunks).toHaveLength(1)
    expect(chunks[0].map((file) => file.filename)).toEqual(['src/a.ts', 'src/b.ts'])
  })

  test('splits large totals into multiple chunks while respecting file boundaries', () => {
    const files = Array.from({ length: 8 }, (_, index) =>
      createFile(
        `src/file-${index}.ts`,
        [
          '@@ -1 +1,10 @@',
          ...Array.from({ length: 30 }, (__, line) => `+const value${line} = ${line}`),
        ].join('\n'),
        30,
      ),
    )

    const chunks = chunkDiffs(files, 80)
    const flattened = chunks.flatMap((chunk) => chunk.map((file) => file.filename))

    expect(chunks.length).toBeGreaterThan(1)
    expect(flattened).toEqual(files.map((file) => file.filename))
  })

  test('truncates a single oversized file with an omitted-line marker', () => {
    const largePatch = [
      '@@ -1 +1,200 @@',
      ...Array.from({ length: 200 }, (_, index) => `+const line${index} = ${index}`),
    ].join('\n')

    const chunks = chunkDiffs([createFile('src/large.ts', largePatch, 200)], 50)

    expect(chunks).toHaveLength(1)
    expect(chunks[0][0].patch).toContain('diff truncated')
    expect(chunks[0][0].patch).toContain('lines omitted')
  })

  test('formats chunks with file metadata and fenced diff blocks', () => {
    const formatted = formatChunkForPrompt([
      createFile('src/a.ts', '@@ -1 +1 @@\n+const a = 1', 1, 0),
    ])

    expect(formatted).toContain('File: src/a.ts')
    expect(formatted).toContain('Language: TypeScript')
    expect(formatted).toContain('```diff')
  })
})
