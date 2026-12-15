use poseidon::poseidon2::Poseidon2;

// ASCII "veilpass-nullifier". Keeps a login nullifier from ever equalling another VeilPass hash.
global NULLIFIER_DOMAIN: Field = 0x7665696c706173732d6e756c6c6966696572;
// ASCII "veilpass-app-id".
global APP_ID_DOMAIN: Field = 0x7665696c706173732d6170702d6964;
// ASCII "veilpass-commitment".
global COMMITMENT_DOMAIN: Field = 0x7665696c706173732d636f6d6d69746d656e74;

// Merkle nodes and the leaf stay Pedersen. They hold no secret that a linear relation could expose.
fn h2(a: Field, b: Field) -> Field {
    std::hash::pedersen_hash([a, b])
}

// Everything derived from subject_secret uses Poseidon2. Pedersen is linear in its inputs, so one
// Pedersen app ID was enough to compute the same holder's app ID for any other origin.
fn credential_commitment_for(subject_secret: Field, credential_salt: Field) -> Field {
    Poseidon2::hash([COMMITMENT_DOMAIN, subject_secret, credential_salt], 3)
}

fn private_app_id_for(subject_secret: Field, gate_id_hash: Field, normalized_origin_hash: Field) -> Field {
    Poseidon2::hash([APP_ID_DOMAIN, subject_secret, gate_id_hash, normalized_origin_hash], 4)
}

fn login_nullifier_for(subject_secret: Field, challenge_hash: Field, normalized_origin_hash: Field) -> Field {
    Poseidon2::hash([NULLIFIER_DOMAIN, subject_secret, challenge_hash, normalized_origin_hash], 4)
}

// Everything fixed for the life of a credential stays private. A public value that repeats across
// logins would let two hosts match the same holder.
fn main(
    subject_secret: Field,
    credential_salt: Field,
    credential_expiry: u64,
    leaf_nonce: Field,
    merkle_path: [Field; 16],
    path_is_right: [bool; 16],
    revocation_hash: Field,
    credential_root: pub Field,
    gate_id_hash: pub Field,
    epoch: pub u32,
    normalized_origin_hash: pub Field,
    challenge_hash: pub Field,
    proof_expiry: pub u64,
    current_time: pub u64,
    private_app_id: pub Field,
    login_nullifier: pub Field,
) {
    assert(credential_expiry >= current_time);
    assert(proof_expiry >= current_time);
    assert(proof_expiry <= credential_expiry);

    let mut current = std::hash::pedersen_hash([
        credential_commitment_for(subject_secret, credential_salt),
        gate_id_hash,
        epoch as Field,
        credential_expiry as Field,
        leaf_nonce,
        revocation_hash,
    ]);
    for i in 0..16 {
        current = if path_is_right[i] { h2(merkle_path[i], current) } else { h2(current, merkle_path[i]) };
    }
    assert_eq(current, credential_root);
    assert_eq(private_app_id, private_app_id_for(subject_secret, gate_id_hash, normalized_origin_hash));
    assert_eq(login_nullifier, login_nullifier_for(subject_secret, challenge_hash, normalized_origin_hash));
}

#[test]
fn accepts_a_valid_membership_witness() {
    let subject_secret = 1;
    let credential_salt = 7;
    let gate_id_hash = 2;
    let epoch = 3;
    let credential_expiry = 1_000_u64;
    let leaf_nonce = 4;
    let revocation_hash = 9;
    let path = [0; 16];
    let sides = [false; 16];
    let credential_commitment = credential_commitment_for(subject_secret, credential_salt);
    let mut root = std::hash::pedersen_hash([credential_commitment, gate_id_hash, epoch as Field, credential_expiry as Field, leaf_nonce, revocation_hash]);
    for _ in 0..16 { root = h2(root, 0); }

    main(
        subject_secret,
        credential_salt,
        credential_expiry,
        leaf_nonce,
        path,
        sides,
        revocation_hash,
        root,
        gate_id_hash,
        epoch,
        5,
        6,
        900,
        800,
        private_app_id_for(subject_secret, gate_id_hash, 5),
        login_nullifier_for(subject_secret, 6, 5),
    );
}

#[test(should_fail)]
fn rejects_a_credential_whose_leaf_was_zeroed() {
    let mut root = 0;
    for _ in 0..16 { root = h2(root, 0); }

    main(1, 7, 1_000, 4, [0; 16], [false; 16], 9, root, 2, 3, 5, 6, 900, 800, private_app_id_for(1, 2, 5), login_nullifier_for(1, 6, 5));
}

#[test]
fn derives_distinct_nullifiers_when_two_origins_reuse_a_challenge() {
    assert(login_nullifier_for(1, 6, 3) != login_nullifier_for(1, 6, 4));
}

#[test]
fn derives_distinct_private_ids_for_distinct_origins() {
    let subject_secret = 1;
    let gate_id_hash = 2;
    let app_a_origin_hash = 3;
    let app_b_origin_hash = 4;

    assert(private_app_id_for(subject_secret, gate_id_hash, app_a_origin_hash) != private_app_id_for(subject_secret, gate_id_hash, app_b_origin_hash));
}

// The standard Poseidon2 vector, also returned by @aztec/bb.js poseidon2Hash([1, 2]).
#[test]
fn poseidon2_matches_the_barretenberg_vector() {
    assert_eq(Poseidon2::hash([1, 2], 2), 0x038682aa1cb5ae4e0a3f13da432a95c77c5c111f6f030faf9cad641ce1ed7383);
}

// The same values the browser computes in packages/proof/src/noir.ts for these inputs.
#[test]
fn derives_the_same_values_as_the_browser() {
    assert_eq(credential_commitment_for(1, 7), 0x093930db6c222e4d50e59da79a7345f3d2b86d1a2581db879d308a524efec24b);
    assert_eq(private_app_id_for(1, 2, 5), 0x0aa1203a0c77773b9119b1a8f59a3ed3ac9f165326cd04249277fc5ce00e8a1e);
    assert_eq(login_nullifier_for(1, 6, 5), 0x1354d7f1cfd1c7a014549f7a2bf3f0d9ee214da18f934a3bc578e90cc6bf8b30);
}

// Root of the fixture credential in leaf 0 of an otherwise empty tree: subject 1, salt 7, gate 2,
// epoch 3, expiry 1000, nonce 4, revocation hash 9. Every negative test below calls `main` with this
// witness and changes exactly one input, so a failure can only come from the constraint it names.
fn fixture_root() -> Field {
    let mut root = std::hash::pedersen_hash([credential_commitment_for(1, 7), 2, 3, 1000, 4, 9]);
    for _ in 0..16 { root = h2(root, 0); }
    root
}

// Positive control. If this fails, the fixture is wrong and every negative test below proves nothing.
#[test]
fn accepts_the_fixture_witness() {
    main(1, 7, 1_000, 4, [0; 16], [false; 16], 9, fixture_root(), 2, 3, 5, 6, 900, 800, private_app_id_for(1, 2, 5), login_nullifier_for(1, 6, 5));
}

#[test(should_fail)]
fn rejects_a_proof_that_outlives_its_credential() {
    // proof_expiry 1_001 is after credential_expiry 1_000.
    main(1, 7, 1_000, 4, [0; 16], [false; 16], 9, fixture_root(), 2, 3, 5, 6, 1_001, 800, private_app_id_for(1, 2, 5), login_nullifier_for(1, 6, 5));
}

#[test(should_fail)]
fn rejects_a_proof_that_is_already_expired() {
    // proof_expiry 700 is before current_time 800.
    main(1, 7, 1_000, 4, [0; 16], [false; 16], 9, fixture_root(), 2, 3, 5, 6, 700, 800, private_app_id_for(1, 2, 5), login_nullifier_for(1, 6, 5));
}

#[test(should_fail)]
fn rejects_a_wrong_login_nullifier() {
    // The nullifier is bound to the subject, the challenge and the origin. This one is for challenge 7, not 6.
    main(1, 7, 1_000, 4, [0; 16], [false; 16], 9, fixture_root(), 2, 3, 5, 6, 900, 800, private_app_id_for(1, 2, 5), login_nullifier_for(1, 7, 5));
}

#[test(should_fail)]
fn rejects_a_private_app_id_from_another_origin() {
    // The proof is for origin 5; the private app ID was derived for origin 6.
    main(1, 7, 1_000, 4, [0; 16], [false; 16], 9, fixture_root(), 2, 3, 5, 6, 900, 800, private_app_id_for(1, 2, 6), login_nullifier_for(1, 6, 5));
}

#[test(should_fail)]
fn rejects_a_wrong_epoch() {
    // The leaf commits epoch 3. The public epoch is 4.
    main(1, 7, 1_000, 4, [0; 16], [false; 16], 9, fixture_root(), 2, 4, 5, 6, 900, 800, private_app_id_for(1, 2, 5), login_nullifier_for(1, 6, 5));
}

#[test(should_fail)]
fn rejects_a_wrong_gate_hash() {
    // The leaf commits gate 2. The gate hash is 3, and the private app ID is derived for 3 so that
    // only the Merkle root can fail.
    main(1, 7, 1_000, 4, [0; 16], [false; 16], 9, fixture_root(), 3, 3, 5, 6, 900, 800, private_app_id_for(1, 3, 5), login_nullifier_for(1, 6, 5));
}

#[test(should_fail)]
fn rejects_a_swapped_path_direction() {
    // The credential is the left child at level 0. Marking it as the right child swaps the pair.
    let mut sides = [false; 16];
    sides[0] = true;
    main(1, 7, 1_000, 4, [0; 16], sides, 9, fixture_root(), 2, 3, 5, 6, 900, 800, private_app_id_for(1, 2, 5), login_nullifier_for(1, 6, 5));
}

#[test(should_fail)]
fn rejects_a_wrong_credential_root() {
    main(1, 7, 1_000, 4, [0; 16], [false; 16], 9, fixture_root() + 1, 2, 3, 5, 6, 900, 800, private_app_id_for(1, 2, 5), login_nullifier_for(1, 6, 5));
}
