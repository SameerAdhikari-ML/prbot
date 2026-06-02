export interface ParsedCommand {
  command: string
  args: Record<string, string>
  flags: string[]
}

export function parseCommand(body: string): ParsedCommand | null {
  const trimmed = body.trim()

  if (!/^\/prbot(?:\s|$)/i.test(trimmed)) {
    return null
  }

  const parts = trimmed.split(/\s+/)
  const command = (parts[1] ?? 'help').toLowerCase()
  const args: Record<string, string> = {}
  const flags: string[] = []

  for (const part of parts.slice(2)) {
    if (part.startsWith('--') && part.includes('=')) {
      const [key, ...valueParts] = part.slice(2).split('=')
      args[key.toLowerCase()] = valueParts.join('=')
      continue
    }

    flags.push(part)
  }

  return { command, args, flags }
}
