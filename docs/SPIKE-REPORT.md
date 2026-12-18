# Crosslight week 1 spike: Ethereum signatures inside Compact 0.37 (ledger 9)

Toolchain: compactc 0.37.0 (60d8bf030), compact-runtime 0.22.0, ethers 6. Date: 2026-12-19.

## Correctness (test/equiv.mjs, 5 random wallets, all PASS)
- `secp256k1EthereumAddress(pk)` == ethers wallet address (keccak(X_be || Y_be), low 20 bytes).
- `keccak256<Bytes<60>>` over "\x19Ethereum Signed Message:\n32" || payload == `ethers.hashMessage` (EIP-191).
- `keccak256<Bytes<66>>` over 0x1901 || domainSep || structHash == `TypedDataEncoder.hash` (EIP-712).
- `keccak256<[Bytes<2>, Bytes<32>, Bytes<32>]>` (tuple) == keccak of the concatenation.
- `secp256k1EcdsaVerify` accepts MetaMask-style personal_sign and signTypedData signatures, rejects wrong key.
- Finding: high-s twin signatures are ALSO accepted (no low-s check). Never derive nullifiers from the signature; derive from the address (done in claim.compact).

## Circuit size (zkir-v3 mock-compile; real key generation blocked: srs.midnight.network not reachable from this sandbox)
| circuit | k | rows |
|---|---|---|
| keccak256 over 66 bytes | 14 | 4,416 |
| Ethereum address from pubkey | 16 | 34,961 |
| ECDSA verify only | 16 | 45,806 |
| EIP-712 hash + verify + address | 17 | 72,672 |
| Full private claim (above + depth-20 Merkle membership + nullifier Set) | 17 | 83,027 |

Official proof-server 9.0.2 numbers (Apple M4): k16 = 4.0 s / 1.3 GiB / 90 MB key, k18 = 17 s / 5 GiB / 361 MB key.
k17 is not in the table; estimate ~8 s / ~2.5 GiB / ~180 MB key on that machine (interpolated, not measured).

## Notes
- Compact has no byte literals; the 0x1901 prefix is stored in the ledger at deploy time.
- Pure circuits get no ZKIR; cost probes must write to the ledger.
- Phone proving at k17 (~2.5 GiB peak) is unverified; NightPort can measure it.

## Next (week 2)
- Run claim.compact end to end with a JS-built Merkle path (needs ledger MerkleTree hashing in JS).
- Real proving time on a machine that can download SRS params; phone run via NightPort.
- Library layout: eip191/eip712 verify, address, EAS offchain attestation struct hash.
