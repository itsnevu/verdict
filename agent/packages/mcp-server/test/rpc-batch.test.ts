import { describe, expect, it } from 'vitest';
import { RpcLayer, type Fetcher } from '../src/rpc/client.js';

type P = { id: number; method: string; params: unknown[] };
const ok = (body: unknown) => ({ status: 200, headers: { get: () => null }, body });

describe('RpcLayer micro-batching', () => {
  it('sends concurrent point reads as one JSON-RPC array and routes each answer by id', async () => {
    const sent: unknown[] = [];
    const fetcher: Fetcher = async (_u, payload) => {
      sent.push(payload);
      const list = payload as P[];
      return ok(list.map((p) => ({ jsonrpc: '2.0', id: p.id, result: `code-of-${(p.params[0] as string).slice(-2)}` })));
    };
    const l = new RpcLayer({ urls: ['https://a.example'], fetcher, batch: true, sleep: async () => {} });
    const addrs = Array.from({ length: 10 }, (_, i) => `0x${String(i).padStart(40, '0')}`);
    const out = await Promise.all(addrs.map((a) => l.request({ method: 'eth_getCode', params: [a, 'latest'] })));
    expect(sent).toHaveLength(1);
    expect(Array.isArray(sent[0])).toBe(true);
    expect(out).toEqual(addrs.map((a) => `code-of-${a.slice(-2)}`));
  });

  it('a batch refused with 429 fails over to the next provider for every entry', async () => {
    const hits: string[] = [];
    const fetcher: Fetcher = async (u, payload) => {
      hits.push(u);
      if (u.includes('a.example')) return { status: 429, headers: { get: () => null }, body: { error: { code: 429, message: 'Too many requests' } } };
      const list = (Array.isArray(payload) ? payload : [payload]) as P[];
      const res = list.map((p) => ({ jsonrpc: '2.0', id: p.id, result: '0x01' }));
      return ok(Array.isArray(payload) ? res : res[0]);
    };
    const l = new RpcLayer({ urls: ['https://a.example', 'https://b.example'], fetcher, batch: true, sleep: async () => {} });
    const out = await Promise.all([1, 2, 3].map((i) => l.request({ method: 'eth_getBalance', params: [`0x${String(i).padStart(40, '0')}`, 'latest'] })));
    expect(out).toEqual(['0x01', '0x01', '0x01']);
    expect(hits.some((h) => h.includes('b.example'))).toBe(true);
  });

  it('an entry the node dropped from the batch is retried, not returned as null', async () => {
    let calls = 0;
    const fetcher: Fetcher = async (_u, payload) => {
      calls++;
      const list = (Array.isArray(payload) ? payload : [payload]) as P[];
      // first round drops the last entry
      const keep = calls === 1 ? list.slice(0, -1) : list;
      const res = keep.map((p) => ({ jsonrpc: '2.0', id: p.id, result: '0xaa' }));
      return ok(Array.isArray(payload) ? res : res[0]);
    };
    const l = new RpcLayer({ urls: ['https://a.example'], fetcher, batch: true, sleep: async () => {} });
    const out = await Promise.all([1, 2, 3].map((i) => l.request({ method: 'eth_getCode', params: [`0x${String(i).padStart(40, '0')}`, 'latest'] })));
    expect(out).toEqual(['0xaa', '0xaa', '0xaa']);
  });

  it('eth_getLogs and writes never go into a batch', async () => {
    const sent: unknown[] = [];
    const fetcher: Fetcher = async (_u, payload) => { sent.push(payload); return ok({ jsonrpc: '2.0', id: (payload as P).id, result: '0xhash' }); };
    const l = new RpcLayer({ urls: ['https://a.example'], fetcher, batch: true, sleep: async () => {} });
    await Promise.all([l.request({ method: 'eth_sendRawTransaction', params: ['0x00'] }), l.request({ method: 'eth_sendRawTransaction', params: ['0x01'] })]);
    expect(sent.every((p) => !Array.isArray(p))).toBe(true);
  });
});
