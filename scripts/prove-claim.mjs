// Prove one `claim` call with a local proof server (no network, no wallet).
// Runs the circuit locally, then sends the proof preimage with the real keys to the proof server,
// the same way @midnightntwrk/midnight-js-http-client-proof-provider does.
//
//   npx compactc contracts/claim.compact build/claim-zk     # keys (no --skip-zk)
//   docker run -d --name proof-server -p 127.0.0.1:6300:6300 midnightntwrk/proof-server:9.0.2
//   node scripts/prove-claim.mjs [snapshotSize]
import { readFile } from 'node:fs/promises';
import * as rt from '@midnight-ntwrk/compact-runtime';
import { createProvingPayload, createCheckPayload, parseCheckResult } from '@midnightntwrk/midnight-js-protocol/v9';
import { ethers } from 'ethers';
import { Contract } from '../build/claim-zk/contract/index.js';
import { Snapshot, campaignDomain, CLAIM_TYPES, deployArgs, claimInputs, witnesses } from '../sdk/index.mjs';

const URL_ = process.env.PROOF_SERVER ?? 'http://127.0.0.1:6300';
const DIR = new URL('../build/claim-zk/', import.meta.url);
const n = Number(process.argv[2] ?? 1000);

// --- one claim, executed locally
const holders = Array.from({ length: n }, () => ethers.Wallet.createRandom());
const snapshot = await Snapshot.build(holders.map((w) => w.address));
const domain = campaignDomain({ name: 'Crosslight proof timing', verifyingContract: '0x' + 'cc'.repeat(20) });
const coinPk = '00'.repeat(32);
const address = rt.sampleContractAddress();
const contract = new Contract(witnesses(snapshot));
const init = await contract.initialState(rt.createConstructorContext({}, coinPk), ...deployArgs(snapshot, domain, 1000n));
const recipient = ethers.randomBytes(32);
const holder = holders[n >> 1];
const inp = claimInputs(domain, recipient, await holder.signTypedData(domain, CLAIM_TYPES, { recipient: ethers.hexlify(recipient) }));
const ctx = rt.createCircuitContext({ circuitId: 'claim', contractAddress: address, coinPublicKeyOrZswapState: coinPk, contractState: init.currentContractState, privateState: {} });
const res = await contract.circuits.claim(ctx, inp.recipient, inp.sig, inp.pk);
const pd = res.context.callProofDataTrace.at(-1);
const preimage = rt.proofDataIntoSerializedPreimage(pd.input, pd.output, pd.publicTranscript, pd.privateTranscriptOutputs, 'claim');

const keyMaterial = {
  proverKey: new Uint8Array(await readFile(new URL('keys/claim.prover', DIR))),
  verifierKey: new Uint8Array(await readFile(new URL('keys/claim.verifier', DIR))),
  ir: new Uint8Array(await readFile(new URL('zkir/claim.bzkir', DIR))),
};

async function post(path, body) {
  const r = await fetch(URL_ + path, { method: 'POST', body, headers: { 'Content-Type': 'application/octet-stream' } });
  if (!r.ok) throw new Error(`${path}: HTTP ${r.status} ${await r.text()}`);
  return new Uint8Array(await r.arrayBuffer());
}

console.log(`snapshot ${n} addresses, preimage ${preimage.length} bytes, prover key ${(keyMaterial.proverKey.length / 1e6).toFixed(1)} MB`);
let t = performance.now();
const check = parseCheckResult(await post('/check', createCheckPayload(preimage, keyMaterial.ir)));
console.log(`check: ok in ${((performance.now() - t) / 1000).toFixed(2)} s (${check.length} witness slots)`);

t = performance.now();
const proof = await post('/prove', createProvingPayload(preimage, undefined, keyMaterial));
const secs = (performance.now() - t) / 1000;
console.log(`prove: ${proof.length} bytes in ${secs.toFixed(2)} s`);
console.log(JSON.stringify({ n, proveSeconds: +secs.toFixed(2), proofBytes: proof.length }));
