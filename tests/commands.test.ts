import { parseCommand } from '../src/commands/parser'

describe('parseCommand', () => {
  test('parses review command', () => {
    expect(parseCommand('/prbot review')).toEqual({ command: 'review', args: {}, flags: [] })
  })

  test('parses key-value flags', () => {
    expect(parseCommand('/prbot review --focus=security,bugs')).toEqual({
      command: 'review',
      args: { focus: 'security,bugs' },
      flags: [],
    })
  })

  test('parses positional ignore argument', () => {
    expect(parseCommand('/prbot ignore 12345')).toEqual({
      command: 'ignore',
      args: {},
      flags: ['12345'],
    })
  })

  test('parses help and status commands case-insensitively', () => {
    expect(parseCommand('/PRBot HELP')).toEqual({ command: 'help', args: {}, flags: [] })
    expect(parseCommand('/prbot Status')).toEqual({ command: 'status', args: {}, flags: [] })
  })

  test('returns null for non-prbot comments', () => {
    expect(parseCommand('please review this')).toBeNull()
  })
})
