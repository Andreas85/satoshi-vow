import type { ChangeEntry, Payees, StartEntry } from "./types";

type TermsEntry = StartEntry | ChangeEntry;

export function changePayees(entry: TermsEntry): Payees {
  return entry.change_payees;
}

export function endPayees(entry: TermsEntry): Payees {
  return entry.end_payees;
}

export function payeeAddresses(payees: Payees): string[] {
  return [...new Set(Object.values(payees))];
}

export function formatPayees(payees: Payees): string {
  return Object.entries(payees)
    .map(([name, address]) => `${name} ${address}`)
    .join(", ");
}
