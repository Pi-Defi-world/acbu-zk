/**
 * Generate proof artifacts for ZK-Comply.
 *
 * Compiles the Noir circuit and refreshes the generated artifacts so the
 * SDK's on-chain/off-chain artifacts stay in sync with the circuits:
 *
 *   - .zk-comply-proof/circuit.json  compiled ACIR program artifact
 *   - .zk-comply-proof/witness.gz    serialized witness for the demo inputs
 *   - .zk-comply-proof/proof         UltraHonk proof (best effort)
 *   - .zk-comply-proof/vk            UltraHonk verification key (best effort)
 *   - .zk-comply-proof/public_inputs UltraHonk public inputs (best effort)
 *
 * Usage: node generate-artifacts.mjs
 */

import { mkdirSync, writeFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";
import { compile, createFileManager } from "@noir-lang/noir_wasm";
import { compressWitness, executeProgram } from "@noir-lang/acvm_js";
import { abiEncode } from "@noir-lang/noirc_abi";
import { Barretenberg, UltraHonkBackend } from "@aztec/bb.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT_DIR = join(__dirname, ".zk-comply-proof");
const CIRCUIT_DIR = join(__dirname, "..", "circuits", "zk_comply_circuit");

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
  const fm = createFileManager(CIRCUIT_DIR);
  const { program } = await compile(fm);
  writeFileSync(join(OUT_DIR, "circuit.json"), JSON.stringify(program, null, 2));
  console.log("  Compiled OK, bytecode:", program.bytecode.length, "bytes ->", join(OUT_DIR, "circuit.json"));

  // 2) Generate a witness for the circuit inputs
  console.log("Generating witness...");
  const witnessMap = abiEncode(program.abi, INPUTS);
  const witnessStack = await executeProgram(Buffer.from(program.bytecode, "base64"), witnessMap);
  const compressedWitness = compressWitness(witnessStack[0].witness);
  writeFileSync(join(OUT_DIR, "witness.gz"), compressedWitness);
  console.log("  Witness OK, compressed size:", compressedWitness.length, "bytes ->", join(OUT_DIR, "witness.gz"));

  // 3) Generate UltraHonk proof artifacts (best effort). The ACIR emitted by
  //    the pinned @noir-lang/noir_wasm version is not always proveable by the
  //    installed @aztec/bb.js release; when that happens we still ship the
  //    circuit + witness artifacts above and report the limitation loudly.
  console.log("Generating UltraHonk proof...");
  let bb = null;
  try {
    bb = await Barretenberg.new();
    const backend = new UltraHonkBackend(program.bytecode, bb);
    const { proof, publicInputs } = await backend.generateProof(compressedWitness);
    const verificationKey = await backend.getVerificationKey();

    writeFileSync(join(OUT_DIR, "proof"), proof);
    writeFileSync(join(OUT_DIR, "public_inputs"), Buffer.from(publicInputs.join("\n"), "utf8"));
    writeFileSync(join(OUT_DIR, "vk"), verificationKey);
    console.log("  Proof size:", proof.length, "bytes");
    console.log("  Public inputs:", publicInputs.length);
    console.log("  VK size:", verificationKey.length, "bytes");
  } catch (err) {
    console.warn(
      `  [!] Proof artifacts skipped: ${err.message}\n` +
        "      The installed @aztec/bb.js cannot prove ACIR from the pinned @noir-lang/noir_wasm version.\n" +
        "      Circuit and witness artifacts were still written; align bb.js with noir_wasm to enable proving."
    );
  } finally {
    if (bb) {
      await bb.destroy();
    }
  }

  console.log("Artifacts written to", OUT_DIR);
}

main().catch((e) => {
  console.error("Failed:", e.message);
  process.exit(1);
});
