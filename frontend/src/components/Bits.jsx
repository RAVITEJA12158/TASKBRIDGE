const label = (s) => s[0] + s.slice(1).toLowerCase().replace(/_/g, " ");

export const Pill = ({ s }) => (
  <span className={"pill " + (/COMPLETED|PAID|ACCEPTED|RELEASED/.test(s) ? "ok" : /DISPUTED|FAILED|REJECTED|CANCELLED|REFUNDED/.test(s) ? "bad" : "")}>{label(s)}</span>
);

const FLOW = ["NEGOTIATING", "AGREED", "IN_PROGRESS", "SUBMITTED", "COMPLETED"];
export function Steps({ status }) {
  const k = FLOW.indexOf(status === "REVISION_REQUESTED" ? "IN_PROGRESS" : status);
  if (k < 0) return null;
  return (
    <div className="steps">
      {FLOW.map((x, i) => (
        <div key={x} className={"stp " + (i < k || k === 4 ? "d" : i === k ? "c" : "")}><i />{label(x)}</div>
      ))}
    </div>
  );
}

export const Avatar = ({ name, src = "" }) => <div className="av">{src ? <img src={src} alt={`${name || "Provider"} profile`} /> : name?.[0]}</div>;
export const Err = ({ children }) => (children ? <div className="toast" role="alert">{children}</div> : null);
