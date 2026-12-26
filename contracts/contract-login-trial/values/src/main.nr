use poseidon::poseidon2::Poseidon2;

// Computes the public values for one synthetic credential in an otherwise empty tree.
// The hashes match packages/proof/circuits/membership/src/main.nr.
fn main(subject_secret: Field, credential_salt: Field, credential_expiry: u64, leaf_nonce: Field, revocation_hash: Field,
    gate_id_hash: Field, epoch: u32, normalized_origin_hash: Field, challenge_hash: Field) -> pub [Field; 3] {
    let commitment = Poseidon2::hash([0x7665696c706173732d636f6d6d69746d656e74, subject_secret, credential_salt], 3);
    let mut root = std::hash::pedersen_hash([commitment, gate_id_hash, epoch as Field, credential_expiry as Field, leaf_nonce, revocation_hash]);
    for _ in 0..16 { root = std::hash::pedersen_hash([root, 0]); }
    [
        root,
        Poseidon2::hash([0x7665696c706173732d6170702d6964, subject_secret, gate_id_hash, normalized_origin_hash], 4),
        Poseidon2::hash([0x7665696c706173732d6e756c6c6966696572, subject_secret, challenge_hash, normalized_origin_hash], 4),
    ]
}
