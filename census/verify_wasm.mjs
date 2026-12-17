// Fetch each escrow wasm from mainnet RPC (ContractCode ledger entry) and check what marks it as
// Trustless Work's: the hard-coded TW fee account and TW-specific exported function names.
// Usage: node verify_wasm.mjs <hash> [<hash> ...]   -> prints JSON to stdout
import { rpc, xdr } from '@stellar/stellar-sdk'
const RPC = process.env.STELLAR_RPC || 'https://mainnet.sorobanrpc.com'
const FEE = 'GBWWSOATPLIC72ZBOIM7WJCT7VCAHNWW4QUBZ2H4FORMCCIUM5ZVKSZN'
const s = new rpc.Server(RPC)
const hashes = process.argv.slice(2)
const keys = hashes.map((h) => xdr.LedgerKey.contractCode(new xdr.LedgerKeyContractCode({ hash: Buffer.from(h, 'hex') })))
const res = await s.getLedgerEntries(...keys)
const out = { rpc: RPC, latestLedger: res.latestLedger, wasm: {} }
for (const h of hashes) out.wasm[h] = { found: false }
for (const e of res.entries) {
  const cc = e.val.contractCode()
  const h = cc.hash().toString('hex')
  const code = Buffer.from(cc.code())
  const txt = code.toString('latin1')
  const fns = [...new Set(txt.match(/(tw_new_[a-z_]+|initialize_escrow|fund_escrow|release_milestone_funds|release_funds|resolve_dispute|resolve_milestone_dispute|withdraw_remaining_funds|approve_milestone|change_milestone_status|dispute_escrow|dispute_milestone)/g) || [])].sort()
  out.wasm[h] = { found: true, bytes: code.length, contains_tw_fee_account: txt.includes(FEE), tw_functions: fns, lastModifiedLedger: e.lastModifiedLedgerSeq, liveUntilLedger: e.liveUntilLedgerSeq }
}
console.log(JSON.stringify(out, null, 1))
