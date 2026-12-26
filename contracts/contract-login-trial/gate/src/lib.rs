#![no_std]
//! Testnet trial only, with synthetic secrets. The verifier accepts ZK proofs only and is an unaudited beta.
use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, xdr::ToXdr, Address, Bytes,
    BytesN, Env,
};
use ultrahonk_soroban_verifier::{Flavour, UltraHonkVerifier};

const FIELD_BYTES: u32 = 32;
const PUBLIC_INPUTS: u32 = 9;
const SECONDS_PER_LEDGER: u64 = 5;
const MAX_PROOF_LIFETIME: u64 = 24 * 60 * 60;

#[contracttype]
#[derive(Clone)]
pub struct Gate {
    pub owner: Address,
    pub gate_id_hash: BytesN<32>,
    pub root: BytesN<32>,
    pub epoch: u32,
}

#[contracttype]
enum Key {
    Gate,
    Verifier,
    Nullifier(BytesN<32>),
}

#[contractevent]
pub struct LoginVerified {
    #[topic]
    pub consumer: Address,
    pub private_app_id: BytesN<32>,
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Error {
    BadInputs = 1,
    StaleCredential = 2,
    WrongConsumer = 3,
    WrongAction = 4,
    Expired = 5,
    Replayed = 6,
    BadKey = 7,
    BadProof = 8,
}

#[contract]
pub struct TrialGate;

#[contractimpl]
impl TrialGate {
    pub fn __constructor(env: Env, owner: Address, vk: Bytes, gate_id_hash: BytesN<32>, root: BytesN<32>) -> Result<(), Error> {
        let verifier = UltraHonkVerifier::new(&env, Flavour::Zk, &vk).map_err(|_| Error::BadKey)?;
        env.storage().instance().set(&Key::Verifier, &verifier);
        env.storage().instance().set(&Key::Gate, &Gate { owner, gate_id_hash, root, epoch: 1 });
        Ok(())
    }

    pub fn update_root(env: Env, root: BytesN<32>) {
        let mut gate: Gate = env.storage().instance().get(&Key::Gate).unwrap();
        gate.owner.require_auth();
        gate.root = root;
        env.storage().instance().set(&Key::Gate, &gate);
    }

    /// `consumer` is the contract that gates an action. Its authorization is implicit when it calls directly.
    pub fn verify_login(env: Env, consumer: Address, action: BytesN<32>, public_inputs: Bytes, proof: Bytes) -> Result<BytesN<32>, Error> {
        consumer.require_auth();
        if public_inputs.len() != PUBLIC_INPUTS * FIELD_BYTES { return Err(Error::BadInputs); }
        let gate: Gate = env.storage().instance().get(&Key::Gate).unwrap();

        if field(&public_inputs, 0) != gate.root || field(&public_inputs, 1) != gate.gate_id_hash
            || uint(&public_inputs, 2)? != gate.epoch as u64 { return Err(Error::StaleCredential); }
        if field(&public_inputs, 3) != consumer_hash(&env, &consumer) { return Err(Error::WrongConsumer); }
        if field(&public_inputs, 4) != to_field(&env, action) { return Err(Error::WrongAction); }

        let (expiry, proved_at, now) = (uint(&public_inputs, 5)?, uint(&public_inputs, 6)?, env.ledger().timestamp());
        if proved_at > now || now > expiry || expiry - proved_at > MAX_PROOF_LIFETIME { return Err(Error::Expired); }

        let private_app_id = field(&public_inputs, 7);
        let nullifier = Key::Nullifier(field(&public_inputs, 8));
        if env.storage().temporary().has(&nullifier) { return Err(Error::Replayed); }

        let verifier: UltraHonkVerifier = env.storage().instance().get(&Key::Verifier).unwrap();
        verifier.verify(&proof, &public_inputs).map_err(|_| Error::BadProof)?;

        // Twice the expected ledgers: the entry must outlive the proof even if ledgers close faster.
        let ttl = ((expiry - now) / SECONDS_PER_LEDGER * 2 + 100) as u32;
        env.storage().temporary().set(&nullifier, &true);
        env.storage().temporary().extend_ttl(&nullifier, ttl, ttl);
        LoginVerified { consumer, private_app_id: private_app_id.clone() }.publish(&env);
        Ok(private_app_id)
    }

    pub fn consumer_field(env: Env, consumer: Address) -> BytesN<32> { consumer_hash(&env, &consumer) }
    pub fn action_field(env: Env, action: BytesN<32>) -> BytesN<32> { to_field(&env, action) }
}

fn field(inputs: &Bytes, index: u32) -> BytesN<32> {
    inputs.slice(index * FIELD_BYTES..(index + 1) * FIELD_BYTES).try_into().unwrap()
}

fn uint(inputs: &Bytes, index: u32) -> Result<u64, Error> {
    let bytes = field(inputs, index).to_array();
    if bytes[..24].iter().any(|byte| *byte != 0) { return Err(Error::BadInputs); }
    Ok(u64::from_be_bytes(bytes[24..].try_into().unwrap()))
}

/// Clears the top byte so a SHA-256 digest is always a canonical BN254 field value.
fn to_field(env: &Env, digest: BytesN<32>) -> BytesN<32> {
    let mut bytes = digest.to_array();
    bytes[0] = 0;
    BytesN::from_array(env, &bytes)
}

fn consumer_hash(env: &Env, consumer: &Address) -> BytesN<32> {
    to_field(env, env.crypto().sha256(&consumer.to_xdr(env)).to_bytes())
}
