import qrcode from 'qrcode-generator'

/** A QR code as one SVG path (dark modules) on a `size` × `size` grid that includes a 4-module quiet zone. */
export function qrPath(text: string): { size: number; d: string } {
  const qr = qrcode(0, 'M')
  qr.addData(text)
  qr.make()
  const n = qr.getModuleCount()
  const q = 4
  let d = ''
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (!qr.isDark(r, c)) continue
      // merge a run of dark modules on the row into one rectangle
      let w = 1
      while (c + w < n && qr.isDark(r, c + w)) w++
      d += `M${c + q} ${r + q}h${w}v1h-${w}z`
      c += w - 1
    }
  }
  return { size: n + 2 * q, d }
}
