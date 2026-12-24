import { AGENT_ID, PROGRAM_ID } from "./demo.js";

export function TopBar() {
  return (
    <header className="topbar">
      <span className="wordmark">Mandate x Aomi</span>
      <span className="topbar-tag">Aomi Labs hackathon</span>
    </header>
  );
}

export function Hero() {
  return (
    <section className="hero">
      <p className="eyebrow">Policy vaults for onchain agents</p>
      <h1>Aomi builds the payment. Mandate decides if it can leave the vault.</h1>
      <p className="hero-copy">
        An Aomi agent with a hot wallet can be drained by one bad prompt. Mandate
        moves the limit on chain: per-payment cap, daily cap, expiry, and allowlist.
        The agent key may only call <code>spend</code>. The vault is a PDA the agent
        does not own.
      </p>
      <div className="hero-facts">
        <span>Solana devnet</span>
        <span>30 gate tests passing</span>
        <span>No key in the gate</span>
      </div>
    </section>
  );
}

const STEPS = [
  {
    number: "01",
    title: "Aomi proposes",
    body:
      "A sentence becomes a simulated Solana payment. Aomi does not hide the " +
      "transfer. The gate decodes it before any signature.",
  },
  {
    number: "02",
    title: "The gate mirrors the policy",
    body:
      "The gate reads the recipient owner and mint, checks the allowlist, caps, " +
      "and expiry, and either rejects the commit or prepares mandate.spend.",
  },
  {
    number: "03",
    title: "The program enforces",
    body:
      "The vault PDA signs nothing. The agent key signs. The Mandate program " +
      "re-checks every limit on chain, so a gate bug can only block more.",
  },
];

export function Steps() {
  return (
    <section className="steps" aria-label="How it works">
      {STEPS.map((step) => (
        <article key={step.number}>
          <p className="step-number">{step.number}</p>
          <h3>{step.title}</h3>
          <p>{step.body}</p>
        </article>
      ))}
    </section>
  );
}

export function Notes() {
  return (
    <section className="notes">
      <h2>What is live here</h2>
      <ul>
        <li>
          The policy check runs the real policy module from the repo in your browser.
          It is a demo mandate fixture, so no wallet or payment is involved.
        </li>
        <li>
          The chat talks to the live Aomi staging agent <code>{AGENT_ID}</code>. It
          uses the demo policy in its answers unless you give it a live vault account.
        </li>
        <li>
          The Mandate program is deployed on Solana devnet at <code>{PROGRAM_ID}</code>.
          A live Aomi turn that signs a devnet spend needs a funded mandate account
          and a wallet.
        </li>
      </ul>
    </section>
  );
}

export function Footer() {
  return (
    <footer className="footer">
      <span>Mandate x Aomi</span>
      <a href="https://github.com/maxxexee/aomi-builds">Source on GitHub</a>
      <span>Built for the Aomi Labs hackathon</span>
    </footer>
  );
}
