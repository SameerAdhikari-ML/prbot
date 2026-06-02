import * as core from '@actions/core'
import * as github from '@actions/github'

import { buildSystemPrompt, buildUserMessage } from './ai/prompts'
import { createOpenAIClient, reviewChunk } from './ai/openai'
import { handleCommand, type CommandReviewResult } from './commands/handler'
import { loadInputs, mergeWithFileConfig, type ReviewConfig } from './config/inputs'
import { loadFileConfig } from './config/schema'
import { createGitHubClient, type PRBotOctokit, type PullRequestContext } from './github/client'
import {
  formatComment,
  formatSummaryBody,
  postReview,
  upsertSummaryComment,
  type ReviewComment,
} from './github/comments'
import { fetchChangedFiles, parseUnifiedDiff, type FileDiff } from './github/diff'
import { chunkDiffs, formatChunkForPrompt } from './utils/chunker'
import { filterFiles } from './utils/filter'
import { logger, withGroup } from './utils/logger'

interface ReviewExecutionContext extends PullRequestContext {
  headSha?: string
}

interface ReviewResult extends CommandReviewResult {
  summaryBody: string
}

interface SummaryComment {
  id: number
  body?: string | null
}

const supportedPullRequestActions = new Set(['opened', 'synchronize', 'reopened'])
const severityRank: Record<ReviewConfig['severityThreshold'], number> = {
  info: 0,
  warning: 1,
  error: 2,
}

function loadConfig(): ReviewConfig {
  const inputs = loadInputs()
  const workspacePath = process.env.GITHUB_WORKSPACE ?? process.cwd()
  const fileConfig = loadFileConfig(workspacePath)
  return mergeWithFileConfig(inputs, fileConfig)
}

function getPayloadAction(): string {
  const action = github.context.payload.action
  return typeof action === 'string' ? action : ''
}

function getPullRequestNumber(): number | undefined {
  const pullRequest = github.context.payload.pull_request
  return typeof pullRequest?.number === 'number' ? pullRequest.number : undefined
}

function getPullRequestHeadSha(): string | undefined {
  const pullRequest = github.context.payload.pull_request
  const sha = pullRequest?.head?.sha
  return typeof sha === 'string' ? sha : undefined
}

function setOutputs(result: CommandReviewResult): void {
  core.setOutput('issues_found', String(result.issuesFound))
  core.setOutput('files_reviewed', String(result.filesReviewed))
  core.setOutput('review_url', result.reviewUrl)
}

async function postInfoComment(
  octokit: PRBotOctokit,
  context: PullRequestContext,
  body: string,
): Promise<void> {
  await octokit.issues.createComment({
    owner: context.owner,
    repo: context.repo,
    issue_number: context.prNumber,
    body,
  })
}

async function fetchHeadSha(
  octokit: PRBotOctokit,
  context: ReviewExecutionContext,
): Promise<string> {
  if (context.headSha) {
    return context.headSha
  }

  const response = await octokit.pulls.get({
    owner: context.owner,
    repo: context.repo,
    pull_number: context.prNumber,
  })

  return response.data.head.sha
}

async function findSummaryComment(
  octokit: PRBotOctokit,
  context: PullRequestContext,
): Promise<SummaryComment | null> {
  const comments = (await octokit.paginate(octokit.issues.listComments, {
    owner: context.owner,
    repo: context.repo,
    issue_number: context.prNumber,
    per_page: 100,
  })) as SummaryComment[]

  return comments.find((comment) => comment.body?.includes('<!-- prbot-summary -->')) ?? null
}

function extractLastReviewedSha(body: string | null | undefined): string | null {
  const match = /<!-- prbot-last-reviewed-sha: ([a-f0-9]+) -->/i.exec(body ?? '')
  return match?.[1] ?? null
}

function addNoChangesNote(body: string, headSha: string): string {
  const note = `> No changes since PRBot last reviewed commit \`${headSha.slice(0, 7)}\`.`
  const withoutOldNote = body.replace(
    /\n?> No changes since PRBot last reviewed commit `[^`]+`\.\n?/,
    '\n',
  )

  return withoutOldNote.replace(/(## .*Review Summary\s*)/, `$1\n${note}\n`)
}

async function skipIfAlreadyReviewed(
  octokit: PRBotOctokit,
  context: PullRequestContext,
  config: ReviewConfig,
  headSha: string,
  startedAt: number,
): Promise<ReviewResult | null> {
  const summaryComment = await findSummaryComment(octokit, context)
  const lastReviewedSha = extractLastReviewedSha(summaryComment?.body)

  if (lastReviewedSha !== headSha) {
    return null
  }

  const summaryBody = summaryComment?.body
    ? addNoChangesNote(summaryComment.body, headSha)
    : formatSummaryBody({
        totalIssues: 0,
        errorCount: 0,
        warningCount: 0,
        infoCount: 0,
        filesReviewed: 0,
        reviewedFiles: [],
        issues: [],
        model: config.model,
        durationMs: Date.now() - startedAt,
        commitSha: headSha,
        note: `No changes since PRBot last reviewed commit \`${headSha.slice(0, 7)}\`.`,
      })

  if (config.postSummary) {
    await upsertSummaryComment(octokit, context.owner, context.repo, context.prNumber, summaryBody)
  }

  return { issuesFound: 0, filesReviewed: 0, reviewUrl: '', summaryBody }
}

function addedLineMap(files: FileDiff[]): Map<string, Set<number>> {
  const lineMap = new Map<string, Set<number>>()

  for (const file of files) {
    const lines = new Set<number>()

    if (file.patch) {
      for (const hunk of parseUnifiedDiff(file.patch, file.filename)) {
        for (const line of hunk.lines) {
          if (line.type === 'added' && line.newLineNumber !== null) {
            lines.add(line.newLineNumber)
          }
        }
      }
    }

    lineMap.set(file.filename, lines)
  }

  return lineMap
}

function countReviewableLines(files: FileDiff[]): number {
  return [...addedLineMap(files).values()].reduce((total, lines) => total + lines.size, 0)
}

function dedupeComments(comments: ReviewComment[]): ReviewComment[] {
  const seen = new Set<string>()
  const deduped: ReviewComment[] = []

  for (const comment of comments) {
    const key = `${comment.path}:${comment.line}:${comment.body}`

    if (seen.has(key)) {
      continue
    }

    seen.add(key)
    deduped.push(comment)
  }

  return deduped
}

function filterBySeverity(
  comments: ReviewComment[],
  threshold: ReviewConfig['severityThreshold'],
): ReviewComment[] {
  return comments.filter((comment) => severityRank[comment.severity] >= severityRank[threshold])
}

function validateInlineCommentLines(
  comments: ReviewComment[],
  validLines: Map<string, Set<number>>,
): ReviewComment[] {
  return comments.filter((comment) => {
    const isValid = validLines.get(comment.path)?.has(comment.line) ?? false

    if (!isValid) {
      logger.debug(
        `Dropped AI comment on ${comment.path}:${comment.line}; line is not an addition.`,
      )
    }

    return isValid
  })
}

function createReviewSummary(
  comments: ReviewComment[],
  filesReviewed: FileDiff[],
  config: ReviewConfig,
  durationMs: number,
  commitSha: string,
): string {
  const errorCount = comments.filter((comment) => comment.severity === 'error').length
  const warningCount = comments.filter((comment) => comment.severity === 'warning').length
  const infoCount = comments.filter((comment) => comment.severity === 'info').length

  return formatSummaryBody({
    totalIssues: comments.length,
    errorCount,
    warningCount,
    infoCount,
    filesReviewed: filesReviewed.length,
    reviewedFiles: filesReviewed.map((file) => file.filename),
    issues: comments,
    model: config.model,
    durationMs,
    commitSha,
  })
}

function chooseReviewEvent(
  comments: ReviewComment[],
  config: ReviewConfig,
): 'COMMENT' | 'APPROVE' | 'REQUEST_CHANGES' {
  const hasErrors = comments.some((comment) => comment.severity === 'error')

  if (config.autoRequestChanges && hasErrors) {
    return 'REQUEST_CHANGES'
  }

  if (config.autoApprove && comments.length === 0) {
    return 'APPROVE'
  }

  return 'COMMENT'
}

export async function runPullRequestReview(
  config: ReviewConfig,
  octokit: PRBotOctokit,
  context: ReviewExecutionContext,
): Promise<ReviewResult> {
  const startedAt = Date.now()
  const headSha = await fetchHeadSha(octokit, context)
  const alreadyReviewed = await skipIfAlreadyReviewed(octokit, context, config, headSha, startedAt)

  if (alreadyReviewed) {
    setOutputs(alreadyReviewed)
    return alreadyReviewed
  }

  const changedFiles = await withGroup('Fetch changed files', () =>
    fetchChangedFiles(octokit, context.owner, context.repo, context.prNumber),
  )

  if (changedFiles.length > config.maxFiles) {
    const body = `PRBot skipped this review because the pull request changes ${changedFiles.length} files, which exceeds the configured limit of ${config.maxFiles}.`
    await postInfoComment(octokit, context, body)
    const result = { issuesFound: 0, filesReviewed: 0, reviewUrl: '', summaryBody: body }
    setOutputs(result)
    return result
  }

  const reviewableFiles = filterFiles(changedFiles, config.excludePatterns)
  const reviewableLines = countReviewableLines(reviewableFiles)

  if (reviewableLines === 0) {
    const body =
      'PRBot found no reviewable added lines after applying exclusion rules, so it skipped the OpenAI review.'
    await postInfoComment(octokit, context, body)
    const result = { issuesFound: 0, filesReviewed: 0, reviewUrl: '', summaryBody: body }
    setOutputs(result)
    return result
  }

  const validLines = addedLineMap(reviewableFiles)
  const chunks = chunkDiffs(reviewableFiles, config.maxTokensPerChunk)
  const openaiClient = createOpenAIClient(config.openaiApiKey)
  const systemPrompt = buildSystemPrompt(config)
  const comments: ReviewComment[] = []

  for (const chunk of chunks) {
    const promptChunk = formatChunkForPrompt(chunk)
    const userMessage = buildUserMessage(chunk, promptChunk)
    const aiComments = await reviewChunk(openaiClient, config.model, systemPrompt, userMessage)

    for (const comment of aiComments) {
      comments.push({
        path: comment.file,
        line: comment.line,
        severity: comment.severity,
        side: 'RIGHT',
        body: formatComment(comment),
      })
    }
  }

  const filteredComments = validateInlineCommentLines(
    filterBySeverity(dedupeComments(comments), config.severityThreshold),
    validLines,
  )
  const durationMs = Date.now() - startedAt
  const summaryBody = createReviewSummary(
    filteredComments,
    reviewableFiles,
    config,
    durationMs,
    headSha,
  )
  const event = chooseReviewEvent(filteredComments, config)
  const shouldPostReview =
    filteredComments.length > 0 ||
    config.postSummary ||
    event === 'APPROVE' ||
    event === 'REQUEST_CHANGES'
  let reviewUrl = ''

  if (shouldPostReview) {
    reviewUrl = await postReview(
      octokit,
      context.owner,
      context.repo,
      context.prNumber,
      headSha,
      filteredComments,
      event,
      summaryBody,
    )
  }

  if (config.postSummary) {
    await upsertSummaryComment(octokit, context.owner, context.repo, context.prNumber, summaryBody)
  }

  const result = {
    issuesFound: filteredComments.length,
    filesReviewed: reviewableFiles.length,
    reviewUrl,
    summaryBody,
  }
  setOutputs(result)
  return result
}

async function handlePullRequestEvent(config: ReviewConfig, octokit: PRBotOctokit): Promise<void> {
  const action = getPayloadAction()

  if (!supportedPullRequestActions.has(action)) {
    logger.debug(`Ignoring pull_request action "${action}".`)
    return
  }

  const prNumber = getPullRequestNumber()
  const headSha = getPullRequestHeadSha()

  if (!prNumber || !headSha) {
    throw new Error('pull_request event is missing pull request number or head SHA.')
  }

  const { owner, repo } = github.context.repo
  await runPullRequestReview(config, octokit, { owner, repo, prNumber, headSha })
}

async function handleIssueCommentEvent(config: ReviewConfig, octokit: PRBotOctokit): Promise<void> {
  const action = getPayloadAction()

  if (action !== 'created') {
    logger.debug(`Ignoring issue_comment action "${action}".`)
    return
  }

  const issue = github.context.payload.issue
  const comment = github.context.payload.comment
  const body = typeof comment?.body === 'string' ? comment.body : ''

  if (!issue?.pull_request) {
    logger.debug('Ignoring issue_comment event because it is not on a pull request.')
    return
  }

  if (!body.trim().toLowerCase().startsWith('/prbot')) {
    logger.debug('Ignoring non-PRBot issue comment.')
    return
  }

  const issueNumber = typeof issue.number === 'number' ? issue.number : undefined
  const commentId = typeof comment?.id === 'number' ? comment.id : undefined

  if (!issueNumber) {
    throw new Error('issue_comment event is missing issue number.')
  }

  const { owner, repo } = github.context.repo

  await handleCommand(
    octokit,
    {
      owner,
      repo,
      prNumber: issueNumber,
      commentId,
      runReview: (overrideConfig) =>
        runPullRequestReview(overrideConfig, octokit, { owner, repo, prNumber: issueNumber }),
    },
    body,
    config,
  )
}

export async function run(): Promise<void> {
  try {
    const config = loadConfig()
    const octokit = createGitHubClient(config.githubToken)

    if (github.context.eventName === 'pull_request') {
      await handlePullRequestEvent(config, octokit)
      return
    }

    if (github.context.eventName === 'issue_comment') {
      await handleIssueCommentEvent(config, octokit)
      return
    }

    logger.debug(`Ignoring unsupported event "${github.context.eventName}".`)
  } catch (error) {
    core.setFailed(error instanceof Error ? error.message : String(error))
  }
}

void run()
