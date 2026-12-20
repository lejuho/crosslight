# Crosslight

**A library that makes it easy for Midnight dApps to run cross-chain airdrops and
eligibility checks, without exposing which wallet anyone holds.**

A dApp can say "holders of this Ethereum NFT" or "wallets that passed KYC" may claim.
A holder proves they qualify with a signature from their existing wallet, and the
claim happens on Midnight. The dApp learns only that the claim is valid and has not
been made before. It never learns which wallet it came from, and it doesn't need its
own server or a database of users.

Under the hood: Ethereum signatures (EIP-191, EIP-712) and EAS off-chain attestations
are verified inside Midnight Compact contracts with zero-knowledge proofs.

Status: week 3, private claim with a fixed shielded payout, deployed and claimed on Midnight preprod (KR NightForce 2기, weeks 5–8). Not audited. Test values only.

## Pinned versions
- Compact toolchain 0.37.0 (ledger 9), compact-runtime 0.22.0
- Midnight.js 6.0.0, Wallet SDK 2.0.1, proof server 9.0.2

## Try it
```bash
npm install
npm run build        # needs compactc 0.37.0 on PATH
npm test             # Compact vs ethers equivalence, snapshot tree, end-to-end claim
```

Real proof with a local proof server (Docker):
```bash
compactc contracts/claim.compact build/claim-zk          # keys, no --skip-zk
docker run -d --name proof-server -p 127.0.0.1:6300:6300 midnightntwrk/proof-server:9.0.2
npm run prove                                            # one claim proof, ~16 s on an M5
```

Preprod (needs a Blockfrost Midnight Preprod project id in `.env` as `BLOCKFROST_PROJECT_ID`):
```bash
npm run wallet -- --new     # test wallet + test Ethereum key into .env (gitignored)
npm run wallet              # sync, wait for faucet tNIGHT, register DUST
npm run deploy -- deployments/preprod-addresses.txt
npm run claim               # second run is rejected: already claimed
npm run claim -- --recipient mn_shield-addr_...   # pay another wallet (its shielded address)
npm run balance             # sync and print shielded address and balances
```

## Layout
- `contracts/pure/pure.compact` — pure helpers used for the equivalence test
- `contracts/spike.compact` — cost probes (keccak, address, ECDSA, EIP-712)
- `contracts/claim.compact` — private claim (EIP-712 + snapshot Merkle + nullifier + shielded payout)
- `sdk/index.mjs` — snapshot tree, EIP-712 claim message, circuit inputs, witnesses
- `sdk/snapshot-worker.mjs` — worker thread for `Snapshot.build` on large address lists
- `test/claim.e2e.mjs` — end-to-end local claim test (valid, double, outsider, forged inputs, payout privacy)
- `test/snapshot.mjs` — snapshot root and paths match the runtime's Merkle tree
- `test/equiv.mjs` — Compact vs ethers equivalence test
- `scripts/prove-claim.mjs` — one real proof through the local proof server, with timing
- `scripts/wallet.ts`, `scripts/deploy.ts`, `scripts/claim.ts`, `scripts/balance.ts` — preprod wallet setup, deploy, claim, balance
- `deployments/` — preprod address lists and deployment records
- `docs/SPIKE-REPORT.md` — week 1 results (correctness, circuit sizes)
- `docs/WEEK2.md` — week 2 results and the privacy model (what is and isn't hidden)
- `docs/WEEK3.md` — week 3 results (shielded payout, key generation, snapshot speed)

## Built on
Midnight Compact standard library (`secp256k1EcdsaVerify`, `secp256k1EthereumAddress`, `keccak256`, `mintShieldedToken`).
All contract code and the SDK are written for this project; no third-party contract code is reused.

Reused code (Apache-2.0, from [midnight-examples](https://github.com/midnightntwrk/midnight-examples) `examples/token-transfers`):
- `scripts/lib/wallet.ts` — wallet build, sync, saved state, faucet/DUST wait (adapted; changes noted in the file header)
- `scripts/lib/network.ts` — the preprod config and provider wiring follow the example's `config.ts` / `providers.ts`

Libraries: Midnight.js 6.0.0, Wallet SDK 2.0.1, testkit-js 6.0.0, ethers 6.

## License
Apache-2.0. See [LICENSE](LICENSE).
