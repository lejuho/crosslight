# Crosslight week 2: private claim, end to end (local)

Date: 2026-12-20. Compact 0.37.0, compact-runtime 0.22.0. Local execution only (no network, no proofs).

## What runs
`test/claim.e2e.mjs` deploys `contracts/claim.compact` in memory with a 50-address snapshot,
then claims with real `signTypedData` (EIP-712) signatures from ethers wallets.

| case | result |
|---|---|
| holder claims | accepted, nullifier stored |
| second holder claims | accepted |
| same address again, new recipient | rejected in-circuit: `already claimed` |
| address not in snapshot | rejected (no path) |
| signature made for another campaign's domain | rejected (recovers an unrelated key) |
| recipient swapped after signing | rejected in-circuit: `bad signature` |
| high-s twin of a used signature | rejected in-circuit: `already claimed` |
| outsider supplies a holder's Merkle path | rejected in-circuit: `path leaf mismatch` |
| outsider supplies a path from a forged snapshot | rejected in-circuit: `not in snapshot` |
| ledger contents | only nullifiers; no address, no recipient |

Circuit size after binding the recipient in-circuit: **k=17, 87,294 rows** (limit 131,072).

## SDK (`sdk/index.mjs`)
- `Snapshot(addresses)`: depth-20 tree hashed like Compact's `MerkleTree<20, Bytes<20>>`; `root()`, `pathFor(addr)`.
- `campaignDomain`, `CLAIM_TYPES`: the EIP-712 message a holder signs in MetaMask.
- `deployArgs(snapshot, domain)`: constructor arguments.
- `claimInputs(domain, recipient, signature)`: recovers the public key and builds circuit inputs.
- `witnesses(snapshot)`: supplies the Merkle path privately.

## Design finding: what is and isn't hidden
The snapshot is public and the nullifier is derived from the address, so anyone can
recompute every address's nullifier and learn **which snapshot addresses claimed**.
What stays hidden is **who they are on Midnight**: the recipient is never disclosed.
Week 3 pays the recipient with a shielded transfer, so the payout can't be followed either.

A nullifier from the signature is not an option: ECDSA signatures can be re-randomised
(new nonce, or high-s), which would allow double claims. Fully unlinkable per-address
nullifiers need a deterministic key-bound value such as PLUME (ERC-7524), which needs
wallet support.

## Known limits (at the end of week 2; all three were resolved in week 3, see WEEK3.md)
- Snapshot build in JS is superlinear: 1,000 addresses 0.4 s, 10,000 addresses 6.9 s. Needs batching before 100k+.
  *Week 3: 100,000 addresses in 4.9 s.*
- No proving or on-chain run yet (SRS host unreachable from this sandbox).
  *Week 3: real proofs in ~16 s; deployed and claimed on preprod.*
- No payout yet (week 3).
  *Week 3: fixed shielded payout per claim.*

The privacy model above is kept up to date in [PRIVACY.md](PRIVACY.md).
