/**
 * Generate proof artifacts for ZK-Comply.
 * 
 * Compiles the Noir circuit, generates a witness, proves it
 * with UltraHonk, and outputs vk + proof + public_inputs files.
 * 
 * Usage: node generate-artifacts.mjs
 * Output: .zk-comply-proof/proof, .zk-comply-proof/vk, .zk-comply-proof/public_inputs
 */

import { readFileSync, writeFileSync, mkdirSync } from "fs";
import { compile, createFileManager } from "@noir-lang/noir_wasm";
import { BarretenbergSync, UltraHonkBackend } from "@aztec/bb.js";

const OUT_DIR = ".zk-comply-proof";
const CIRCUIT_DIR = "../circuits/zk_comply_circuit";

// Witness inputs matching the Noir circuit's public + private inputs
const INPUTS = {
  kyc_level: 1,
  country_code: 566,
  salt: "0x3039",        // 12345
  commitment: "0x208a72dec0df0224f59fdf62644c391524b9a313a49f62c90f0a20df1c84a391",
  required_kyc: 1,
  allowed_country: 566,
  nullifier: "0x2697e800e3f99e36c7132d4fe6a62561a2f64de34e4fee8e67cf1662282631e7",
};

async function main() {
  mkdirSync(OUT_DIR, { recursive: true });

  // 1) Compile Noir circuit
  console.log("Compiling Noir circuit...");
  const source = readFileSync(`${CIRCUIT_DIR}/src/main.nr`, "utf-8");
  const fm = createFileManager("/");
  fm.addFile("./main.nr", source);
  
  const compiled = await compile(fm, "./main.nr", {
    contracts: false,
    forceRecompile: true,
  });
  console.log("  Compiled OK, program size:", compiled.program.length, "opcodes");

  // 2) Initialize bb backend  
  console.log("Initializing Barretenberg...");
  const bb = await BarretenbergSync.new();

  // 3) Generate UltraHonk proof
  console.log("Generating UltraHonk proof...");
  const backend = new UltraHonkBackend(compiled.program, {
    threads: 8,
    memory: { initial: 20, maximum: 512 },
  });

  const { proof, publicInputs, verificationKey } = await backend.generateProof(INPUTS);
  
  // 4) Write artifacts
  writeFileSync(`${OUT_DIR}/proof`, proof);
  writeFileSync(`${OUT_DIR}/public_inputs`, publicInputs);
  writeFileSync(`${OUT_DIR}/vk`, verificationKey);
  
  console.log("Proof size:", proof.length, "bytes");
  console.log("Public inputs size:", publicInputs.length, "bytes");
  console.log("VK size:", verificationKey.length, "bytes");
  console.log("Artifacts written to", OUT_DIR);

  await bb.destroy();
}

main().catch((e) => {
  console.error("Failed:", e.message);
  process.exit(1);
});
