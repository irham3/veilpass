"use client";

import { getNetwork, requestAccess, signTransaction } from "@stellar/varial-sdk";
import { Buffer } from "buffer";
import { Tabs } from "radix-ui";
import { type FormEvent, useState } from "react";

import { stellarNetwork } from "@/lib/stellar/network";
import { Client } from "@/packages/contract-bindings/src";

type Operation = "create" | "update" | "rotate";
type FieldName = "gateId" | "policyHash" | "value" | "epoch" | "expectedRoot";
type Status = { tone: "idle" | "pending" | "success" | "error"; text: string };

const operations: ReadonlyArray<{ id: Operation; tab: string; effect: string; valueLabel: string; action: string }> = [
  { id: "update", tab: "Update root", effect: "Publishes a new credential root. The contract refuses it if the epoch or the current root has moved on.", valueLabel: "New credential root", action: "Publish root" },
  { id: "rotate", tab: "Rotate epoch", effect: "Advances the epoch. Every credential from the current epoch stops working until its holder enrolls again. The contract refuses it if the epoch has already moved on.", valueLabel: "New credential root", action: "Rotate epoch" },
  { id: "create", tab: "Create gate", effect: "Registers a new gate owned by the connected wallet.", valueLabel: "Credential root", action: "Create gate" },
];

const HEX_32 = /^[a-f0-9]{64}$/i;
const toHex = (input: string) => input.trim().replace(/^0x/i, "");

function validate(operation: Operation, form: { gateId: string; policyHash: string; value: string; epoch: string; expectedRoot: string }) {
  const errors: Partial<Record<FieldName, string>> = {};
  if (!form.gateId.trim() || form.gateId.length > 128) errors.gateId = "Enter a valid gate ID (1–128 characters)";
  if (operation === "create" && !HEX_32.test(toHex(form.policyHash))) errors.policyHash = "Enter exactly 32 bytes as 64 hex characters";
  if (!HEX_32.test(toHex(form.value))) errors.value = "Enter exactly 32 bytes as 64 hex characters";
  if (operation === "update" && !HEX_32.test(toHex(form.expectedRoot))) errors.expectedRoot = "Enter exactly 32 bytes as 64 hex characters";
  if ((operation === "update" || operation === "rotate") && (!/^[1-9]\d*$/.test(form.epoch) || !Number.isSafeInteger(Number(form.epoch)))) errors.epoch = "Enter the gate's current epoch as a positive integer";
  return errors;
}

function Field({ id, label, hint, error, value, onChange, mono = false }: { id: string; label: string; hint?: string; error?: string; value: string; onChange: (value: string) => void; mono?: boolean }) {
  const note = error ?? hint;
  return (
    <div>
      <label htmlFor={id}>{label}</label>
      <input id={id} value={value} onChange={(event) => onChange(event.target.value)} aria-invalid={error ? true : undefined} aria-describedby={note ? `${id}-note` : undefined} autoComplete="off" spellCheck={false} className={mono ? "mono" : undefined} />
      {note ? <p id={`${id}-note`} className={error ? "hint error" : "hint"}>{note}</p> : null}
    </div>
  );
}

export function ContractActions({ contractId, rpcUrl, configured, gateId: liveGateId, owner, epoch: liveEpoch, root: liveRoot }: { contractId: string; rpcUrl: string; configured: boolean; gateId: string; owner?: string; epoch?: number; root?: string }) {
  const [operation, setOperation] = useState<Operation>("update");
  const [gateId, setGateId] = useState(liveGateId);
  const [policyHash, setPolicyHash] = useState("");
  const [value, setValue] = useState("");
  const [epoch, setEpoch] = useState(liveEpoch ? String(liveEpoch) : "");
  const [expectedRoot, setExpectedRoot] = useState(liveRoot ?? "");
  const [errors, setErrors] = useState<Partial<Record<FieldName, string>>>({});
  const [status, setStatus] = useState<Status>({ tone: "idle", text: configured ? `Ready for a Stellar ${stellarNetwork.label} transaction` : "Add the public contract environment values to enable writes" });
  const [txHash, setTxHash] = useState("");
  const pending = status.tone === "pending";

  const progress = (text: string) => setStatus({ tone: "pending", text });

  function choose(next: string) {
    setOperation(next as Operation);
    setValue("");
    setErrors({});
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const found = validate(operation, { gateId, policyHash, value, epoch, expectedRoot });
    setErrors(found);
    if (Object.keys(found).length > 0) { setStatus({ tone: "error", text: "Fix the highlighted fields before signing" }); return; }
    try {
      setTxHash(""); progress("Checking Varial network");
      const network = await getNetwork();
      if (network.error || network.networkPassphrase !== stellarNetwork.passphrase) throw new Error(`Switch Varial to Stellar ${stellarNetwork.label} before submitting`);
      progress(`Connecting Varial on ${stellarNetwork.label}`);
      const access = await requestAccess(); if (access.error || !access.address) throw new Error("Wallet access rejected");
      const id = gateId.trim();
      if (operation !== "create" && owner && id === liveGateId && access.address !== owner) throw new Error("The connected wallet is not this gate's owner. Switch accounts in Varial.");
      const client = new Client({ contractId, rpcUrl, networkPassphrase: stellarNetwork.passphrase, publicKey: access.address, signTransaction });
      progress("Simulating contract transaction");
      const bytes = Buffer.from(toHex(value), "hex");
      const base = { owner: access.address, gate_id: id };
      const assembled = operation === "create" ? await client.create_gate({ ...base, policy_hash: Buffer.from(toHex(policyHash), "hex"), root: bytes })
        : operation === "update" ? await client.update_root({ ...base, expected_epoch: Number(epoch), expected_root: Buffer.from(toHex(expectedRoot), "hex"), new_root: bytes })
        : await client.rotate_epoch({ ...base, expected_epoch: Number(epoch), new_root: bytes });
      progress("Awaiting Varial approval");
      const sent = await assembled.signAndSend();
      if (sent.result.isErr()) throw new Error(`The contract rejected this ${stellarNetwork.label} transaction. Check the gate ID, owner, epoch and current root.`);
      const submittedHash = sent.sendTransactionResponse?.hash ?? "";
      if (!submittedHash) throw new Error("The transaction result had no hash; check its status before retrying");
      setTxHash(submittedHash); setStatus({ tone: "success", text: `Confirmed on Stellar ${stellarNetwork.label}` });
    } catch (error) { setStatus({ tone: "error", text: error instanceof Error ? error.message : "Transaction failed" }); }
  }

  return (
    <section aria-labelledby="operations-title" className="ops">
      <h2 id="operations-title">Contract operations</h2>
      <p>Only the gate owner can change a gate. Varial asks you to approve each {stellarNetwork.label} transaction.</p>
      <Tabs.Root value={operation} onValueChange={choose}>
        <Tabs.List aria-label="Operation">
          {operations.map((item) => <Tabs.Trigger key={item.id} value={item.id} disabled={pending}>{item.tab}</Tabs.Trigger>)}
        </Tabs.List>
        {operations.map((item) => (
          <Tabs.Content key={item.id} value={item.id}>
            <form onSubmit={submit} noValidate>
              <p>{item.effect}</p>
              <Field id="gate-id" label="Gate ID" value={gateId} onChange={setGateId} error={errors.gateId} />
              {item.id === "create" ? <Field id="policy-hash" label="Policy hash" hint="64 hex characters" value={policyHash} onChange={setPolicyHash} error={errors.policyHash} mono /> : null}
              <Field id="hex-value" label={item.valueLabel} hint="64 hex characters" value={value} onChange={setValue} error={errors.value} mono />
              {item.id === "update" ? <Field id="expected-root" label="Current credential root" hint={liveRoot ? "Read live from the gate. Edit it only if you know the root has changed." : "The live root could not be read"} value={expectedRoot} onChange={setExpectedRoot} error={errors.expectedRoot} mono /> : null}
              {item.id === "update" || item.id === "rotate" ? <Field id="epoch" label="Current epoch" hint={liveEpoch ? `${liveGateId} is at epoch ${liveEpoch}` : "The live epoch could not be read"} value={epoch} onChange={setEpoch} error={errors.epoch} /> : null}
              <button type="submit" className="btn dark" disabled={!configured || pending}>
                {pending ? "Working…" : `${item.action} with Varial`}
              </button>
            </form>
          </Tabs.Content>
        ))}
      </Tabs.Root>
      <p role="status" className="status">{status.text}</p>
      {txHash ? (
        <>
          <a className="tx" href={`${stellarNetwork.explorerUrl}/tx/${txHash}`} target="_blank" rel="noopener noreferrer">{txHash}</a>
          <form action="/dashboard"><button type="submit" className="link">Reload gate state</button></form>
        </>
      ) : null}
    </section>
  );
}
