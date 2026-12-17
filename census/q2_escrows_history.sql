-- Q2: full-history census of Trustless Work escrows on Stellar mainnet (Hubble public dataset).
--
-- Why history and not the current-state table: TW escrows deployed before late May 2026 keep the
-- Escrow struct inside *instance* storage (not a separate persistent entry), and we also need every
-- past version of each balance entry to see inflows/outflows. contract_data_v2 holds every version.
--
-- An escrow = any contract whose storage ever held a TW-shaped Escrow value: a map with the fields
-- engagement_id, title, roles, milestones and trustline (DataKey::Escrow in V1 single, V1 multi and V2),
-- either as its own persistent entry (wasm from May 2026 on) or inside instance storage (older wasm).
-- No key_decoded column is read (saves ~100 GB); the value shape is specific enough and the result is
-- grouped by wasm hash afterwards.
--
-- Window: run twice and merged by build_census.mjs (see README):
--   run A  @window_start = 2025-09-01, @window_end = 2100-01-01   (dry run 248,362,696,482 bytes)
--   run B  @window_start = 2024-01-01, @window_end = 2025-09-01   (dry run  37,258,066,242 bytes; Soroban mainnet launched Feb 2024)
-- Together they cover every contract_data change since before Soroban existed on mainnet.
WITH h AS (
  SELECT contract_id, contract_key_type, val_decoded, balance_holder, balance,
         ledger_sequence, ledger_entry_change, closed_at, deleted
  FROM `crypto-stellar.crypto_stellar.contract_data_v2`
  WHERE closed_at >= @window_start AND closed_at < @window_end
),
-- every TW-shaped escrow value, from either storage layout
escrow_versions AS (
  SELECT contract_id, contract_key_type AS layout, ledger_sequence, closed_at, deleted, ledger_entry_change,
         TO_JSON_STRING(val_decoded) AS v
  FROM h
  WHERE contract_key_type IN ('ScValTypeScvVec', 'ScValTypeScvLedgerKeyContractInstance')
    AND STRPOS(TO_JSON_STRING(val_decoded), '"symbol":"engagement_id"') > 0
    AND STRPOS(TO_JSON_STRING(val_decoded), '"symbol":"milestones"') > 0
    AND STRPOS(TO_JSON_STRING(val_decoded), '"symbol":"trustline"') > 0
    AND STRPOS(TO_JSON_STRING(val_decoded), '"symbol":"roles"') > 0
),
ids AS (SELECT DISTINCT contract_id FROM escrow_versions),
escrow_agg AS (
  SELECT contract_id,
         ARRAY_AGG(STRUCT(layout, ledger_sequence, closed_at, deleted, ledger_entry_change, v)
                   ORDER BY ledger_sequence DESC LIMIT 1)[OFFSET(0)] AS latest,
         COUNT(*) AS escrow_versions,
         MIN(ledger_sequence) AS escrow_first_ledger,
         MIN(closed_at) AS escrow_first_at
  FROM escrow_versions
  GROUP BY contract_id
),
inst AS (
  SELECT contract_id,
         ARRAY_AGG(STRUCT(JSON_VALUE(val_decoded, '$.contract_instance.executable.wasm') AS wasm_hash,
                          ledger_sequence, closed_at, deleted, ledger_entry_change)
                   ORDER BY ledger_sequence DESC LIMIT 1)[OFFSET(0)] AS latest_instance,
         ARRAY_AGG(JSON_VALUE(val_decoded, '$.contract_instance.executable.wasm') IGNORE NULLS
                   ORDER BY ledger_sequence DESC LIMIT 1)[SAFE_OFFSET(0)] AS last_known_wasm_hash,
         MIN(IF(ledger_entry_change = 0, ledger_sequence, NULL)) AS instance_created_ledger,
         MIN(IF(ledger_entry_change = 0, closed_at, NULL)) AS instance_created_at,
         MIN(ledger_sequence) AS instance_first_ledger,
         MIN(closed_at) AS instance_first_at,
         COUNT(*) AS instance_versions
  FROM h
  WHERE contract_key_type = 'ScValTypeScvLedgerKeyContractInstance'
    AND contract_id IN (SELECT contract_id FROM ids)
  GROUP BY contract_id
),
-- every version of every SAC Balance(<escrow>) entry, oldest first, to see inflows and outflows
bal_versions AS (
  SELECT balance_holder, contract_id AS token, ledger_sequence, closed_at, deleted, ledger_entry_change,
         SAFE_CAST(balance AS BIGNUMERIC) AS bal
  FROM h
  WHERE balance_holder IN (SELECT contract_id FROM ids)
),
bal AS (
  SELECT balance_holder AS contract_id,
         ARRAY_AGG(STRUCT(token, ledger_sequence, closed_at, deleted, ledger_entry_change, CAST(bal AS STRING) AS balance)
                   ORDER BY token, ledger_sequence) AS balance_history
  FROM bal_versions
  GROUP BY balance_holder
)
SELECT e.contract_id,
       e.latest.layout AS escrow_layout,
       e.latest.ledger_sequence AS escrow_last_ledger,
       e.latest.closed_at AS escrow_last_at,
       e.latest.deleted AS escrow_last_deleted,
       e.latest.ledger_entry_change AS escrow_last_change,
       e.latest.v AS escrow_json,
       e.escrow_versions, e.escrow_first_ledger, e.escrow_first_at,
       i.last_known_wasm_hash AS wasm_hash,
       i.latest_instance.ledger_sequence AS instance_last_ledger,
       i.latest_instance.deleted AS instance_last_deleted,
       i.instance_created_ledger, i.instance_created_at, i.instance_first_ledger, i.instance_first_at,
       i.instance_versions,
       b.balance_history
FROM escrow_agg e
LEFT JOIN inst i USING (contract_id)
LEFT JOIN bal b USING (contract_id)
