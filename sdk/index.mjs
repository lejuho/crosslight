// Crosslight SDK (prototype). Off-chain helpers for the claim contract.
import * as rt from '@midnight-ntwrk/compact-runtime';
import { ethers } from 'ethers';

export const SNAPSHOT_DEPTH = 20;
const ADDR = new rt.CompactTypeBytes(20);
const leafValue = (addr) => ({ value: ADDR.toValue(addr), alignment: ADDR.alignment() });

/** Normalise "0xAbC..." into 20 raw bytes. */
export const addressBytes = (a) => ethers.getBytes(ethers.getAddress(a));

const FIELD = rt.CompactTypeField;
const PAIR = new rt.CompactTypeVector(2, FIELD);
const PATH = new rt.CompactTypeMerkleTreePath(SNAPSHOT_DEPTH, ADDR);
const B32 = new rt.CompactTypeBytes(32);
/** Leaf and node digests, as merkleTreePathRoot computes them in-circuit. */
const leafDigest = (addr) => rt.degradeToTransient(B32.fromValue(rt.leafHash(leafValue(addr)).value));
const nodeDigest = (l, r) => rt.transientHash(PAIR, [l, r]);
/**
 * Digests of empty subtrees at each level, read from the runtime's own tree (the siblings of the
 * only leaf in a one-leaf tree are exactly the empty subtrees), so they are never hard-coded.
 */
let EMPTY;
const emptyDigests = () => {
  if (!EMPTY) {
    const z = new Uint8Array(20);
    const t = new rt.StateBoundedMerkleTree(SNAPSHOT_DEPTH).update(0n, leafValue(z)).rehash();
    EMPTY = PATH.fromValue(t.pathForLeaf(0n, leafValue(z)).value).path.map((e) => e.sibling.field);
  }
  return EMPTY;
};

/**
 * Snapshot of eligible Ethereum addresses as a depth-20 Merkle tree, hashed exactly
 * like Compact's MerkleTree<20, Bytes<20>> so merkleTreePathRoot() matches in-circuit.
 * Built level by level (one leaf hash and about one node hash per address); test/snapshot.mjs pins the root and
 * paths to the runtime's StateBoundedMerkleTree.
 */
export class Snapshot {
  /** Synchronous build on the calling thread. For large lists prefer `await Snapshot.build(...)`. */
  constructor(addresses, levels) {
    if (addresses.length === 0) throw new Error('empty snapshot');
    if (addresses.length > 2 ** SNAPSHOT_DEPTH) throw new Error('snapshot too large');
    this.leaves = addresses.map(addressBytes);
    this.index = new Map(this.leaves.map((l, i) => [ethers.hexlify(l), BigInt(i)]));
    if (this.index.size !== this.leaves.length) throw new Error('duplicate address in snapshot');
    this.levels = levels ?? buildLevels(this.leaves.map(leafDigest), (pairs) => pairs.map(([l, r]) => nodeDigest(l, r)));
  }
  /**
   * Same tree, with each level's hashes spread over worker threads (Node only).
   * Node hashing is ~0.17 ms per call, so this is what keeps 100k+ snapshots fast.
   */
  static async build(addresses, { workers } = {}) {
    if (addresses.length < 4096) return new Snapshot(addresses);
    const { Worker } = await import('node:worker_threads');
    const os = await import('node:os');
    const n = Math.max(1, workers ?? os.availableParallelism() - 1);
    const pool = Array.from({ length: n }, () => new Worker(new URL('./snapshot-worker.mjs', import.meta.url)));
    const run = (w, msg) => new Promise((res, rej) => { w.once('message', res); w.once('error', rej); w.postMessage(msg); });
    const parallel = async (items, kind) => {
      if (items.length < 1024) return kind === 'nodes' ? items.map(([l, r]) => nodeDigest(l, r)) : items.map(leafDigest);
      const size = Math.ceil(items.length / n);
      const parts = await Promise.all(pool.map((w, i) => run(w, { kind, items: items.slice(i * size, (i + 1) * size) })));
      return parts.flat();
    };
    try {
      const leaves = addresses.map(addressBytes);
      const levels = [await parallel(leaves, 'leaves')];
      for (let k = 0; k < SNAPSHOT_DEPTH; k++) levels.push(await parallel(pairUp(levels[k], k), 'nodes'));
      return new Snapshot(addresses, levels);
    } finally {
      await Promise.all(pool.map((w) => w.terminate()));
    }
  }
  /** Root to pass to the contract constructor. */
  root() { return { field: this.levels[SNAPSHOT_DEPTH][0] }; }
  /** Merkle path for an address, or undefined if it is not in the snapshot. */
  pathFor(addr) {
    const idx = this.index.get(ethers.hexlify(addr));
    if (idx === undefined) return undefined;
    const empty = emptyDigests();
    let i = Number(idx);
    const path = [];
    for (let k = 0; k < SNAPSHOT_DEPTH; k++, i >>= 1) {
      path.push({ sibling: { field: this.levels[k][i ^ 1] ?? empty[k] }, goes_left: (i & 1) === 0 });
    }
    return { leaf: Uint8Array.from(addr), path };
  }
}

/** Level 0 = leaf digests; each next level hashes pairs, padding with the empty subtree digest. */
function buildLevels(leafDigests, hashPairs) {
  const levels = [leafDigests];
  for (let k = 0; k < SNAPSHOT_DEPTH; k++) levels.push(hashPairs(pairUp(levels[k], k)));
  return levels;
}
function pairUp(cur, k) {
  const empty = emptyDigests()[k], pairs = new Array(Math.ceil(cur.length / 2));
  for (let j = 0; j < pairs.length; j++) pairs[j] = [cur[2 * j], cur[2 * j + 1] ?? empty];
  return pairs;
}

/** @internal used by snapshot-worker.mjs */
export const _hash = { leafDigest, nodeDigest };

/** EIP-712 typed data a holder signs in MetaMask (eth_signTypedData_v4). */
export const CLAIM_TYPES = { Claim: [{ name: 'recipient', type: 'bytes32' }] };
export const claimTypeHash = () => ethers.id('Claim(bytes32 recipient)');
export const campaignDomain = ({ name, chainId = 1, verifyingContract }) =>
  ({ name, version: '1', chainId, verifyingContract });
export const domainSeparator = (domain) => ethers.TypedDataEncoder.hashDomain(domain);

/** Constructor arguments for contracts/claim.compact. `amount`: fixed shielded payout per claim. */
export const deployArgs = (snapshot, domain, amount) => {
  if (typeof amount !== 'bigint' || amount <= 0n || amount >= 2n ** 64n) throw new Error('amount must be a bigint in 1..2^64-1');
  return [
    snapshot.root(),
    ethers.getBytes(domainSeparator(domain)),
    ethers.getBytes(claimTypeHash()),
    ethers.getBytes('0x1901'),
    amount,
  ];
};

/**
 * Turn a wallet signature into the circuit's (recipient, sig, pk) inputs. Recovers the public key.
 * `recipient`: the 32 bytes of the Midnight Zswap coin public key to be paid, the same bytes
 * signed as `bytes32 recipient` in the EIP-712 message.
 */
export function claimInputs(domain, recipient, signature) {
  const digest = ethers.TypedDataEncoder.hash(domain, CLAIM_TYPES, { recipient: ethers.hexlify(recipient) });
  const pub = ethers.getBytes(ethers.SigningKey.recoverPublicKey(digest, signature)); // 0x04||X||Y
  const s = ethers.Signature.from(signature);
  return {
    recipient: { bytes: ethers.getBytes(recipient) },
    sig: { r: BigInt(s.r), s: BigInt(s.s) },
    pk: { x: BigInt(ethers.hexlify(pub.slice(1, 33))), y: BigInt(ethers.hexlify(pub.slice(33))), identity: false },
    address: ethers.computeAddress(ethers.hexlify(pub)),
  };
}

/**
 * Witnesses for the claim contract, backed by a Snapshot. `coinSalt` must stay secret and
 * random: it hides the payout coin's nonce, so its commitment can't be matched to a public key.
 */
export const witnesses = (snapshot, { coinSalt = () => crypto.getRandomValues(new Uint8Array(32)) } = {}) => ({
  snapshotPath: (ctx, addr) => {
    const p = snapshot.pathFor(addr);
    if (!p) throw new Error('address not in snapshot');
    return [ctx.privateState, p];
  },
  coinSalt: (ctx) => [ctx.privateState, coinSalt()],
});

/** Shielded token domain separator of a campaign's payout (mirrors the contract constructor). */
export const rewardDomainSep = (domain) => {
  const T = new rt.CompactTypeVector(2, new rt.CompactTypeBytes(32));
  const tag = new Uint8Array(32); tag.set(new TextEncoder().encode('crosslight:reward:v1'));
  return rt.persistentHash(T, [tag, ethers.getBytes(domainSeparator(domain))]);
};
