import { encodeFunctionData, decodeFunctionResult } from 'viem'
import { ethCall } from './proxy'

const MULTICALL3 = '0xcA11bde05977b3631167028862bE2a173976CA11' as const

const abi = [
  {
    name: 'aggregate3',
    type: 'function',
    stateMutability: 'payable',
    inputs: [
      {
        name: 'calls',
        type: 'tuple[]',
        components: [
          { name: 'target', type: 'address' },
          { name: 'allowFailure', type: 'bool' },
          { name: 'callData', type: 'bytes' },
        ],
      },
    ],
    outputs: [
      {
        name: 'returnData',
        type: 'tuple[]',
        components: [
          { name: 'success', type: 'bool' },
          { name: 'returnData', type: 'bytes' },
        ],
      },
    ],
  },
] as const

export type Call = { target: `0x${string}`; data: `0x${string}` }

export async function aggregate3(calls: Call[], lane: 'user' | 'bg' = 'bg') {
  const calldata = encodeFunctionData({
    abi,
    functionName: 'aggregate3',
    args: [calls.map((c) => ({ target: c.target, allowFailure: true, callData: c.data }))],
  })

  const raw = await ethCall(MULTICALL3, calldata, lane)
  const res = decodeFunctionResult({
    abi,
    functionName: 'aggregate3',
    data: raw as `0x${string}`,
  }) as readonly { success: boolean; returnData: `0x${string}` }[]

  return res.map((r) => ({ success: r.success, data: r.returnData }))
}

export async function initMulticall() {
  const code = await ethCall(MULTICALL3, '0x', 'user').catch(() => '0x')
  ;(globalThis as any).__multicall = typeof code === 'string' && code.length > 2
  return (globalThis as any).__multicall as boolean
}

export function multicallReady() {
  return (globalThis as any).__multicall === true
}
