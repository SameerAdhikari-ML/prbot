# Changelog

All notable changes to PRBot will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.0.0] - 2026-06-02

### Added
- Initial public release of PRBot
- AI-powered pull request reviews using OpenAI API
- Inline code review comments posted directly on changed lines
- PR summary comment with severity breakdown (error / warning / info)
- Idempotent reviews — skips re-reviewing unchanged commits
- Smart file filtering with micromatch glob patterns
- Token-aware diff chunking with `js-tiktoken` and 10% safety margin
- Automatic retries with exponential backoff on OpenAI rate limits
- `.prbot.yml` per-repository configuration file support
- Slash commands: `/prbot review`, `/prbot ignore`, `/prbot status`, `/prbot help`
- Focus override via `/prbot review --focus=security,bugs`
- Auto-approve PRs with no issues above threshold
- Auto-request-changes on error-severity findings
- Language-specific review guidance (TypeScript, Python, Go, Rust, SQL)
- Custom instructions via `custom_instructions` input
- Support for 20+ programming languages via extension detection
- Built-in GitHub Actions throttling and retry via `@octokit/plugin-throttling`
- Comprehensive test suite: 18 tests across 5 test suites
- GitHub Actions CI/CD workflow
- GitHub Actions release workflow with automatic dist commit

[Unreleased]: https://github.com/SameerAdhikari-ML/prbot/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/SameerAdhikari-ML/prbot/releases/tag/v1.0.0
