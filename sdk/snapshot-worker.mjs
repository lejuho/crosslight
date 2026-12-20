// Worker for Snapshot.build: hashes one chunk of a tree level.
import { parentPort } from 'node:worker_threads';
import { _hash } from './index.mjs';

parentPort.on('message', ({ kind, items }) => {
  parentPort.postMessage(kind === 'nodes'
    ? items.map(([l, r]) => _hash.nodeDigest(l, r))
    : items.map((a) => _hash.leafDigest(a)));
});
