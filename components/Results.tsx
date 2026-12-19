import type { VerificationResult, VerifiedHabit } from "@habitproof/core";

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

export function Results({
  result,
  demo,
}: {
  result: VerificationResult;
  demo: boolean;
}) {
  return (
    <section className="results" aria-live="polite">
      {demo ? (
        <p className="banner">
          Interactive demo. These habits and transactions are sample data, not a live Bitcoin record.
        </p>
      ) : null}

      <header className="result-head">
        <div>
          <p className="eyebrow">{result.network}</p>
          <h2>{result.profile?.name || "Verification result"}</h2>
          {result.profile?.website && safeHref(result.profile.website) ? (
            <a href={safeHref(result.profile.website)!} rel="noreferrer" target="_blank">
              {result.profile.website}
            </a>
          ) : null}
        </div>
        <p className={`seal ${result.ok ? "seal-ok" : "seal-flag"}`}>
          {result.errors.length > 0
            ? "Could not verify"
            : result.looseEnds.length > 0
              ? "Loose ends found"
              : "No loose ends"}
        </p>
      </header>

      <dl className="meta">
        <div>
          <dt>Address</dt>
          <dd className="mono">{result.address || "—"}</dd>
        </div>
        <div>
          <dt>habits.json</dt>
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

      {result.errors.length > 0 ? (
        <ul className="errors">
          {result.errors.map((error) => (
            <li key={error}>{error}</li>
          ))}
        </ul>
      ) : null}

      {result.habits.length > 0 ? (
        <div className="habit-list">
          {result.habits.map((habit) => (
            <HabitCard key={habit.id} habit={habit} network={result.network} />
          ))}
        </div>
      ) : null}

      {result.looseEnds.length > 0 ? (
        <section className="flags">
          <h3>Loose ends</h3>
          <ul>
            {result.looseEnds.map((loose) => (
              <li key={`${loose.kind}-${loose.txid}-${loose.hash}`}>
                <strong>{loose.kind}</strong>
                <p>{loose.detail}</p>
                <p className="mono">
                  {loose.action} {loose.hash}
                </p>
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
                <p>
                  {draft.entry.type === "end" ? draft.entry.reason : draft.entry.rule}
                </p>
                <p className="mono">{draft.hash}</p>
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
    </section>
  );
}

function HabitCard({
  habit,
  network,
}: {
  habit: VerifiedHabit;
  network: VerificationResult["network"];
}) {
  return (
    <article className={`habit status-${habit.status.replace(/\s+/g, "-").toLowerCase()}`}>
      <div className="habit-top">
        <span className="pill">{habit.status}</span>
        <span className="until">until {habit.until}</span>
      </div>
      <h3>{habit.rule}</h3>
      {habit.reason ? <p className="reason">{habit.reason}</p> : null}
      <p className="terms">
        Change {habit.changeSats.toLocaleString()} sats · End {habit.endSats.toLocaleString()} sats
      </p>
      <p className="mono charity">{habit.charity}</p>

      <ol className="chain">
        {habit.entries.map((entry) => (
          <li key={entry.hash}>
            <span className="mono">{entry.entry.type}</span>
            <span className="mono hash">{entry.hash}</span>
            {entry.anchor ? (
              <a href={explorerTx(network, entry.anchor.txid)} rel="noreferrer" target="_blank">
                anchored
              </a>
            ) : (
              <span>draft</span>
            )}
          </li>
        ))}
      </ol>

      {habit.updates.length > 0 ? (
        <div className="updates">
          <h4>Proof updates</h4>
          <ul>
            {habit.updates.map((update) => (
              <li key={`${update.entry_hash}-${update.date}-${update.note}`}>
                <time dateTime={update.date}>{update.date}</time>
                <span>{update.note}</span>
                {safeHref(update.proof_url) ? (
                  <a href={safeHref(update.proof_url)!} rel="noreferrer" target="_blank">
                    Proof
                  </a>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </article>
  );
}
