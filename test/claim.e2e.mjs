// End-to-end local run of contracts/claim.compact (no network, no proofs):
// real EIP-712 signatures from ethers wallets, a JS-built snapshot tree, in-circuit checks.
import * as rt from '@midnight-ntwrk/compact-runtime';
import { ethers } from 'ethers';
import { Contract, ledger } from '../build/claim/contract/index.js';
import { Snapshot, campaignDomain, CLAIM_TYPES, deployArgs, claimInputs, witnesses } from '../sdk/index.mjs';

let fail = 0;
const ok = (name, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'} ${name} ${extra}`); if (!cond) fail++; };
async function expectReject(name, fn, msg) {
  try { await fn(); ok(name, false, '(accepted)'); }
  catch (e) { ok(name, String(e.message ?? e).includes(msg), `(${String(e.message ?? e).split('\n')[0].slice(0, 70)})`); }
}

// --- snapshot of 50 eligible wallets + 1 outsider
const holders = Array.from({ length: 50 }, () => ethers.Wallet.createRandom());
const outsider = ethers.Wallet.createRandom();
const snapshot = new Snapshot(holders.map((w) => w.address));
const domain = campaignDomain({ name: 'Crosslight test campaign', verifyingContract: '0x' + 'cc'.repeat(20) });

// --- deploy locally
const coinPk = rt.sampleCoinPublicKey?.() ?? '00'.repeat(32);
const address = rt.sampleContractAddress();
const contract = new Contract(witnesses(snapshot));
const init = await contract.initialState(rt.createConstructorContext({}, coinPk), ...deployArgs(snapshot, domain));
let state = init.currentContractState;
ok('deploy: root stored', ledger(state.data ?? state).snapshotRoot.field === snapshot.root().field);

async function claim(wallet, recipient, { domainOverride, sigOverride } = {}) {
  const value = { recipient: ethers.hexlify(recipient) };
  const signature = sigOverride ?? await wallet.signTypedData(domainOverride ?? domain, CLAIM_TYPES, value);
  const inp = claimInputs(domainOverride ?? domain, recipient, signature);
  const ctx = rt.createCircuitContext({ circuitId: 'claim', contractAddress: address, coinPublicKeyOrZswapState: coinPk, contractState: state, privateState: {} });
  const res = await contract.circuits.claim(ctx, inp.recipient, inp.sig, inp.pk);
  state = res.context.currentQueryContext?.state ?? res.context.callContext?.currentQueryContext?.state ?? state;
  return res;
}
const L = () => ledger(state.state ?? state.data ?? state);

const r1 = ethers.randomBytes(32);
await claim(holders[7], r1);
ok('holder #7 claims', L().claimed.size() === 1n);
await claim(holders[42], ethers.randomBytes(32));
ok('holder #42 claims', L().claimed.size() === 2n);

await expectReject('same address twice (new recipient)', () => claim(holders[7], ethers.randomBytes(32)), 'already claimed');
await expectReject('outsider not in snapshot', () => claim(outsider, ethers.randomBytes(32)), 'address not in snapshot');
const otherDomain = campaignDomain({ name: 'Some other dApp', verifyingContract: '0x' + 'dd'.repeat(20) });
await expectReject('signature for another campaign', async () => {
  const sig = await holders[3].signTypedData(otherDomain, CLAIM_TYPES, { recipient: ethers.hexlify(r1) });
  // claimInputs recovers a key from this campaign's digest -> a random key, not holder #3
  return claim(holders[3], r1, { sigOverride: sig });
}, 'not in snapshot');
await expectReject('recipient swapped after signing', async () => {
  const sig = await holders[5].signTypedData(domain, CLAIM_TYPES, { recipient: ethers.hexlify(r1) });
  const inp = claimInputs(domain, r1, sig);
  const ctx = rt.createCircuitContext({ circuitId: 'claim', contractAddress: address, coinPublicKeyOrZswapState: coinPk, contractState: state, privateState: {} });
  return contract.circuits.claim(ctx, ethers.randomBytes(32), inp.sig, inp.pk);
}, 'bad signature');
await expectReject('high-s twin of a used signature still blocked', async () => {
  const sig = ethers.Signature.from(await holders[7].signTypedData(domain, CLAIM_TYPES, { recipient: ethers.hexlify(r1) }));
  const N = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;
  const inp = claimInputs(domain, r1, sig.serialized);
  const ctx = rt.createCircuitContext({ circuitId: 'claim', contractAddress: address, coinPublicKeyOrZswapState: coinPk, contractState: state, privateState: {} });
  return contract.circuits.claim(ctx, inp.recipient, { r: inp.sig.r, s: N - inp.sig.s }, inp.pk);
}, 'already claimed');
// malicious prover: witness lies about the path (checked in-circuit, not just in JS)
async function claimWithWitness(w, wallet) {
  const c = new Contract(w);
  const rcp = ethers.randomBytes(32);
  const inp = claimInputs(domain, rcp, await wallet.signTypedData(domain, CLAIM_TYPES, { recipient: ethers.hexlify(rcp) }));
  const ctx = rt.createCircuitContext({ circuitId: 'claim', contractAddress: address, coinPublicKeyOrZswapState: coinPk, contractState: state, privateState: {} });
  return c.circuits.claim(ctx, inp.recipient, inp.sig, inp.pk);
}
const holderPath = snapshot.pathFor(ethers.getBytes(holders[9].address));
await expectReject('outsider borrows a holder\'s path', () => claimWithWitness({ snapshotPath: (ctx) => [ctx.privateState, holderPath] }, outsider), 'path leaf mismatch');
const fake = new Snapshot([...holders.map((w) => w.address), outsider.address]);
await expectReject('outsider uses a path from a forged snapshot', () => claimWithWitness({ snapshotPath: (ctx, a) => [ctx.privateState, fake.pathFor(a)] }, outsider), 'not in snapshot');

ok('ledger never stores addresses or recipients', !JSON.stringify([...L().claimed].map(ethers.hexlify)).includes(holders[7].address.slice(2).toLowerCase()));

console.log(fail ? `\n${fail} FAILED` : '\nALL PASS');
process.exit(fail ? 1 : 0);
