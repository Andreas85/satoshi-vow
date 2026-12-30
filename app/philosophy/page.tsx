import { readFile } from "node:fs/promises";
import path from "node:path";

export default async function PhilosophyPage() {
  const markdown = await readFile(path.join(process.cwd(), "PHILOSOPHY.md"), "utf8");
  const blocks = markdown
    .split("\n\n")
    .map((block) => block.trim())
    .filter(Boolean);

  return (
    <div className="page philosophy">
      <header className="hero hero-compact">
        <a className="brand-row" href="/">
          <img className="logo" src="/favicon.svg" alt="" width={30} height={30} />
          <p className="brand">
            SATOSHI VOW <small>/ verifier</small>
          </p>
        </a>
      </header>
      <article className="philosophy-body">
        {blocks.map((block) => {
          if (block.startsWith("# ")) return <h1 key={block}>{block.slice(2)}</h1>;
          if (block.startsWith("## ")) return <h2 key={block}>{block.slice(3)}</h2>;
          return <p key={block}>{block}</p>;
        })}
      </article>
      <footer className="foot">
        <p>
          <a href="/">Back to the verifier</a>
        </p>
      </footer>
    </div>
  );
}
