"use client";

import { useState } from "react";
import { habitDisplayTitle } from "@satoshi-vow/core/title";
import type { VerificationResult, VerifiedHabit } from "@satoshi-vow/core";

function explorerTx(network: VerificationResult["network"], txid: string): string {
  return network === "testnet4"
    ? `https://mempool.space/testnet4/tx/${txid}`
    : `https://mempool.space/tx/${txid}`;
}

function safeHref(url: string): string | null {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") return parsed.toString();
    return null;
  } catch {
    return null;
  }
}

function formatUtcDate(unixSeconds: number): string {
  return new Date(unixSeconds * 1000).toISOString().slice(0, 10);
}

function habitStartDate(habit: VerifiedHabit): string | null {
  const start = habit.entries.find((entry) => entry.entry.type === "start");
  const blockTime = start?.anchor?.blockTime;
  return typeof blockTime === "number" ? formatUtcDate(blockTime) : null;
}

function entryText(entry: VerifiedHabit["entries"][number]): string {
  if (entry.entry.type === "end") return entry.entry.reason;
  if (entry.entry.type === "complete") return entry.entry.note || "Completed";
  return habitDisplayTitle(entry.entry.title, entry.entry.rule);
}

function entryTypeLabel(type: VerifiedHabit["entries"][number]["entry"]["type"]): string {
  if (type === "start") return "Start";
  if (type === "change") return "Change";
  if (type === "complete") return "Complete";
  return "End";
}

function entryStartDate(entry: VerifiedHabit["entries"][number]): string | null {
  const blockTime = entry.anchor?.blockTime;
  return typeof blockTime === "number" ? formatUtcDate(blockTime) : null;
}

function congruenceLabel(looseKind: string): string {
  if (looseKind.includes("missing from file")) return "Commitment missing from file";
  if (looseKind.includes("penalty")) return "Payment missing or short";
  return looseKind;
}

function formatPayees(payees: Record<string, string> | undefined): string {
  return Object.entries(payees ?? {})
    .map(([name, address]) => `${name} ${address}`)
    .join(", ");
}

function payeeNames(payees: Record<string, string> | undefined): string {
  const names = Object.keys(payees ?? {});
  return names.length > 0 ? names.join(", ") : "—";
}

function entryPayees(
  entry: VerifiedHabit["entries"][number]["entry"],
  kind: "change" | "end",
): Record<string, string> {
  if (entry.type !== "start" && entry.type !== "change") return {};
  return kind === "change" ? entry.change_payees : entry.end_payees;
}

function splitRule(rule: string): { lead: string; clauses: string[] } {
  const parts = rule
    .split(/\n+/)
    .map((part) => part.trim())
    .filter(Boolean);
  return { lead: parts[0] ?? rule, clauses: parts.slice(1) };
}

function statusClass(status: VerifiedHabit["status"]): string {
  return `status-${status.replace(/\s+/g, "-").toLowerCase()}`;
}

function daysRemainingLabel(days: number): string {
  return days === 1 ? "1 day remaining" : `${days} days remaining`;
}

function draftLabel(entry: VerificationResult["unanchoredDrafts"][number]): string {
  if (entry.entry.type === "end") return entry.entry.reason;
  if (entry.entry.type === "complete") return entry.entry.note || "Completed";
  return habitDisplayTitle(entry.entry.title, entry.entry.rule);
}

export function Results({ result }: { result: VerificationResult }) {
  const [detailsOpen, setDetailsOpen] = useState(false);
  const activeCount = result.habits.filter((habit) => habit.status === "Active").length;
  const draftCount = result.habits.filter((habit) => habit.status === "Unanchored draft").length;

  return (
    <section className="results" aria-live="polite">
      <header className="result-head">
        <div>
          <p className="kicker">
            Profile · {result.network}
            {result.profile?.name ? ` · ${result.profile.name}` : ""}
          </p>
          <h2>{result.profile?.name || "Verification result"}</h2>
          {result.profile?.website && safeHref(result.profile.website) ? (
            <a href={safeHref(result.profile.website)!} rel="noreferrer" target="_blank">
              {result.profile.website}
            </a>
          ) : null}
        </div>
        <div className="stats">
          <div className="stat">
            <div className="k">Record</div>
            <div className={`v ${result.ok ? "ok" : "warn"}`}>
              {result.errors.length > 0
                ? "Unverified"
                : result.looseEnds.length > 0
                  ? "Mismatch"
                  : "Congruent"}
            </div>
          </div>
          <div className="stat">
            <div className="k">Active</div>
            <div className="v">{activeCount}</div>
          </div>
          <div className="stat">
            <div className="k">Drafts</div>
            <div className={`v ${draftCount > 0 ? "warn" : ""}`}>{draftCount}</div>
          </div>
        </div>
      </header>

      {result.errors.length > 0 ? (
        <ul className="errors">
          {result.errors.map((error) => (
            <li key={error}>{error}</li>
          ))}
        </ul>
      ) : null}

      {result.habits.length > 0 ? (
        <div className="ledger">
          <div className="lhead">
            <div>Status</div>
            <div>Commitment</div>
            <div>Stake if broken</div>
            <div>Record</div>
          </div>
          {result.habits.map((habit) => (
            <HabitRow key={habit.id} habit={habit} network={result.network} />
          ))}
        </div>
      ) : null}

      {result.looseEnds.length > 0 ? (
        <section className="flags">
          <h3>On-chain mismatches</h3>
          <ul>
            {result.looseEnds.map((loose) => (
              <li key={`${loose.kind}-${loose.txid}-${loose.hash}`}>
                <strong>{congruenceLabel(loose.kind)}</strong>
                <p>{loose.detail}</p>
                <a href={explorerTx(result.network, loose.txid)} rel="noreferrer" target="_blank">
                  View transaction
                </a>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {result.unanchoredDrafts.length > 0 ? (
        <section className="flags drafts">
          <h3>Unanchored drafts</h3>
          <ul>
            {result.unanchoredDrafts.map((draft) => (
              <li key={draft.hash}>
                <strong>Unanchored draft</strong>
                <p>{draftLabel(draft)}</p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {result.warnings.length > 0 ? (
        <section className="warnings">
          <h3>Notes</h3>
          <ul>
            {result.warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </section>
      ) : null}

      <button
        type="button"
        className="text-button details-toggle"
        aria-expanded={detailsOpen}
        onClick={() => setDetailsOpen((open) => !open)}
      >
        {detailsOpen ? "Hide record details" : "Show record details"}
      </button>

      {detailsOpen ? (
        <dl className="meta">
          <div>
            <dt>Address</dt>
            <dd className="mono">{result.address || "—"}</dd>
          </div>
          <div>
            <dt>JSON file</dt>
            <dd>
              {result.sourceUrl && safeHref(result.sourceUrl) ? (
                <a href={safeHref(result.sourceUrl)!} rel="noreferrer" target="_blank">
                  {result.sourceUrl}
                </a>
              ) : (
                "—"
              )}
            </dd>
          </div>
          <div>
            <dt>Transactions scanned</dt>
            <dd>{result.transactionCount}</dd>
          </div>
          <div>
            <dt>Checked</dt>
            <dd>{new Date(result.checkedAt).toUTCString()}</dd>
          </div>
        </dl>
      ) : null}
    </section>
  );
}

function HabitRow({
  habit,
  network,
}: {
  habit: VerifiedHabit;
  network: VerificationResult["network"];
}) {
  const [changesOpen, setChangesOpen] = useState(false);
  const status = habit.status;
  const startDate = habitStartDate(habit);
  const title = habitDisplayTitle(habit.title, habit.rule);
  const { lead, clauses } = splitRule(habit.rule);
  const showLead = Boolean(habit.title) || lead !== title;
  const startAnchor = habit.entries.find((entry) => entry.entry.type === "start")?.anchor;

  return (
    <article className={`habit row ${statusClass(status)}`}>
      <div>
        <span className="badge">{status}</span>
        <span className="when">
          {startDate ? `anchored ${startDate}` : "start date pending"}
          {habit.until ? ` · ends ${habit.until}` : ""}
          {status === "Active" && habit.daysRemaining !== null
            ? ` · ${daysRemainingLabel(habit.daysRemaining)}`
            : ""}
        </span>
      </div>
      <div>
        <h3>{title}</h3>
        {showLead ? <p className="rule">{lead}</p> : null}
        {clauses.length > 0 ? (
          <details>
            <summary>rule clauses</summary>
            <ul className="clauses">
              {clauses.map((clause) => (
                <li key={clause}>{clause}</li>
              ))}
            </ul>
          </details>
        ) : null}
        {habit.reason ? <p className="reason">{habit.reason}</p> : null}
        {habit.completeNote ? <p className="reason">{habit.completeNote}</p> : null}
        {habit.proofUrl && safeHref(habit.proofUrl) ? (
          <p className="reason">
            <a href={safeHref(habit.proofUrl)!} rel="noreferrer" target="_blank">
              View proof
            </a>
          </p>
        ) : null}
        <span className="hash">SV1 · {habit.id}</span>
      </div>
      <div className="stake">
        <div className="s">
          <span className="k">
            Change
            <span className="to">→ {payeeNames(habit.changePayees)}</span>
          </span>
          <span className="v">
            <b>{habit.changeSats.toLocaleString()}</b> sats
          </span>
        </div>
        <div className="s">
          <span className="k">
            End
            <span className="to">→ {payeeNames(habit.endPayees)}</span>
          </span>
          <span className="v">
            <b>{habit.endSats.toLocaleString()}</b> sats
          </span>
        </div>
        <p className="terms">Change payees: {formatPayees(habit.changePayees)}</p>
        <p className="terms">End payees: {formatPayees(habit.endPayees)}</p>
      </div>
      <div className="acts">
        {startAnchor ? (
          <a className="btn small" href={explorerTx(network, startAnchor.txid)} rel="noreferrer" target="_blank">
            View anchor tx ↗
          </a>
        ) : (
          <span className="when">Not anchored yet</span>
        )}
        <button
          type="button"
          className="text-button details-toggle"
          aria-expanded={changesOpen}
          onClick={() => setChangesOpen((open) => !open)}
        >
          {changesOpen ? "Hide changes" : "Show changes"}
        </button>
      </div>

      {changesOpen ? (
        <ol className="chain">
          {habit.entries.map((entry) => {
            const started = entryStartDate(entry);
            return (
              <li key={entry.hash}>
                <span className="change-type">{entryTypeLabel(entry.entry.type)}</span>
                <span>{entryText(entry)}</span>
                {entry.entry.type === "start" || entry.entry.type === "change" ? (
                  <span className="rule">{entry.entry.rule}</span>
                ) : null}
                {entry.entry.type === "start" || entry.entry.type === "change" ? (
                  <span className="until">
                    {started ? `Started ${started}` : "Start date pending"}
                    {entry.entry.until ? ` · Ends ${entry.entry.until}` : ""}
                  </span>
                ) : started ? (
                  <span className="until">
                    {entry.entry.type === "complete"
                      ? "Completed"
                      : habit.status === "Failed"
                        ? "Failed"
                        : "Ended"}{" "}
                    {started}
                  </span>
                ) : null}
                {entry.entry.type === "complete" && entry.entry.proof_url && safeHref(entry.entry.proof_url) ? (
                  <a href={safeHref(entry.entry.proof_url)!} rel="noreferrer" target="_blank">
                    View proof
                  </a>
                ) : null}
                {entry.entry.type === "start" || entry.entry.type === "change" ? (
                  <span className="terms">
                    Change {entry.entry.change_sats.toLocaleString()} sats · End{" "}
                    {entry.entry.end_sats.toLocaleString()} sats
                    {" · "}
                    Change payees: {formatPayees(entryPayees(entry.entry, "change"))}
                    {" · "}
                    End payees: {formatPayees(entryPayees(entry.entry, "end"))}
                  </span>
                ) : null}
                <span className="hash">{entry.hash}</span>
                {entry.anchor ? (
                  <a href={explorerTx(network, entry.anchor.txid)} rel="noreferrer" target="_blank">
                    View transaction
                  </a>
                ) : (
                  <span>Not anchored yet</span>
                )}
              </li>
            );
          })}
        </ol>
      ) : null}
    </article>
  );
}
