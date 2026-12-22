import { useState } from "react";
import { AomiWidget } from "@aomi-labs/widget";
import { AGENT_ID, AOMI_BASE_URL, PROMPTS } from "./demo.js";

function PromptChips() {
  const [copied, setCopied] = useState("");

  async function copyPrompt(prompt) {
    try {
      await navigator.clipboard.writeText(prompt);
      setCopied(prompt);
    } catch {
      setCopied("");
    }
  }

  return (
    <div className="prompts">
      {PROMPTS.map((prompt) => (
        <button
          type="button"
          className="prompt-chip"
          key={prompt}
          onClick={() => copyPrompt(prompt)}
        >
          {copied === prompt ? "Copied. Paste it in the chat." : prompt}
        </button>
      ))}
    </div>
  );
}

export default function AgentPanel() {
  return (
    <section className="card agent-card" aria-labelledby="agent-title">
      <div className="card-head">
        <p className="eyebrow">Live Aomi agent</p>
        <h2 id="agent-title">Ask Mandate Guard</h2>
        <p className="card-sub">
          Copy a prompt, paste it into the chat, and read the verdict. The agent runs
          on Aomi staging with the <code>maxxexee/mandate</code> package.
        </p>
      </div>
      <PromptChips />
      <div className="agent-frame">
        <AomiWidget
          agent={AGENT_ID}
          baseUrl={AOMI_BASE_URL}
          theme="light"
          width="100%"
          height="100%"
          showSidebar={false}
        />
      </div>
    </section>
  );
}
