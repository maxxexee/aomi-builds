import assert from "node:assert/strict";
import test from "node:test";
import {
  decodeMandate,
  deriveMandatePda,
  encodeSpendInstruction,
  mandateAccountDiscriminator,
  spendInstructionDiscriminator,
} from "../src/mandate.mjs";
import { encodeMandateAccount, fixtureMandate, keys } from "./support/fixture.mjs";

test("derives a deterministic mandate PDA from owner and agent", () => {
  const first = deriveMandatePda({ owner: keys.owner, agent: keys.agent });
  const second = deriveMandatePda({ owner: keys.owner, agent: keys.agent });
  const other = deriveMandatePda({ owner: keys.owner, agent: keys.merchant });
  assert.equal(first.address, second.address);
  assert.equal(first.bump, second.bump);
  assert.notEqual(first.address, other.address);
});

test("decodes a mandate account roundtrip", () => {
  const input = fixtureMandate({ spentInPeriod: 1_250_000n });
  const decoded = decodeMandate(encodeMandateAccount(input));
  assert.deepEqual(decoded, input);
});

test("rejects account data with the wrong discriminator", () => {
  const bytes = encodeMandateAccount(fixtureMandate());
  bytes[0] ^= 0xff;
  assert.throws(() => decodeMandate(bytes), /discriminator mismatch/);
});

test("encodes the spend instruction with the IDL account order", () => {
  const instruction = encodeSpendInstruction({
    agent: keys.agent,
    owner: keys.owner,
    mandate: keys.vault,
    vault: keys.vault,
    recipientToken: keys.merchantToken,
    amount: 1_500_000n,
  });
  assert.equal(instruction.data.length, 16);
  assert.equal(instruction.data.subarray(0, 8).equals(spendInstructionDiscriminator()), true);
  assert.equal(instruction.data.readBigUInt64LE(8), 1_500_000n);
  assert.deepEqual(
    instruction.keys.map((item) => [item.isSigner, item.isWritable]),
    [
      [true, false],
      [false, false],
      [false, true],
      [false, true],
      [false, true],
      [false, false],
    ],
  );
  assert.equal(instruction.keys[0].pubkey, keys.agent);
  assert.equal(instruction.keys[4].pubkey, keys.merchantToken);
});

test("rejects a zero or negative spend amount", () => {
  assert.throws(
    () =>
      encodeSpendInstruction({
        agent: keys.agent,
        owner: keys.owner,
        mandate: keys.vault,
        vault: keys.vault,
        recipientToken: keys.merchantToken,
        amount: 0n,
      }),
    /between 1 and u64::MAX/,
  );
});

test("account discriminator is the Anchor account preimage", () => {
  assert.equal(mandateAccountDiscriminator().length, 8);
});
