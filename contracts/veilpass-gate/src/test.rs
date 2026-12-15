extern crate std;

use super::*;
use soroban_sdk::{
    events::Event as _,
    testutils::{
        storage::{Instance as _, Persistent as _},
        Address as _, AuthorizedFunction, AuthorizedInvocation, Events, MockAuth, MockAuthInvoke,
    },
    Address, BytesN, Env, IntoVal, String, Symbol, Val, Vec as SorobanVec,
};

fn bytes(env: &Env, value: u8) -> BytesN<32> { BytesN::from_array(env, &[value; 32]) }

/// Env with every auth mocked, a registered contract, an owner and a gate ID. Tests that need
/// the real auth check build their own Env.
fn setup() -> (Env, Address, Address, String) {
    let env = Env::default();
    env.mock_all_auths();
    let contract_id = env.register(VeilPassGate, ());
    let owner = Address::generate(&env);
    let gate = String::from_str(&env, "premium-holder");
    (env, contract_id, owner, gate)
}

/// What `env.auths()` must hold after exactly one owner call that had no sub-invocations.
fn authorized(env: &Env, contract_id: &Address, owner: &Address, function: &str, args: SorobanVec<Val>) -> std::vec::Vec<(Address, AuthorizedInvocation)> {
    std::vec![(owner.clone(), AuthorizedInvocation {
        function: AuthorizedFunction::Contract((contract_id.clone(), Symbol::new(env, function), args)),
        sub_invocations: std::vec::Vec::new(),
    })]
}

#[test]
fn error_numbers_stay_stable() {
    assert_eq!(
        [Error::GateExists as u32, Error::GateMissing as u32, Error::NotOwner as u32, Error::StaleEpoch as u32, Error::StaleRoot as u32, Error::EpochOverflow as u32],
        [1, 2, 3, 4, 5, 6],
    );
}

#[test]
fn create_gate_asks_the_owner_to_sign_and_emits_its_payload() {
    let (env, contract_id, owner, gate) = setup();
    let client = VeilPassGateClient::new(&env, &contract_id);
    client.create_gate(&owner, &gate, &bytes(&env, 1), &bytes(&env, 2));
    assert_eq!(env.auths(), authorized(&env, &contract_id, &owner, "create_gate", (owner.clone(), gate.clone(), bytes(&env, 1), bytes(&env, 2)).into_val(&env)));
    assert_eq!(
        env.events().all().events(),
        &[GateCreated { gate_id: gate.clone(), policy_hash: bytes(&env, 1), credential_root: bytes(&env, 2), epoch: 1 }.to_xdr(&env, &contract_id)],
    );
    let state = client.get_gate(&gate);
    assert_eq!((state.owner, state.epoch, state.credential_root, state.policy_hash), (owner, 1, bytes(&env, 2), bytes(&env, 1)));
}

#[test]
fn update_root_asks_the_owner_to_sign_and_emits_its_payload() {
    let (env, contract_id, owner, gate) = setup();
    let client = VeilPassGateClient::new(&env, &contract_id);
    client.create_gate(&owner, &gate, &bytes(&env, 1), &bytes(&env, 2));
    client.update_root(&owner, &gate, &1, &bytes(&env, 2), &bytes(&env, 3));
    assert_eq!(env.auths(), authorized(&env, &contract_id, &owner, "update_root", (owner.clone(), gate.clone(), 1_u32, bytes(&env, 2), bytes(&env, 3)).into_val(&env)));
    assert_eq!(
        env.events().all().events(),
        &[RootUpdated { gate_id: gate.clone(), credential_root: bytes(&env, 3), epoch: 1 }.to_xdr(&env, &contract_id)],
    );
    assert_eq!(client.get_gate(&gate).credential_root, bytes(&env, 3));
}

#[test]
fn rotate_epoch_asks_the_owner_to_sign_and_emits_its_payload() {
    let (env, contract_id, owner, gate) = setup();
    let client = VeilPassGateClient::new(&env, &contract_id);
    client.create_gate(&owner, &gate, &bytes(&env, 1), &bytes(&env, 2));
    client.rotate_epoch(&owner, &gate, &1, &bytes(&env, 4));
    assert_eq!(env.auths(), authorized(&env, &contract_id, &owner, "rotate_epoch", (owner.clone(), gate.clone(), 1_u32, bytes(&env, 4)).into_val(&env)));
    assert_eq!(
        env.events().all().events(),
        &[EpochRotated { gate_id: gate.clone(), credential_root: bytes(&env, 4), epoch: 2 }.to_xdr(&env, &contract_id)],
    );
    let state = client.get_gate(&gate);
    assert_eq!((state.epoch, state.credential_root), (2, bytes(&env, 4)));
}

#[test]
fn revoke_asks_the_owner_to_sign_and_emits_its_payload() {
    let (env, contract_id, owner, gate) = setup();
    let client = VeilPassGateClient::new(&env, &contract_id);
    client.create_gate(&owner, &gate, &bytes(&env, 1), &bytes(&env, 2));
    assert!(!client.is_revoked(&gate, &bytes(&env, 9)));
    client.revoke(&owner, &gate, &bytes(&env, 9));
    assert_eq!(env.auths(), authorized(&env, &contract_id, &owner, "revoke", (owner.clone(), gate.clone(), bytes(&env, 9)).into_val(&env)));
    assert_eq!(
        env.events().all().events(),
        &[CredentialRevoked { gate_id: gate.clone(), revocation_hash: bytes(&env, 9) }.to_xdr(&env, &contract_id)],
    );
    assert!(client.is_revoked(&gate, &bytes(&env, 9)));
}

#[test]
fn a_write_without_the_owner_signature_fails() {
    let env = Env::default();
    let contract_id = env.register(VeilPassGate, ());
    let client = VeilPassGateClient::new(&env, &contract_id);
    let owner = Address::generate(&env);
    let gate = String::from_str(&env, "premium-holder");
    // Authorize create_gate and nothing else. Every other write below would succeed if it were signed.
    env.mock_auths(&[MockAuth {
        address: &owner,
        invoke: &MockAuthInvoke {
            contract: &contract_id,
            fn_name: "create_gate",
            args: (owner.clone(), gate.clone(), bytes(&env, 1), bytes(&env, 2)).into_val(&env),
            sub_invokes: &[],
        },
    }]);
    client.create_gate(&owner, &gate, &bytes(&env, 1), &bytes(&env, 2));
    assert!(client.try_update_root(&owner, &gate, &1, &bytes(&env, 2), &bytes(&env, 3)).is_err());
    assert!(client.try_rotate_epoch(&owner, &gate, &1, &bytes(&env, 3)).is_err());
    assert!(client.try_revoke(&owner, &gate, &bytes(&env, 9)).is_err());
    let state = client.get_gate(&gate);
    assert_eq!((state.epoch, state.credential_root), (1, bytes(&env, 2)));
    assert!(!client.is_revoked(&gate, &bytes(&env, 9)));
}

#[test]
fn only_the_gate_owner_can_change_a_gate() {
    let (env, contract_id, owner, gate) = setup();
    let client = VeilPassGateClient::new(&env, &contract_id);
    let outsider = Address::generate(&env);
    client.create_gate(&owner, &gate, &bytes(&env, 1), &bytes(&env, 2));
    assert_eq!(client.try_update_root(&outsider, &gate, &1, &bytes(&env, 2), &bytes(&env, 3)), Err(Ok(Error::NotOwner)));
    assert_eq!(client.try_rotate_epoch(&outsider, &gate, &1, &bytes(&env, 3)), Err(Ok(Error::NotOwner)));
    assert_eq!(client.try_revoke(&outsider, &gate, &bytes(&env, 9)), Err(Ok(Error::NotOwner)));
    let state = client.get_gate(&gate);
    assert_eq!((state.epoch, state.credential_root), (1, bytes(&env, 2)));
    assert!(!client.is_revoked(&gate, &bytes(&env, 9)));
}

#[test]
fn writes_to_a_missing_gate_return_gate_missing() {
    let (env, contract_id, owner, _) = setup();
    let client = VeilPassGateClient::new(&env, &contract_id);
    let missing = String::from_str(&env, "missing");
    assert_eq!(client.try_update_root(&owner, &missing, &1, &bytes(&env, 2), &bytes(&env, 3)), Err(Ok(Error::GateMissing)));
    assert_eq!(client.try_rotate_epoch(&owner, &missing, &1, &bytes(&env, 3)), Err(Ok(Error::GateMissing)));
    assert_eq!(client.try_revoke(&owner, &missing, &bytes(&env, 9)), Err(Ok(Error::GateMissing)));
    assert_eq!(client.try_get_gate(&missing), Err(Ok(Error::GateMissing)));
}

#[test]
fn a_stale_root_cannot_overwrite_a_newer_root() {
    // A revocation published root 3 after this writer read root 2. Writing root 4 would
    // bring the revoked credential back, so the contract must refuse it.
    let (env, contract_id, owner, gate) = setup();
    let client = VeilPassGateClient::new(&env, &contract_id);
    client.create_gate(&owner, &gate, &bytes(&env, 1), &bytes(&env, 2));
    client.update_root(&owner, &gate, &1, &bytes(&env, 2), &bytes(&env, 3));
    assert_eq!(client.try_update_root(&owner, &gate, &1, &bytes(&env, 2), &bytes(&env, 4)), Err(Ok(Error::StaleRoot)));
    assert_eq!(client.get_gate(&gate).credential_root, bytes(&env, 3));
    client.update_root(&owner, &gate, &1, &bytes(&env, 3), &bytes(&env, 4));
    assert_eq!(client.get_gate(&gate).credential_root, bytes(&env, 4));
}

#[test]
fn a_stale_epoch_is_refused_and_is_checked_before_the_root() {
    let (env, contract_id, owner, gate) = setup();
    let client = VeilPassGateClient::new(&env, &contract_id);
    client.create_gate(&owner, &gate, &bytes(&env, 1), &bytes(&env, 2));
    client.rotate_epoch(&owner, &gate, &1, &bytes(&env, 3));
    assert_eq!(client.try_update_root(&owner, &gate, &1, &bytes(&env, 3), &bytes(&env, 5)), Err(Ok(Error::StaleEpoch)));
    // Wrong epoch and wrong root together report the epoch.
    assert_eq!(client.try_update_root(&owner, &gate, &1, &bytes(&env, 9), &bytes(&env, 5)), Err(Ok(Error::StaleEpoch)));
    assert_eq!(client.try_rotate_epoch(&owner, &gate, &1, &bytes(&env, 5)), Err(Ok(Error::StaleEpoch)));
    let state = client.get_gate(&gate);
    assert_eq!((state.epoch, state.credential_root), (2, bytes(&env, 3)));
}

#[test]
fn a_retried_rotation_does_not_advance_the_epoch_twice() {
    let (env, contract_id, owner, gate) = setup();
    let client = VeilPassGateClient::new(&env, &contract_id);
    client.create_gate(&owner, &gate, &bytes(&env, 1), &bytes(&env, 2));
    client.rotate_epoch(&owner, &gate, &1, &bytes(&env, 3));
    assert_eq!(client.try_rotate_epoch(&owner, &gate, &1, &bytes(&env, 3)), Err(Ok(Error::StaleEpoch)));
    assert_eq!(client.get_gate(&gate).epoch, 2);
}

#[test]
fn epoch_overflow_has_its_own_error() {
    let (env, contract_id, owner, gate) = setup();
    let client = VeilPassGateClient::new(&env, &contract_id);
    client.create_gate(&owner, &gate, &bytes(&env, 1), &bytes(&env, 2));
    env.as_contract(&contract_id, || {
        let key = DataKey::Gate(gate.clone());
        let mut state: GateState = env.storage().persistent().get(&key).unwrap();
        state.epoch = u32::MAX;
        env.storage().persistent().set(&key, &state);
    });
    assert_eq!(client.try_rotate_epoch(&owner, &gate, &u32::MAX, &bytes(&env, 3)), Err(Ok(Error::EpochOverflow)));
    let state = client.get_gate(&gate);
    assert_eq!((state.epoch, state.credential_root), (u32::MAX, bytes(&env, 2)));
}

#[test]
fn duplicate_gates_are_rejected() {
    let (env, contract_id, owner, gate) = setup();
    let client = VeilPassGateClient::new(&env, &contract_id);
    client.create_gate(&owner, &gate, &bytes(&env, 1), &bytes(&env, 2));
    assert_eq!(client.try_create_gate(&owner, &gate, &bytes(&env, 1), &bytes(&env, 2)), Err(Ok(Error::GateExists)));
}

#[test]
fn writes_extend_persistent_storage_ttl() {
    let (env, contract_id, owner, _) = setup();
    let client = VeilPassGateClient::new(&env, &contract_id);
    let gate = String::from_str(&env, "ttl-gate");
    client.create_gate(&owner, &gate, &bytes(&env, 1), &bytes(&env, 2));
    let ttl = env.as_contract(&contract_id, || env.storage().persistent().get_ttl(&DataKey::Gate(gate)));
    assert!(ttl >= TTL_EXTEND_TO - 1);
    let instance_ttl = env.as_contract(&contract_id, || env.storage().instance().get_ttl());
    assert!(instance_ttl >= TTL_EXTEND_TO - 1);
}
