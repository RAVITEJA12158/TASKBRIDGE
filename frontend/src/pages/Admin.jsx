import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, inr } from "../api";
import { Pill, Err } from "../components/Bits.jsx";

export default function Admin() {
  const [ov, setOv] = useState(null);
  const [tx, setTx] = useState([]);
  const [disputes, setDisputes] = useState([]);
  const [reviewers, setReviewers] = useState([]);
  const [reviewerForm, setReviewerForm] = useState({ name: "", email: "", password: "" });
  const [revokeNotes, setRevokeNotes] = useState({});
  const [commissionInput, setCommissionInput] = useState("");
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");

  const load = () => Promise.all([api("/admin/overview"), api("/admin/transactions"), api("/admin/disputes"), api("/admin/reviewers")])
    .then(([o, t, d, r]) => { setOv(o); setCommissionInput(String(o.commissionRate)); setTx(t); setDisputes(d); setReviewers(r); })
    .catch((e) => setErr(e.message));
  useEffect(() => { load(); }, []);
  const act = async (fn, ok) => { setErr(""); setNote(""); try { await fn(); if (ok) setNote(ok); await load(); } catch (e) { setErr(e.message); } };

  if (!ov) return <Err>{err}</Err>;
  return (
    <>
      <h1>Admin</h1>
      <Err>{err}</Err>
      {note && <div className="ok-note">{note}</div>}
      <div className="fl">
        <div className="card stat">Payments received<b>{inr(ov.paymentsReceived)}</b></div>
        <div className="card stat">Commission earned<b>{inr(ov.commissionEarned)}</b></div>
        <div className="card stat">Payouts pending<b>{inr(ov.payoutsPending)}</b></div>
      </div>

      <div className="card">
        <h2>Commission rate</h2>
        <div className="commission-display"><b>{ov.commissionRate}%</b><span>flat platform fee on completed work</span></div>
        <p className="mut">Set a rate from 20% to 30%. Providers see the fee before accepting work; existing agreements keep the rate they were signed with.</p>
        <div className="row2 commission-editor"><label>New commission rate (%)<input type="number" min="20" max="30" step="1" value={commissionInput} onChange={(e) => setCommissionInput(e.target.value)} /></label><button disabled={!/^([2][0-9]|30)$/.test(commissionInput)} onClick={() => act(() => api("/admin/settings/commission", { method: "PATCH", body: { commissionRate: Number(commissionInput) } }), "Commission rate updated")}>Save rate</button></div>
      </div>

      <div className="card scroll">
        <h2>Transactions</h2>
        <table>
          <thead><tr><th>Job</th><th>Paid</th><th>Fee</th><th>Provider</th><th>Payout</th></tr></thead>
          <tbody>
            {tx.map((t) => (
              <tr key={t.id}>
                <td>{t.agreement.job.title}</td>
                <td>{inr(t.amount)} <Pill s={t.status} />{t.status === "AWAITING_CONFIRMATION" && <button onClick={() => act(() => api(`/admin/payments/${t.id}/confirm`, { method: "POST" }), "Payment confirmed; provider can start work")}>Confirm payment</button>}</td>
                <td>{t.payout ? inr(t.payout.commission) : "–"}</td>
                <td>{t.payout ? inr(t.payout.amount) : "–"}</td>
                <td>{t.payout ? <><Pill s={t.payout.status} /> {t.payout.status === "PENDING" && <button onClick={() => act(() => api(`/admin/payouts/${t.payout.id}/mark-paid`, { method: "POST" }), "Payout recorded as sent")}>Mark manually paid</button>}</> : "–"}</td>
              </tr>
            ))}
            {tx.length === 0 && <tr><td colSpan="5" className="mut">No transactions yet.</td></tr>}
          </tbody>
        </table>
      </div>

      <div className="card">
        <h2>Disputes</h2>
        {disputes.map((d) => (
          <div className="wk" key={d.id}>
            <b>{d.job.title}</b> <Pill s={d.status} />
            <p className="mut">{d.job.customer.name} vs {d.job.provider.name}: {d.reason}</p>
            {d.status === "OPEN" && (
              <div className="row2">
                <button onClick={() => act(() => api(`/admin/disputes/${d.job.id}/resolve`, { method: "POST", body: { decision: "release" } }), "Released to provider")}>Pay provider</button>
                <button className="o" onClick={() => act(() => api(`/admin/disputes/${d.job.id}/resolve`, { method: "POST", body: { decision: "refund" } }), "Refund started")}>Refund customer</button>
              </div>
            )}
          </div>
        ))}
        {disputes.length === 0 && <p className="mut">No disputes.</p>}
      </div>

      <div className="card row"><div><div className="eyebrow">Identity and payout setup</div><h2>Provider verification</h2><p className="mut">Review provider identity and payout details for manual payouts.</p></div><Link to="/verification"><button className="o">Open verification queue</button></Link></div>

      <div className="card">
        <h2>Verification reviewers</h2>
        <p className="mut">Reviewers can access provider verification only. They cannot view payouts, payments, or platform settings.</p>
        {reviewers.map((reviewer) => <div className="wk row" key={reviewer.id}><div><b>{reviewer.name}</b><div className="mut">{reviewer.email}</div></div><span className="mut">Added {new Date(reviewer.createdAt).toLocaleDateString()}</span></div>)}
        {reviewers.length === 0 && <p className="mut">No reviewers yet.</p>}
        <form className="reviewer-create-form" onSubmit={(e) => { e.preventDefault(); act(async () => { await api("/admin/reviewers", { method: "POST", body: reviewerForm }); setReviewerForm({ name: "", email: "", password: "" }); }, "Reviewer account created"); }}>
          <label>Reviewer name<input required minLength={2} maxLength={80} value={reviewerForm.name} onChange={(e) => setReviewerForm({ ...reviewerForm, name: e.target.value })} /></label>
          <label>Work email<input required type="email" value={reviewerForm.email} onChange={(e) => setReviewerForm({ ...reviewerForm, email: e.target.value })} /></label>
          <label>Temporary password <span className="mut">(12+ characters)</span><input required type="password" minLength={12} value={reviewerForm.password} onChange={(e) => setReviewerForm({ ...reviewerForm, password: e.target.value })} autoComplete="new-password" /></label>
          <button type="submit">Create reviewer</button>
        </form>
      </div>
    </>
  );
}
