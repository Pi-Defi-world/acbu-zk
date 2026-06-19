/**
 * Types for the ZK-Comply protocol.
 */

export interface Credential {
  kycLevel: number;
  countryCode: number;
  salt: bigint;
}

export interface ComplianceInput {
  credential: Credential;
  requiredKyc: number;
  allowedCountry: number;
}

export interface ProofArtifacts {
  proof: Uint8Array;
  publicInputs: Uint8Array;
  vk: Uint8Array;
  nullifier: Uint8Array;
}

export interface VerificationResult {
  success: boolean;
  txHash?: string;
  error?: string;
}
