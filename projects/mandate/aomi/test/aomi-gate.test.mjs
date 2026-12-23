import assert from "node:assert/strict";
import test from "node:test";
import { attachHandlers, createReport } from "../src/aomi-gate.mjs";
import { MANDATE_PROGRAM_ID } from "../src/mandate.mjs";
import {
  NOW,
  executeSvmRequest,
  fixtureMandate,
  keys,
  splTransferIx,
  tokenAccountResolver,
} from "./support/fixture.mjs";

function fakeRun({ rejectError = null } = {}) {
  const handlers = new Map();
  const rejectedCommits = [];
  const rejectedActions = [];
  return {
    rejectedCommits,
    rejectedActions,
    run: {
      on(event, handler) {
        handlers.set(event, handler);
      },
      session: {
        commits: {
          async reject(id) {
            if (rejectError) throw rejectError;
            rejectedCommits.push(id);
          },
        },
      },
      async reject(id, reason) {
        rejectedActions.push({ id, reason });
      },
      emit(event, payload) {
        handlers.get(event)?.(payload);
      },
    },
  };
}

function setup(options = {}) {
  const report = createReport({ prompt: "pay", mandateAddress: keys.vault, vault: keys.vault });
  const fake = fakeRun(options);
  const checks = attachHandlers({
    run: fake.run,
    report,
    mandate: fixtureMandate(),
    vault: keys.vault,
    now: NOW,
    resolveTokenAccount: tokenAccountResolver(),
  });
  return { report, fake, checks };
}

function commit(id, amount, state = "needs_signature") {
  return {
    commit_id: id,
    state,
    review: {
      request: executeSvmRequest([
        splTransferIx({ source: keys.vault, destination: keys.merchantToken, authority: keys.agent, amount }),
      ]),
    },
  };
}

test("allows a commit and builds the spend route", async () => {
  const { report, fake, checks } = setup();
  fake.run.emit("commit", commit("c1", 1_500_000n));
  await Promise.all(checks);
  assert.equal(report.commitsSeen, 1);
  assert.deepEqual(report.pendingCommits, ["c1"]);
  assert.equal(report.route.length, 1);
  assert.equal(report.route[0].programId, MANDATE_PROGRAM_ID);
  assert.equal(report.route[0].keys[0].pubkey, keys.agent);
  assert.deepEqual(fake.rejectedCommits, []);
  assert.deepEqual(report.rejectedCommits, []);
});

test("blocks a commit and rejects it on the Aomi session", async () => {
  const { report, fake, checks } = setup();
  fake.run.emit("commit", commit("c2", 2_500_000n));
  await Promise.all(checks);
  assert.equal(report.commitsSeen, 1);
  assert.deepEqual(fake.rejectedCommits, ["c2"]);
  assert.equal(report.rejectedCommits.length, 1);
  assert.equal(report.rejectedCommits[0].id, "c2");
  assert.equal(report.rejectedCommits[0].code, "CapExceeded");
  assert.match(report.rejectedCommits[0].reason, /Mandate blocked c2: CapExceeded/);
  assert.deepEqual(report.pendingCommits, []);
  assert.deepEqual(report.route, []);
});

test("blocks a pending action and rejects it on the Aomi run", async () => {
  const { report, fake, checks } = setup();
  const request = executeSvmRequest([
    splTransferIx({ source: keys.vault, destination: keys.unlistedToken, authority: keys.agent, amount: 1n }),
  ]);
  fake.run.emit("action", { id: "a1", state: "pending", request });
  await Promise.all(checks);
  assert.equal(report.commitsSeen, 1);
  assert.deepEqual(fake.rejectedCommits, []);
  assert.equal(fake.rejectedActions.length, 1);
  assert.equal(fake.rejectedActions[0].id, "a1");
  assert.match(fake.rejectedActions[0].reason, /Mandate blocked a1: NotAllowlisted/);
  assert.equal(report.rejectedCommits[0].code, "NotAllowlisted");
  assert.deepEqual(report.route, []);
});

test("ignores commits and actions that are not waiting", async () => {
  const { report, fake, checks } = setup();
  fake.run.emit("commit", commit("c3", 1_000_000n, "confirmed"));
  fake.run.emit("action", { id: "a2", state: "done", request: executeSvmRequest([]) });
  await Promise.all(checks);
  assert.equal(report.commitsSeen, 0);
  assert.deepEqual(report.pendingCommits, []);
  assert.deepEqual(report.rejectedCommits, []);
});

test("records a reject error without adding to rejected commits", async () => {
  const { report, fake, checks } = setup({ rejectError: new Error("session closed") });
  fake.run.emit("commit", commit("c4", 2_500_000n));
  await Promise.all(checks);
  assert.equal(report.commitsSeen, 1);
  assert.deepEqual(report.rejectedCommits, []);
  assert.deepEqual(report.errors, ["Error: session closed"]);
});

test("combines commit legs into one request", async () => {
  const { report, fake, checks } = setup();
  fake.run.emit("commit", {
    commit_id: "c5",
    state: "needs_signature",
    review: {
      request: executeSvmRequest([
        splTransferIx({
          source: keys.vault,
          destination: keys.merchantToken,
          authority: keys.agent,
          amount: 2_000_000n,
        }),
      ]),
      legs: [
        executeSvmRequest([
          splTransferIx({
            source: keys.vault,
            destination: keys.otherToken,
            authority: keys.agent,
            amount: 3_000_000n,
          }),
        ]),
      ],
    },
  });
  await Promise.all(checks);
  assert.equal(report.commitsSeen, 1);
  assert.deepEqual(report.pendingCommits, []);
  assert.equal(report.rejectedCommits[0].code, "CapExceeded");
  assert.deepEqual(report.route, []);
});
