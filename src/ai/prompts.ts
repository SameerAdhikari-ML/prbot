import type { ReviewConfig } from '../config/inputs'
import type { FileDiff } from '../github/diff'

const languageGuidance: Record<string, string> = {
  TypeScript:
    'For TypeScript, check async error handling, unsafe type assertions, nullable values, exported return types, and unchecked array access.',
  JavaScript:
    'For JavaScript, check promise handling, nullable values, prototype pollution risks, and runtime type assumptions.',
  Python:
    'For Python, check exception handling, unsafe deserialization, SQL construction, resource cleanup, and typing gaps in public APIs.',
  Go: 'For Go, check ignored errors, context cancellation, goroutine leaks, nil pointer risks, and resource cleanup.',
  Rust: 'For Rust, check panic paths, unsafe usage, lifetime assumptions, error propagation, and avoidable clones in hot paths.',
  SQL: 'For SQL, check injection risks, missing indexes on queried columns, transaction boundaries, and destructive migrations.',
}

export function buildSystemPrompt(config: ReviewConfig): string {
  const focusAreas = config.focus.length > 0 ? config.focus.join(', ') : 'bugs'
  const languageHints = config.languageHints.map((hint) => hint.toLowerCase())
  const configuredGuidance = Object.entries(languageGuidance)
    .filter(([language]) => languageHints.includes(language.toLowerCase()))
    .map(([, guidance]) => `- ${guidance}`)
    .join('\n')

  const customInstructions = config.customInstructions.trim()

  return [
    `You are a senior code reviewer focused on ${focusAreas}.`,
    'Respond only with a valid JSON object matching this exact schema:',
    '{',
    '  "comments": [',
    '    {',
    '      "file": "src/auth/login.ts",',
    '      "line": 42,',
    '      "severity": "error",',
    '      "category": "security",',
    '      "message": "Clear description of the issue",',
    '      "suggestion": "Optional: the fixed code snippet only, no explanation"',
    '    }',
    '  ],',
    '  "summary": "One paragraph overview of the PR quality"',
    '}',
    '',
    'Rules:',
    '- Only comment on lines that are additions in the diff. Do not comment on context or removed lines.',
    '- Only report real issues. Do not nitpick formatting unless style is one of the focus areas.',
    '- Do not repeat the same issue across multiple lines.',
    '- The suggestion field must contain only code. Put explanation in message.',
    '- Use exact file paths and new-line numbers from the diff.',
    '',
    'Severity definitions:',
    '- error: bugs, security vulnerabilities, data loss risks.',
    '- warning: performance issues, poor practices, missing error handling.',
    '- info: suggestions, style improvements, minor improvements.',
    configuredGuidance ? `\nLanguage-specific guidance:\n${configuredGuidance}` : '',
    customInstructions ? `\nAdditional project instructions:\n${customInstructions}` : '',
  ]
    .filter((section) => section.length > 0)
    .join('\n')
}

export function buildUserMessage(fileDiffs: FileDiff[], chunk: string): string {
  const context = fileDiffs
    .map(
      (file) =>
        `- ${file.filename}: ${file.language}, ${file.status}, +${file.additions}/-${file.deletions}`,
    )
    .join('\n')

  return [
    'Review this pull request diff chunk.',
    '',
    'Files in this chunk:',
    context,
    '',
    'Diff:',
    chunk,
  ].join('\n')
}
