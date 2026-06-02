import * as core from '@actions/core'

export interface ReviewConfig {
  openaiApiKey: string
  model: string
  focus: string[]
  excludePatterns: string[]
  severityThreshold: 'info' | 'warning' | 'error'
  maxFiles: number
  maxTokensPerChunk: number
  postSummary: boolean
  autoApprove: boolean
  autoRequestChanges: boolean
  languageHints: string[]
  customInstructions: string
  githubToken: string
}

const severityLevels: ReadonlySet<ReviewConfig['severityThreshold']> = new Set([
  'info',
  'warning',
  'error',
])

function parseList(value: string): string[] {
  return value
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0)
}

function parseBoolean(value: string, name: string): boolean {
  const normalized = value.trim().toLowerCase()

  if (normalized === 'true') {
    return true
  }

  if (normalized === 'false') {
    return false
  }

  throw new Error(`Input "${name}" must be "true" or "false".`)
}

function parsePositiveInteger(value: string, name: string): number {
  const parsed = Number.parseInt(value, 10)

  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`Input "${name}" must be a positive integer.`)
  }

  return parsed
}

function parseSeverity(value: string): ReviewConfig['severityThreshold'] {
  const normalized = value.trim().toLowerCase()

  if (!severityLevels.has(normalized as ReviewConfig['severityThreshold'])) {
    throw new Error('Input "severity_threshold" must be one of: info, warning, error.')
  }

  return normalized as ReviewConfig['severityThreshold']
}

export function loadInputs(): ReviewConfig {
  return {
    openaiApiKey: core.getInput('openai_api_key', { required: true }),
    model: core.getInput('model') || 'gpt-4o-mini',
    focus: parseList(core.getInput('focus') || 'bugs,security,performance'),
    excludePatterns: parseList(
      core.getInput('exclude_patterns') ||
        '**/*.lock,**/*.min.js,**/dist/**,**/*.generated.*,**/node_modules/**,**/*.snap',
    ),
    severityThreshold: parseSeverity(core.getInput('severity_threshold') || 'warning'),
    maxFiles: parsePositiveInteger(core.getInput('max_files') || '30', 'max_files'),
    maxTokensPerChunk: parsePositiveInteger(
      core.getInput('max_tokens_per_chunk') || '3500',
      'max_tokens_per_chunk',
    ),
    postSummary: parseBoolean(core.getInput('post_summary') || 'true', 'post_summary'),
    autoApprove: parseBoolean(core.getInput('auto_approve') || 'false', 'auto_approve'),
    autoRequestChanges: parseBoolean(
      core.getInput('auto_request_changes') || 'false',
      'auto_request_changes',
    ),
    languageHints: parseList(core.getInput('language_hints') || ''),
    customInstructions: core.getInput('custom_instructions') || '',
    githubToken: core.getInput('github_token') || process.env.GITHUB_TOKEN || '',
  }
}

export function mergeWithFileConfig(
  inputs: ReviewConfig,
  fileConfig: Partial<ReviewConfig>,
): ReviewConfig {
  return {
    ...inputs,
    ...Object.fromEntries(Object.entries(fileConfig).filter(([, value]) => value !== undefined)),
  } as ReviewConfig
}
