#!/usr/bin/env bash
# Deploys fresh trial contracts to Stellar Testnet and runs one valid mint plus the rejection cases.
# Usage: run-testnet.sh <wasm-dir> <work-dir>   (needs nargo 1.0.0, bb 6.1.0, stellar, python3)
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd); wasm=$1; work=$2
mkdir -p "$work"; cp -R "$here/values" "$work/"
cp -R "$here/../../frontend/packages/proof/circuits/membership" "$work/circuit"
export STELLAR_CONFIG_HOME="$work/stellar" STELLAR_NETWORK=testnet
st() { stellar "$@" 2>>"$work/stellar.log"; }
read_() { st contract invoke --id "$1" --source trial --send no -- "${@:2}" | tr -d '"'; }

st keys generate trial --fund --overwrite
me=$(st keys public-key trial)
other=$(st keys generate other --overwrite && st keys public-key other)

# Synthetic credential, never a real one.
secret=0x1234; salt=7; leaf=4; revocation=9; gate_id=0x02; epoch=1
now=$(($(date +%s) - 60)); expiry=$((now + 7200)); cred_expiry=$((now + 2592000))
gate_hex=$(printf '%064x' 2)

values() { # origin challenge -> root, private id, nullifier
  cat > "$work/values/Prover.toml" <<T
subject_secret = "$secret"
credential_salt = "$salt"
credential_expiry = "$cred_expiry"
leaf_nonce = "$leaf"
revocation_hash = "$revocation"
gate_id_hash = "$gate_id"
epoch = "$epoch"
normalized_origin_hash = "$1"
challenge_hash = "$2"
T
  (cd "$work/values" && nargo execute 2>&1) | grep 'Circuit output' | grep -oE '0x[0-9a-f]+'
}
prove() { # name origin challenge [target]; a ZK proof unless target is evm-no-zk
  { read -r root; read -r id; read -r nullifier; } < <(values "$2" "$3")
  zeros=$(printf '"0",%.0s' {1..16}); falses=$(printf 'false,%.0s' {1..16})
  cat > "$work/circuit/Prover.toml" <<T
subject_secret = "$secret"
credential_salt = "$salt"
credential_expiry = "$cred_expiry"
leaf_nonce = "$leaf"
merkle_path = [${zeros%,}]
path_is_right = [${falses%,}]
revocation_hash = "$revocation"
credential_root = "$root"
gate_id_hash = "$gate_id"
epoch = "$epoch"
normalized_origin_hash = "$2"
challenge_hash = "$3"
proof_expiry = "$expiry"
current_time = "$now"
private_app_id = "$id"
login_nullifier = "$nullifier"
T
  (cd "$work/circuit" && nargo execute >/dev/null 2>&1 && mkdir -p "$work/$1" &&
    bb prove -t "${4:-evm}" -b target/veilpass_membership.json -w target/veilpass_membership.gz -k "$work/vk" -o "$work/$1" >/dev/null 2>&1)
}

(cd "$work/circuit" && nargo compile >/dev/null 2>&1 && bb write_vk -t evm -b target/veilpass_membership.json -o "$work" >/dev/null 2>&1)
root=$(values 0 0 | sed -n 1p); [ ${#root} = 66 ]

gate=$(st contract deploy --wasm "$wasm/trial_gate.wasm" --source trial -- --owner "$me" --vk-file-path "$work/vk" --gate_id_hash "$gate_hex" --root "${root#0x}")
mint=$(st contract deploy --wasm "$wasm/trial_mint.wasm" --source trial -- --gate "$gate")
echo "gate $gate"; echo "mint $mint"

nonce() { printf '%064x' "$1"; }
challenge() { read_ "$gate" action_field --action "$(read_ "$mint" action --to "$me" --nonce "$(nonce "$1")")"; }
origin=0x$(read_ "$gate" consumer_field --consumer "$mint")

mint_() { # label to nonce proof-dir
  echo "== $1"
  stellar contract invoke --id "$mint" --source trial --send yes -- mint --to "$2" --nonce "$(nonce "$3")" \
    --public_inputs-file-path "$4/public_inputs" --proof-file-path "$4/proof" 2>&1 | grep -oE 'Error\(Contract, #[0-9]+\)|tx/[0-9a-f]{64}|^[0-9]+$|Signing transaction: [0-9a-f]+' | sort -u || true
}

prove first "$origin" "0x$(challenge 1)"
echo "proof bytes $(wc -c < "$work/first/proof"), public input bytes $(wc -c < "$work/first/public_inputs")"
mint_ "copied proof, other recipient (expect 4)" "$other" 1 "$work/first"
cp -R "$work/first" "$work/tampered"; printf '\x01' | dd of="$work/tampered/proof" bs=1 seek=3000 conv=notrunc 2>/dev/null
mint_ "changed proof (expect 8)" "$me" 1 "$work/tampered"
prove open "$origin" "0x$(challenge 1)" evm-no-zk
mint_ "non-ZK proof of the same statement (expect 8)" "$me" 1 "$work/open"
real_now=$now; real_expiry=$expiry
now=$((real_now - 7200)); expiry=$((real_now - 3600)); prove expired "$origin" "0x$(challenge 1)"
mint_ "expired proof (expect 5)" "$me" 1 "$work/expired"
now=$((real_now + 3600)); expiry=$((real_now + 7200)); prove future "$origin" "0x$(challenge 1)"
mint_ "proof dated in the future (expect 5)" "$me" 1 "$work/future"
now=$real_now; expiry=$real_expiry
mint_ "valid proof (expect 1)" "$me" 1 "$work/first"
mint_ "same proof again (expect 6)" "$me" 1 "$work/first"
prove second "$origin" "0x$(challenge 2)"
mint_ "new proof, same holder (expect 101)" "$me" 2 "$work/second"
prove foreign 0x05 "0x$(challenge 3)"
mint_ "proof for another app (expect 3)" "$me" 3 "$work/foreign"
st contract invoke --id "$gate" --source trial --send yes -- update_root --root "$(nonce 99)" >/dev/null
prove third "$origin" "0x$(challenge 4)"
mint_ "revoked: root changed (expect 2)" "$me" 4 "$work/third"

# Same field value, different bytes: must not bypass the nullifier or the one-mint rule.
st contract invoke --id "$gate" --source trial --send yes -- update_root --root "${root#0x}" >/dev/null
alias_() { # proof-dir slot
  cp -R "$1" "$1-alias"
  python3 -I -c '
import sys
p = 21888242871839275222246405745257275088548364400416034343698204186575808495617
path, at = sys.argv[1], int(sys.argv[2]) * 32
data = bytearray(open(path, "rb").read())
data[at:at + 32] = (int.from_bytes(data[at:at + 32], "big") + p).to_bytes(32, "big")
open(path, "wb").write(data)' "$1-alias/public_inputs" "$2"
}
alias_ "$work/first" 8
mint_ "nullifier written as value + modulus (expect 8)" "$me" 1 "$work/first-alias"
prove fifth "$origin" "0x$(challenge 5)"
alias_ "$work/fifth" 7
mint_ "private ID written as value + modulus (expect 8)" "$me" 5 "$work/fifth-alias"
