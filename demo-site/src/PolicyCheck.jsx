import { useState } from "react";
import { PRESETS, RECIPIENTS, checkPayment } from "./demo.js";
import ResultCard from "./ResultCard.jsx";

function PolicyHeader() {
  return (
    <div className="card-head">
      <p className="eyebrow">Try the rule</p>
      <h2 id="policy-check-title">Policy check</h2>
      <p className="card-sub">
        Demo mandate on Solana devnet. Per payment 2 USDC. Daily cap 5 USDC.
        Allowlist: merchant and partner. Expires 2026-12-31.
      </p>
    </div>
  );
}

function Presets({ onPick }) {
  return (
    <div className="presets" role="group" aria-label="Example payments">
      {PRESETS.map((preset) => (
        <button
          type="button"
          className="preset"
          key={preset.label}
          onClick={() => onPick(preset)}
        >
          {preset.label}
        </button>
      ))}
    </div>
  );
}

function RecipientSelect({ recipientKey, onChange }) {
  return (
    <label className="field">
      <span>Recipient</span>
      <select value={recipientKey} onChange={(event) => onChange(event.target.value)}>
        {Object.entries(RECIPIENTS).map(([key, recipient]) => (
          <option key={key} value={key}>
            {recipient.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function PaymentForm({ values, onChange, onSubmit }) {
  return (
    <form className="form" onSubmit={onSubmit}>
      <label className="field">
        <span>Amount (USDC)</span>
        <input
          inputMode="decimal"
          value={values.amountText}
          onChange={(event) => onChange({ amountText: event.target.value })}
          placeholder="1.5"
        />
      </label>
      <RecipientSelect
        recipientKey={values.recipientKey}
        onChange={(recipientKey) => onChange({ recipientKey })}
      />
      <label className="field">
        <span>Spent today (USDC)</span>
        <input
          inputMode="decimal"
          value={values.spentText}
          onChange={(event) => onChange({ spentText: event.target.value })}
          placeholder="0"
        />
      </label>
      <button type="submit" className="check-button">
        Check payment
      </button>
    </form>
  );
}

function PolicyFooter() {
  return (
    <p className="card-foot">
      The check runs the same policy math as the Mandate program and the Node gate.
      A bug here can only be stricter than the chain. The chain re-checks at execution.
    </p>
  );
}

function evaluate(input, setResult, setError) {
  try {
    setError("");
    setResult(checkPayment(input));
  } catch (cause) {
    setResult(null);
    setError(String(cause?.message ?? cause));
  }
}

function usePolicyCheck() {
  const [values, setValues] = useState({
    amountText: "1.5",
    recipientKey: "merchant",
    spentText: "0",
  });
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const run = (input) => evaluate(input, setResult, setError);

  function applyPreset(preset) {
    const next = {
      amountText: preset.amount,
      recipientKey: preset.recipient,
      spentText: preset.spent,
    };
    setValues(next);
    run(next);
  }

  return {
    values,
    result,
    error,
    setValues,
    applyPreset,
    submit: (event) => {
      event.preventDefault();
      run(values);
    },
  };
}

export default function PolicyCheck() {
  const state = usePolicyCheck();
  return (
    <section className="card" aria-labelledby="policy-check-title">
      <PolicyHeader />
      <Presets onPick={state.applyPreset} />
      <PaymentForm
        values={state.values}
        onChange={(patch) => state.setValues((current) => ({ ...current, ...patch }))}
        onSubmit={state.submit}
      />
      {state.error ? <p className="form-error">{state.error}</p> : null}
      <ResultCard result={state.result} />
      <PolicyFooter />
    </section>
  );
}
