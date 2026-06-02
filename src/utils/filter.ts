import micromatch from 'micromatch'

import type { FileDiff } from '../github/diff'

export const BUILT_IN_EXCLUDES: string[] = [
  '**/*.lock',
  '**/yarn.lock',
  '**/package-lock.json',
  '**/pnpm-lock.yaml',
  '**/*.min.js',
  '**/*.min.css',
  '**/dist/**',
  '**/build/**',
  '**/.next/**',
  '**/coverage/**',
  '**/*.snap',
  '**/*.generated.*',
  '**/__generated__/**',
  '**/vendor/**',
  '**/*.pb.go',
  '**/*.pb.ts',
]

export function filterFiles(files: FileDiff[], patterns: string[]): FileDiff[] {
  const allPatterns = [...BUILT_IN_EXCLUDES, ...patterns]

  return files.filter((file) => {
    const changedLines = file.additions + file.deletions

    if (file.patch === null) {
      return false
    }

    if (file.additions === 0) {
      return false
    }

    if (changedLines > 5000) {
      return false
    }

    return !micromatch.isMatch(file.filename, allPatterns, { dot: true })
  })
}
