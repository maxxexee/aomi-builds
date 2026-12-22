// Mandate account decoding, PDA derivation, and spend instruction encoding.
//
// Field order and account metas come from programs/mandate/src/state.rs,
// programs/mandate/src/instructions/spend.rs, and target/idl/mandate.json.

import crypto from "node:crypto";
import { PublicKey } from "@solana/web3.js";

export const MANDATE_PROGRAM_ID = "9izrkU3aCb3KxAcfzErm91GCSnyFEsqTkQHgKWb4hTYN";
export const MANDATE_SEED = "mandate";
export const TOKEN_PROGRAM_ID = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";

const U64_MAX = (1n << 64n) - 1n;

function anchorDiscriminator(preimage) {
  return crypto.createHash("sha256").update(preimage).digest().subarray(0, 8);
}

export function mandateAccountDiscriminator() {
  return anchorDiscriminator("account:Mandate");
}

export function spendInstructionDiscriminator() {
  return anchorDiscriminator("global:spend");
}

/**
 * Derive the mandate PDA for an owner and an agent.
 *
 * @param {object} input
 * @param {string} input.owner Owner wallet address.
 * @param {string} input.agent Agent wallet address.
 * @param {string} [input.programId] Mandate program id.
 * @returns {{address: string, bump: number}}
 */
export function deriveMandatePda({ owner, agent, programId = MANDATE_PROGRAM_ID }) {
  const [address, bump] = PublicKey.findProgramAddressSync(
    [Buffer.from(MANDATE_SEED), new PublicKey(owner).toBuffer(), new PublicKey(agent).toBuffer()],
    new PublicKey(programId),
  );
  return { address: address.toBase58(), bump };
}

/**
 * Decode a Mandate account from raw account data.
 *
 * @param {Uint8Array|Buffer} data Account data returned by getAccountInfo.
 * @returns {object} Mandate fields with bigint caps and number timestamps.
 */
export function decodeMandate(data) {
  const buffer = Buffer.from(data);
  if (buffer.length < 8 + 32 * 3 + 8 * 6 + 4) {
    throw new Error(`mandate account data is too short: ${buffer.length} bytes`);
  }
  const discriminator = mandateAccountDiscriminator();
  if (!buffer.subarray(0, 8).equals(discriminator)) {
    throw new Error("account data is not a Mandate account (discriminator mismatch)");
  }

  let offset = 8;
  const readPubkey = () => {
    const value = new PublicKey(buffer.subarray(offset, offset + 32)).toBase58();
    offset += 32;
    return value;
  };
  const owner = readPubkey();
  const agent = readPubkey();
  const mint = readPubkey();
  const perPaymentCap = buffer.readBigUInt64LE(offset);
  offset += 8;
  const periodCap = buffer.readBigUInt64LE(offset);
  offset += 8;
  const periodSeconds = Number(buffer.readBigInt64LE(offset));
  offset += 8;
  const periodStart = Number(buffer.readBigInt64LE(offset));
  offset += 8;
  const spentInPeriod = buffer.readBigUInt64LE(offset);
  offset += 8;
  const expiresAt = Number(buffer.readBigInt64LE(offset));
  offset += 8;

  const allowlistLength = buffer.readUInt32LE(offset);
  offset += 4;
  const allowlist = [];
  for (let index = 0; index < allowlistLength; index += 1) {
    allowlist.push(readPubkey());
  }

  return {
    owner,
    agent,
    mint,
    perPaymentCap,
    periodCap,
    periodSeconds,
    periodStart,
    spentInPeriod,
    expiresAt,
    allowlist,
  };
}

/**
 * Encode the Mandate `spend` instruction for a policy-approved payment.
 *
 * @param {object} input
 * @param {string} input.agent Agent wallet address (signer).
 * @param {string} input.owner Owner wallet address.
 * @param {string} input.mandate Mandate PDA address.
 * @param {string} input.vault Mandate vault token account.
 * @param {string} input.recipientToken Recipient token account for the mandate mint.
 * @param {bigint} input.amount Payment amount in atomic units.
 * @param {string} [input.tokenProgram] SPL token program id.
 * @param {string} [input.programId] Mandate program id.
 * @returns {{programId: string, keys: Array<{pubkey: string, isSigner: boolean, isWritable: boolean}>, data: Buffer}}
 */
export function encodeSpendInstruction({
  agent,
  owner,
  mandate,
  vault,
  recipientToken,
  amount,
  tokenProgram = TOKEN_PROGRAM_ID,
  programId = MANDATE_PROGRAM_ID,
}) {
  if (typeof amount !== "bigint" || amount <= 0n || amount > U64_MAX) {
    throw new RangeError("amount must be a bigint between 1 and u64::MAX");
  }

  const data = Buffer.alloc(16);
  spendInstructionDiscriminator().copy(data, 0);
  data.writeBigUInt64LE(amount, 8);

  return {
    programId,
    keys: [
      { pubkey: agent, isSigner: true, isWritable: false },
      { pubkey: owner, isSigner: false, isWritable: false },
      { pubkey: mandate, isSigner: false, isWritable: true },
      { pubkey: vault, isSigner: false, isWritable: true },
      { pubkey: recipientToken, isSigner: false, isWritable: true },
      { pubkey: tokenProgram, isSigner: false, isWritable: false },
    ],
    data,
  };
}
