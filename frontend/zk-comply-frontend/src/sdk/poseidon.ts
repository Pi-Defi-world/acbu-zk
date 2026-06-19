/**
 * Poseidon2 hash helpers using @aztec/bb.js.
 *
 * These compute the same values as the Noir circuit's
 * `poseidon2_hash_2` and `poseidon2_hash_4` functions.
 */

let bbModule: any = null;

async function getBb() {
  if (!bbModule) {
    const bb = await import("@aztec/bb.js");
    bbModule = {
      instance: await bb.BarretenbergSync.new(),
    };
  }
  return bbModule;
}

function toField(n: bigint): Uint8Array {
  const hex = n.toString(16).padStart(64, "0");
  const bytes = new Uint8Array(32);
  for (let i = 0; i < 32; i++) {
    bytes[i] = parseInt(hex.substring(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

function fromField(bytes: Uint8Array): bigint {
  let hex = "";
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, "0");
  }
  return BigInt("0x" + hex);
}

export async function poseidon2Hash2(a: bigint, b: bigint): Promise<bigint> {
  const { instance } = await getBb();
  const result = instance.poseidon2Hash({
    inputs: [toField(a), toField(b)],
  });
  return fromField(result.hash);
}

export async function poseidon2Hash4(
  a: bigint,
  b: bigint,
  c: bigint,
  d: bigint
): Promise<bigint> {
  const { instance } = await getBb();
  const result = instance.poseidon2Hash({
    inputs: [toField(a), toField(b), toField(c), toField(d)],
  });
  return fromField(result.hash);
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
