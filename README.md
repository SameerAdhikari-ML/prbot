# PRBot

[![CI](https://github.com/prbot/prbot/actions/workflows/ci.yml/badge.svg)](https://github.com/prbot/prbot/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/prbot.svg)](https://www.npmjs.com/package/prbot)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![GitHub Marketplace](https://img.shields.io/badge/Marketplace-PRBot-blue.svg)](https://github.com/marketplace/actions/prbot-ai-code-reviewer)

PRBot is an open source GitHub Action that reviews pull requests with the OpenAI API. It reads changed files, filters generated or irrelevant content, chunks diffs safely, asks OpenAI for structured findings, and posts inline review comments plus a summary.

## Quick start

```yaml
name: PRBot
on: [pull_request]
jobs:
  review:
    runs-on: ubuntu-latest
    permissions: { contents: read, issues: write, pull-requests: write }
    steps:
      - uses: actions/checkout@v4
      - uses: prbot/prbot@v1
        with:
          openai_api_key: ${{ secrets.OPENAI_API_KEY }}
```

## How it works

- Reads action inputs and optional `.prbot.yml` overrides.
- Fetches pull request files with GitHub API pagination.
- Removes binary files, pure deletions, generated files, lock files, build artifacts, and configured exclusions.
- Parses unified diffs and tracks added line numbers for inline comment validation.
- Chunks diffs with a 10% token safety margin using `js-tiktoken`.
- Sends each chunk to OpenAI with a JSON-only review prompt.
- Parses and validates the AI response, drops invalid line comments, deduplicates findings, and applies the severity threshold.
- Posts a GitHub review and upserts a signed summary comment with the last reviewed commit SHA.

## Configuration

| Input                  | Type        | Default                                                                          | Description                                                                         |
| ---------------------- | ----------- | -------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `openai_api_key`       | string      | required                                                                         | OpenAI API key stored as a secret.                                                  |
| `model`                | string      | `gpt-4o-mini`                                                                    | OpenAI model used for review.                                                       |
| `focus`                | string list | `bugs,security,performance`                                                      | Review areas: `bugs`, `security`, `performance`, `style`, `documentation`, `tests`. |
| `exclude_patterns`     | glob list   | `**/*.lock,**/*.min.js,**/dist/**,**/*.generated.*,**/node_modules/**,**/*.snap` | Micromatch patterns excluded from review.                                           |
| `severity_threshold`   | enum        | `warning`                                                                        | Minimum severity to post: `info`, `warning`, or `error`.                            |
| `max_files`            | number      | `30`                                                                             | Skips the review when a PR changes more files than this.                            |
| `max_tokens_per_chunk` | number      | `3500`                                                                           | Maximum estimated tokens per OpenAI chunk before the 10% safety margin.             |
| `post_summary`         | boolean     | `true`                                                                           | Creates or updates the PR summary comment.                                          |
| `auto_approve`         | boolean     | `false`                                                                          | Approves the PR when no issues are found above threshold.                           |
| `auto_request_changes` | boolean     | `false`                                                                          | Requests changes when error-severity findings are present.                          |
| `language_hints`       | string list | empty                                                                            | Extra language or framework context, such as `typescript,react,postgres`.           |
| `custom_instructions`  | string      | empty                                                                            | Project-specific review guidance appended to the system prompt.                     |
| `github_token`         | string      | `${{ github.token }}`                                                            | Token used to post review comments and summary comments.                            |

## `.prbot.yml` config file

```yaml
model: gpt-4o
focus:
  - bugs
  - security
  - performance
exclude_patterns:
  - '**/*.test.ts'
  - '**/migrations/**'
severity_threshold: warning
max_files: 30
max_tokens_per_chunk: 3500
post_summary: true
auto_approve: false
auto_request_changes: true
language_hints:
  - typescript
  - react
  - postgres
custom_instructions: |
  This codebase uses Prisma for database access.
  Never suggest raw SQL queries.
  We follow the Airbnb TypeScript style guide.
```

Values in `.prbot.yml` override action input defaults when they are explicitly set.

## Slash commands

| Command                               | Example                               | Description                                                             |
| ------------------------------------- | ------------------------------------- | ----------------------------------------------------------------------- |
| `/prbot review`                       | `/prbot review`                       | Triggers a fresh review of the pull request.                            |
| `/prbot review --focus=security,bugs` | `/prbot review --focus=security,bugs` | Runs a review with temporary focus areas.                               |
| `/prbot ignore <issue_id>`            | `/prbot ignore 12345`                 | Marks an existing PRBot issue comment as dismissed in summary metadata. |
| `/prbot status`                       | `/prbot status`                       | Posts the latest PRBot summary comment.                                 |
| `/prbot help`                         | `/prbot help`                         | Shows command usage.                                                    |

## Supported languages

TypeScript, JavaScript, Python, Go, Rust, Java, Ruby, PHP, C#, C++, C, Swift, Kotlin, Shell, SQL, YAML, JSON, Markdown, HTML, CSS/SCSS, Dockerfile, and Unknown for unmapped extensions.

## Severity levels

| Severity  | Meaning                                                     |
| --------- | ----------------------------------------------------------- |
| `error`   | Bugs, security vulnerabilities, data loss risks.            |
| `warning` | Performance issues, poor practices, missing error handling. |
| `info`    | Suggestions, style improvements, and minor improvements.    |

## Example review

![Example PRBot review screenshot placeholder](https://placehold.co/960x420?text=PRBot+inline+review)

Inline comments are posted as GitHub review comments:

````markdown
🔴 **Error** (security)

Interpolating email directly into SQL allows crafted input to change the query.

Suggested fix:

```
const rows = await db.query('select * from users where email = ?', [email])
```
````

## Contributing

```bash
npm install
npm run typecheck
npm run lint
npm test
npm run build
```

See [CONTRIBUTING.md](CONTRIBUTING.md) for pull request expectations and why `dist/` is checked in.

## License

MIT. See [LICENSE](LICENSE).
