import type { ReviewConfig } from '../config/inputs'
import type { PRBotOctokit, PullRequestContext } from '../github/client'

import { parseCommand } from './parser'

export interface CommandReviewResult {
  issuesFound: number
  filesReviewed: number
  reviewUrl: string
}

export interface CommandContext extends PullRequestContext {
  commentId?: number
  runReview?: (config: ReviewConfig) => Promise<CommandReviewResult>
}

type ReactionContent = '+1' | '-1' | 'laugh' | 'confused' | 'heart' | 'hooray' | 'rocket' | 'eyes'

interface IssueComment {
  id: number
  body?: string | null
}

function splitList(value: string): string[] {
  return value
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0)
}

async function addReaction(
  octokit: PRBotOctokit,
  context: CommandContext,
  content: ReactionContent,
): Promise<void> {
  if (!context.commentId) {
    return
  }

  try {
    await octokit.reactions.createForIssueComment({
      owner: context.owner,
      repo: context.repo,
      comment_id: context.commentId,
      content,
    })
  } catch {
    return
  }
}

async function postComment(
  octokit: PRBotOctokit,
  context: CommandContext,
  body: string,
): Promise<void> {
  await octokit.issues.createComment({
    owner: context.owner,
    repo: context.repo,
    issue_number: context.prNumber,
    body,
  })
}

async function listComments(
  octokit: PRBotOctokit,
  context: CommandContext,
): Promise<IssueComment[]> {
  return (await octokit.paginate(octokit.issues.listComments, {
    owner: context.owner,
    repo: context.repo,
    issue_number: context.prNumber,
    per_page: 100,
  })) as IssueComment[]
}

function extractDismissedIds(body: string): string[] {
  const match = /<!-- prbot-dismissed: ([\s\S]*?) -->/.exec(body)

  if (!match) {
    return []
  }

  try {
    const parsed: unknown = JSON.parse(match[1])
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === 'string')
      : []
  } catch {
    return []
  }
}

function upsertDismissedMetadata(body: string, dismissedIds: string[]): string {
  const metadata = `<!-- prbot-dismissed: ${JSON.stringify(dismissedIds)} -->`

  if (/<!-- prbot-dismissed: [\s\S]*? -->/.test(body)) {
    return body.replace(/<!-- prbot-dismissed: [\s\S]*? -->/, metadata)
  }

  return `${body.trim()}\n${metadata}\n`
}

async function handleReviewCommand(
  octokit: PRBotOctokit,
  context: CommandContext,
  config: ReviewConfig,
  focusOverride?: string,
): Promise<void> {
  if (!context.runReview) {
    await postComment(
      octokit,
      context,
      'PRBot could not start a fresh review from this workflow context. Re-run the pull request workflow to review again.',
    )
    return
  }

  const nextConfig = focusOverride ? { ...config, focus: splitList(focusOverride) } : config
  const result = await context.runReview(nextConfig)
  const reviewLink = result.reviewUrl ? `\n\nReview: ${result.reviewUrl}` : ''

  await postComment(
    octokit,
    context,
    `PRBot review complete: ${result.issuesFound} issue(s) across ${result.filesReviewed} file(s).${reviewLink}`,
  )
}

async function handleIgnoreCommand(
  octokit: PRBotOctokit,
  context: CommandContext,
  issueId: string | undefined,
): Promise<void> {
  if (!issueId || !/^\d+$/.test(issueId)) {
    await postComment(octokit, context, 'Usage: `/prbot ignore <issue_id>`')
    return
  }

  await octokit.reactions.createForIssueComment({
    owner: context.owner,
    repo: context.repo,
    comment_id: Number(issueId),
    content: '+1',
  })

  const comments = await listComments(octokit, context)
  const summary = comments.find((comment) => comment.body?.includes('<!-- prbot-summary -->'))
  const dismissed = new Set(summary?.body ? extractDismissedIds(summary.body) : [])
  dismissed.add(issueId)

  if (summary?.body) {
    await octokit.issues.updateComment({
      owner: context.owner,
      repo: context.repo,
      comment_id: summary.id,
      body: upsertDismissedMetadata(summary.body, [...dismissed]),
    })
  }

  await postComment(octokit, context, `PRBot ignored issue comment \`${issueId}\`.`)
}

async function handleHelpCommand(octokit: PRBotOctokit, context: CommandContext): Promise<void> {
  await postComment(
    octokit,
    context,
    [
      '## PRBot commands',
      '',
      '| Command | Description | Example |',
      '| --- | --- | --- |',
      '| `/prbot review` | Run a fresh review. | `/prbot review` |',
      '| `/prbot review --focus=security,bugs` | Run with a temporary focus override. | `/prbot review --focus=security,bugs` |',
      '| `/prbot ignore <issue_id>` | Mark a review issue comment as dismissed. | `/prbot ignore 12345` |',
      '| `/prbot status` | Show the latest review summary. | `/prbot status` |',
      '| `/prbot help` | Show this help. | `/prbot help` |',
    ].join('\n'),
  )
}

async function handleStatusCommand(octokit: PRBotOctokit, context: CommandContext): Promise<void> {
  const comments = await listComments(octokit, context)
  const summary = comments.find((comment) => comment.body?.includes('<!-- prbot-summary -->'))

  await postComment(
    octokit,
    context,
    summary?.body
      ? `## Latest PRBot status\n\n${summary.body}`
      : 'PRBot has not posted a review summary for this pull request yet.',
  )
}

export async function handleCommand(
  octokit: PRBotOctokit,
  context: CommandContext,
  commentBody: string,
  config: ReviewConfig,
): Promise<void> {
  const parsed = parseCommand(commentBody)

  if (!parsed) {
    return
  }

  await addReaction(octokit, context, 'eyes')

  try {
    switch (parsed.command) {
      case 'review':
        await handleReviewCommand(octokit, context, config, parsed.args.focus)
        break
      case 'ignore':
        await handleIgnoreCommand(octokit, context, parsed.flags[0])
        break
      case 'help':
        await handleHelpCommand(octokit, context)
        break
      case 'status':
        await handleStatusCommand(octokit, context)
        break
      default:
        await postComment(
          octokit,
          context,
          `Unknown PRBot command \`${parsed.command}\`. Try \`/prbot help\` for available commands.`,
        )
        break
    }

    await addReaction(octokit, context, '+1')
  } catch (error) {
    await addReaction(octokit, context, 'confused')
    await postComment(
      octokit,
      context,
      `PRBot command failed: ${error instanceof Error ? error.message : String(error)}`,
    )
    throw error
  }
}
