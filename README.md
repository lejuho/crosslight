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

Status: week 2, private claim runs end to end locally (KR NightForce 2기, weeks 5–8). Not audited. Test values only.

## Pinned versions
- Compact toolchain 0.37.0 (ledger 9), compact-runtime 0.22.0

## Try it
```bash
npm install
npm run build        # needs compactc 0.37.0 on PATH
npm test             # Compact vs ethers equivalence + end-to-end claim
```

## Layout
- `contracts/pure/pure.compact` — pure helpers used for the equivalence test
- `contracts/spike.compact` — cost probes (keccak, address, ECDSA, EIP-712)
- `contracts/claim.compact` — private claim (EIP-712 + snapshot Merkle + nullifier)
- `sdk/index.mjs` — snapshot tree, EIP-712 claim message, circuit inputs, witnesses
- `test/claim.e2e.mjs` — end-to-end local claim test (valid, double, outsider, forged inputs)
- `test/equiv.mjs` — Compact vs ethers equivalence test
- `docs/SPIKE-REPORT.md` — week 1 results (correctness, circuit sizes)
- `docs/WEEK2.md` — week 2 results and the privacy model (what is and isn't hidden)

## Built on
Midnight Compact standard library (`secp256k1EcdsaVerify`, `secp256k1EthereumAddress`, `keccak256`).
Everything in this repository is written for this project; no third-party contract code is reused.

## License
Apache-2.0. See [LICENSE](LICENSE).
