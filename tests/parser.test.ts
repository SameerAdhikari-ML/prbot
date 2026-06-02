import { parseAIResponse } from '../src/ai/parser'

describe('parseAIResponse', () => {
  test('parses valid JSON with multiple comments', () => {
    const result = parseAIResponse(
      JSON.stringify({
        comments: [
          {
            file: 'src/auth/login.ts',
            line: 42,
            severity: 'error',
            category: 'security',
            message: 'Parameterized queries are required here.',
            suggestion: 'await db.query(sql, [email])',
          },
          {
            file: 'src/cache.ts',
            line: 12,
            severity: 'info',
            category: 'performance',
            message: 'Cache misses should include useful debug context.',
          },
        ],
        summary: 'The PR is mostly sound with one security issue.',
      }),
    )

    expect(result.comments).toHaveLength(2)
    expect(result.comments[0]).toMatchObject({
      file: 'src/auth/login.ts',
      line: 42,
      severity: 'error',
      category: 'security',
    })
    expect(result.summary).toBe('The PR is mostly sound with one security issue.')
  })

  test('strips markdown fences before parsing', () => {
    const result = parseAIResponse(
      '```json\n{"comments":[{"file":"src/a.ts","line":3,"severity":"warning","category":"bugs","message":"Handle null."}],"summary":"ok"}\n```',
    )

    expect(result.comments).toHaveLength(1)
    expect(result.summary).toBe('ok')
  })

  test('returns an empty response for malformed JSON', () => {
    expect(parseAIResponse('{not-json')).toEqual({ comments: [], summary: '' })
  })

  test('drops comments missing required fields but keeps valid comments', () => {
    const result = parseAIResponse(
      JSON.stringify({
        comments: [
          { file: 'src/a.ts', line: 2, severity: 'warning', category: 'bugs', message: 'Valid.' },
          { file: 'src/b.ts', severity: 'error', category: 'bugs', message: 'Missing line.' },
        ],
        summary: 'mixed',
      }),
    )

    expect(result.comments).toHaveLength(1)
    expect(result.comments[0].file).toBe('src/a.ts')
  })

  test('normalizes invalid severity to warning and clamps line numbers', () => {
    const result = parseAIResponse(
      JSON.stringify({
        comments: [
          {
            file: 'src/a.ts',
            line: -5,
            severity: 'critical',
            category: 'bugs',
            message: 'Bad severity.',
          },
        ],
        summary: '',
      }),
    )

    expect(result.comments).toEqual([
      {
        file: 'src/a.ts',
        line: 1,
        severity: 'warning',
        category: 'bugs',
        message: 'Bad severity.',
      },
    ])
  })
})
