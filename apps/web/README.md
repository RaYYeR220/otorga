# Otorga web

The site for Otorga: landing, the judge-driven demo, any deal's live page, the proof and a Studio
to create real deals with a Cavos account. Next.js (App Router), deployed from this folder.

| route | what |
|---|---|
| `/` | what Otorga does, the three clauses, the role layout on a Trustless Work escrow, the census (when `results/census.json` is in the repo), the proof strip, limits |
| `/try` | three live testnet scenarios driven from the browser with no wallet: *client goes quiet*, *priced in pesos*, *never delivered* |
| `/deal/<account>` | any Otorga deal: parties, milestones with live clause clocks, contracts, event history (`?network=mainnet` once deployed; `?as=provider` / `?as=client` to act with Cavos) |
| `/proof` | every recorded run grouped by clause path, wasm hashes, test counts, census totals, `pnpm verify` |
| `/studio` | create and fund a deal with a Cavos account (Google / email); the provider delivers from a share link |

API: `POST /api/try/start`, `POST /api/try/act`, `POST /api/try/recycle`, `POST /api/fire` (public keeper),
`GET /api/deal/<account>`, `GET /api/deal/<account>/events`, `GET /api/quote`, `POST /api/relay`
(fee-bumps Studio transactions on testnet), `POST /api/studio/faucet` (testnet USDC from the DEX).

## Networks

Everything the site knows about a network comes from `deployments/<network>.json` and
`deployments/<network>-runs.json`, collected at build time by `scripts/sync-data.mjs`. Mainnet
appears in the header, `/proof` and `/deal?network=mainnet` as soon as `deployments/mainnet.json`
exists; until then the site says testnet only.

## The demo keys

`/try` signs with three testnet keys on the server, plus a keeper that holds no role in any deal.
Every run is a real escrow; the provider's USDC goes back to the client after each run, so a run
costs only Trustless Work's 0.3% fee. Every demo milestone also has a deadline (90 s for *never
delivered*, 10 min for the others): a run nobody finishes is refunded to the client by the deadline
clause, which the scheduled keeper fires. Rate-limited per IP, with a daily cap per deployment.

| role | public key (testnet) |
|---|---|
| client | `GD22DDRTDLSSUYW5RCJ3SZSNOE6NTJR72JCKRK5TR35BJ3PWANRXWZNF` |
| provider | `GCLPZ4VN6T3NGDT7CH7V3WXHAVFP2YJGQEEDE5NXL5WH65GAH4OAM72L` |
| arbiter | `GBJRJFM6LNBD4FAJ3LFX4Y4OBEESMJ7ZBMH3SRNALTA463QV7T4WD7YC` |
| keeper | `GATL3PC724WLIUFZKPYF56M6NJJ2AYU4QIXI77NJ6UQRRPJCVI4BWZHD` |

`node scripts/demo-keys.mjs` creates and funds a fresh set (friendbot XLM, USDC trustlines, test
USDC bought on the testnet DEX) and writes them to `.env.local`.

## Run

```sh
pnpm install
pnpm --filter @otorga/sdk build
cp apps/web/.env.example apps/web/.env.local   # or: node apps/web/scripts/demo-keys.mjs
pnpm --filter web dev
```

Environment (names in `.env.example`): `TRY_CLIENT_SECRET`, `TRY_PROVIDER_SECRET`,
`TRY_ARBITER_SECRET`, `TRY_KEEPER_SECRET` (optional), `TRY_DAILY_CAP` (optional),
`TESTNET_RPC_URL` (optional), `NEXT_PUBLIC_CAVOS_APP_ID`. `NEXT_PUBLIC_STUDIO=off` hides the
Cavos parts.

## Look

Colours, radii and fonts live in `styles/tokens.css`; the landing hero is one component,
`components/hero/Hero.tsx`. Copy is in `lib/i18n` (English and Spanish).
