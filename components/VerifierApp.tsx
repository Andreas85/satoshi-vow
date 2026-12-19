"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import type { Network, VerificationResult } from "@habitproof/core";
import { ProtocolPanel } from "./ProtocolPanel";
import { Results } from "./Results";

type Tab = "verify" | "protocol";

interface VerifyResponse {
  demo?: boolean;
  result?: VerificationResult;
  error?: string;
}

export function VerifierApp() {
  const [tab, setTab] = useState<Tab>("verify");
  const [mode, setMode] = useState<"url" | "address">("url");
  const [url, setUrl] = useState("");
  const [address, setAddress] = useState("");
  const [network, setNetwork] = useState<Network>("mainnet");
  const [esplora, setEsplora] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<VerificationResult | null>(null);
  const [demo, setDemo] = useState(false);
  const resultsRef = useRef<HTMLDivElement | null>(null);

  const shareHint = useMemo(() => {
    if (typeof window === "undefined") return "";
    return window.location.href;
  }, [result, demo]);

  useEffect(() => {
    if (result) resultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [result]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const queryUrl = params.get("url");
    const queryAddress = params.get("address");
    const queryNetwork = params.get("network");
    const queryEsplora = params.get("esplora");
    if (queryNetwork === "mainnet" || queryNetwork === "testnet4") setNetwork(queryNetwork);
    if (queryEsplora) setEsplora(queryEsplora);
    if (params.get("demo") === "1") {
      void runDemo();
      return;
    }
    if (queryUrl) {
      setMode("url");
      setUrl(queryUrl);
      void runVerify({ url: queryUrl, network: queryNetwork === "testnet4" ? "testnet4" : queryNetwork === "mainnet" ? "mainnet" : undefined, customEsploraUrl: queryEsplora || undefined });
      return;
    }
    if (queryAddress) {
      setMode("address");
      setAddress(queryAddress);
      void runVerify({
        address: queryAddress,
        network: queryNetwork === "testnet4" ? "testnet4" : "mainnet",
        customEsploraUrl: queryEsplora || undefined,
      });
    }
    // Initial query lookup only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function runDemo() {
    setLoading(true);
    setError(null);
    setDemo(true);
    setTab("verify");
    writeQuery({ demo: "1" });
    try {
      const response = await fetch("/api/demo");
      const data = (await response.json()) as VerifyResponse;
      if (!response.ok || !data.result) throw new Error(data.error || "Demo verification failed");
      setResult(data.result);
    } catch (err) {
      setResult(null);
      setError(err instanceof Error ? err.message : "Demo verification failed");
    } finally {
      setLoading(false);
    }
  }

  async function runVerify(payload: {
    url?: string;
    address?: string;
    network?: Network;
    customEsploraUrl?: string;
  }) {
    setLoading(true);
    setError(null);
    setDemo(false);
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
    if (mode === "url") {
      writeQuery({
        url,
        network,
        esplora: esplora || undefined,
      });
      void runVerify({ url, network, customEsploraUrl: esplora || undefined });
      return;
    }
    writeQuery({
      address,
      network,
      esplora: esplora || undefined,
    });
    void runVerify({ address, network, customEsploraUrl: esplora || undefined });
  }

  return (
    <div className="page">
      <header className="hero">
        <div className="hero-copy">
          <p className="brand">HabitProof</p>
          <h1>Verify a public habit record.</h1>
          <p className="lede">
            HP1 checks a <code>habits.json</code> file against Bitcoin. This verifier is read-only:
            it never asks for a wallet, a seed, or a private key.
          </p>
        </div>
        <div className="hero-actions">
          <button type="button" className="primary" onClick={() => void runDemo()} disabled={loading}>
            Open interactive demo
          </button>
          <p className="fine">Sample data showing an active habit, a paid change, a completion, and a loose end.</p>
        </div>
      </header>

      <nav className="tabs" aria-label="Verifier sections">
        <button type="button" className={tab === "verify" ? "active" : ""} onClick={() => setTab("verify")}>
          Verify
        </button>
        <button type="button" className={tab === "protocol" ? "active" : ""} onClick={() => setTab("protocol")}>
          Protocol
        </button>
      </nav>

      {tab === "protocol" ? <ProtocolPanel /> : null}

      {tab === "verify" ? (
        <>
          <form className="lookup" onSubmit={onSubmit}>
            <div className="mode">
              <button type="button" className={mode === "url" ? "active" : ""} onClick={() => setMode("url")}>
                habits.json URL
              </button>
              <button
                type="button"
                className={mode === "address" ? "active" : ""}
                onClick={() => setMode("address")}
              >
                Bitcoin address
              </button>
            </div>

            {mode === "url" ? (
              <label>
                Public habits.json URL
                <input
                  value={url}
                  onChange={(event) => setUrl(event.target.value)}
                  placeholder="https://example.com/habits.json"
                  inputMode="url"
                  autoComplete="off"
                  required
                />
              </label>
            ) : (
              <label>
                Bitcoin address
                <input
                  value={address}
                  onChange={(event) => setAddress(event.target.value)}
                  placeholder="bc1… or tb1…"
                  autoComplete="off"
                  required
                />
              </label>
            )}

            <fieldset className="network">
              <legend>Network</legend>
              <label>
                <input
                  type="radio"
                  name="network"
                  checked={network === "mainnet"}
                  onChange={() => setNetwork("mainnet")}
                />
                Mainnet
              </label>
              <label>
                <input
                  type="radio"
                  name="network"
                  checked={network === "testnet4"}
                  onChange={() => setNetwork("testnet4")}
                />
                Testnet4
              </label>
            </fieldset>

            <label>
              Custom Esplora URL <span>optional</span>
              <input
                value={esplora}
                onChange={(event) => setEsplora(event.target.value)}
                placeholder="https://mempool.space/api"
                inputMode="url"
                autoComplete="off"
              />
            </label>

            <button type="submit" className="primary" disabled={loading}>
              {loading ? "Verifying…" : "Verify"}
            </button>
          </form>

          {error ? <p className="form-error">{error}</p> : null}
          {loading && !result ? <p className="loading">Reading the public record…</p> : null}
          {result ? (
            <div ref={resultsRef}>
              <Results result={result} demo={demo} />
            </div>
          ) : null}
          {result && !demo ? <p className="share">Share this lookup: {shareHint}</p> : null}
        </>
      ) : null}

      <footer className="foot">
        <p>HabitProof Protocol HP1 · open source · read-only verifier</p>
      </footer>
    </div>
  );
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
