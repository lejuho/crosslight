# What Crosslight hides, and what it doesn't

Crosslight lets someone who holds an eligible Ethereum address claim a reward on Midnight. The
claim proves three things in zero knowledge: the holder signed for this campaign, their address
is in the snapshot, and it hasn't claimed before. This page lists what that does and doesn't keep
private. It describes the code in this repository as of week 3, which is not audited.

## Short version
- **Public:** the list of eligible addresses, **which of them have claimed**, and when.
- **Private:** **who receives the reward on Midnight**, and the reward coin itself.
- So Crosslight separates an Ethereum identity from a Midnight identity. It does not hide
  that an Ethereum address took part.

## Public (anyone can see)
| what | why |
|---|---|
| The eligible address list | The dApp publishes it so holders can build their Merkle path. The contract stores only its root, but the list has to be shared to be useful. |
| Which listed addresses have claimed | The nullifier is a hash of the address and the campaign. The list is public, so anyone can compute every address's nullifier and look it up in the contract's `claimed` set. |
| Which claim transaction belongs to which address | Each claim transaction adds one nullifier, so the same lookup tells which transaction came from which address. |
| When each claim happened, and how many there have been | Claims are ordinary transactions. |
| The reward token and the amount per claim | Fixed per campaign, set at deploy. Because every claim pays the same amount, the amount can't single out a claimer. |

## Private (not on chain)
| what | how |
|---|---|
| The Midnight wallet that receives the reward | The recipient key is a private circuit input. Only a commitment to the reward coin is published, and its nonce mixes in a private random salt, so nobody can test candidate keys against it (see WEEK3.md, "Design finding"). |
| The reward coin after the claim | It is a shielded coin, encrypted to the recipient. Spending it later is a normal shielded transaction. |
| The holder's signature and public key | Private inputs; the circuit checks them and discloses only the nullifier. |
| The Merkle path | Supplied by a private witness. |

Tests in `test/claim.e2e.mjs` check that the recipient, the coin nonce and the Ethereum address
are not in the public transcript or the ledger.

## Who else learns something
- **Whoever submits the claim.** The submitting wallet builds the proof, so it sees the signature
  (and so the Ethereum address) and the recipient. If a holder submits from their own wallet,
  nobody else learns anything. If a relayer or a dApp server submits for them, **that relayer can
  link the Ethereum address to the recipient wallet**, even though the chain can't.
- **The payer needs the recipient's shielded address.** Paying a wallet other than the submitter
  needs the recipient's encryption key, which only the shielded address (`mn_shield-addr_…`)
  carries. Whoever is given that address can recognise it again later.
- **The dApp that writes the snapshot** decides who is eligible, and could make a list with one
  address to single someone out. The contract stores only the root, so holders should check the
  published list (its size, and that it matches the root) before claiming.

## Patterns that can still link people
- **Timing.** If a claim lands and a new wallet first spends the campaign token minutes later,
  the two can be connected by timing. Waiting, and claiming to a wallet that has other activity,
  helps.
- **Small lists.** If only a few addresses are eligible, knowing that one of them received the
  token says a lot. Larger snapshots hide better.
- **Reusing a recipient.** Paying the same wallet from several campaigns links those claims to
  each other, though not on chain to the Ethereum addresses.

## Why "which addresses claimed" is public, and what would fix it
The double-claim check needs a value that is the same every time the same address claims. It
can't come from the signature: an ECDSA signature can be re-made with a new nonce, or flipped to
its high-s twin, and both verify, so a signature-based nullifier would allow double claims
(WEEK2.md, "Design finding"). Hashing the address works, but anyone with the public list can
compute the same hash.

The fix is a nullifier that is deterministic, tied to the private key, and checkable without
revealing the address, such as **PLUME (ERC-7524)**. A holder's wallet would compute it from
their key; the circuit would check it; and nobody could compute it from the address list. Most
wallets don't offer PLUME today, so Crosslight uses the address hash and documents the leak.

## Out of scope
- Not audited. Test values only.
- Network-level privacy (IP addresses seen by the node or indexer you connect to) is not
  covered here.
