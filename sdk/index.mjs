// Crosslight SDK (prototype). Off-chain helpers for the claim contract.
import * as rt from '@midnight-ntwrk/compact-runtime';
import { ethers } from 'ethers';

export const SNAPSHOT_DEPTH = 20;
const ADDR = new rt.CompactTypeBytes(20);
const leafValue = (addr) => ({ value: ADDR.toValue(addr), alignment: ADDR.alignment() });

/** Normalise "0xAbC..." into 20 raw bytes. */
export const addressBytes = (a) => ethers.getBytes(ethers.getAddress(a));

/**
 * Snapshot of eligible Ethereum addresses as a depth-20 Merkle tree, hashed exactly
 * like Compact's MerkleTree<20, Bytes<20>> so merkleTreePathRoot() matches in-circuit.
 */
export class Snapshot {
  constructor(addresses) {
    if (addresses.length > 2 ** SNAPSHOT_DEPTH) throw new Error('snapshot too large');
    this.leaves = addresses.map(addressBytes);
    this.index = new Map(this.leaves.map((l, i) => [ethers.hexlify(l), BigInt(i)]));
    let t = new rt.StateBoundedMerkleTree(SNAPSHOT_DEPTH);
    this.leaves.forEach((l, i) => { t = t.update(BigInt(i), leafValue(l)); });
    this.tree = t.rehash();
  }
  /** Root to pass to the contract constructor. */
  root() { return rt.CompactTypeMerkleTreeDigest.fromValue(this.tree.root().value); }
  /** Merkle path for an address, or undefined if it is not in the snapshot. */
  pathFor(addr) {
    const i = this.index.get(ethers.hexlify(addr));
    if (i === undefined) return undefined;
    const v = this.tree.pathForLeaf(i, leafValue(addr));
    return new rt.CompactTypeMerkleTreePath(SNAPSHOT_DEPTH, ADDR).fromValue(v.value);
  }
}

/** EIP-712 typed data a holder signs in MetaMask (eth_signTypedData_v4). */
export const CLAIM_TYPES = { Claim: [{ name: 'recipient', type: 'bytes32' }] };
export const claimTypeHash = () => ethers.id('Claim(bytes32 recipient)');
export const campaignDomain = ({ name, chainId = 1, verifyingContract }) =>
  ({ name, version: '1', chainId, verifyingContract });
export const domainSeparator = (domain) => ethers.TypedDataEncoder.hashDomain(domain);

/** Constructor arguments for contracts/claim.compact. */
export const deployArgs = (snapshot, domain) => [
  snapshot.root(),
  ethers.getBytes(domainSeparator(domain)),
  ethers.getBytes(claimTypeHash()),
  ethers.getBytes('0x1901'),
];

/** Turn a wallet signature into the circuit's (sig, pk) inputs. Recovers the public key. */
export function claimInputs(domain, recipient, signature) {
  const digest = ethers.TypedDataEncoder.hash(domain, CLAIM_TYPES, { recipient: ethers.hexlify(recipient) });
  const pub = ethers.getBytes(ethers.SigningKey.recoverPublicKey(digest, signature)); // 0x04||X||Y
  const s = ethers.Signature.from(signature);
  return {
    recipient: ethers.getBytes(recipient),
    sig: { r: BigInt(s.r), s: BigInt(s.s) },
    pk: { x: BigInt(ethers.hexlify(pub.slice(1, 33))), y: BigInt(ethers.hexlify(pub.slice(33))), identity: false },
    address: ethers.computeAddress(ethers.hexlify(pub)),
  };
}

/** Witnesses for the claim contract, backed by a Snapshot. */
export const witnesses = (snapshot) => ({
  snapshotPath: (ctx, addr) => {
    const p = snapshot.pathFor(addr);
    if (!p) throw new Error('address not in snapshot');
    return [ctx.privateState, p];
  },
});
