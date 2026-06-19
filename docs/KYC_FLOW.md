# KYC + ZK Flow — From Identity to On-Chain Compliance

## For Non-Developers

### Step 1: Prove Who You Are (KYC)

You upload your ID documents through the ACBU app. This is like showing your passport at a bank, but with privacy built in:

- **You upload**: ID front, ID back, and a selfie
- **AI checks**: Is the document format valid? Are watermarks present? Is it a real person (not a photo of a photo)?
- **Human validators review**: Other verified ACBU users double-check. But here's the key — **they never see your name, ID number, address, or date of birth**. Those are blocked out (████). They only see:
  - Two cropped faces side by side (ID photo vs selfie) — "Are these the same person?"
  - Document validity indicators — "Does this ID have watermarks and holograms?"
  - Liveness checks — "Did the person blink and smile?"

Once enough validators agree, your account is marked as **verified** in the ACBU system. You're now also eligible to become a validator yourself and help verify others.

### Step 2: Generate Your ZK Proof (Browser)

When you want to access a restricted pool (for example, a DeFi pool that only serves verified Nigerian users), you don't send your KYC data to Stellar. Instead:

1. The ACBU app confirms: "You are KYC level 2 (enhanced), from Nigeria"
2. Your browser generates a **mathematical proof** that says: "I meet the pool's requirements"
3. This proof uses cryptography — specifically a technology called **zero-knowledge proofs** — to prove compliance without revealing the actual data

Think of it like proving you're over 18 at a bar. You show your ID, and the bouncer sees your birth date. With ZK, it's like the bouncer gets a green light that says "over 18" but never sees your ID at all.

### Step 3: Proof Lands on Stellar

The proof is submitted to a smart contract on the Stellar blockchain. The contract verifies the mathematical proof using **BN254 elliptic curve cryptography** (the same math that secures most modern blockchains).

What Stellar stores:
- A random-looking hash (commitment)
- The pool's rules (minimum KYC, allowed country)
- A unique identifier (nullifier) that prevents you from using the same proof twice

What Stellar does NOT store:
- Your KYC level
- Your country
- Your name, address, or any personal data
- Anything that could identify you

### Step 4: Access the Pool

When you try to use a restricted pool, the pool contract asks: "Is this wallet verified?" The verifier contract says "yes" — because it previously verified your ZK proof. Your transaction proceeds normally.

---

## For Developers

### Data Flow

```
[User Browser]                    [ACBU Backend]                [Stellar Testnet]
     │                                  │                              │
     │ POST /kyc/applications          │                              │
     │ {country_code: "NG"}            │                              │
     ├─────────────────────────────────►│                              │
     │                                  │ KycApplication created      │
     │                                  │ status: "pending"            │
     │                                  │                              │
     │ PATCH /kyc/…/documents          │                              │
     │ {documents: [id_front,          │                              │
     │   id_back, selfie]}              │                              │
     ├─────────────────────────────────►│                              │
     │                                  │ status: "machine_review"    │
     │                                  │ (auto: "peer_review")        │
     │                                  │                              │
     │                                  │◄── Validator approves       │
     │                                  │    POST /kyc/validator/     │
     │                                  │      tasks/:id              │
     │                                  │    {result: "approved"}     │
     │                                  │                              │
     │                                  │ User.kycStatus = "verified" │
     │                                  │ User.countryCode = "NG"     │
     │                                  │                              │
     │ GET /users/me                    │                              │
     │ {kyc_status:"verified",          │                              │
     │  country_code:"NG"}              │                              │
     │◄─────────────────────────────────┤                              │
     │                                  │                              │
     │ Browser computes:                │                              │
     │ commitment = Poseidon2(          │                              │
     │   kycLevel=2,                    │                              │
     │   countryCode=566,               │                              │
     │   salt=random())                  │                              │
     │ nullifier = Poseidon2(           │                              │
     │   commitment, salt)              │                              │
     │                                  │                              │
     │ Noir generates UltraHonk proof   │                              │
     │                                  │                              │
     │ submitProof() ──────────────────────────────────────────────────►│
     │                                  │    zk_verifier.verify(       │
     │                                  │      user, proof,            │
     │                                  │      public_inputs)          │
     │                                  │    ┌─────────────────────    │
     │                                  │    │ BN254 pairing check ✓   │
     │                                  │    │ Nullifier check ✓       │
     │                                  │    │ Wallet → verified       │
     │                                  │    └─────────────────────    │
     │                                  │                              │
     │ Access pool ────────────────────────────────────────────────────►│
     │                                  │    zk_gate.chk(user)         │
     │                                  │    → is_v(user) = true       │
     │                                  │    → transaction proceeds    │
```

### KYC Level Mapping

| Database Value | Circuit Level | Meaning |
|---|---|---|
| `unverified` / `pending` | 0 | No KYC completed |
| `basic` | 1 | Basic identity verified |
| `enhanced` / `verified` | 2 | Enhanced verification |
| `enterprise` | 3 | Enterprise-grade KYC |

### Country Code Mapping (ISO 4217 Numeric)

| Code | Country |
|---|---|
| 566 | Nigeria (NGN) |
| 404 | Kenya (KES) |
| 710 | South Africa (ZAR) |
| 818 | Egypt (EGP) |
| 288 | Ghana (GHS) |
| 646 | Rwanda (RWF) |
| 952 | Senegal / West African (XOF) |
| 504 | Morocco (MAD) |
| 834 | Tanzania (TZS) |
| 800 | Uganda (UGX) |

### Why This Architecture?

1. **Privacy**: No personal data on any blockchain. Not even KYC tier or country.
2. **Regulatory compliance**: Pool operators can enforce jurisdiction-specific rules.
3. **Sybil resistance**: Nullifiers prevent one verified user from registering multiple wallets.
4. **Decentralized validation**: Pi-style redacted KYC with consensus among multiple validators.
5. **Self-sovereign**: Users control their own credential data. The proof is generated in their browser.
6. **Cryptographically sound**: The chain from "validator approval → ZK proof → on-chain verification" is fully verifiable.

### Nullifier — Why It Matters

Without the nullifier, a verified user could:
1. Generate one ZK proof
2. Submit it to register Wallet A
3. Submit the same proof to register Wallet B, C, D...

The nullifier is `Poseidon2(commitment, salt)`. Since `salt` is random and unique per proof generation, each proof has a different nullifier. The contract stores used nullifiers and rejects duplicates. One credential = one nullifier = one wallet.
