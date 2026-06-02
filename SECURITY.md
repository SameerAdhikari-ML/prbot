# Security Policy

## Supported Versions

| Version | Supported          |
| ------- | ------------------ |
| 1.x     | ✅ Actively supported |

## Reporting a Vulnerability

If you discover a security vulnerability in PRBot, **please do not open a public GitHub issue**.

Instead, report it by emailing the maintainer directly or by using [GitHub's private vulnerability reporting](https://github.com/SameerAdhikari-ML/prbot/security/advisories/new).

Please include:
- A description of the vulnerability
- Steps to reproduce
- Potential impact
- Any suggested fixes (optional)

You can expect an acknowledgment within **48 hours** and a fix or mitigation plan within **7 days** for critical issues.

## Security Considerations

PRBot uses:
- **OpenAI API** — Your code diffs are sent to OpenAI for analysis. Review [OpenAI's privacy policy](https://openai.com/policies/privacy-policy) before using PRBot on sensitive codebases.
- **GitHub Token** — PRBot uses the built-in `GITHUB_TOKEN` by default, which is scoped to the current repository only.
- **No data storage** — PRBot does not store any of your code or review data.

### Recommendations

- Always store `OPENAI_API_KEY` as a [GitHub Actions secret](https://docs.github.com/en/actions/security-guides/encrypted-secrets).
- Do not use PRBot on repositories containing highly sensitive secrets in their diffs.
- Use `exclude_patterns` to exclude files that may contain credentials or sensitive data.
