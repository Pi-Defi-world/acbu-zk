# Architecture — ACBU-ZK (Developer Documentation)

## Overview

ACBU-ZK is a zero-knowledge compliance attestation system built on Stellar Soroban. It has four layers:

```
┌─────────────────────────────────────────────────────────────┐
│ LAYER 1: IDENTITY (Pi-style Redacted KYC)                   │
│ ACBU Backend → POST /kyc/applications                       │
│ Validators review redacted documents → consensus            │
│ User.kycStatus → "verified", User.countryCode → "NG"       │
└──────────────────────────┬──────────────────────────────────┘
                           │ GET /users/me
                           ▼
┌─────────────────────────────────────────────────────────────┐
│ LAYER 2: ZK CIRCUIT (Noir)                                  │
│ Private inputs: kyc_level, country_code, salt               │
│ Public inputs: commitment, required_kyc, allowed_country,   │
│                nullifier                                     │
│ Proves: KYC ≥ threshold ∧ country = allowed ∧ nonce unique  │
└──────────────────────────┬──────────────────────────────────┘
                           │ UltraHonk proof
                           ▼
┌─────────────────────────────────────────────────────────────┐
│ LAYER 3: ON-CHAIN VERIFICATION (Soroban)                    │
│ zk_verifier: BN254 pairing check + nullifier storage         │
│ zk_gate: cross-contract to check wallet compliance          │
│ Deployed on Stellar Testnet                                  │
└──────────────────────────┬──────────────────────────────────┘
                           │ wallet → verified
                           ▼
┌─────────────────────────────────────────────────────────────┐
│ LAYER 4: POOL GATING (ACBU Mint/Burn)                       │
│ Pool function calls zk_gate.chk(user) before processing     │
│ Unverified wallets → transaction reverts                    │
│ Verified wallets → transaction proceeds normally            │
└─────────────────────────────────────────────────────────────┘
```

---

## Layer 1: Noir ZK Circuit

**File:** `circuits/zk_comply_circuit/src/main.nr`

The circuit enforces 4 constraints in a single UltraHonk proof:

```rust
fn main(
    kyc_level: u64,          // PRIVATE: 0-3
    country_code: u64,       // PRIVATE: ISO numeric
    salt: Field,             // PRIVATE: random 254-bit
    commitment: pub Field,   // PUBLIC: Poseidon2 hash of private inputs
    required_kyc: pub u64,   // PUBLIC: pool's minimum KYC threshold
    allowed_country: pub u64,// PUBLIC: pool's allowed jurisdiction
    nullifier: pub Field,    // PUBLIC: unique per credential
) {
    // 1) Prove knowledge of credential
    let computed = poseidon2_hash_4(kyc_level, country_code, salt, 0);
    assert(computed == commitment);

    // 2) Prove KYC meets threshold
    assert(kyc_level >= required_kyc);

    // 3) Prove country matches
    assert(country_code == allowed_country);

    // 4) Derive nullifier (prevents double-use)
    let expected_nullifier = poseidon2_hash_2(commitment, salt);
    assert(nullifier == expected_nullifier);
}
```

### Hash Function

Uses **Poseidon2** permutation on the BN254 curve — natively supported by Stellar Protocol 25+.

```rust
fn poseidon2_hash_4(a, b, c, d: Field) -> Field {
    let iv = 4 * (1 << 64);
    let mut state = [0, 0, 0, iv];
    state[0] += a; state[1] += b; state[2] += c;
    state = std::hash::poseidon2_permutation(state);
    state[0] += d;
    state = std::hash::poseidon2_permutation(state);
    state[0]
}
```

### Public Input Encoding

The circuit's public inputs are serialized as 4 × 32-byte BN254 field elements:

| Bytes | Field |
|---|---|
| 0–31 | commitment |
| 32–63 | required_kyc |
| 64–95 | allowed_country |
| 96–127 | nullifier |

Total: 128 bytes. The contract extracts the nullifier from bytes 96–127.

### Tests

```bash
cd circuits/zk_comply_circuit && nargo test
# ✅ test_valid_basic_kyc_ngn
# ✅ test_valid_enterprise_kes
# 2 tests passed
```

---

## Layer 2: Soroban Smart Contracts

### zk_verifier (`contracts/zk_verifier/`)

Wraps the UltraHonk Rust verifier. Pinned to the [ultrahonk-rust-verifier](https://github.com/yugocabrio/ultrahonk-rust-verifier) crate at commit `2a73c4ba`.

**Storage:**

```
"vk"       → Bytes           # Verification key (set at deploy)
"nulls"    → Map<Bytes, bool> # Spent nullifiers
"verified" → Map<Address, bool> # Verified wallets
```

**Functions:**

| Function | Params | Returns | Description |
|---|---|---|---|
| `__constructor` | `vk_bytes` | — | Stores VK, initializes storage maps |
| `verify` | `user, proof, public_inputs` | — | Verifies proof, stores nullifier, marks wallet verified |
| `is_v` | `user` | `bool` | Checks if wallet is verified |
| `used` | `nullifier` | `bool` | Checks if nullifier is spent |

### zk_gate (`contracts/zk_gate/`)

Lightweight proxy for pool contracts:

| Function | Description |
|---|---|
| `chk(user)` | Cross-contracts to `zk_verifier.is_v(user)`. Reverts if not verified. |
| `is_v(user)` | Returns `bool` from verifier. |

**Integration with ACBU pools:**

```rust
// In acbu_minting contract:
fn mint_restricted(env: Env, user: Address, amount: i128) {
    zk_gate.chk(env.clone(), user.clone())?; // reverts if unverified
    // ... proceed with mint
}
```

### Build & Deploy

```bash
# Build for Soroban (wasm32v1-none target)
cargo build --target wasm32v1-none --release

# Install WASM on testnet
stellar contract install \
  --network testnet \
  --source <key> \
  --wasm target/wasm32v1-none/release/zk_comply_verifier.wasm
```

---

## Layer 3: Privacy Model (Pi-Style Redacted KYC)

### Redaction Rules

Human validators never see personal data. The system operates on anonymized chunks:

| Field | What the validator sees |
|---|---|
| Name | `██████████` |
| ID number | `██████████` |
| Date of birth | `██████████` |
| Address | `██████████` |
| ID photo | Cropped face only (no document context) |
| Selfie | Cropped face only |
| Document validity | Watermarks ✓, Holograms ✓, Format ✓ |

### Validator Workflow

```
1. Validator opens dashboard → GET /kyc/validator/dashboard
2. Sees redacted tasks for their country only
3. Reviews: face match, document validity, liveness check
4. Approves or rejects → POST /kyc/validator/tasks/:id
5. Multiple validators must agree (consensus model)
6. Consensus → user.kycStatus = "verified"
7. User auto-registered as validator for their country
```

### API Endpoints

All endpoints require `Authorization: Bearer <api_key>` and `x-api-key` headers.

| Method | Path | Auth | Description |
|---|---|---|---|
| `POST` | `/kyc/applications` | User | Submit KYC application |
| `GET` | `/kyc/applications` | User | List my applications |
| `GET` | `/kyc/applications/:id` | User | Get application details |
| `PATCH` | `/kyc/applications/:id/documents` | User | Attach documents |
| `GET` | `/kyc/applications/upload-urls` | User | Get storage reference |
| `GET` | `/kyc/validator/dashboard` | Validator | Get redacted tasks |
| `POST` | `/kyc/validator/tasks/:id` | Validator | Submit approval/rejection |
| `GET` | `/kyc/validator/me` | Validator | Get my validator profile |

---

## Layer 4: Browser Proof Generation

**File:** `sdk/src/poseidon.ts`

Uses `@aztec/bb.js` to compute Poseidon2 hashes in-browser. The hashes match the Noir circuit exactly:

```typescript
const commitment = await poseidon2Hash4(
  BigInt(kycLevel), BigInt(countryCode), salt, 0n
);
const nullifier = await poseidon2Hash2(commitment, salt);
// commitment: 0x208a72dec0df0224f59fdf62644c391524b9a313a49f62c90f0a20df1c84a391
// nullifier:  0x2697e800e3f99e36c7132d4fe6a62561a2f64de34e4fee8e67cf1662282631e7
```

### Proof Generation

```typescript
// 1. Load circuit (compiled Noir → ACIR)
const compiled = compile(circuitSource);

// 2. Initialize Barretenberg backend
const backend = new BarretenbergBackend(compiled);

// 3. Generate UltraHonk proof
const proof = await noir.generateFinalProof({
  kyc_level: 2, country_code: 566, salt: 12345n,
  commitment, required_kyc: 1, allowed_country: 566, nullifier,
});

// 4. Submit to Stellar
await submitProof(secretKey, contractId, proof);
```

---

## Tech Stack

| Layer | Technology |
|---|---|
| ZK Circuit | Noir 1.0.0-beta.22 |
| Proving System | UltraHonk (Barretenberg) |
| Hash Function | Poseidon2 (BN254) |
| Smart Contracts | Rust + Soroban SDK 25.x |
| Contract Verifier | [ultrahonk-rust-verifier](https://github.com/yugocabrio/ultrahonk-rust-verifier) |
| Frontend | React 19 + TypeScript + Vite |
| Poseidon2 (Browser) | `@aztec/bb.js` v4.3.1 |
| Stellar SDK | `@stellar/stellar-sdk` v15 |
| Network | Stellar Testnet (Protocol 26) |
