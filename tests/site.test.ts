import { describe, expect, it } from 'vitest'
import { parseLaunches, parseMeta } from '../lib/montra'
import { padOf } from '../lib/launchpads'
import { internalHost, privateIp } from '../lib/netguard'

const A = '0x' + 'ab'.repeat(20)
const B = '0x' + 'cd'.repeat(20)
const rec = (addr: string, sym: string, stage: string, bps: number, extra = '') =>
  `{"address":"${addr}","name":"${sym} Coin","symbol":"${sym}","imageUrl":"https://x.io/${sym}.png","marketCapUsd":1234.5,"holders":42,"totalFeePips":25000,"creator":"0x${'11'.repeat(20)}"${extra},"graduation":{"stage":"${stage}","progressBps":${bps},"graduatedAt":${stage === 'graduated' ? 1700000000 : 'null'}}}`

describe('montra parsers', () => {
  it('reads launches from escaped page data', () => {
    const page = `self.__next_f.push([1,"[${rec(A, 'AAA', 'graduating', 8750)},${rec(B, 'BBB', 'graduated', 10000)}]"])`.replace(/"/g, '\\"')
    const list = parseLaunches(page)
    expect(list).toHaveLength(2)
    expect(list[0]).toMatchObject({ address: A, symbol: 'AAA', stage: 'graduating', progress: 87.5, holders: 42, taxPct: 2.5, graduatedAt: null })
    expect(list[1]).toMatchObject({ stage: 'graduated', graduatedAt: 1700000000 })
  })
  it('dedupes and returns empty on unknown markup', () => {
    expect(parseLaunches(`[${rec(A, 'A', 'new', 0)},${rec(A, 'A', 'new', 0)}]`)).toHaveLength(1)
    expect(parseLaunches('<html>nothing</html>')).toEqual([])
  })
  it('reads image and socials, rejecting non-http links', () => {
    const page = `{"address":"${A}","imageUrl":"https://img.io/a.png"} "metadata":{"website":"https://a.xyz","twitter":"https://x.com/a","telegram":"javascript:alert(1)"}`
    expect(parseMeta(page, A.toUpperCase().replace('0X', '0x'))).toMatchObject({ image: 'https://img.io/a.png', website: 'https://a.xyz', x: 'https://x.com/a', telegram: null, onMontra: false, taxPct: null })
  })
})

describe('montra fee', () => {
  it('reads the creator fee only for a real Montra launch record', () => {
    const page = `{"address":"${A}","name":"A","symbol":"A","totalFeePips":20000,"graduation":{"stage":"new","progressBps":10,"graduatedAt":null}}`
    expect(parseMeta(page, A)).toMatchObject({ onMontra: true, taxPct: 2 })
    expect(parseMeta('<html></html>', A)).toMatchObject({ onMontra: false, taxPct: null })
  })
})

describe('padOf', () => {
  it('maps known dex ids and falls back', () => {
    expect(padOf('uniswap-v4-elysium')?.name).toBe('Uniswap v4')
    expect(padOf('montra')?.name).toBe('Montra')
    expect(padOf('foo-elysium')).toMatchObject({ name: 'foo', short: 'F' })
    expect(padOf(null)).toBeNull()
  })
})

describe('image proxy guards', () => {
  it('flags private addresses', () => {
    for (const ip of ['10.0.0.1', '127.0.0.1', '169.254.169.254', '172.16.5.5', '192.168.1.1', '100.64.0.1', '0.0.0.0', '224.0.0.1', '::1', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1'])
      expect(privateIp(ip), ip).toBe(true)
    for (const ip of ['8.8.8.8', '172.32.0.1', '1.1.1.1', '2606:4700::1111']) expect(privateIp(ip), ip).toBe(false)
  })
  it('flags internal host names', () => {
    for (const h of ['localhost', 'printer.local', 'db.internal', '10.0.0.1', 'intranet']) expect(internalHost(h), h).toBe(true)
    expect(internalHost('ipfs.filebase.io')).toBe(false)
  })
})
