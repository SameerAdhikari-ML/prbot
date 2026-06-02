import fs from 'node:fs'
import path from 'node:path'

import yaml from 'js-yaml'
import { z } from 'zod'

import type { ReviewConfig } from './inputs'

const stringList = z.union([
  z.array(z.string()),
  z.string().transform((value) =>
    value
      .split(',')
      .map((item) => item.trim())
      .filter((item) => item.length > 0),
  ),
])

const rawConfigSchema = z
  .object({
    openai_api_key: z.string().optional(),
    model: z.string().optional(),
    focus: stringList.optional(),
    exclude_patterns: stringList.optional(),
    severity_threshold: z.enum(['info', 'warning', 'error']).optional(),
    max_files: z.coerce.number().int().positive().optional(),
    max_tokens_per_chunk: z.coerce.number().int().positive().optional(),
    post_summary: z.boolean().optional(),
    auto_approve: z.boolean().optional(),
    auto_request_changes: z.boolean().optional(),
    language_hints: stringList.optional(),
    custom_instructions: z.string().optional(),
    github_token: z.string().optional(),
  })
  .strict()

export const prBotConfigSchema = rawConfigSchema.transform(
  (config): Partial<ReviewConfig> => ({
    ...(config.openai_api_key !== undefined ? { openaiApiKey: config.openai_api_key } : {}),
    ...(config.model !== undefined ? { model: config.model } : {}),
    ...(config.focus !== undefined ? { focus: config.focus } : {}),
    ...(config.exclude_patterns !== undefined ? { excludePatterns: config.exclude_patterns } : {}),
    ...(config.severity_threshold !== undefined
      ? { severityThreshold: config.severity_threshold }
      : {}),
    ...(config.max_files !== undefined ? { maxFiles: config.max_files } : {}),
    ...(config.max_tokens_per_chunk !== undefined
      ? { maxTokensPerChunk: config.max_tokens_per_chunk }
      : {}),
    ...(config.post_summary !== undefined ? { postSummary: config.post_summary } : {}),
    ...(config.auto_approve !== undefined ? { autoApprove: config.auto_approve } : {}),
    ...(config.auto_request_changes !== undefined
      ? { autoRequestChanges: config.auto_request_changes }
      : {}),
    ...(config.language_hints !== undefined ? { languageHints: config.language_hints } : {}),
    ...(config.custom_instructions !== undefined
      ? { customInstructions: config.custom_instructions }
      : {}),
    ...(config.github_token !== undefined ? { githubToken: config.github_token } : {}),
  }),
)

export function loadFileConfig(workspacePath: string): Partial<ReviewConfig> {
  const configPath = path.join(workspacePath, '.prbot.yml')

  if (!fs.existsSync(configPath)) {
    return {}
  }

  const raw = yaml.load(fs.readFileSync(configPath, 'utf8')) ?? {}
  return prBotConfigSchema.parse(raw)
}
