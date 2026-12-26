#![no_std]
//! Testnet trial only: one mint per holder, gated by a VeilPass proof.
use soroban_sdk::{contract, contractclient, contracterror, contractimpl, contracttype, xdr::ToXdr, Address, Bytes, BytesN, Env};

#[contractclient(name = "GateClient")]
pub trait GateInterface {
    fn verify_login(env: Env, consumer: Address, action: BytesN<32>, public_inputs: Bytes, proof: Bytes) -> BytesN<32>;
}

#[contracttype]
enum Key { Gate, Minted(BytesN<32>), Balance(Address) }

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Error { AlreadyMinted = 101 }

#[contract]
pub struct TrialMint;

#[contractimpl]
impl TrialMint {
    pub fn __constructor(env: Env, gate: Address) {
        env.storage().instance().set(&Key::Gate, &gate);
    }

    pub fn mint(env: Env, to: Address, nonce: BytesN<32>, public_inputs: Bytes, proof: Bytes) -> Result<u32, Error> {
        let gate: Address = env.storage().instance().get(&Key::Gate).unwrap();
        let action = Self::action(env.clone(), to.clone(), nonce);
        let holder = GateClient::new(&env, &gate).verify_login(&env.current_contract_address(), &action, &public_inputs, &proof);
        let minted = Key::Minted(holder);
        if env.storage().persistent().has(&minted) { return Err(Error::AlreadyMinted); }
        env.storage().persistent().set(&minted, &true);
        let balance = Self::balance(env.clone(), to.clone()) + 1;
        env.storage().persistent().set(&Key::Balance(to), &balance);
        Ok(balance)
    }

    /// Binds a proof to this recipient, so a copied proof cannot mint to anyone else.
    pub fn action(env: Env, to: Address, nonce: BytesN<32>) -> BytesN<32> {
        let mut message = to.to_xdr(&env);
        message.append(&nonce.into());
        env.crypto().sha256(&message).to_bytes()
    }

    pub fn balance(env: Env, to: Address) -> u32 { env.storage().persistent().get(&Key::Balance(to)).unwrap_or(0) }
}
