#!/usr/bin/env bash
# Operates the VeilPass gate contract on one named network. Deploys the committed WASM, never a local rebuild.
set -euo pipefail

usage() {
  cat >&2 <<'USAGE'
Usage: gate.sh <command> --network <testnet|mainnet> [options]

Commands
  smoke    Read the gate and one fixture revocation. Signs nothing.
  deploy   Deploy the committed WASM and print its contract ID. On mainnet it also needs --policy-hash, checked before any XLM is spent.
  create   Register a gate with an empty credential tree. Needs --policy-hash.
  extend   Keep the gate, the contract instance and its code live for 60 days.

Options
  --contract ID        Contract ID (smoke defaults to the Testnet demo contract)
  --gate ID            Gate ID (default on Testnet: premium-holder)
  --source IDENTITY    Stellar CLI identity name that signs, or a public key for smoke
  --policy-hash HEX    32-byte policy hash (64 lowercase hex characters) for create; mainnet deploy checks it too
  --rpc-url URL        Soroban RPC endpoint (required on mainnet)
USAGE
  exit 2
}

fail() { echo "gate.sh: $1" >&2; exit 1; }

[ $# -ge 1 ] || usage
command="$1"; shift
case "$command" in smoke|deploy|create|extend) ;; *) usage ;; esac

network="" contract="" gate="" source="" policy_hash="" rpc_url=""
while [ $# -gt 0 ]; do
  [ $# -ge 2 ] || usage
  case "$1" in
    --network) network="$2" ;;
    --contract) contract="$2" ;;
    --gate) gate="$2" ;;
    --source) source="$2" ;;
    --policy-hash) policy_hash="$2" ;;
    --rpc-url) rpc_url="$2" ;;
    *) usage ;;
  esac
  shift 2
done

[[ ! "$source" =~ ^S[A-Z2-7]{55}$ ]] || fail "pass an identity name, not a secret key"

case "$network" in
  testnet)
    passphrase="Test SDF Network ; September 2015"
    rpc_url="${rpc_url:-https://soroban-testnet.stellar.org}"
    gate="${gate:-premium-holder}"
    if [ "$command" = smoke ]; then
      contract="${contract:-CBGNDYPG25DSITJO7Z3TS3NJKN3RNXVRIO765FKZJXPXLEFKH2N2TK5W}"
      source="${source:-GDVP7QVOCQ4L4CDNXVWD53ATXGYDXTDOYVFPJ3UA5OTWJW7XGXSNFXRJ}"
    fi ;;
  mainnet)
    passphrase="Public Global Stellar Network ; September 2015"
    [ -n "$rpc_url" ] || fail "--rpc-url is required on mainnet" ;;
  *) usage ;;
esac

[ -n "$source" ] || fail "--source is required"
if [ "$command" != deploy ]; then
  [ -n "$contract" ] || fail "--contract is required"
  [[ "$gate" =~ ^[A-Za-z0-9_-]+$ ]] || fail "--gate is required and may contain only letters, digits, _ and -"
fi

connection=(--rpc-url "$rpc_url" --network-passphrase "$passphrase")
signer=("${connection[@]}" --source-account "$source")
wasm="$(cd "$(dirname "$0")/../artifacts" && pwd)/veilpass_gate.wasm"
zero_hash="0000000000000000000000000000000000000000000000000000000000000000"

confirm_mainnet() {
  [ "$network" = mainnet ] || return 0
  echo "$1" >&2
  echo "This spends real XLM from '$source'. Type mainnet to continue:" >&2
  read -r answer
  [ "$answer" = mainnet ] || fail "cancelled"
}

case "$command" in
  smoke)
    stellar contract invoke --id "$contract" "${signer[@]}" --send no -- get_gate --gate_id "$gate"
    stellar contract invoke --id "$contract" "${signer[@]}" --send no -- is_revoked --gate_id "$gate" --revocation_hash "$zero_hash" ;;
  deploy)
    if [ "$network" = mainnet ]; then
      [[ "$policy_hash" =~ ^[0-9a-f]{64}$ ]] || fail "mainnet deploy needs --policy-hash (64 lowercase hex characters). Check it now: create runs after the deploy has spent XLM"
    fi
    echo "WASM sha256: $(shasum -a 256 "$wasm" | cut -d' ' -f1)" >&2
    confirm_mainnet "Deploying the gate contract to Mainnet. The contract cannot be upgraded. The next step registers policy hash $policy_hash."
    stellar contract deploy --wasm "$wasm" "${signer[@]}" ;;
  create)
    [[ "$policy_hash" =~ ^[0-9a-f]{64}$ ]] || fail "--policy-hash must be 64 lowercase hex characters"
    owner="$(stellar keys public-key "$source")"
    confirm_mainnet "Creating gate '$gate' owned by $owner. The owner cannot be changed later."
    stellar contract invoke --id "$contract" "${signer[@]}" --send yes -- create_gate --owner "$owner" --gate_id "$gate" --policy_hash "$policy_hash" --root "$zero_hash" ;;
  extend)
    ledgers=1036800 # 60 days of 5-second ledgers, the same as TTL_EXTEND_TO in src/lib.rs
    confirm_mainnet "Extending gate '$gate', the contract instance and its code to 60 days."
    key="$(printf '{"vec":[{"symbol":"Gate"},{"string":"%s"}]}' "$gate" | stellar xdr encode --type ScVal --input json)"
    deployed="$(mktemp)"; trap 'rm -f "$deployed"' EXIT
    stellar contract fetch --id "$contract" "${connection[@]}" > "$deployed"
    stellar contract extend --id "$contract" --key-xdr "$key" --durability persistent --ledgers-to-extend "$ledgers" "${signer[@]}"
    stellar contract extend --id "$contract" --ledgers-to-extend "$ledgers" "${signer[@]}"
    stellar contract extend --wasm "$deployed" --ledgers-to-extend "$ledgers" "${signer[@]}" ;;
esac
