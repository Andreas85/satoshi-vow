export function ProtocolPanel() {
  return (
    <section className="protocol" aria-labelledby="protocol-heading">
      <p className="eyebrow">Open specification</p>
      <h2 id="protocol-heading">HP1 in brief</h2>
      <p className="lede">
        HabitProof publishes a habit record as <code>habits.json</code> and anchors each entry on
        Bitcoin. This site only reads public files and public chain data.
      </p>

      <div className="protocol-grid">
        <article>
          <h3>Canonical hashes</h3>
          <p>
            Each entry is serialized with RFC 8785 JCS, hashed with SHA-256, and encoded as
            43-character URL-safe Base64 without padding.
          </p>
        </article>
        <article>
          <h3>On-chain payloads</h3>
          <ul>
            <li><code>HP1:INIT:&lt;url&gt;</code> binds an address to a file. The latest valid INIT wins.</li>
            <li><code>HP1:S:&lt;hash&gt;</code> starts a habit.</li>
            <li><code>HP1:C:&lt;hash&gt;</code> changes a habit and must pay the previous <code>change_sats</code>.</li>
            <li><code>HP1:E:&lt;hash&gt;</code> ends a habit and must pay the previous <code>end_sats</code>.</li>
          </ul>
        </article>
        <article>
          <h3>Who may act</h3>
          <p>
            A payload counts only when the claimed Bitcoin address appears in at least one
            transaction input. A copied OP_RETURN from another wallet is ignored.
          </p>
        </article>
        <article>
          <h3>Completion and loose ends</h3>
          <p>
            After the UTC <code>until</code> date, an anchored habit that was not ended is marked
            Completed. Missing file hashes, short charity payments, and unpublished drafts are
            shown plainly.
          </p>
        </article>
      </div>

      <div className="payloads">
        <h3>Flags a verifier reports</h3>
        <dl>
          <div>
            <dt>Loose end (missing from file)</dt>
            <dd>The chain still carries an S, C, or E hash that <code>habits.json</code> no longer contains.</dd>
          </div>
          <div>
            <dt>Loose end (unpaid or underpaid penalty)</dt>
            <dd>A change or end transaction did not pay the previous charity commitment.</dd>
          </div>
          <div>
            <dt>Unanchored draft</dt>
            <dd>The file contains an entry with no matching on-chain anchor from the declared address.</dd>
          </div>
        </dl>
      </div>
    </section>
  );
}
