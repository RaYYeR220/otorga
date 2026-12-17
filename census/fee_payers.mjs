// Every payment into Trustless Work's mainnet fee account, from public Horizon (no key).
// TW escrows pay this account on every release / dispute resolution / withdraw, so the set of
// contracts that ever paid it = escrows that provably moved money. Read-only.
// Output: data/fee_payers.json  { fee_account, fetched_at, operations, credits, payers: {contract: {ops, first, last, amounts}} }
import fs from 'fs'
const H = process.env.HORIZON || 'https://horizon.stellar.org'
const FEE = 'GBWWSOATPLIC72ZBOIM7WJCT7VCAHNWW4QUBZ2H4FORMCCIUM5ZVKSZN'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
async function get(url) {
  for (let a = 0; ; a++) {
    const r = await fetch(url)
    if (r.ok) return r.json()
    if (a > 5) throw new Error(`${r.status} ${url}`)
    await sleep(1000 * (a + 1))
  }
}
const payers = {}
let url = `${H}/accounts/${FEE}/operations?limit=200&order=asc`
let ops = 0, credits = 0, otherCredits = []
while (url) {
  const d = await get(url)
  const recs = d._embedded?.records ?? []
  for (const op of recs) {
    ops++
    for (const c of op.asset_balance_changes ?? []) {
      if (c.to !== FEE) continue
      credits++
      if (!c.from?.startsWith('C')) { otherCredits.push({ op: op.id, from: c.from, amount: c.amount, asset: c.asset_code }); continue }
      const p = (payers[c.from] ??= { ops: 0, first: op.created_at, last: op.created_at, amounts: {} })
      p.ops++
      p.last = op.created_at
      const k = `${c.asset_code}:${c.asset_issuer}`
      p.amounts[k] = (Number(p.amounts[k] ?? 0) + Number(c.amount)).toFixed(7)
    }
  }
  url = recs.length === 200 ? d._links.next.href : null
}
const out = { fee_account: FEE, horizon: H, fetched_at: new Date().toISOString(), operations_seen: ops, credits_seen: credits, credits_not_from_contracts: otherCredits.length, payers }
fs.mkdirSync('data', { recursive: true })
fs.writeFileSync('data/fee_payers.json', JSON.stringify(out, null, 1))
console.error('ops', ops, 'credits', credits, 'contract payers', Object.keys(payers).length, 'non-contract credits', otherCredits.length)
