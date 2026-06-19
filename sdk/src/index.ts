/**
 * ZK-Comply SDK
 *
 * Generates zero-knowledge compliance proofs in the browser and
 * submits them to the Stellar Soroban verifier contract.
 */

export { computeCommitment, computeNullifier } from "./poseidon.js";
export { generateProof, loadCircuit } from "./prover.js";
export { submitProof, deployVerifier, deployGate } from "./contracts.js";
export type { Credential, ComplianceInput, ProofArtifacts } from "./types.js";
