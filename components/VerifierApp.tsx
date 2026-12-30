"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import type { Network, VerificationResult } from "@satoshi-vow/core";
import { Results } from "./Results";

interface VerifyResponse {
  result?: VerificationResult;
  error?: string;
}

type Lookup =
  | { kind: "url"; value: string }
  | { kind: "address"; value: string }
  | { kind: "unknown" };

const DEFAULT_NETWORK: Network = "testnet4";

export function VerifierApp() {
  const [query, setQuery] = useState("");
  const [network, setNetwork] = useState<Network>(DEFAULT_NETWORK);
  const [esplora, setEsplora] = useState("");
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<VerificationResult | null>(null);
  const resultsRef = useRef<HTMLDivElement | null>(null);
  const detected = detectLookup(query);

  useEffect(() => {
    if (result) resultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [result]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const queryUrl = params.get("url");
    const queryAddress = params.get("address");
    const queryNetwork = params.get("network");
    const queryEsplora = params.get("esplora");
    const nextNetwork = queryNetwork === "mainnet" || queryNetwork === "testnet4" ? queryNetwork : DEFAULT_NETWORK;
    setNetwork(nextNetwork);
    if (queryEsplora) setEsplora(queryEsplora);
    if (nextNetwork !== DEFAULT_NETWORK || queryEsplora) setAdvancedOpen(true);
    if (queryUrl) {
      setQuery(queryUrl);
      void runVerify({
        url: queryUrl,
        network: nextNetwork,
        customEsploraUrl: queryEsplora || undefined,
      });
      return;
    }
    if (queryAddress) {
      setQuery(queryAddress);
      void runVerify({
        address: queryAddress,
        network: nextNetwork,
        customEsploraUrl: queryEsplora || undefined,
      });
    }
    // Initial query lookup only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function runVerify(payload: {
    url?: string;
    address?: string;
    network?: Network;
    customEsploraUrl?: string;
  }) {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/verify", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await response.json()) as VerifyResponse;
      if (!response.ok || !data.result) throw new Error(data.error || "Verification failed");
      setResult(data.result);
    } catch (err) {
      setResult(null);
      setError(err instanceof Error ? err.message : "Verification failed");
    } finally {
      setLoading(false);
    }
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const lookup = detectLookup(query);
    if (lookup.kind === "unknown") {
      setResult(null);
      setError("Enter a JSON file URL or a Bitcoin address.");
      return;
    }
    if (lookup.kind === "url") {
      writeQuery({
        url: lookup.value,
        network,
        esplora: esplora || undefined,
      });
      void runVerify({ url: lookup.value, network, customEsploraUrl: esplora || undefined });
      return;
    }
    writeQuery({
      address: lookup.value,
      network,
      esplora: esplora || undefined,
    });
    void runVerify({ address: lookup.value, network, customEsploraUrl: esplora || undefined });
  }

  const networkSummary = esplora
    ? `${network === "testnet4" ? "Testnet4" : "Mainnet"} · custom Esplora`
    : network === "testnet4"
      ? "Testnet4"
      : "Mainnet";

  const detectedLabel =
    detected.kind === "url" ? "JSON file URL" : detected.kind === "address" ? "Bitcoin address" : null;
  const foundRecord = Boolean(result && result.errors.length === 0 && result.sourceUrl);

  return (
    <div className="page">
      <header className={`hero${foundRecord ? " hero-compact" : ""}`}>
        <a className="brand-row" href="/">
          <img className="logo" src="/favicon.svg" alt="" width={30} height={30} />
          <p className="brand">
            SATOSHI VOW <small>/ verifier</small>
          </p>
        </a>
        {foundRecord ? null : (
          <>
            <h1>Public habit commitments, checked against Bitcoin.</h1>
            <p className="lede">
              A person publishes a JSON file at a public URL and anchors each commitment on Bitcoin.
              Anyone can verify the record with only public data. This verifier is read-only: it never
              asks for a wallet, a seed, or a private key.
            </p>
          </>
        )}
      </header>

      {foundRecord ? null : (
        <form className="lookup" onSubmit={onSubmit}>
          <div className="lookup-row">
            <label className="sr-only" htmlFor="lookup-query">
              Enter Bitcoin address or JSON file URL
            </label>
            <input
              id="lookup-query"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Enter Bitcoin address or JSON file URL"
              autoComplete="off"
              required
            />
            <button type="submit" className="primary" disabled={loading}>
              {loading ? "Verifying…" : "Verify"}
            </button>
          </div>

          <div className="lookup-meta">
            <p className="network-summary">
              {detectedLabel ? `${detectedLabel} · ${networkSummary}` : networkSummary}
            </p>
            <button
              type="button"
              className="text-button"
              aria-expanded={advancedOpen}
              onClick={() => setAdvancedOpen((open) => !open)}
            >
              {advancedOpen ? "Hide network options" : "Change network"}
            </button>
          </div>

          {advancedOpen ? (
            <div className="advanced">
              <fieldset className="network">
                <legend>Network</legend>
                <label>
                  <input
                    type="radio"
                    name="network"
                    checked={network === "testnet4"}
                    onChange={() => setNetwork("testnet4")}
                  />
                  Testnet4
                </label>
                <label>
                  <input
                    type="radio"
                    name="network"
                    checked={network === "mainnet"}
                    onChange={() => setNetwork("mainnet")}
                  />
                  Mainnet
                </label>
              </fieldset>

              <label>
                Custom Esplora URL <span>optional</span>
                <input
                  value={esplora}
                  onChange={(event) => setEsplora(event.target.value)}
                  placeholder="https://mempool.space/testnet4/api"
                  inputMode="url"
                  autoComplete="off"
                />
              </label>
            </div>
          ) : null}
        </form>
      )}

      {error ? <p className="form-error">{error}</p> : null}
      {loading && !result ? <p className="loading">Reading the public record…</p> : null}
      {result ? (
        <div ref={resultsRef}>
          <Results result={result} />
        </div>
      ) : null}
      <footer className="foot">
        <p>
          Satoshi Vow Protocol SV1 · open source · read-only verifier ·{" "}
          <a href="/philosophy">Philosophy</a>
        </p>
      </footer>
    </div>
  );
}

function detectLookup(raw: string): Lookup {
  const value = raw.trim();
  if (!value) return { kind: "unknown" };
  if (looksLikeBitcoinAddress(value)) return { kind: "address", value };
  if (/^https?:\/\//i.test(value)) return { kind: "url", value };
  if (looksLikeHostPath(value)) return { kind: "url", value: `https://${value}` };
  return { kind: "unknown" };
}

function looksLikeBitcoinAddress(value: string): boolean {
  if (/^(bc1|tb1)[a-z0-9]{8,90}$/i.test(value)) return true;
  return /^[13mn2][1-9A-HJ-NP-Za-km-z]{25,34}$/.test(value);
}

function looksLikeHostPath(value: string): boolean {
  return /^[a-z0-9.-]+\.[a-z]{2,}([/:?#].*)?$/i.test(value);
}

function writeQuery(values: Record<string, string | undefined>) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (value) params.set(key, value);
  }
  const query = params.toString();
  const next = query ? `/?${query}` : "/";
  window.history.replaceState(null, "", next);
}
