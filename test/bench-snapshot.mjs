import { ethers } from 'ethers';
import { Snapshot } from '../sdk/index.mjs';
for (const n of [1000, 10000, 100000]) {
  const addrs = Array.from({ length: n }, () => ethers.hexlify(ethers.randomBytes(20)));
  const t = Date.now(); const s = await Snapshot.build(addrs); s.root(); const t1 = Date.now();
  s.pathFor(ethers.getBytes(addrs[n - 1])); console.log(n, 'addresses: Snapshot.build', t1 - t, 'ms, path', Date.now() - t1, 'ms');
}
