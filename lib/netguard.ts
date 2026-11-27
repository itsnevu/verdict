/** True for loopback, private, link-local, CGNAT, multicast and other non-public addresses. */
export function privateIp(ip: string): boolean {
  if (ip.includes(':')) return /^(::1$|::$|fc|fd|fe80|::ffff:(10|127|169\.254|172\.(1[6-9]|2\d|3[01])|192\.168)\.)/i.test(ip)
  const [a, b] = ip.split('.').map(Number)
  return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b! >= 16 && b! <= 31) || (a === 192 && b === 168) || (a === 100 && b! >= 64 && b! <= 127) || a! >= 224
}

/** True for host names that must never be fetched: bare IPs, localhost and internal suffixes. */
export function internalHost(h: string): boolean {
  const x = h.toLowerCase()
  return /^(localhost|.*\.(local|internal|lan|home|corp))$/.test(x) || /^\d+\.\d+\.\d+\.\d+$/.test(x) || x.includes(':') || !x.includes('.')
}
