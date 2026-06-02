import { z } from 'zod'

export interface AIComment {
  file: string
  line: number
  severity: 'info' | 'warning' | 'error'
  category: string
  message: string
  suggestion?: string
}

export interface AIResponse {
  comments: AIComment[]
  summary: string
}

const responseSchema = z
  .object({
    comments: z.array(z.unknown()).catch([]),
    summary: z.string().catch(''),
  })
  .passthrough()

const rawCommentSchema = z
  .object({
    file: z.string().trim().min(1),
    line: z.coerce.number(),
    severity: z.string().optional(),
    category: z.string().optional(),
    message: z.string().trim().min(1),
    suggestion: z.string().optional(),
  })
  .passthrough()

const severities = new Set(['info', 'warning', 'error'])

function stripCodeFence(raw: string): string {
  const trimmed = raw.trim()
  const fenceMatch = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed)
  return fenceMatch?.[1]?.trim() ?? trimmed
}

function normalizeSeverity(value: string | undefined): AIComment['severity'] {
  const lowered = value?.toLowerCase()
  return lowered && severities.has(lowered) ? (lowered as AIComment['severity']) : 'warning'
}

function normalizeLine(value: number): number {
  if (!Number.isFinite(value)) {
    return 1
  }

  return Math.max(1, Math.trunc(value))
}

export function parseAIResponse(raw: string): AIResponse {
  try {
    const parsedJson: unknown = JSON.parse(stripCodeFence(raw))
    const parsed = responseSchema.safeParse(parsedJson)

    if (!parsed.success) {
      return { comments: [], summary: '' }
    }

    const comments = parsed.data.comments.flatMap((comment): AIComment[] => {
      const parsedComment = rawCommentSchema.safeParse(comment)

      if (!parsedComment.success) {
        return []
      }

      const suggestion = parsedComment.data.suggestion?.trim()

      return [
        {
          file: parsedComment.data.file,
          line: normalizeLine(parsedComment.data.line),
          severity: normalizeSeverity(parsedComment.data.severity),
          category: parsedComment.data.category?.trim() || 'general',
          message: parsedComment.data.message,
          ...(suggestion ? { suggestion } : {}),
        },
      ]
    })

    return {
      comments,
      summary: parsed.data.summary,
    }
  } catch {
    return { comments: [], summary: '' }
  }
}
