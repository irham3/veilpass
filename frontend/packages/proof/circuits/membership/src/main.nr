// ASCII "veilpass-nullifier". Keeps a login nullifier from ever equalling another VeilPass hash.
global NULLIFIER_DOMAIN: Field = 0x7665696c706173732d6e756c6c6966696572;

fn h2(a: Field, b: Field) -> Field {
    std::hash::pedersen_hash([a, b])
}

fn h3(a: Field, b: Field, c: Field) -> Field {
    std::hash::pedersen_hash([a, b, c])
}

fn login_nullifier_for(subject_secret: Field, challenge_hash: Field, normalized_origin_hash: Field) -> Field {
    std::hash::pedersen_hash([NULLIFIER_DOMAIN, subject_secret, challenge_hash, normalized_origin_hash])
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
        h2(subject_secret, credential_salt),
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
    assert_eq(private_app_id, h3(subject_secret, gate_id_hash, normalized_origin_hash));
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
    let credential_commitment = h2(subject_secret, credential_salt);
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
        h3(subject_secret, gate_id_hash, 5),
        login_nullifier_for(subject_secret, 6, 5),
    );
}

#[test(should_fail)]
fn rejects_a_credential_whose_leaf_was_zeroed() {
    let mut root = 0;
    for _ in 0..16 { root = h2(root, 0); }

    main(1, 7, 1_000, 4, [0; 16], [false; 16], 9, root, 2, 3, 5, 6, 900, 800, h3(1, 2, 5), login_nullifier_for(1, 6, 5));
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

    assert(h3(subject_secret, gate_id_hash, app_a_origin_hash) != h3(subject_secret, gate_id_hash, app_b_origin_hash));
}
