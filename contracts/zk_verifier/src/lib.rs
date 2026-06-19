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
}

#[contractevent]
pub struct VerifiedEvent {
    user: Address,
}

fn extract_nullifier(public_inputs: &Bytes) -> Bytes {
    let start = PUBLIC_INPUT_SIZE - 32;
    public_inputs.slice(start as u32..(start + 32) as u32)
}

#[contractimpl]
impl ZkComplyVerifier {
    pub fn __constructor(env: Env, vk_bytes: Bytes) -> Result<(), Error> {
        env.storage()
            .instance()
            .set(&symbol_short!("vk"), &vk_bytes);

        let nulls: Map<Bytes, bool> = Map::new(&env);
        env.storage()
            .instance()
            .set(&symbol_short!("nulls"), &nulls);

        let verified: Map<Address, bool> = Map::new(&env);
        env.storage()
            .instance()
            .set(&symbol_short!("verified"), &verified);

        Ok(())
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
