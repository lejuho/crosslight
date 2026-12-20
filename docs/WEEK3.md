# Crosslight week 3: shielded payout, real keys, faster snapshots

Date: 2026-12-20. Compact 0.37.0 (language 0.29), compact-runtime 0.22.0.

Measurement machine: Apple M5 (10 cores), 16 GB RAM, macOS 27.2, Node 26.15.1.

## Status by task (docs/WEEK3-SPEC.md)
| # | task | status |
|---|---|---|
| 0 | toolchain, `npm test` | done. compactc 0.37.0 from the release zip, all tests pass |
| 1 | real proof and timing | done. One `claim` proof takes about 16 s on proof server 9.0.2 |
| 2 | shielded payout | done locally, with tests. Still k=17 |
| 3 | preprod deploy/claim scripts | done. Deployed on preprod, claims paid the submitting wallet and a separate wallet, the double claim was rejected |
| 4 | snapshot speed | done. 100k addresses in 4.9 s |

## 1. Key generation (no `--skip-zk`)
`compactc contracts/claim.compact build/claim-zk`, SRS fetched from srs.midnight.network into `~/.cache/midnight/zk-params` (24 MB).

| circuit | k | rows | keygen wall time | peak RSS | prover key | verifier key |
|---|---|---|---|---|---|---|
| claim (week 2, no payout) | 17 | 87,294 | 19.7 s | 2.76 GB | 285.2 MB | 3.3 KB |
| claim (week 3, with payout) | 17 | 100,617 | 16.9 s | 2.77 GB | 285.2 MB | 3.3 KB |

### Proof generation
`scripts/prove-claim.mjs` runs one `claim` locally, serialises the proof preimage
(`proofDataIntoSerializedPreimage`) and sends it with the real keys to the proof server through
`createCheckPayload` / `createProvingPayload` from `@midnightntwrk/midnight-js-protocol/v9`,
the same calls the official HTTP proof provider makes.

Proof server: `midnightntwrk/proof-server:9.0.2` (arm64 image, native), Docker Desktop 29.10.2,
VM limit 10 CPUs / 7.7 GiB, default 2 workers. `/k` on `claim.bzkir` returns 17.

| run | snapshot size | `/check` | `/prove` | proof size |
|---|---|---|---|---|
| 1 (cold: first load of the 285 MB prover key) | 1,000 | 0.02 s | 21.4 s | 10,332 B |
| 2 | 1,000 | — | 15.7 s | 10,332 B |
| 3 | 1,000 | — | 16.0 s | 10,332 B |
| 4 | 100,000 | — | 16.2 s | 10,332 B |

Peak memory of the proof server container (cgroup `memory.peak`, reset by a restart before run 1):
**4.27 GB** across the four runs. Snapshot size doesn't change proving time, as expected: the
circuit always checks a depth-20 path.

## 2. Shielded payout
On a successful claim the contract mints a **fixed amount** of a campaign-specific shielded token
straight to the recipient:

```
mintShieldedToken(rewardDomainSep, rewardAmount, disclose(nonce),
                  left<ZswapCoinPublicKey, ContractAddress>(disclose(recipient)))
```

- `recipient` is now a `ZswapCoinPublicKey`. The EIP-712 message still signs `bytes32 recipient`: the key's 32 bytes.
- `rewardAmount` is a constructor argument. Every claim gets the same amount, so the value can't single anyone out.
- `rewardDomainSep = persistentHash("crosslight:reward:v1", campaignDomainSep)`, set in the constructor.
  The token type is `tokenType(rewardDomainSep, contract address)`, so each campaign has its own token.
- Coin nonce: `persistentHash("crosslight:coin-nonce:v1", nullifier, coinSalt())`.
  The nullifier makes it unique per claim. `coinSalt` is a private random witness from the claimer.

### Design finding: the nonce must not be computable from public data
Reading the generated code shows what a mint puts in the public transcript: the token domain,
the amount and the **coin commitment** `H(nonce, color, value, recipient)`. The nonce and the
recipient are not published. But color and value are public, so if the nonce were derived only
from public data (a counter, or the nullifier alone), anyone could hash a list of candidate
Midnight public keys and see which one matches the commitment, which links the claim to the
recipient. The private salt closes that.

### Tests added (`test/claim.e2e.mjs`)
| case | result |
|---|---|
| payout amount and token domain stored at deploy | pass |
| exactly one shielded coin minted per claim | pass |
| coin goes to the signed recipient, fixed amount, campaign token type | pass |
| leak detector finds a public 32-byte value (token domain) in the transcript | pass (sanity check) |
| recipient bytes not in the public transcript (either byte order) | pass |
| coin nonce not in the public transcript | pass |
| Ethereum address not in the public transcript | pass |
| two holders paying the same key get coins with different nonces | pass |
| rejected double claim mints nothing, ledger unchanged | pass |
| ledger holds no address and no recipient | pass |

### Open question for preprod (answered in section 3: yes, given the recipient's shielded address)
The docs note that `sendShielded` doesn't create coin ciphertexts, so a recipient other than
the submitter may never learn about the coin. They don't say whether the same holds for a
mint to a user key. Until preprod shows otherwise, the claim should be submitted by the wallet
that owns `recipient`.

## 3. Preprod run (2026-12-20)
| step | result |
|---|---|
| wallet first sync (Blockfrost, fresh seed) | 18:07 → 18:21, about 15 min; later runs restore saved state in ~6 s |
| faucet | 5,000 tNIGHT |
| DUST registration | tx `0050fea6d3e65bd7242359e4a13737091ce7e1294b13f4597233ab80a4d8da4a35`; enough DUST (105) right away |
| deploy (1,000-address snapshot, 1,000 per claim) | contract `dd3c0b04fb535d6e3816688f112a56b8f475c9dedc800b9569ca4e64dc0f4d98`, tx `0022be8937e1666122fc41b703f7d8b08876bf4263a5490d3b0700ea0cb14de0e2`, block 3,917,300, `SucceedEntirely`, 21.4 s |
| claim | tx `00564029029250b340df997d09e1660431736d9f127c562a8dabdce69a7003a35f`, block 3,917,311, `SucceedEntirely`, 42.6 s including the proof |
| same address again | rejected before submission: `failed assert: already claimed` (circuit run against the on-chain ledger state), 1.4 s |
| payout received | the wallet's shielded balance shows 1,000 of token `17994176…aaa8a7`, which equals `tokenType(rewardDomainSep, contract)` |

The open question from section 2 is answered for the case the scripts use: when the claim is
submitted by the wallet that owns `recipient`, the wallet picks up the minted coin.

### Paying a wallet that didn't submit the claim
A second campaign was deployed so a fresh holder could claim (the first demo key had already
claimed). Wallet A (funded) submitted the claim; the reward went to wallet B, a new seed that
holds no NIGHT and never sent a transaction.

| step | result |
|---|---|
| deploy campaign 2 (week-3 list + a second test key, 1,001 addresses) | contract `aa663987942887f48ef92c5030d7a23766610aeb4e70826d59c5428db1d51041`, tx `0059a98411ee82cdc269890992683485abcc313ca76ee7f7e0c7c13b65be4f678b`, block 3,919,128, `SucceedEntirely`, 24.9 s |
| claim with `--recipient <B's coin public key>` | refused by Midnight.js before proving: `Unable to resolve encryption public key for recipient …` |
| claim with `--recipient <B's shielded address>` | tx `00ad376b2a5d8ab623223345b22562ae5f7a6053f79db3f0910eb905272beb3726`, block 3,919,160, `SucceedEntirely`, 66.6 s |
| wallet A's shielded balance | unchanged: only campaign 1's token. No campaign 2 token |
| wallet B's shielded balance (first sync, about 47 min) | 1,000 of token `a8622c65…dffcb0`, which equals `tokenType(rewardDomainSep, contract 2)` |

**Finding: the payer needs the recipient's encryption key, not just the coin public key.**
The coin is encrypted to the recipient so their wallet can find it on chain. Midnight.js knows only
the submitting wallet's own encryption key; for any other coin public key it needs a mapping
passed as `additionalCoinEncPublicKeyMappings` on the call, and refuses to build the transaction
without one rather than minting a coin nobody could find. A Midnight shielded address
(`mn_shield-addr_…`) carries both keys, so `claim.ts --recipient` now takes the shielded address.
The circuit and the EIP-712 message are unchanged: they still use only the coin public key.

So a holder can claim from any funded wallet (or a relayer) and send the reward to a separate
wallet. Deployment record: `deployments/preprod-2.json`.

Deployment record: `deployments/preprod.json`.

### Scripts
- `scripts/wallet.ts`: `--new` writes a test wallet seed, a private-state password and an Ethereum
  test key to the gitignored `.env`, and prints the faucet address before syncing. Then it syncs,
  waits for tNIGHT, registers it for DUST and waits for enough DUST. Re-running is safe: synced
  state is saved in `.wallet-state/`.
- `scripts/deploy.ts <addresses.txt>`: `Snapshot.build` → `deployArgs` → `deployContract`, then writes
  `deployments/preprod.json` (contract address, tx, campaign domain, snapshot root).
- `scripts/claim.ts`: signs EIP-712 with `ETH_PRIVATE_KEY` (or takes `--signature`), pays this
  wallet by default or another wallet's shielded address with `--recipient mn_shield-addr_…`, and runs `submitCallTx(..., circuitId: 'claim')`. A second run
  for the same address should stop at `already claimed`: the circuit is run locally against the
  on-chain ledger state before anything is submitted.
- `scripts/balance.ts`: syncs any wallet (`MIDNIGHT_SEED=… npm run balance`) and prints its shielded
  address and balances, without waiting for funds.
- `CROSSLIGHT_DEPLOYMENT=deployments/<file>.json` makes deploy and claim use another deployment record.
- `deployments/preprod-addresses.txt`: 1,000 random test addresses, one of which is the demo key.
  `deployments/preprod-2-addresses.txt` adds a second demo key.

What changed from the spec's assumptions (from the docs, 2026-12-20):
- Midnight.js 6 is published under `@midnightntwrk/` (no hyphen); `@midnight-ntwrk/midnight-js-*` stops at 5.0.1.
- The Midnight-hosted preprod RPC and indexer were retired (October to November 2026). Preprod now
  goes through Blockfrost, and every request needs a Midnight Preprod project id (`nightpreprod...`).
- The wallet code follows the official token-transfers example (Wallet SDK 2.0.1 + testkit-js),
  including its workarounds: DUST registration retried on `ProtocolVersionMismatchError`, and the
  Ledger 8 DUST history skipped on first sync.
- Scripts are TypeScript run with `tsx`; `npm run typecheck` passes.

## 4. Snapshot speed
The time is in Poseidon (`transientHash`), about 0.17 ms per call in the WASM runtime, not in
copying trees. So hashing fewer times helps only a little. Spreading each level over threads is
what helps.

- `new Snapshot(addrs)`: builds the tree level by level in plain JS (one leaf hash and about one
  node hash per address). Empty-subtree digests are read from the runtime's own tree, never hard-coded.
- `await Snapshot.build(addrs, { workers })`: same tree, with each level's hashes split across
  worker threads (`sdk/snapshot-worker.mjs`). Lists under 4,096 addresses build on the calling thread.
- `test/snapshot.mjs` pins roots and paths to `StateBoundedMerkleTree` for n = 1, 2, 3, 7, 8, 33 and 257,
  and checks that the parallel build matches the sequential one. The end-to-end test then
  checks the in-circuit `merkleTreePathRoot` against these paths.
- Empty and duplicate address lists are now rejected.

| addresses | week 2 (update + rehash) | `new Snapshot` (1 thread) | `Snapshot.build` (9 workers) |
|---|---|---|---|
| 1,000 | — | 0.20 s | 0.20 s |
| 10,000 | 2.09 s | 1.79 s | 0.76 s |
| 100,000 | 26.9 s | 18.2 s | **4.9 s** |

(Week 2's figures of 0.4 s / 6.9 s were measured on the cloud sandbox; the week 2 column above
is the old code re-run on this machine.)

## Still to do
- Nothing open from the week 3 spec. Paying another wallet works (section 3).
