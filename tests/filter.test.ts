import type { FileDiff } from '../src/github/diff'
import { filterFiles } from '../src/utils/filter'

const file = (filename: string, options: Partial<FileDiff> = {}): FileDiff => ({
  filename,
  status: 'modified',
  additions: 1,
  deletions: 0,
  patch: '@@ -1 +1 @@\n+const ok = true',
  language: 'TypeScript',
  ...options,
})

describe('filterFiles', () => {
  test('excludes configured patterns and built-in generated artifacts', () => {
    const result = filterFiles(
      [
        file('src/app.ts'),
        file('package-lock.json'),
        file('dist/index.js'),
        file('src/client.generated.ts'),
        file('src/app.test.ts'),
      ],
      ['**/*.test.ts'],
    )

    expect(result.map((item) => item.filename)).toEqual(['src/app.ts'])
  })

  test('excludes binary files, pure deletions, and extremely large changes', () => {
    const result = filterFiles(
      [
        file('src/app.ts'),
        file('assets/logo.png', { patch: null }),
        file('src/deleted.ts', { additions: 0, deletions: 12 }),
        file('src/huge.ts', { additions: 3000, deletions: 2501 }),
      ],
      [],
    )

    expect(result.map((item) => item.filename)).toEqual(['src/app.ts'])
  })
})
