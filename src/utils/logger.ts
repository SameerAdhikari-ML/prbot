import * as core from '@actions/core'

export const logger = {
  debug(message: string): void {
    core.debug(message)
  },
  info(message: string): void {
    core.info(message)
  },
  warning(message: string): void {
    core.warning(message)
  },
  error(message: string): void {
    core.error(message)
  },
  group(name: string): void {
    core.startGroup(name)
  },
  groupEnd(): void {
    core.endGroup()
  },
}

export async function withGroup<T>(name: string, fn: () => Promise<T>): Promise<T> {
  logger.group(name)

  try {
    return await fn()
  } finally {
    logger.groupEnd()
  }
}
