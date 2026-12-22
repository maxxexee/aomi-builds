// Shared fixtures for the Mandate Aomi gate tests.

import { PublicKey } from "@solana/web3.js";
import { mandateAccountDiscriminator } from "../../src/mandate.mjs";

export const NOW = 1_700_000_000;

function key(byte) {
  return new PublicKey(Buffer.alloc(32, byte)).toBase58();
}

export const keys = {
  owner: key(1),
  agent: key(2),
  mint: key(3),
  merchant: key(4),
  merchantToken: key(5),
  otherRecipient: key(6),
  otherToken: key(7),
  unlistedRecipient: key(8),
  unlistedToken: key(9),
  wrongMint: key(10),
  wrongMintToken: key(11),
  vault: key(12),
};

export function fixtureMandate(overrides = {}) {
  return {
    owner: keys.owner,
    agent: keys.agent,
    mint: keys.mint,
    perPaymentCap: 2_000_000n,
    periodCap: 5_000_000n,
    periodSeconds: 86_400,
    periodStart: NOW - 3_600,
    spentInPeriod: 0n,
    expiresAt: NOW + 7 * 86_400,
    allowlist: [keys.merchant, keys.otherRecipient],
    ...overrides,
  };
}

export function encodeMandateAccount(mandate) {
  const allowlist = Buffer.concat(mandate.allowlist.map((address) => new PublicKey(address).toBuffer()));
  const fixed = Buffer.alloc(8 + 32 * 3 + 8 * 6 + 4);
  let offset = 0;
  mandateAccountDiscriminator().copy(fixed, offset);
  offset += 8;
  for (const address of [mandate.owner, mandate.agent, mandate.mint]) {
    new PublicKey(address).toBuffer().copy(fixed, offset);
    offset += 32;
  }
  fixed.writeBigUInt64LE(mandate.perPaymentCap, offset);
  offset += 8;
  fixed.writeBigUInt64LE(mandate.periodCap, offset);
  offset += 8;
  fixed.writeBigInt64LE(BigInt(mandate.periodSeconds), offset);
  offset += 8;
  fixed.writeBigInt64LE(BigInt(mandate.periodStart), offset);
  offset += 8;
  fixed.writeBigUInt64LE(mandate.spentInPeriod, offset);
  offset += 8;
  fixed.writeBigInt64LE(BigInt(mandate.expiresAt), offset);
  offset += 8;
  fixed.writeUInt32LE(mandate.allowlist.length, offset);
  return Buffer.concat([fixed, allowlist]);
}

function withUnsignedLength(data, amount) {
  const buffer = Buffer.alloc(1 + 8);
  buffer[0] = data;
  buffer.writeBigUInt64LE(amount, 1);
  return buffer;
}

function instruction(programId, accountKeys, data) {
  return {
    program_id: programId,
    accounts: accountKeys.map((pubkey) => ({ pubkey, is_signer: false, is_writable: true })),
    data_base64: data.toString("base64"),
  };
}

export function splTransferIx({ source, destination, authority, amount }) {
  return instruction(
    "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
    [source, destination, authority],
    withUnsignedLength(3, amount),
  );
}

export function splTransferCheckedIx({ source, mint, destination, authority, amount }) {
  const data = Buffer.alloc(1 + 8 + 1);
  data[0] = 12;
  data.writeBigUInt64LE(amount, 1);
  data[9] = 6;
  return instruction("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", [source, mint, destination, authority], data);
}

export function systemTransferIx({ source, destination, lamports }) {
  const data = Buffer.alloc(4 + 8);
  data.writeUInt32LE(2, 0);
  data.writeBigUInt64LE(lamports, 4);
  return instruction("11111111111111111111111111111111", [source, destination], data);
}

export function computeBudgetIx() {
  return instruction("ComputeBudget111111111111111111111111111111", [], Buffer.from([2, 0, 0, 0]));
}

export function unknownProgramIx() {
  return instruction(keys.wrongMint, [], Buffer.from([1, 2, 3]));
}

export function executeSvmRequest(instructions) {
  return { type: "execute_svm", transactions: [{ instructions }] };
}

export function tokenAccountResolver() {
  const accounts = new Map([
    [keys.merchantToken, { owner: keys.merchant, mint: keys.mint }],
    [keys.otherToken, { owner: keys.otherRecipient, mint: keys.mint }],
    [keys.unlistedToken, { owner: keys.unlistedRecipient, mint: keys.mint }],
    [keys.wrongMintToken, { owner: keys.merchant, mint: keys.wrongMint }],
  ]);
  return async (tokenAccount) => {
    const found = accounts.get(tokenAccount);
    if (!found) throw new Error(`unknown token account ${tokenAccount}`);
    return found;
  };
}
