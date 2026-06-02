import { estimateTokens } from '../ai/openai'
import type { FileDiff } from '../github/diff'

function tokenBudget(maxTokens: number): number {
  return Math.max(1, Math.floor(maxTokens * 0.9))
}

function fileTokenCount(file: FileDiff): number {
  return estimateTokens(
    [
      `File: ${file.filename}`,
      `Language: ${file.language}`,
      `Status: ${file.status}`,
      `Changes: +${file.additions}/-${file.deletions}`,
      file.patch ?? '',
    ].join('\n'),
  )
}

function truncatePatch(patch: string, maxTokens: number): string {
  const lines = patch.split(/\r?\n/)
  const kept: string[] = []

  for (let index = 0; index < lines.length; index += 1) {
    const omitted = lines.length - index - 1
    const marker = `// ... diff truncated (${Math.max(omitted, 0)} lines omitted) ...`
    const candidate = [...kept, lines[index], marker].join('\n')

    if (estimateTokens(candidate) > maxTokens) {
      break
    }

    kept.push(lines[index])
  }

  const omitted = lines.length - kept.length
  const marker = `// ... diff truncated (${omitted} lines omitted) ...`
  return kept.length > 0 ? `${kept.join('\n')}\n${marker}` : marker
}

function truncateFile(file: FileDiff, maxTokens: number): FileDiff {
  const patch = file.patch ?? ''

  return {
    ...file,
    patch: truncatePatch(patch, maxTokens),
  }
}

export function chunkDiffs(files: FileDiff[], maxTokens: number): FileDiff[][] {
  const targetTokens = tokenBudget(maxTokens)
  const chunks: FileDiff[][] = []
  let currentChunk: FileDiff[] = []
  let currentTokens = 0

  for (const file of files) {
    let nextFile = file
    let nextTokens = fileTokenCount(nextFile)

    if (nextTokens > targetTokens) {
      nextFile = truncateFile(file, targetTokens)
      nextTokens = fileTokenCount(nextFile)
    }

    if (currentChunk.length > 0 && currentTokens + nextTokens > targetTokens) {
      chunks.push(currentChunk)
      currentChunk = []
      currentTokens = 0
    }

    currentChunk.push(nextFile)
    currentTokens += nextTokens
  }

  if (currentChunk.length > 0) {
    chunks.push(currentChunk)
  }

  return chunks
}

export function formatChunkForPrompt(files: FileDiff[]): string {
  return files
    .map((file) =>
      [
        `File: ${file.filename}`,
        `Language: ${file.language}`,
        `Status: ${file.status}`,
        `Changes: +${file.additions}/-${file.deletions}`,
        '```diff',
        file.patch ?? '',
        '```',
      ].join('\n'),
    )
    .join('\n\n')
}
