// The level-by-level Snapshot must give the same root and paths as the runtime's
// StateBoundedMerkleTree (which matches Compact's merkleTreePathRoot).
import * as rt from '@midnight-ntwrk/compact-runtime';
import { ethers } from 'ethers';
import { Snapshot, SNAPSHOT_DEPTH } from '../sdk/index.mjs';

let fail = 0;
const ok = (name, cond) => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name}`); if (!cond) fail++; };
const ADDR = new rt.CompactTypeBytes(20);
const PATH = new rt.CompactTypeMerkleTreePath(SNAPSHOT_DEPTH, ADDR);
const lv = (a) => ({ value: ADDR.toValue(a), alignment: ADDR.alignment() });
const show = (p) => JSON.stringify(p, (k, v) => (v instanceof Uint8Array ? ethers.hexlify(v) : typeof v === 'bigint' ? v.toString() : v));

function reference(addrs) {
  let t = new rt.StateBoundedMerkleTree(SNAPSHOT_DEPTH);
  addrs.forEach((a, i) => { t = t.update(BigInt(i), lv(ethers.getBytes(a))); });
  return t.rehash();
}

for (const n of [1, 2, 3, 7, 8, 33, 257]) {
  const addrs = Array.from({ length: n }, () => ethers.hexlify(ethers.randomBytes(20)));
  const s = new Snapshot(addrs), ref = reference(addrs);
  const refRoot = rt.CompactTypeMerkleTreeDigest.fromValue(ref.root().value).field;
  ok(`n=${n}: root matches runtime tree`, s.root().field === refRoot);
  const picks = [...new Set([0, n - 1, n >> 1])];
  ok(`n=${n}: paths match runtime tree (${picks.join(',')})`, picks.every((i) => {
    const a = ethers.getBytes(addrs[i]);
    return show(s.pathFor(a)) === show(PATH.fromValue(ref.pathForLeaf(BigInt(i), lv(a)).value));
  }));
}
{
  const addrs = Array.from({ length: 5000 }, () => ethers.hexlify(ethers.randomBytes(20)));
  const par = await Snapshot.build(addrs, { workers: 3 }), seq = new Snapshot(addrs);
  const a = ethers.getBytes(addrs[4321]);
  ok('parallel build (5000, 3 workers) matches sequential root and path',
    par.root().field === seq.root().field && show(par.pathFor(a)) === show(seq.pathFor(a)));
}
let empty = false; try { new Snapshot([]); } catch { empty = true; }
ok('empty snapshot rejected', empty);
let dup = false; try { new Snapshot(['0x' + '11'.repeat(20), '0x' + '11'.repeat(20)]); } catch { dup = true; }
ok('duplicate address rejected', dup);
ok('address not in snapshot has no path', new Snapshot(['0x' + '11'.repeat(20)]).pathFor(ethers.randomBytes(20)) === undefined);

console.log(fail ? `\n${fail} FAILED` : '\nALL PASS');
process.exit(fail ? 1 : 0);
