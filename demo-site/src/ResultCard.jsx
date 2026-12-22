import { RECIPIENTS, formatUnits, shortAddress } from "./demo.js";

function RecipientLine({ recipient }) {
  return (
    <div>
      <dt>Recipient</dt>
      <dd>
        {recipient.label} ({shortAddress(recipient.address)})
      </dd>
    </div>
  );
}

function AllowedResult({ result }) {
  const { verdict, amountText, spentText, recipientKey } = result;
  return (
    <div className="result result-allow" aria-live="polite">
      <div className="result-top">
        <span className="badge badge-allow">ALLOW</span>
        <span className="result-amount">{amountText} USDC</span>
      </div>
      <p className="result-message">
        Inside the mandate policy. The payment leaves through <code>mandate.spend</code>,
        signed by the agent key.
      </p>
      <dl className="result-facts">
        <RecipientLine recipient={RECIPIENTS[recipientKey]} />
        <div>
          <dt>Remaining today</dt>
          <dd>{formatUnits(verdict.projected.remainingInPeriod)} USDC</dd>
        </div>
        <div>
          <dt>Spent today</dt>
          <dd>
            {formatUnits(verdict.projected.spentInPeriod)} USDC (started at {spentText} USDC)
          </dd>
        </div>
        <div>
          <dt>Route</dt>
          <dd>
            <code>mandate.spend</code> (1 instruction)
          </dd>
        </div>
      </dl>
    </div>
  );
}

function BlockedResult({ result }) {
  const { verdict, amountText, recipientKey } = result;
  return (
    <div className="result result-block" aria-live="polite">
      <div className="result-top">
        <span className="badge badge-block">BLOCK</span>
        <span className="result-code">{verdict.code}</span>
      </div>
      <p className="result-message">{verdict.message}.</p>
      <dl className="result-facts">
        <RecipientLine recipient={RECIPIENTS[recipientKey]} />
        <div>
          <dt>Attempted</dt>
          <dd>{amountText} USDC</dd>
        </div>
        <div>
          <dt>Route</dt>
          <dd>No instruction prepared. The commit is rejected.</dd>
        </div>
      </dl>
    </div>
  );
}

export default function ResultCard({ result }) {
  if (!result) {
    return (
      <div className="result result-empty" aria-live="polite">
        <p className="result-kicker">Verdict</p>
        <p className="result-message">Choose a preset or enter a payment, then run the check.</p>
      </div>
    );
  }
  return result.verdict.allowed ? (
    <AllowedResult result={result} />
  ) : (
    <BlockedResult result={result} />
  );
}
