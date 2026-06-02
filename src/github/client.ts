import * as github from '@actions/github'
import { retry } from '@octokit/plugin-retry'
import { throttling } from '@octokit/plugin-throttling'
import { Octokit } from '@octokit/rest'

const PRBotOctokit = Octokit.plugin(retry, throttling)

export type PRBotOctokit = InstanceType<typeof PRBotOctokit>

export interface PullRequestContext {
  owner: string
  repo: string
  prNumber: number
}

interface ThrottleRequestOptions {
  method?: string
  url?: string
}

export function createGitHubClient(token: string): PRBotOctokit {
  return new PRBotOctokit({
    auth: token,
    userAgent: 'prbot/1.0.0',
    request: {
      retries: 3,
    },
    throttle: {
      onRateLimit: (
        retryAfter: number,
        options: ThrottleRequestOptions,
        octokit: unknown,
        retryCount: number,
      ): boolean => {
        void retryAfter
        void octokit
        return retryCount < 2 && typeof options.url === 'string'
      },
      onSecondaryRateLimit: (
        retryAfter: number,
        options: ThrottleRequestOptions,
        octokit: unknown,
      ): boolean => {
        void retryAfter
        void options
        void octokit
        return false
      },
    },
  })
}

export function getContext(): PullRequestContext {
  const { owner, repo } = github.context.repo
  const pullRequest = github.context.payload.pull_request
  const issue = github.context.payload.issue

  const prNumber =
    typeof pullRequest?.number === 'number'
      ? pullRequest.number
      : typeof issue?.number === 'number'
        ? issue.number
        : undefined

  if (typeof prNumber !== 'number') {
    throw new Error('PRBot requires a pull request context.')
  }

  return { owner, repo, prNumber }
}
