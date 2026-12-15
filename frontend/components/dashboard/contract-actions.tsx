"use client";

import { getNetwork, requestAccess, signTransaction } from "@stellar/freighter-api";
import { Buffer } from "buffer";
import { type FormEvent, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
const dotTone = { idle: "bg-ink-400", pending: "bg-paper-100", success: "bg-signal-400", error: "bg-alert-400" } as const;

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
    <div className="min-w-0">
      <label htmlFor={id} className="text-sm font-medium text-paper-50">{label}</label>
      <Input id={id} value={value} onChange={(event) => onChange(event.target.value)} aria-invalid={error ? true : undefined} aria-describedby={note ? `${id}-note` : undefined} autoComplete="off" spellCheck={false} className={`mt-2 h-10 bg-ink-950 text-paper-50 ${mono ? "font-mono md:text-xs" : ""}`} />
      {note ? <p id={`${id}-note`} className={`mt-1.5 text-xs leading-5 ${error ? "text-alert-400" : "text-paper-200"}`}>{note}</p> : null}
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
      setTxHash(""); progress("Checking Freighter network");
      const network = await getNetwork();
      if (network.error || network.networkPassphrase !== stellarNetwork.passphrase) throw new Error(`Switch Freighter to Stellar ${stellarNetwork.label} before submitting`);
      progress(`Connecting Freighter on ${stellarNetwork.label}`);
      const access = await requestAccess(); if (access.error || !access.address) throw new Error("Wallet access rejected");
      const id = gateId.trim();
      if (operation !== "create" && owner && id === liveGateId && access.address !== owner) throw new Error("The connected wallet is not this gate's owner. Switch accounts in Freighter.");
      const client = new Client({ contractId, rpcUrl, networkPassphrase: stellarNetwork.passphrase, publicKey: access.address, signTransaction });
      progress("Simulating contract transaction");
      const bytes = Buffer.from(toHex(value), "hex");
      const base = { owner: access.address, gate_id: id };
      const assembled = operation === "create" ? await client.create_gate({ ...base, policy_hash: Buffer.from(toHex(policyHash), "hex"), root: bytes })
        : operation === "update" ? await client.update_root({ ...base, expected_epoch: Number(epoch), expected_root: Buffer.from(toHex(expectedRoot), "hex"), new_root: bytes })
        : await client.rotate_epoch({ ...base, expected_epoch: Number(epoch), new_root: bytes });
      progress("Awaiting Freighter approval");
      const sent = await assembled.signAndSend();
      if (sent.result.isErr()) throw new Error(`The contract rejected this ${stellarNetwork.label} transaction. Check the gate ID, owner, epoch and current root.`);
      const submittedHash = sent.sendTransactionResponse?.hash ?? "";
      if (!submittedHash) throw new Error("The transaction result had no hash; check its status before retrying");
      setTxHash(submittedHash); setStatus({ tone: "success", text: `Confirmed on Stellar ${stellarNetwork.label}` });
    } catch (error) { setStatus({ tone: "error", text: error instanceof Error ? error.message : "Transaction failed" }); }
  }

  return (
    <section aria-labelledby="operations-title" className="min-w-0 rounded-xl border border-line-dark bg-ink-900 p-5 sm:p-6">
      <h2 id="operations-title" className="text-xl font-semibold tracking-[-0.02em]">Contract operations</h2>
      <p className="mt-1 text-sm leading-6 text-paper-200">Only the gate owner can change a gate. Freighter asks you to approve each {stellarNetwork.label} transaction.</p>
      <Tabs value={operation} onValueChange={choose} className="mt-5 flex-col">
        <TabsList aria-label="Operation" className="grid !h-auto w-full grid-cols-2 gap-1 bg-ink-950 p-1 sm:grid-cols-3">
          {operations.map((item) => <TabsTrigger key={item.id} value={item.id} disabled={pending} className="h-9 data-[state=active]:bg-signal-400/15 data-[state=active]:text-paper-50">{item.tab}</TabsTrigger>)}
        </TabsList>
        {operations.map((item) => (
          <TabsContent key={item.id} value={item.id}>
            <form onSubmit={submit} noValidate className="mt-3 space-y-4">
              <p className="text-sm leading-6 text-paper-200">{item.effect}</p>
              <Field id="gate-id" label="Gate ID" value={gateId} onChange={setGateId} error={errors.gateId} />
              {item.id === "create" ? <Field id="policy-hash" label="Policy hash" hint="64 hex characters" value={policyHash} onChange={setPolicyHash} error={errors.policyHash} mono /> : null}
              <Field id="hex-value" label={item.valueLabel} hint="64 hex characters" value={value} onChange={setValue} error={errors.value} mono />
              {item.id === "update" ? <Field id="expected-root" label="Current credential root" hint={liveRoot ? "Read live from the gate. Edit it only if you know the root has changed." : "The live root could not be read"} value={expectedRoot} onChange={setExpectedRoot} error={errors.expectedRoot} mono /> : null}
              {item.id === "update" || item.id === "rotate" ? <Field id="epoch" label="Current epoch" hint={liveEpoch ? `${liveGateId} is at epoch ${liveEpoch}` : "The live epoch could not be read"} value={epoch} onChange={setEpoch} error={errors.epoch} /> : null}
              <Button type="submit" size="lg" disabled={!configured || pending} className="w-full sm:w-auto sm:px-5">
                {pending ? "Working…" : `${item.action} with Freighter`}
              </Button>
            </form>
          </TabsContent>
        ))}
      </Tabs>
      <div className="mt-5 border-t border-line-dark pt-4">
        <p role="status" className="flex items-start gap-2.5 text-sm leading-6 text-paper-100">
          <span aria-hidden="true" className={`mt-2 size-2 shrink-0 rounded-full ${dotTone[status.tone]}`} />
          <span className="min-w-0 [overflow-wrap:anywhere]">{status.text}</span>
        </p>
        {txHash ? (
          <>
            <a className="mt-2 block font-mono text-xs text-signal-400 underline underline-offset-4 [overflow-wrap:anywhere]" href={`${stellarNetwork.explorerUrl}/tx/${txHash}`} target="_blank" rel="noopener noreferrer">{txHash}</a>
            <form action="/dashboard" className="mt-3"><Button type="submit" variant="outline" size="sm">Reload gate state</Button></form>
          </>
        ) : null}
      </div>
    </section>
  );
}
