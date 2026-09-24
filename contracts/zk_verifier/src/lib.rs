#![no_std]
use soroban_sdk::{contract, contracterror, contractevent, contractimpl, symbol_short, Address, Bytes, Env, Map};
use ultrahonk_rust_verifier::{UltraHonkVerifier, PROOF_BYTES};

const PUBLIC_INPUT_SIZE: usize = 128;

#[contract]
pub struct ZkComplyVerifier;

#[contracterror]
#[repr(u32)]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
pub enum Error {
    VkParseError = 1,
    ProofParseError = 2,
    VerificationFailed = 3,
    VkNotSet = 4,
    InvalidPublicInputs = 5,
    NullifierAlreadyUsed = 6,
    InvalidCommitment = 7,
    CommitmentAlreadyAttested = 8,
    CommitmentNotAttested = 9,
    AttesterNotSet = 10,
}

#[contractevent]
pub struct VerifiedEvent {
    user: Address,
}

#[contractevent]
pub struct CommitmentAttestedEvent {
    commitment: Bytes,
}

fn extract_nullifier(public_inputs: &Bytes) -> Bytes {
    let start = PUBLIC_INPUT_SIZE - 32;
    public_inputs.slice(start as u32..(start + 32) as u32)
}

#[contractimpl]
impl ZkComplyVerifier {
    /// `attester` is the KYC authority (the ACBU backend's account). It is the
    /// only party allowed to record commitments in the trusted commitment
    /// registry (AZ-002).
    pub fn __constructor(env: Env, vk_bytes: Bytes, attester: Address) -> Result<(), Error> {
        env.storage()
            .instance()
            .set(&symbol_short!("vk"), &vk_bytes);

        env.storage().instance().set(&symbol_short!("attstr"), &attester);

        let nulls: Map<Bytes, bool> = Map::new(&env);
        env.storage()
            .instance()
            .set(&symbol_short!("nulls"), &nulls);

        let verified: Map<Address, bool> = Map::new(&env);
        env.storage()
            .instance()
            .set(&symbol_short!("verified"), &verified);

        let cmts: Map<Bytes, Bytes> = Map::new(&env);
        env.storage()
            .instance()
            .set(&symbol_short!("cmts"), &cmts);

        Ok(())
    }

    /// AZ-002 — trusted commitment registry.
    ///
    /// The KYC authority attests a commitment computed from *its own*
    /// verified records: `commitment = poseidon2(kyc_level, country_code, salt)`
    /// and `attested_credential = poseidon2(kyc_level, country_code)`, both
    /// derived from the credential the authority verified — never from
    /// user-claimed values. Only attested commitments are accepted by
    /// `verify`, so an unverified user can no longer claim an arbitrary
    /// `kyc_level` and produce a valid proof.
    pub fn register_commitment(
        env: Env,
        commitment: Bytes,
        attested_credential: Bytes,
    ) -> Result<(), Error> {
        let attester: Address = env
            .storage()
            .instance()
            .get(&symbol_short!("attstr"))
            .ok_or(Error::AttesterNotSet)?;
        attester.require_auth();

        if commitment.len() != 32 || attested_credential.len() != 32 {
            return Err(Error::InvalidCommitment);
        }

        let mut cmts: Map<Bytes, Bytes> = env
            .storage()
            .instance()
            .get(&symbol_short!("cmts"))
            .unwrap_or_else(|| Map::new(&env));

        if cmts.contains_key(commitment.clone()) {
            return Err(Error::CommitmentAlreadyAttested);
        }

        cmts.set(commitment.clone(), attested_credential);
        env.storage()
            .instance()
            .set(&symbol_short!("cmts"), &cmts);

        CommitmentAttestedEvent {
            commitment: commitment.clone(),
        }
        .publish(&env);

        Ok(())
    }

    /// Whether a commitment was attested by the trusted KYC authority.
    pub fn attested(env: Env, commitment: Bytes) -> bool {
        let cmts: Map<Bytes, Bytes> = env
            .storage()
            .instance()
            .get(&symbol_short!("cmts"))
            .unwrap_or_else(|| Map::new(&env));
        cmts.contains_key(commitment)
    }

    pub fn verify(
        env: Env,
        user: Address,
        proof_bytes: Bytes,
        public_inputs: Bytes,
    ) -> Result<(), Error> {
        user.require_auth();

        if proof_bytes.len() as usize != PROOF_BYTES {
            return Err(Error::ProofParseError);
        }
        if public_inputs.len() as usize != PUBLIC_INPUT_SIZE {
            return Err(Error::InvalidPublicInputs);
        }

        // AZ-002 — trusted commitment registry: the first public input is the
        // credential commitment; it must have been attested by the KYC
        // authority, otherwise the proof is about a self-asserted credential.
        let commitment = public_inputs.slice(0..32);
        let cmts: Map<Bytes, Bytes> = env
            .storage()
            .instance()
            .get(&symbol_short!("cmts"))
            .unwrap_or_else(|| Map::new(&env));
        if !cmts.contains_key(commitment.clone()) {
            return Err(Error::CommitmentNotAttested);
        }

        let vk_bytes: Bytes = env
            .storage()
            .instance()
            .get(&symbol_short!("vk"))
            .ok_or(Error::VkNotSet)?;

        let verifier =
            UltraHonkVerifier::new(&env, &vk_bytes).map_err(|_| Error::VkParseError)?;

        verifier
            .verify(&proof_bytes, &public_inputs)
            .map_err(|_| Error::VerificationFailed)?;

        let nullifier = extract_nullifier(&public_inputs);
        let mut nulls: Map<Bytes, bool> = env
            .storage()
            .instance()
            .get(&symbol_short!("nulls"))
            .unwrap_or_else(|| Map::new(&env));

        if nulls.contains_key(nullifier.clone()) {
            return Err(Error::NullifierAlreadyUsed);
        }

        nulls.set(nullifier, true);
        env.storage()
            .instance()
            .set(&symbol_short!("nulls"), &nulls);

        let mut verified: Map<Address, bool> = env
            .storage()
            .instance()
            .get(&symbol_short!("verified"))
            .unwrap_or_else(|| Map::new(&env));
        verified.set(user.clone(), true);
        env.storage()
            .instance()
            .set(&symbol_short!("verified"), &verified);

        VerifiedEvent { user: user.clone() }.publish(&env);

        Ok(())
    }

    pub fn is_v(env: Env, user: Address) -> bool {
        let verified: Map<Address, bool> = env
            .storage()
            .instance()
            .get(&symbol_short!("verified"))
            .unwrap_or_else(|| Map::new(&env));
        verified.contains_key(user)
    }

    pub fn used(env: Env, nullifier: Bytes) -> bool {
        let nulls: Map<Bytes, bool> = env
            .storage()
            .instance()
            .get(&symbol_short!("nulls"))
            .unwrap_or_else(|| Map::new(&env));
        nulls.contains_key(nullifier)
    }
}
