export function createId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID()}`
}

export function now(): number {
  return Date.now()
}
