import { detectLanguage, parseUnifiedDiff } from '../src/github/diff'

describe('parseUnifiedDiff', () => {
  test('parses multi-hunk diffs and tracks old and new line numbers', () => {
    const patch = [
      '@@ -1,5 +1,7 @@',
      ' import { db } from "./db"',
      ' ',
      '-const user = users[0].name',
      '+const user = users[0]?.name ?? "anonymous"',
      '+await audit(user)',
      ' return user',
      ' ',
      '@@ -20,4 +22,5 @@ export async function loadUser(id: string) {',
      ' const query = "select * from users"',
      '-return db.query(query)',
      '+const rows = await db.query(query)',
      '+return rows[0]',
      ' }',
      '\\ No newline at end of file',
    ].join('\n')

    const hunks = parseUnifiedDiff(patch, 'src/users.ts')

    expect(hunks).toHaveLength(2)
    expect(hunks[0]).toMatchObject({
      header: '@@ -1,5 +1,7 @@',
      oldStart: 1,
      oldCount: 5,
      newStart: 1,
      newCount: 7,
    })
    expect(hunks[0].lines[0]).toEqual({
      type: 'context',
      content: 'import { db } from "./db"',
      oldLineNumber: 1,
      newLineNumber: 1,
    })
    expect(hunks[0].lines[2]).toEqual({
      type: 'removed',
      content: 'const user = users[0].name',
      oldLineNumber: 3,
      newLineNumber: null,
    })
    expect(hunks[0].lines[3]).toEqual({
      type: 'added',
      content: 'const user = users[0]?.name ?? "anonymous"',
      oldLineNumber: null,
      newLineNumber: 3,
    })
    expect(hunks[0].lines[4]).toEqual({
      type: 'added',
      content: 'await audit(user)',
      oldLineNumber: null,
      newLineNumber: 4,
    })
    expect(hunks[1].header).toBe('@@ -20,4 +22,5 @@ export async function loadUser(id: string) {')
    expect(hunks[1].lines.at(-1)).toEqual({
      type: 'context',
      content: '}',
      oldLineNumber: 22,
      newLineNumber: 25,
    })
  })

  test('detects supported languages and defaults to Unknown', () => {
    const cases: Array<[string, string]> = [
      ['src/app.ts', 'TypeScript'],
      ['src/app.tsx', 'TypeScript'],
      ['src/app.js', 'JavaScript'],
      ['src/app.jsx', 'JavaScript'],
      ['script.py', 'Python'],
      ['main.go', 'Go'],
      ['lib.rs', 'Rust'],
      ['Main.java', 'Java'],
      ['task.rb', 'Ruby'],
      ['index.php', 'PHP'],
      ['Program.cs', 'C#'],
      ['native.cpp', 'C++'],
      ['native.cc', 'C++'],
      ['native.cxx', 'C++'],
      ['native.c', 'C'],
      ['App.swift', 'Swift'],
      ['Main.kt', 'Kotlin'],
      ['deploy.sh', 'Shell'],
      ['deploy.bash', 'Shell'],
      ['schema.sql', 'SQL'],
      ['workflow.yaml', 'YAML'],
      ['workflow.yml', 'YAML'],
      ['package.json', 'JSON'],
      ['README.md', 'Markdown'],
      ['index.html', 'HTML'],
      ['styles.css', 'CSS/SCSS'],
      ['styles.scss', 'CSS/SCSS'],
      ['styles.sass', 'CSS/SCSS'],
      ['Dockerfile', 'Dockerfile'],
      ['api.dockerfile', 'Dockerfile'],
      ['image.unknown', 'Unknown'],
    ]

    for (const [filename, expected] of cases) {
      expect(detectLanguage(filename)).toBe(expected)
    }
  })
})
