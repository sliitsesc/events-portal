"use client";

import { useState } from "react";

import { NIC_RETENTION_DAYS } from "@/lib/nic-retention";

function group(nic: string) {
  return /^\d{12}$/.test(nic) ? nic.replace(/(\d{4})(\d{4})(\d{4})/, "$1 $2 $3") : nic;
}

function mask(nic: string) {
  if (nic.length <= 6) return "•".repeat(nic.length);
  const tail = /^\d{12}$/.test(nic) ? 4 : 3;
  return `${nic.slice(0, 4)} •••• ${nic.slice(-tail)}`;
}

/** NIC row of the account details: hidden by default, with a Show button. */
export function NicValue({ nic }: { nic: string | null }) {
  const [shown, setShown] = useState(false);

  if (!nic) {
    return (
      <>
        <dt>NIC</dt>
        <dd className="font-light text-mut">
          Not added yet. You&apos;re asked for it the first time you register
          for an industry visit, and it&apos;s kept for {NIC_RETENTION_DAYS} days
          after your last visit ends.
        </dd>
      </>
    );
  }

  return (
    <>
      <dt>NIC</dt>
      <dd id="nic-value" className="tabular">
        <span>{shown ? group(nic) : mask(nic)}</span>
        <span className="mt-1 block text-xs font-light text-mut">
          Kept for {NIC_RETENTION_DAYS} days after your last industry visit
          ends, unless you have an upcoming visit.
        </span>
      </dd>
      <button
        type="button"
        aria-controls="nic-value"
        aria-pressed={shown}
        onClick={() => setShown((v) => !v)}
      >
        {shown ? "Hide" : "Show"}
        <span className="sr-only"> NIC number</span>
      </button>
    </>
  );
}
