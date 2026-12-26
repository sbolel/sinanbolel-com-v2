export function normalizeCognitoDomain(value: string): string | undefined {
  const hostname = value.trim().toLowerCase()
  const dnsLabel = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/
  const labels = hostname.split('.')

  if (hostname.length > 253 || labels.length < 2) return
  if (!labels.every((label) => dnsLabel.test(label))) return
  if (!/[a-z]/.test(labels[labels.length - 1])) return

  try {
    if (new URL(`https://${hostname}`).hostname === hostname) return hostname
  } catch {
    return
  }
}
