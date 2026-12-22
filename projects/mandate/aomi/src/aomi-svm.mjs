// Extract payment transfers from an Aomi SVM action request.
//
// Shape comes from @aomi-labs/client 0.11.2 ActionRequest and
// AssembledSvmInstruction: { type: "execute_svm", transactions: [{ instructions }] }
// where each instruction has program_id, accounts, and data_base64.

export const SYSTEM_PROGRAM_ID = "11111111111111111111111111111111";
export const TOKEN_PROGRAM_ID = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
export const TOKEN_2022_PROGRAM_ID = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";

const IGNORED_PROGRAMS = new Set([
  "ComputeBudget111111111111111111111111111111",
  "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL",
  "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr",
]);

function accountsOf(instruction) {
  return Array.isArray(instruction.accounts) ? instruction.accounts : [];
}

function decodeInstruction(instruction) {
  const programId = instruction?.program_id;
  const data = Buffer.from(instruction?.data_base64 ?? "", "base64");
  const accounts = accountsOf(instruction);

  if (programId === SYSTEM_PROGRAM_ID) {
    if (data.length >= 12 && data.readUInt32LE(0) === 2 && accounts.length >= 2) {
      return {
        transfer: {
          kind: "sol-transfer",
          programId,
          source: accounts[0].pubkey,
          destination: accounts[1].pubkey,
          amount: data.readBigUInt64LE(4),
        },
      };
    }
    return { instruction: { programId, reason: "unsupported system instruction" } };
  }

  if (programId === TOKEN_PROGRAM_ID || programId === TOKEN_2022_PROGRAM_ID) {
    if (data.length >= 9 && data[0] === 3 && accounts.length >= 3) {
      return {
        transfer: {
          kind: "spl-transfer",
          programId,
          source: accounts[0].pubkey,
          destination: accounts[1].pubkey,
          authority: accounts[2].pubkey,
          amount: data.readBigUInt64LE(1),
        },
      };
    }
    if (data.length >= 10 && data[0] === 12 && accounts.length >= 4) {
      return {
        transfer: {
          kind: "spl-transfer-checked",
          programId,
          source: accounts[0].pubkey,
          mint: accounts[1].pubkey,
          destination: accounts[2].pubkey,
          authority: accounts[3].pubkey,
          amount: data.readBigUInt64LE(1),
        },
      };
    }
    return { instruction: { programId, reason: "unsupported token instruction" } };
  }

  if (IGNORED_PROGRAMS.has(programId)) {
    return {};
  }

  return { instruction: { programId, reason: "unknown program" } };
}

/**
 * Pull every value transfer out of an Aomi action request.
 *
 * @param {object} request Aomi ActionRequest (for example an execute_svm commit review).
 * @returns {{supported: boolean, transfers: object[], unrecognized: Array<{programId: string, reason: string}>}}
 */
export function extractTransfers(request) {
  if (!request || request.type !== "execute_svm" || !Array.isArray(request.transactions)) {
    return { supported: false, transfers: [], unrecognized: [] };
  }

  const transfers = [];
  const unrecognized = [];
  for (const transaction of request.transactions) {
    const instructions = Array.isArray(transaction?.instructions) ? transaction.instructions : [];
    for (const instruction of instructions) {
      const decoded = decodeInstruction(instruction);
      if (decoded.transfer) {
        transfers.push(decoded.transfer);
      } else if (decoded.instruction) {
        unrecognized.push(decoded.instruction);
      }
    }
  }
  return { supported: true, transfers, unrecognized };
}
