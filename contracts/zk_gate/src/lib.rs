#![no_std]
use soroban_sdk::{contract, contracterror, contractimpl, symbol_short, Address, Env, Val, Vec};

#[contract]
pub struct ZkComplyGate;

#[contracterror]
#[repr(u32)]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
pub enum Error {
    NotVerified = 1,
    VerifierNotSet = 2,
}

#[contractimpl]
impl ZkComplyGate {
    pub fn __constructor(env: Env, verifier_address: Address) {
        env.storage()
            .instance()
            .set(&symbol_short!("vrf"), &verifier_address);
    }

    pub fn chk(env: Env, user: Address) -> Result<(), Error> {
        let verifier: Address = env
            .storage()
            .instance()
            .get(&symbol_short!("vrf"))
            .ok_or(Error::VerifierNotSet)?;

        let args: Vec<Val> = Vec::from_array(&env, [user.to_val()]);

        let is_v: bool = env.invoke_contract(&verifier, &symbol_short!("is_v"), args);

        if is_v {
            Ok(())
        } else {
            Err(Error::NotVerified)
        }
    }

    pub fn is_v(env: Env, user: Address) -> Result<bool, Error> {
        let verifier: Address = env
            .storage()
            .instance()
            .get(&symbol_short!("vrf"))
            .ok_or(Error::VerifierNotSet)?;

        let args: Vec<Val> = Vec::from_array(&env, [user.to_val()]);

        Ok(env.invoke_contract(&verifier, &symbol_short!("is_v"), args))
    }
}
