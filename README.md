# Crosslight

**A library that makes it easy for Midnight dApps to run cross-chain airdrops and
eligibility checks, without exposing which wallet anyone holds.**

한국어 가이드: [docs/GUIDE.ko.md](docs/GUIDE.ko.md)

Status: week 3 of KR NightForce 2기 (Builder track). Private claim with a fixed shielded reward,
deployed and claimed on Midnight preprod. **Not audited. Test values only.**

## For web3 users

### What it does
A dApp on Midnight can say "everyone who held this Ethereum token on 1 December may claim".
You prove you qualify by signing a message with your existing Ethereum wallet (for example
MetaMask). The claim happens on Midnight, and the reward goes to a Midnight wallet you choose.

- You never move funds on Ethereum, and the signature costs no gas.
- The dApp doesn't need its own server or a database of users: the contract checks everything.
- Each eligible address can claim once.

### What stays private, and what doesn't
| | |
|---|---|
| **Private** | Which Midnight wallet received the reward, and the reward itself (a shielded coin). |
| **Public** | The list of eligible addresses, which of them have claimed, and when. |

So Crosslight keeps your Ethereum identity and your Midnight identity apart. It does not hide that
your Ethereum address took part. If someone else submits the claim for you (a relayer), they can
see both sides. Details, and what would close the remaining gap: [docs/PRIVACY.md](docs/PRIVACY.md).

### How a claim works
1. The dApp publishes a snapshot: a list of eligible Ethereum addresses.
2. You sign a typed message (EIP-712) that names your Midnight wallet as the recipient.
3. Your Midnight wallet builds a zero-knowledge proof that the signature is valid, your address is
   in the snapshot and hasn't claimed, then submits it.
4. The contract records only a one-way tag for your address (to stop a second claim) and sends a
   fixed reward to your wallet as a shielded coin.

## For developers

### Quick start (local, no network)
Needs Node 22 or newer (tested with 26.15) and `compactc` 0.37.0 on `PATH`.
```bash
npm install
npm run build        # compile contracts (no proving keys)
npm test             # Compact vs ethers equivalence, snapshot tree, end-to-end claim
```

### Real proofs (Docker)
```bash
compactc contracts/claim.compact build/claim-zk          # proving keys (~17 s, 285 MB)
docker run -d --name proof-server -p 127.0.0.1:6300:6300 midnightntwrk/proof-server:9.0.2
npm run prove                                            # one claim proof, ~16 s on an M5
```

### Preprod
Needs a Blockfrost Midnight Preprod project id in `.env` as `BLOCKFROST_PROJECT_ID`, the proving
keys above, and the proof server running.
```bash
npm run wallet -- --new     # test wallet + test Ethereum key into .env (gitignored)
npm run wallet              # sync (first time ~15 min), wait for faucet tNIGHT, register DUST
npm run deploy -- deployments/preprod-addresses.txt
npm run claim               # pays this wallet; a second run is rejected: already claimed
npm run claim -- --recipient mn_shield-addr_...   # pay another wallet (its shielded address)
npm run balance             # sync and print shielded address and balances
```
To pay a wallet other than the one submitting, give its shielded address: the reward coin is
encrypted to the recipient, and only the shielded address carries that key.

### Using the SDK
```js
import { Snapshot, campaignDomain, deployArgs, CLAIM_TYPES, claimInputs, witnesses } from './sdk/index.mjs';

const snapshot = await Snapshot.build(addresses);              // depth-20 tree, worker threads for big lists
const domain = campaignDomain({ name: 'My campaign', verifyingContract: '0x…' });
const args = deployArgs(snapshot, domain, 1000n);              // constructor arguments; 1000 per claim

// Holder side: sign in the Ethereum wallet, then build the circuit inputs.
const signature = await signer.signTypedData(domain, CLAIM_TYPES, { recipient: '0x' + coinPublicKeyHex });
const { recipient, sig, pk } = claimInputs(domain, recipientBytes, signature);
// Call the `claim` circuit with [recipient, sig, pk] and witnesses(snapshot);
// scripts/claim.ts shows the full Midnight.js call.
```

### Pinned versions
- Compact toolchain 0.37.0 (ledger 9), compact-runtime 0.22.0
- Midnight.js 6.0.0, Wallet SDK 2.0.1, proof server 9.0.2

### Layout
- `contracts/claim.compact` — private claim (EIP-712 + snapshot Merkle + nullifier + shielded payout)
- `contracts/spike.compact` — cost probes (keccak, address, ECDSA, EIP-712)
- `contracts/pure/pure.compact` — pure helpers used for the equivalence test
- `sdk/index.mjs` — snapshot tree, EIP-712 claim message, circuit inputs, witnesses
- `sdk/snapshot-worker.mjs` — worker thread for `Snapshot.build` on large address lists
- `test/claim.e2e.mjs` — end-to-end local claim test (valid, double, outsider, forged inputs, payout privacy)
- `test/snapshot.mjs` — snapshot root and paths match the runtime's Merkle tree
- `test/equiv.mjs` — Compact vs ethers equivalence test
- `scripts/prove-claim.mjs` — one real proof through the local proof server, with timing
- `scripts/wallet.ts`, `scripts/deploy.ts`, `scripts/claim.ts`, `scripts/balance.ts` — preprod wallet setup, deploy, claim, balance
- `deployments/` — preprod address lists and deployment records

### Docs
- [docs/PRIVACY.md](docs/PRIVACY.md) — what is and isn't hidden, and why
- [docs/GUIDE.ko.md](docs/GUIDE.ko.md) — 한국어 가이드
- [docs/SPIKE-REPORT.md](docs/SPIKE-REPORT.md) — week 1 (correctness, circuit sizes)
- [docs/WEEK2.md](docs/WEEK2.md) — week 2 (local end-to-end claim)
- [docs/WEEK3.md](docs/WEEK3.md) — week 3 (proof timing, shielded payout, preprod, snapshot speed)

## Built on
Midnight Compact standard library (`secp256k1EcdsaVerify`, `secp256k1EthereumAddress`, `keccak256`, `mintShieldedToken`).
All contract code and the SDK are written for this project; no third-party contract code is reused.

Reused code (Apache-2.0, from [midnight-examples](https://github.com/midnightntwrk/midnight-examples) `examples/token-transfers`):
- `scripts/lib/wallet.ts` — wallet build, sync, saved state, faucet/DUST wait (adapted; changes noted in the file header)
- `scripts/lib/network.ts` — the preprod config and provider wiring follow the example's `config.ts` / `providers.ts`

Libraries: Midnight.js 6.0.0, Wallet SDK 2.0.1, testkit-js 6.0.0, ethers 6.

## License
Apache-2.0. See [LICENSE](LICENSE).
