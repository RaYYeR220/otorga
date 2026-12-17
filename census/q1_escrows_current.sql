-- Q1: every contract on Stellar mainnet whose persistent storage holds the key Vec[Symbol("Escrow")]
-- (Trustless Work's DataKey::Escrow in every version: V1 single, V1 multi, V2), with
--   * the Escrow value (decoded JSON),
--   * the contract instance's executable wasm hash and its creation ledger,
--   * every SAC token Balance(<escrow>) entry (USDC, EURC, anything else).
-- Source: Hubble current-state table crypto-stellar.crypto_stellar_dbt.contract_data_current
-- (one row per live ledger entry, clustered by contract_id). Read-only, no partitions to prune,
-- so the cost is the full size of the referenced columns (dry run ~ 136 GB).
WITH cdc AS (
  SELECT contract_id, contract_key_type, key_decoded, val_decoded, balance_holder, balance,
         last_modified_ledger, ledger_entry_change, closed_at, deleted
  FROM `crypto-stellar.crypto_stellar_dbt.contract_data_current`
),
esc AS (
  SELECT contract_id,
         TO_JSON_STRING(val_decoded) AS escrow_json,
         last_modified_ledger AS escrow_last_modified_ledger,
         ledger_entry_change AS escrow_ledger_entry_change,
         closed_at AS escrow_last_modified_at,
         deleted AS escrow_deleted
  FROM cdc
  WHERE contract_key_type = 'ScValTypeScvVec'
    AND TO_JSON_STRING(key_decoded) = '{"vec":[{"symbol":"Escrow"}]}'
),
inst AS (
  SELECT contract_id,
         JSON_VALUE(val_decoded, '$.contract_instance.executable.wasm') AS wasm_hash,
         last_modified_ledger AS instance_last_modified_ledger,
         ledger_entry_change AS instance_ledger_entry_change,
         closed_at AS instance_last_modified_at,
         deleted AS instance_deleted
  FROM cdc
  WHERE contract_key_type = 'ScValTypeScvLedgerKeyContractInstance'
    AND contract_id IN (SELECT contract_id FROM esc)
),
bal AS (
  SELECT balance_holder,
         ARRAY_AGG(STRUCT(contract_id AS token, balance, last_modified_ledger, ledger_entry_change,
                          closed_at, deleted)) AS balances
  FROM cdc
  WHERE balance_holder IN (SELECT contract_id FROM esc)
  GROUP BY balance_holder
)
SELECT esc.*, inst.* EXCEPT (contract_id), bal.balances
FROM esc
LEFT JOIN inst USING (contract_id)
LEFT JOIN bal ON bal.balance_holder = esc.contract_id
