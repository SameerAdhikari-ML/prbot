import type { AIComment } from '../ai/parser'

import type { PRBotOctokit } from './client'

export interface ReviewComment {
  path: string
  line: number
  body: string
  severity: 'info' | 'warning' | 'error'
  side?: 'LEFT' | 'RIGHT'
}

export interface ReviewSummary {
  totalIssues: number
  errorCount: number
  warningCount: number
  infoCount: number
  filesReviewed: number
  model: string
  durationMs: number
  reviewedFiles?: string[]
  issues?: ReviewComment[]
  commitSha?: string
  note?: string
}

interface IssueComment {
  id: number
  body?: string | null
}

const summarySignature = '<!-- prbot-summary -->'

export function postReview(
  octokit: PRBotOctokit,
  owner: string,
  repo: string,
  prNumber: number,
  commitSha: string,
  comments: ReviewComment[],
  event: 'COMMENT' | 'APPROVE' | 'REQUEST_CHANGES',
  body: string,
): Promise<string> {
  return octokit.pulls
    .createReview({
      owner,
      repo,
      pull_number: prNumber,
      commit_id: commitSha,
      event,
      body,
      comments: comments.map((comment) => ({
        path: comment.path,
        line: comment.line,
        side: comment.side ?? 'RIGHT',
        body: comment.body,
      })),
    })
    .then((response) => response.data.html_url ?? '')
}

export function formatComment(comment: AIComment): string {
  const badge: Record<AIComment['severity'], string> = {
    error: '🔴 **Error**',
    warning: '🟡 **Warning**',
    info: '🔵 **Info**',
  }

  const suggestion = comment.suggestion
    ? `\n\nSuggested fix:\n\`\`\`\n${comment.suggestion}\n\`\`\``
    : ''

  return `${badge[comment.severity]} (${comment.category})\n\n${comment.message}${suggestion}`
}

function formatDuration(ms: number): string {
  if (ms < 1000) {
    return `${ms}ms`
  }

  return `${(ms / 1000).toFixed(1)}s`
}

function formatReviewedFiles(summary: ReviewSummary): string {
  const files = summary.reviewedFiles ?? []

  if (files.length === 0) {
    return '_No files were reviewed._'
  }

  return files.map((file) => `- \`${file}\``).join('\n')
}

function formatIssueDetails(summary: ReviewSummary): string {
  const issues = summary.issues ?? []

  if (issues.length === 0) {
    return '_No issues above the configured threshold._'
  }

  const grouped = new Map<string, ReviewComment[]>()

  for (const issue of issues) {
    grouped.set(issue.path, [...(grouped.get(issue.path) ?? []), issue])
  }

  return [...grouped.entries()]
    .map(([file, fileIssues]) => {
      const rows = fileIssues
        .map((issue) => `- L${issue.line} ${issue.severity.toUpperCase()}: ${issue.body}`)
        .join('\n')
      return `**${file}**\n${rows}`
    })
    .join('\n\n')
}

export function formatSummaryBody(summary: ReviewSummary): string {
  const shaMetadata = summary.commitSha
    ? `\n<!-- prbot-last-reviewed-sha: ${summary.commitSha} -->`
    : ''

  return `${summarySignature}${shaMetadata}
## ![PRBot](https://img.shields.io/badge/PRBot-AI%20Review-purple) Review Summary

${summary.note ? `> ${summary.note}\n` : ''}
| Severity | Count |
| --- | ---: |
| Error | ${summary.errorCount} |
| Warning | ${summary.warningCount} |
| Info | ${summary.infoCount} |
| Total | ${summary.totalIssues} |

**Files reviewed:** ${summary.filesReviewed}  
**Model:** \`${summary.model}\`  
**Duration:** ${formatDuration(summary.durationMs)}

### Reviewed files
${formatReviewedFiles(summary)}

<details>
<summary>Issue details by file</summary>

${formatIssueDetails(summary)}

</details>
`
}

export async function findExistingSummaryComment(
  octokit: PRBotOctokit,
  owner: string,
  repo: string,
  prNumber: number,
): Promise<number | null> {
  const comments = (await octokit.paginate(octokit.issues.listComments, {
    owner,
    repo,
    issue_number: prNumber,
    per_page: 100,
  })) as IssueComment[]

  const existing = comments.find((comment) => comment.body?.includes(summarySignature))
  return existing?.id ?? null
}

export async function upsertSummaryComment(
  octokit: PRBotOctokit,
  owner: string,
  repo: string,
  prNumber: number,
  body: string,
): Promise<void> {
  const commentBody = body.includes(summarySignature) ? body : `${summarySignature}\n${body}`
  const existingId = await findExistingSummaryComment(octokit, owner, repo, prNumber)

  if (existingId) {
    await octokit.issues.updateComment({
      owner,
      repo,
      comment_id: existingId,
      body: commentBody,
    })
    return
  }

  await octokit.issues.createComment({
    owner,
    repo,
    issue_number: prNumber,
    body: commentBody,
  })
}
