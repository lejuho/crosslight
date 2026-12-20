# Crosslight — notes for Claude Code

Library + SDK that lets Midnight dApps run cross-chain airdrops / eligibility checks:
an Ethereum holder proves (EIP-712 signature + snapshot Merkle membership) inside a
Compact circuit, without revealing their address. Built for KR NightForce 2기 Builder
track (weeks 5–8, ends 2027-01-17).

## Pinned versions (ledger 9)
- Compact toolchain 0.37.0 (language 0.29), compact-runtime 0.22.0
- Midnight.js 6.0.0 (npm scope `@midnightntwrk/`, no hyphen), Wallet SDK 2.0.1, proof server 9.0.2, indexer 4.4.101
- Preprod goes through Blockfrost (Midnight-hosted preprod RPC/indexer were retired in Oct–Nov 2026)
- Older (Compact 0.31 / runtime 0.16 / ledger 8) is refused for new deployments.

## Commands
- `npm run build` — compile contracts to `build/` with `--skip-zk` (needs `compactc` 0.37.0 on PATH)
- `npm test` — `test/equiv.mjs` (Compact vs ethers) + `test/snapshot.mjs` (tree vs runtime) + `test/claim.e2e.mjs` (local claim flow)
- `node test/bench-snapshot.mjs` — snapshot build time at 1k/10k/100k
- `npm run prove` — one real `claim` proof via the local proof server (needs `build/claim-zk` keys + Docker)
- `npm run wallet|deploy|claim` — preprod scripts (tsx). Secrets live only in gitignored `.env`:
  `BLOCKFROST_PROJECT_ID`, `MIDNIGHT_SEED`, `PRIVATE_STATE_PASSWORD`, `ETH_PRIVATE_KEY` (test key)
- `npm run balance` — sync a wallet (`MIDNIGHT_SEED=…` to pick another) and print balances; `CROSSLIGHT_DEPLOYMENT=` picks a deployment record
- `npm run typecheck` — tsc over `scripts/`
- Circuit size: `compactc contracts/claim.compact /tmp/out && zkir-v3 mock-compile-many /tmp/out/zkir`
  (zkir-v3 ships in the compactc release zip)

## Invariants — do not break
- Never disclose the Ethereum address or the recipient in ledger state or public transcript.
- Nullifier comes from the address, never from the signature (ECDSA is malleable: high-s and
  re-randomised nonces both verify). See docs/WEEK2.md "Design finding".
- Rebuild the EIP-712 digest in-circuit from ledger values (domain separator, type hash) so a
  signature is bound to this campaign and recipient.
- Compact has no byte literals: constants like 0x1901 are set in the constructor.
- Pure circuits produce no ZKIR; cost probes must touch the ledger.
- The payout coin nonce mixes in a private `coinSalt` witness: without it the nonce is computable from
  public data and anyone could test candidate public keys against the coin commitment.
- Paying a wallet other than the submitter needs its encryption key too: name it by shielded address
  (`mn_shield-addr_…`) and pass `additionalCoinEncPublicKeyMappings`; a bare coin public key is refused.
- Keep every test in `test/` passing; add a test for each new rejection path.

## Project rules (NightForce guidebook)
- Write the token as NIGHT (not $NIGHT). No price, investment or yield language anywhere.
- README must separate code written here from reused code.
- Test values only; this is not audited.

## Docs
- docs/SPIKE-REPORT.md (week 1), docs/WEEK2.md (week 2), docs/WEEK3-SPEC.md (week 3 task), docs/WEEK3.md (week 3 results)
- docs/PRIVACY.md (what is and isn't hidden; keep it in step with the contract), docs/GUIDE.ko.md (Korean guide)
