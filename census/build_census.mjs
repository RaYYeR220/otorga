// Build results/census.json: every Trustless Work escrow on Stellar mainnet, its live state, and whether it
// ever moved money. Read-only: public Stellar RPC + Horizon, plus the BigQuery exports in data/.
//
// Inputs (produced by the steps in README.md):
//   data/q2a_raw.json, data/q2b_raw.json   BigQuery q2_escrows_history.sql, two windows
//   data/wasm_verify.json                  verify_wasm.mjs (every wasm hash holds the TW fee account)
//   data/fee_payers.json                   fee_payers.mjs (Horizon: contracts that paid the TW fee account)
// Live state: getLedgerEntries on mainnet RPC for each escrow's instance, Escrow entry and SAC balances.
// Output: ../results/census.json (+ data/rpc_state.json, data/ledger_times.json caches)
import fs from 'fs'
import { rpc, xdr, Address, scValToNative, Contract, TransactionBuilder, Account, Networks } from '@stellar/stellar-sdk'

const RPC_URL = process.env.STELLAR_RPC || 'https://mainnet.sorobanrpc.com'
const HORIZON = process.env.HORIZON || 'https://horizon.stellar.org'
const FEE = 'GBWWSOATPLIC72ZBOIM7WJCT7VCAHNWW4QUBZ2H4FORMCCIUM5ZVKSZN'
const USDC = 'CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75'
const DECIMALS = 7 // every Stellar Asset Contract uses 7 decimals
const TEST_RE = /test|prueba|demo/i // test-like: title, engagement_id or description says test / prueba / demo
const DELIVERED_STATUSES = new Set(['delivered', 'completed', 'complted', 'submitted', 'done', 'finished', 'complete'])
const server = new rpc.Server(RPC_URL)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'))

// ---------- 1. Hubble history (two windows, merged) ----------
const hubbleRows = [...readJson('data/q2a_raw.json'), ...readJson('data/q2b_raw.json')]
const hub = new Map()
for (const r of hubbleRows) {
  const prev = hub.get(r.contract_id)
  if (!prev) { hub.set(r.contract_id, { ...r, balance_history: r.balance_history || [] }); continue }
  // same contract seen in both windows: keep the newest escrow value, the oldest creation, all balance rows
  const newer = Number(r.escrow_last_ledger) > Number(prev.escrow_last_ledger) ? r : prev
  const merged = { ...newer }
  const minNum = (a, b) => (a == null ? b : b == null ? a : String(Math.min(Number(a), Number(b))))
  merged.instance_created_ledger = minNum(prev.instance_created_ledger, r.instance_created_ledger)
  merged.instance_created_at = [prev.instance_created_at, r.instance_created_at].filter(Boolean).sort()[0] ?? null
  merged.escrow_first_ledger = minNum(prev.escrow_first_ledger, r.escrow_first_ledger)
  merged.escrow_first_at = [prev.escrow_first_at, r.escrow_first_at].filter(Boolean).sort()[0] ?? null
  merged.escrow_versions = String(Number(prev.escrow_versions) + Number(r.escrow_versions))
  const seen = new Set()
  merged.balance_history = [...(prev.balance_history || []), ...(r.balance_history || [])].filter((b) => {
    const k = `${b.token}:${b.ledger_sequence}`
    if (seen.has(k)) return false
    seen.add(k); return true
  })
  hub.set(r.contract_id, merged)
}

// Hubble decoded-JSON ScVal -> plain JS (i128 kept as string)
// Hubble writes string bytes with escapes (\xNN for non-ASCII bytes, \n, \t, \\, \" ...); turn them back into UTF-8
const ESC = { n: '\n', t: '\t', r: '\r', 0: '\0', '\\': '\\', '"': '"', "'": "'" }
const unescapeHubble = (s) => (typeof s === 'string' && s.includes('\\')
  ? Buffer.from(s.replace(/\\x([0-9a-f]{2})|\\([ntr0\\"'])|[\s\S]/gi, (m, h, c) => (h ? String.fromCharCode(parseInt(h, 16)) : c ? ESC[c] : m)), 'latin1').toString('utf8')
  : s)
function nat(v) {
  if (typeof v === 'string') return unescapeHubble(v)
  if (v === null || typeof v !== 'object') return v
  if ('map' in v) return Object.fromEntries((v.map || []).map((e) => [e.key.symbol ?? JSON.stringify(e.key), nat(e.val)]))
  if ('vec' in v) return (v.vec || []).map(nat)
  const k = Object.keys(v)[0]
  return nat(v[k])
}
const ESCROW_KEY_JSON = JSON.stringify({ vec: [{ symbol: 'Escrow' }] })
function escrowFromHubble(json) {
  const v = JSON.parse(json)
  if (v.contract_instance) {
    for (const e of v.contract_instance.storage || []) if (JSON.stringify(e.key) === ESCROW_KEY_JSON) return nat(e.val)
    return null
  }
  return nat(v)
}
// RPC ScVal -> same plain shape (bigint -> string)
function norm(x) {
  if (typeof x === 'bigint') return x.toString()
  if (Buffer.isBuffer(x)) return x.toString('hex')
  if (Array.isArray(x)) return x.map(norm)
  if (x && typeof x === 'object') return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, norm(v)]))
  return x
}
const canon = (x) => JSON.stringify(x, (k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort()) : v))

// ---------- 2. provenance inputs ----------
const wasmVerify = readJson('data/wasm_verify.json').wasm
const feePayers = readJson('data/fee_payers.json')
const twWasm = new Set(Object.entries(wasmVerify).filter(([, v]) => v.found && v.contains_tw_fee_account).map(([h]) => h))

// ---------- 3. live state from RPC ----------
const ids = [...hub.keys()].sort()
const escrowKeyScVal = xdr.ScVal.scvVec([xdr.ScVal.scvSymbol('Escrow')])
const tokens = new Set([USDC])
for (const r of hub.values()) {
  const e = escrowFromHubble(r.escrow_json)
  if (e?.trustline?.address) tokens.add(e.trustline.address)
  for (const b of r.balance_history) tokens.add(b.token)
}
const tokenList = [...tokens].sort()
const cdKey = (contract, keyScVal) => xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData({
  contract: new Address(contract).toScAddress(), key: keyScVal, durability: xdr.ContractDataDurability.persistent(),
}))
const wanted = [] // {id, kind, token?, key}
for (const id of ids) {
  wanted.push({ id, kind: 'instance', key: cdKey(id, xdr.ScVal.scvLedgerKeyContractInstance()) })
  wanted.push({ id, kind: 'escrow', key: cdKey(id, escrowKeyScVal) })
  for (const t of tokenList) {
    wanted.push({ id, kind: 'balance', token: t, key: cdKey(t, xdr.ScVal.scvVec([xdr.ScVal.scvSymbol('Balance'), new Address(id).toScVal()])) })
  }
}
const byKey = new Map(wanted.map((w) => [w.key.toXDR('base64'), w]))
const live = new Map(ids.map((id) => [id, { balances: {} }]))
let latestLedger = 0
for (let i = 0; i < wanted.length; i += 200) {
  const batch = wanted.slice(i, i + 200)
  let res
  for (let a = 0; ; a++) {
    try { res = await server.getLedgerEntries(...batch.map((w) => w.key)); break } catch (e) {
      if (a > 6) throw e
      await sleep(1500 * (a + 1))
    }
  }
  latestLedger = Math.max(latestLedger, res.latestLedger)
  for (const e of res.entries) {
    const w = byKey.get(e.key.toXDR('base64'))
    if (!w) continue
    const L = live.get(w.id)
    const meta = { lastModifiedLedger: e.lastModifiedLedgerSeq, liveUntilLedger: e.liveUntilLedgerSeq ?? null }
    const val = e.val.contractData().val()
    if (w.kind === 'instance') {
      const inst = val.instance()
      L.wasm_hash = inst.executable().switch().name === 'contractExecutableWasm' ? inst.executable().wasmHash().toString('hex') : null
      L.instance = meta
      for (const ent of inst.storage() || []) {
        if (ent.key().toXDR('base64') === escrowKeyScVal.toXDR('base64')) { L.escrow = norm(scValToNative(ent.val())); L.escrow_entry = { ...meta, layout: 'instance' } }
      }
    } else if (w.kind === 'escrow') {
      L.escrow = norm(scValToNative(val)); L.escrow_entry = { ...meta, layout: 'persistent' }
    } else {
      const b = norm(scValToNative(val))
      L.balances[w.token] = { amount: String(b.amount), ...meta }
    }
  }
  await sleep(150)
}
fs.writeFileSync('data/rpc_state.json', JSON.stringify({ rpc: RPC_URL, latestLedger, fetched_at: new Date().toISOString(), state: Object.fromEntries(live) }))

// token names (SAC name() = "CODE:ISSUER" or "native")
const tokenNames = {}
for (const t of tokenList) {
  try {
    const tx = new TransactionBuilder(new Account(FEE, '0'), { fee: '100', networkPassphrase: Networks.PUBLIC })
      .addOperation(new Contract(t).call('name')).setTimeout(30).build()
    const sim = await server.simulateTransaction(tx)
    tokenNames[t] = rpc.Api.isSimulationError(sim) ? null : scValToNative(sim.result.retval)
  } catch { tokenNames[t] = null }
}
const tokenLabel = (t) => {
  const n = tokenNames[t]
  if (!n) return t
  return n === 'native' ? 'XLM' : n.split(':')[0]
}

// ---------- 4. ledger -> close time ----------
const ledgerTimes = fs.existsSync('data/ledger_times.json') ? readJson('data/ledger_times.json') : {}
const iso = (s) => (s ? new Date(s.replace(' ', 'T') + (s.endsWith('Z') ? '' : 'Z')).toISOString() : null)
for (const r of hub.values()) {
  const put = (l, t) => { if (l != null && t) ledgerTimes[String(l)] ??= iso(t) }
  put(r.escrow_last_ledger, r.escrow_last_at); put(r.escrow_first_ledger, r.escrow_first_at)
  put(r.instance_created_ledger, r.instance_created_at); put(r.instance_first_ledger, r.instance_first_at)
  for (const b of r.balance_history) put(b.ledger_sequence, b.closed_at)
}
async function ledgerTime(seq) {
  const k = String(seq)
  if (ledgerTimes[k]) return ledgerTimes[k]
  for (let a = 0; ; a++) {
    const r = await fetch(`${HORIZON}/ledgers/${seq}`)
    if (r.ok) { ledgerTimes[k] = new Date((await r.json()).closed_at).toISOString(); return ledgerTimes[k] }
    if (a > 5) return null
    await sleep(1000 * (a + 1))
  }
}
const snapshotAt = await ledgerTime(latestLedger)

// ---------- 5. per-escrow rows ----------
const toUnits = (raw) => {
  if (raw == null) return null
  const neg = String(raw).startsWith('-')
  const s = String(raw).replace('-', '').padStart(DECIMALS + 1, '0')
  return (neg ? '-' : '') + s.slice(0, -DECIMALS) + '.' + s.slice(-DECIMALS)
}
const days = (from, to) => (from && to ? (Date.parse(to) - Date.parse(from)) / 86400000 : null)
const round1 = (x) => (x == null ? null : Math.round(x * 10) / 10)

function summarize(e) {
  const single = 'amount' in e
  const v2 = Array.isArray(e.roles?.approvers)
  const version = `${v2 ? 'v2' : 'v1'}-${single ? 'single' : 'multi'}`
  const ms = e.milestones || []
  const statuses = {}
  for (const m of ms) { const s = (m.status || '').trim().toLowerCase() || '(empty)'; statuses[s] = (statuses[s] || 0) + 1 }
  const approvedM = (m) => (v2 ? Number(m.approvals?.target ?? 0) > 0 && Number(m.approvals?.approval_count ?? 0) >= Number(m.approvals?.target) : Boolean(m.approved ?? m.flags?.approved))
  let released, resolved, disputedOpen, total
  if (single && !v2) { released = !!e.flags?.released; resolved = !!e.flags?.resolved; disputedOpen = !!e.flags?.disputed && !resolved; total = BigInt(e.amount) }
  else if (single && v2) { released = !!e.released; resolved = !!e.dispute?.resolved; disputedOpen = !!e.dispute?.is_disputed && !resolved; total = BigInt(e.amount) }
  else if (!v2) {
    released = ms.some((m) => m.flags?.released); resolved = ms.some((m) => m.flags?.resolved)
    disputedOpen = ms.some((m) => m.flags?.disputed && !m.flags?.resolved); total = ms.reduce((a, m) => a + BigInt(m.amount), 0n)
  } else {
    released = ms.some((m) => m.released); resolved = ms.some((m) => m.dispute?.resolved)
    disputedOpen = ms.some((m) => m.dispute?.is_disputed && !m.dispute?.resolved); total = ms.reduce((a, m) => a + BigInt(m.amount), 0n)
  }
  const unreleasedM = (m) => (single ? !(released || resolved) : !(m.flags?.released || m.flags?.resolved || m.released || m.dispute?.resolved))
  const deliveredUnapproved = ms.filter((m) => unreleasedM(m) && !approvedM(m) && (DELIVERED_STATUSES.has((m.status || '').trim().toLowerCase()) || (m.evidence || '').trim() !== '')).length
  const approvedUnreleased = ms.filter((m) => unreleasedM(m) && approvedM(m)).length
  const deliveredAny = ms.filter((m) => unreleasedM(m) && (DELIVERED_STATUSES.has((m.status || '').trim().toLowerCase()) || (m.evidence || '').trim() !== '')).length
  const rejected = ms.filter((m) => (m.status || '').trim().toLowerCase() === 'rejected').length
  const roles = e.roles || {}
  const party = (x) => (Array.isArray(x) ? x : x ? [x] : [])
  const approvers = party(roles.approvers ?? roles.approver)
  const providers = party(roles.service_providers ?? roles.service_provider)
  const receivers = single ? party(roles.receiver) : ms.map((m) => m.receiver).filter(Boolean)
  const selfDealing = approvers.length > 0 && approvers.every((a) => providers.includes(a)) && providers.every((p) => approvers.includes(p))
  return {
    version, single, total, released, resolved, disputedOpen, statuses, approvedCount: ms.filter(approvedM).length,
    withEvidence: ms.filter((m) => (m.evidence || '').trim() !== '').length, deliveredUnapproved, deliveredAny, approvedUnreleased, rejected,
    milestoneCount: ms.length, selfDealing, receivers, approvers, providers,
  }
}

const rows = []
for (const id of ids) {
  const h = hub.get(id)
  const L = live.get(id)
  const hubEscrow = escrowFromHubble(h.escrow_json)
  const e = L.escrow ?? hubEscrow
  const s = summarize(e)
  const token = e.trustline.address
  const wasm = L.wasm_hash ?? h.wasm_hash
  // Hubble balance history for the escrow's own token
  const hist = h.balance_history.filter((b) => b.token === token).sort((a, b) => Number(a.ledger_sequence) - Number(b.ledger_sequence))
  let everMax = 0n, firstFunded = null, outflow = false, prev = null
  for (const b of hist) {
    const v = b.balance == null ? null : BigInt(b.balance.split('.')[0])
    if (v == null) continue
    if (v > everMax) everMax = v
    if (v > 0n && !firstFunded) firstFunded = { ledger: b.ledger_sequence, at: iso(b.closed_at) }
    if (prev != null && v < prev) outflow = true
    prev = v
  }
  const liveBal = L.balances[token]
  const cur = liveBal ? BigInt(liveBal.amount) : 0n
  if (cur > everMax) everMax = cur
  const otherTokens = Object.fromEntries(Object.entries(L.balances).filter(([t, b]) => t !== token && BigInt(b.amount) > 0n).map(([t, b]) => [tokenLabel(t), toUnits(b.amount)]))
  const fee = feePayers.payers[id] || null
  const movedSignals = [s.released && 'released_flag', s.resolved && 'resolved_flag', fee && 'fee_paid', outflow && 'balance_decrease'].filter(Boolean)
  const moved = movedSignals.length > 0
  const funded = everMax > 0n
  let classification
  if (moved) classification = cur > 0n ? 'moved_still_holding' : 'moved'
  else if (cur > 0n) classification = 'stalled'
  else if (funded) classification = 'emptied_without_release_signal'
  else classification = 'never_funded'
  // activity: last change of the escrow entry and of the escrow's token balance (live RPC values)
  const escrowLastLedger = L.escrow_entry?.lastModifiedLedger ?? Number(h.escrow_last_ledger)
  const balLastLedger = liveBal?.lastModifiedLedger ?? (hist.length ? Number(hist.at(-1).ledger_sequence) : null)
  const lastActivityLedger = Math.max(escrowLastLedger || 0, balLastLedger || 0)
  const createdLedger = Number(h.instance_created_ledger ?? h.instance_first_ledger)
  const lastActivityAt = await ledgerTime(lastActivityLedger)
  const createdAt = await ledgerTime(createdLedger)
  const archived = (m) => (m ? !(m.liveUntilLedger && m.liveUntilLedger >= latestLedger) : null)
  const testReasons = []
  if (TEST_RE.test(e.title || '')) testReasons.push('title')
  if (TEST_RE.test(e.engagement_id || '') || TEST_RE.test(e.description || '')) testReasons.push('engagement_id_or_description')
  if (s.total < 10n ** BigInt(DECIMALS)) testReasons.push('amount_lt_1')
  if (cur > 0n && cur < 10n ** BigInt(DECIMALS)) testReasons.push('held_lt_1')
  rows.push({
    contract_id: id,
    wasm_hash: wasm,
    wasm_is_tw: twWasm.has(wasm),
    version: s.version,
    storage_layout: L.escrow_entry?.layout ?? (h.escrow_layout === 'ScValTypeScvVec' ? 'persistent' : 'instance'),
    created_ledger: createdLedger,
    created_at: createdAt,
    last_activity_ledger: lastActivityLedger,
    last_activity_at: lastActivityAt,
    escrow_last_modified_ledger: escrowLastLedger,
    balance_last_modified_ledger: balLastLedger,
    escrow_state_versions_hubble: Number(h.escrow_versions),
    title: e.title,
    engagement_id: e.engagement_id,
    token: tokenLabel(token),
    token_contract: token,
    amount_total: toUnits(s.total.toString()),
    balance: toUnits(cur.toString()),
    balance_other_tokens: otherTokens,
    balance_ever_max: toUnits(everMax.toString()),
    first_funded_at: firstFunded?.at ?? null,
    milestones: {
      count: s.milestoneCount, statuses: s.statuses, with_evidence: s.withEvidence, approved: s.approvedCount,
      released_any: s.released, resolved_any: s.resolved, disputed_open: s.disputedOpen,
      delivered_unapproved: s.deliveredUnapproved, delivered_unpaid: s.deliveredAny, approved_unreleased: s.approvedUnreleased, rejected: s.rejected,
    },
    fee_payments: fee ? { ops: fee.ops, first: fee.first, last: fee.last } : null,
    moved_signals: movedSignals,
    classification,
    days_since_last_activity: classification === 'stalled' ? round1(days(lastActivityAt, snapshotAt)) : null,
    days_since_funded: classification === 'stalled' && firstFunded ? round1(days(firstFunded.at, snapshotAt)) : null,
    archived: { escrow_entry: archived(L.escrow_entry), instance: archived(L.instance), balance: liveBal ? archived(liveBal) : null },
    rpc_found: { instance: !!L.instance, escrow: !!L.escrow_entry, balance: !!liveBal },
    hubble_matches_rpc_escrow: L.escrow ? canon(L.escrow) === canon(hubEscrow) : null,
    test_like: testReasons.length > 0,
    test_reasons: testReasons,
    self_dealing_roles: s.selfDealing,
  })
}
fs.writeFileSync('data/ledger_times.json', JSON.stringify(ledgerTimes))

// ---------- 6. totals ----------
const median = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2 }
const sumUnits = (rs, f) => toUnits(rs.reduce((a, r) => a + BigInt(f(r).replace('.', '')), 0n).toString())
const by = (rs, f) => rs.reduce((o, r) => { const k = f(r); o[k] = (o[k] || 0) + 1; return o }, {})
const tw = rows.filter((r) => r.wasm_is_tw)
const stalled = tw.filter((r) => r.classification === 'stalled')
const stalledReal = stalled.filter((r) => !r.test_like)
const usdcOf = (rs) => rs.filter((r) => r.token_contract === USDC)
const stalledBlock = (rs) => ({
  count: rs.length,
  by_token: Object.fromEntries(Object.entries(by(rs, (r) => r.token)).map(([t, n]) => [t, { escrows: n, held: sumUnits(rs.filter((r) => r.token === t), (r) => r.balance) }])),
  usdc_held: sumUnits(usdcOf(rs), (r) => r.balance),
  days_since_last_activity: { median: round1(median(rs.map((r) => r.days_since_last_activity))), max: round1(Math.max(...rs.map((r) => r.days_since_last_activity))), min: round1(Math.min(...rs.map((r) => r.days_since_last_activity))) },
  days_since_funded: { median: round1(median(rs.filter((r) => r.days_since_funded != null).map((r) => r.days_since_funded))), max: round1(Math.max(...rs.filter((r) => r.days_since_funded != null).map((r) => r.days_since_funded))) },
  holds_full_escrow_amount: (() => { const f = rs.filter((r) => BigInt(r.balance.replace('.', '')) >= BigInt(r.amount_total.replace('.', ''))); return { count: f.length, usdc_held: sumUnits(usdcOf(f), (r) => r.balance) } })(),
  holds_part_of_escrow_amount: (() => { const f = rs.filter((r) => BigInt(r.balance.replace('.', '')) < BigInt(r.amount_total.replace('.', ''))); return { count: f.length, usdc_held: sumUnits(usdcOf(f), (r) => r.balance) } })(),
  waiting_over_30_days: rs.filter((r) => r.days_since_last_activity > 30).length,
  waiting_over_90_days: rs.filter((r) => r.days_since_last_activity > 90).length,
  delivered_but_unapproved: rs.filter((r) => r.milestones.delivered_unapproved > 0).length,
  delivered_but_unpaid_any_approval_state: rs.filter((r) => r.milestones.delivered_unpaid > 0).length,
  approved_but_unreleased: rs.filter((r) => r.milestones.approved_unreleased > 0).length,
  disputed_open: rs.filter((r) => r.milestones.disputed_open).length,
  has_rejected_milestone: rs.filter((r) => r.milestones.rejected > 0).length,
  untouched_since_init: rs.filter((r) => r.escrow_state_versions_hubble === 1).length,
  balance_entry_archived: rs.filter((r) => r.archived.balance).length,
  escrow_entry_archived: rs.filter((r) => r.archived.escrow_entry).length,
  self_dealing_roles: rs.filter((r) => r.self_dealing_roles).length,
  by_version: by(rs, (r) => r.version),
})
const totals = {
  snapshot: { rpc_latest_ledger: latestLedger, snapshot_at: snapshotAt, rpc: RPC_URL, horizon_fee_scan_at: feePayers.fetched_at },
  all_escrows: tw.length,
  by_version: by(tw, (r) => r.version),
  by_wasm: by(tw, (r) => r.wasm_hash),
  by_classification: by(tw, (r) => r.classification),
  funded_ever: tw.filter((r) => r.balance_ever_max !== '0.0000000').length,
  never_funded: tw.filter((r) => r.classification === 'never_funded').length,
  moved: tw.filter((r) => r.classification.startsWith('moved')).length,
  moved_still_holding: { count: tw.filter((r) => r.classification === 'moved_still_holding').length, usdc_held: sumUnits(usdcOf(tw.filter((r) => r.classification === 'moved_still_holding')), (r) => r.balance) },
  fee_payers_in_census: tw.filter((r) => r.fee_payments).length,
  fee_payers_total_horizon: Object.keys(feePayers.payers).length,
  stalled: stalledBlock(stalled),
  stalled_excluding_test_like: stalledBlock(stalledReal),
  stalled_test_like: { count: stalled.length - stalledReal.length, reasons: by(stalled.filter((r) => r.test_like), (r) => r.test_reasons.join('+')) },
  usdc_held_by_all_escrows_now: sumUnits(usdcOf(tw), (r) => r.balance),
  anomalies: {
    emptied_without_release_signal: tw.filter((r) => r.classification === 'emptied_without_release_signal').map((r) => r.contract_id),
    hubble_vs_rpc_escrow_mismatch: tw.filter((r) => r.hubble_matches_rpc_escrow === false).length,
    rpc_missing_escrow_state: tw.filter((r) => !r.rpc_found.escrow).length,
    non_tw_wasm_excluded: rows.length - tw.length,
  },
  definitions: {
    escrow: 'contract whose storage ever held a TW-shaped Escrow value (engagement_id, roles, milestones, trustline) and whose wasm contains the TW fee account',
    moved: 'any of: release flag, resolve flag, fee paid to GBWWSO... (Horizon), or a decrease of its token balance in Hubble history',
    stalled: 'not moved and live balance of its trustline token > 0',
    test_like: 'title, engagement_id or description matches /test|prueba|demo/i, or escrow amount < 1, or held balance < 1 (token units)',
    delivered_but_unapproved: `an unreleased, unapproved milestone whose status is one of ${[...DELIVERED_STATUSES].join('/')} or whose evidence is non-empty`,
    delivered_but_unpaid_any_approval_state: 'same, approved or not',
    approved_but_unreleased: 'an unreleased milestone the approver approved (V2: approval_count >= target > 0)',
    days_since_last_activity: 'snapshot time minus the close time of the later of: last change of the Escrow entry, last change of its token balance',
  },
}
fs.mkdirSync('../results', { recursive: true })
fs.writeFileSync('../results/census.json', JSON.stringify({ totals, escrows: rows }, null, 1))
console.log(JSON.stringify(totals, null, 1))
