import path from 'node:path'

import type { PRBotOctokit } from './client'

export interface FileDiff {
  filename: string
  status: 'added' | 'modified' | 'deleted' | 'renamed' | 'copied'
  additions: number
  deletions: number
  patch: string | null
  language: string
  previousFilename?: string
}

export interface ParsedHunk {
  header: string
  oldStart: number
  oldCount: number
  newStart: number
  newCount: number
  lines: ParsedLine[]
}

export interface ParsedLine {
  type: 'context' | 'added' | 'removed'
  content: string
  newLineNumber: number | null
  oldLineNumber: number | null
}

interface GitHubChangedFile {
  filename: string
  status: string
  additions: number
  deletions: number
  patch?: string
  previous_filename?: string
}

const statuses: ReadonlySet<FileDiff['status']> = new Set([
  'added',
  'modified',
  'deleted',
  'renamed',
  'copied',
])

function normalizeStatus(status: string): FileDiff['status'] {
  return statuses.has(status as FileDiff['status']) ? (status as FileDiff['status']) : 'modified'
}

export async function fetchChangedFiles(
  octokit: PRBotOctokit,
  owner: string,
  repo: string,
  prNumber: number,
): Promise<FileDiff[]> {
  const files = (await octokit.paginate(octokit.pulls.listFiles, {
    owner,
    repo,
    pull_number: prNumber,
    per_page: 100,
  })) as GitHubChangedFile[]

  return files.slice(0, 3000).map((file) => ({
    filename: file.filename,
    status: normalizeStatus(file.status),
    additions: file.additions,
    deletions: file.deletions,
    patch: file.patch ?? null,
    language: detectLanguage(file.filename),
    ...(file.previous_filename ? { previousFilename: file.previous_filename } : {}),
  }))
}

export function parseUnifiedDiff(patch: string, filename: string): ParsedHunk[] {
  void filename

  const hunks: ParsedHunk[] = []
  const hunkHeader = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@.*$/
  let current: ParsedHunk | null = null
  let oldLine = 0
  let newLine = 0

  for (const line of patch.split(/\r?\n/)) {
    const headerMatch = hunkHeader.exec(line)

    if (headerMatch) {
      current = {
        header: line,
        oldStart: Number(headerMatch[1]),
        oldCount: Number(headerMatch[2] ?? '1'),
        newStart: Number(headerMatch[3]),
        newCount: Number(headerMatch[4] ?? '1'),
        lines: [],
      }
      oldLine = current.oldStart
      newLine = current.newStart
      hunks.push(current)
      continue
    }

    if (!current || line.startsWith('\\')) {
      continue
    }

    if (line.startsWith('+') && !line.startsWith('+++')) {
      current.lines.push({
        type: 'added',
        content: line.slice(1),
        oldLineNumber: null,
        newLineNumber: newLine,
      })
      newLine += 1
      continue
    }

    if (line.startsWith('-') && !line.startsWith('---')) {
      current.lines.push({
        type: 'removed',
        content: line.slice(1),
        oldLineNumber: oldLine,
        newLineNumber: null,
      })
      oldLine += 1
      continue
    }

    current.lines.push({
      type: 'context',
      content: line.startsWith(' ') ? line.slice(1) : line,
      oldLineNumber: oldLine,
      newLineNumber: newLine,
    })
    oldLine += 1
    newLine += 1
  }

  return hunks
}

export function detectLanguage(filename: string): string {
  const basename = path.basename(filename).toLowerCase()
  const extension = path.extname(filename).toLowerCase()

  if (basename === 'dockerfile' || extension === '.dockerfile') {
    return 'Dockerfile'
  }

  const languages: Record<string, string> = {
    '.ts': 'TypeScript',
    '.tsx': 'TypeScript',
    '.js': 'JavaScript',
    '.jsx': 'JavaScript',
    '.py': 'Python',
    '.go': 'Go',
    '.rs': 'Rust',
    '.java': 'Java',
    '.rb': 'Ruby',
    '.php': 'PHP',
    '.cs': 'C#',
    '.cpp': 'C++',
    '.cc': 'C++',
    '.cxx': 'C++',
    '.c': 'C',
    '.swift': 'Swift',
    '.kt': 'Kotlin',
    '.sh': 'Shell',
    '.bash': 'Shell',
    '.sql': 'SQL',
    '.yaml': 'YAML',
    '.yml': 'YAML',
    '.json': 'JSON',
    '.md': 'Markdown',
    '.html': 'HTML',
    '.css': 'CSS/SCSS',
    '.scss': 'CSS/SCSS',
    '.sass': 'CSS/SCSS',
  }

  return languages[extension] ?? 'Unknown'
}
