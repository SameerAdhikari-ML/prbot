import OpenAI from 'openai'
import { getEncoding } from 'js-tiktoken'

import { parseAIResponse, type AIComment } from './parser'

const encoding = getEncoding('cl100k_base')

export function createOpenAIClient(apiKey: string): OpenAI {
  return new OpenAI({ apiKey })
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

function getStatus(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null) {
    return undefined
  }

  const status = 'status' in error ? error.status : undefined
  return typeof status === 'number' ? status : undefined
}

function getMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function isRetryable(error: unknown): boolean {
  const status = getStatus(error)
  return status === 429 || (typeof status === 'number' && status >= 500 && status < 600)
}

export async function reviewChunk(
  client: OpenAI,
  model: string,
  systemPrompt: string,
  diffChunk: string,
  retries = 3,
): Promise<AIComment[]> {
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      const response = await client.chat.completions.create({
        model,
        temperature: 0.1,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: diffChunk },
        ],
      })

      const content = response.choices[0]?.message?.content ?? '{}'
      return parseAIResponse(content).comments
    } catch (error) {
      if (attempt < retries && isRetryable(error)) {
        await sleep(2 ** attempt * 1000)
        continue
      }

      const message = getMessage(error)
      process.stderr.write(`PRBot warning: OpenAI review failed: ${message}\n`)
      return []
    }
  }

  return []
}

export function estimateTokens(text: string): number {
  return encoding.encode(text).length
}
