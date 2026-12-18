# Crosslight

Verify Ethereum signatures (EIP-191, EIP-712) and EAS off-chain attestations inside
Midnight Compact contracts, so a holder can prove eligibility from another chain
without revealing which address they hold.

Status: week 1 feasibility spike (KR NightForce 2기, weeks 5–8). Not audited. Test values only.

## Pinned versions
- Compact toolchain 0.37.0 (ledger 9), compact-runtime 0.22.0

## Try it
```bash
npm install
npm run build:pure   # needs compactc 0.37.0 on PATH
npm test             # compares Compact results with ethers v6
```

## Layout
- `contracts/pure/pure.compact` — pure helpers used for the equivalence test
- `contracts/spike.compact` — cost probes (keccak, address, ECDSA, EIP-712)
- `contracts/claim.compact` — prototype private claim (EIP-712 + snapshot Merkle + nullifier)
- `test/equiv.mjs` — Compact vs ethers equivalence test
- `docs/SPIKE-REPORT.md` — week 1 results (correctness, circuit sizes, findings)

## Built on
Midnight Compact standard library (`secp256k1EcdsaVerify`, `secp256k1EthereumAddress`, `keccak256`).
Everything in this repository is written for this project; no third-party contract code is reused.
