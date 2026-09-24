/**
 * Poseidon2 hash helpers using @aztec/bb.js.
 *
 * These compute the same values as the Noir circuit's
 * `poseidon2_hash_2` and `poseidon2_hash_4` functions.
 */

import { BarretenbergSync, Fr } from "@aztec/bb.js";

let bbModule: BarretenbergSync | null = null;

async function getBb() {
  if (!bbModule) {
    // bb.js 0.87.0 exposes a singleton constructor (`new` is private).
    bbModule = await BarretenbergSync.initSingleton();
  }
  return bbModule;
}

function fromField(bytes: Uint8Array): bigint {
  let hex = "";
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, "0");
  }
  return BigInt("0x" + hex);
}

export async function poseidon2Hash2(a: bigint, b: bigint): Promise<bigint> {
  const bb = await getBb();
  const result = bb.poseidon2Hash([new Fr(a), new Fr(b)]);
  return fromField(new Uint8Array(result.toBuffer()));
}

export async function poseidon2Hash4(
  a: bigint,
  b: bigint,
  c: bigint,
  d: bigint
): Promise<bigint> {
  const bb = await getBb();
  const result = bb.poseidon2Hash([
    new Fr(a),
    new Fr(b),
    new Fr(c),
    new Fr(d),
  ]);
  return fromField(new Uint8Array(result.toBuffer()));
}

export async function computeCommitment(cred: {
  kycLevel: number;
  countryCode: number;
  salt: bigint;
}): Promise<bigint> {
  return poseidon2Hash4(
    BigInt(cred.kycLevel),
    BigInt(cred.countryCode),
    cred.salt,
    0n
  );
}

export async function computeNullifier(
  commitment: bigint,
  salt: bigint
): Promise<bigint> {
  return poseidon2Hash2(commitment, salt);
}
