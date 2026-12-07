import { useEffect, useState } from "react";
import { api, inr } from "../api";
import { Pill, Err } from "../components/Bits.jsx";

export default function Admin() {
  const [ov, setOv] = useState(null);
  const [tx, setTx] = useState([]);
  const [disputes, setDisputes] = useState([]);
  const [provs, setProvs] = useState([]);
  const [reviews, setReviews] = useState([]);
  const [rate, setRate] = useState(20);
  const [acc, setAcc] = useState({});
  const [reviewNotes, setReviewNotes] = useState({});
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");

  const load = () => Promise.all([api("/admin/overview"), api("/admin/transactions"), api("/admin/disputes"), api("/admin/providers"), api("/admin/verification-requests")])
    .then(([o, t, d, p, v]) => { setOv(o); setRate(o.commissionRate); setTx(t); setDisputes(d); setProvs(p); setReviews(v); })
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
        <div className="row2"><input type="number" min="20" max="30" value={rate} onChange={(e) => setRate(e.target.value)} aria-label="Commission percent" /><button onClick={() => act(() => api("/admin/settings", { method: "PUT", body: { commissionRate: Number(rate) } }), "Saved")}>Save</button></div>
        <p className="mut">Allowed range 20–30%. Existing agreements keep the rate they were signed with.</p>
      </div>

      <div className="card scroll">
        <h2>Transactions</h2>
        <table>
          <thead><tr><th>Job</th><th>Paid</th><th>Fee</th><th>Provider</th><th>Payout</th></tr></thead>
          <tbody>
            {tx.map((t) => (
              <tr key={t.id}>
                <td>{t.agreement.job.title}</td>
                <td>{inr(t.amount)} <Pill s={t.status} /></td>
                <td>{t.payout ? inr(t.payout.commission) : "–"}</td>
                <td>{t.payout ? inr(t.payout.amount) : "–"}</td>
                <td>{t.payout ? <><Pill s={t.payout.status} /> {["PENDING", "FAILED"].includes(t.payout.status) && <button onClick={() => act(() => api(`/admin/payouts/${t.payout.id}/retry`, { method: "POST" }), "Payout retried")}>Send payout</button>}{t.payout.failureReason && <div className="mut">{t.payout.failureReason}</div>}</> : "–"}</td>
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

      <div className="card">
        <div className="row"><div><div className="eyebrow">Trust &amp; quality</div><h2>Provider profile reviews</h2></div><span className="pill">{reviews.filter((p) => p.verificationStatus === "PENDING").length} waiting</span></div>
        <p className="mut">Review public profile details and work samples. “Verified” means TaskBridge reviewed the provider’s profile and portfolio; it does not mean identity or background checks were completed.</p>
        {reviews.map((p) => (
          <div className="verification-review" key={p.userId}>
            <div className="review-head">
              <div><b>{p.user.name}</b><span className="mut"> · {p.user.email}</span><div className="mut">Joined {new Date(p.user.createdAt).toLocaleDateString()} · {p.jobsDone} completed jobs · {p.ratingCount ? `★ ${p.ratingAvg} (${p.ratingCount} reviews)` : "No reviews yet"}</div></div>
              <Pill s={p.verificationStatus} />
            </div>
            <h3>{p.headline || "No headline"}</h3>
            <p className="mut">{p.location || "No location"} · {p.skills.join(" · ") || "No skills listed"}</p>
            <p>{p.about}</p>
            <div className="review-work-grid">{p.works.map((w) => <div className="review-work" key={w.id}><b>{w.title}</b><p className="mut">{w.description}</p>{w.link && <a href={w.link} target="_blank" rel="noopener noreferrer">Open work sample ↗</a>}</div>)}</div>
            {p.verificationStatus === "NEEDS_CHANGES" && <div className="review-feedback"><b>Previous review note</b><br />{p.verificationNote}</div>}
            <label>Review note (required to request changes)<textarea value={reviewNotes[p.userId] || ""} onChange={(e) => setReviewNotes({ ...reviewNotes, [p.userId]: e.target.value })} placeholder="Tell the provider what to update" /></label>
            <div className="row2"><button onClick={() => act(() => api(`/admin/verification/${p.userId}`, { method: "PATCH", body: { status: "VERIFIED" } }), `${p.user.name} is now profile verified`)}>Approve profile</button><button className="o" disabled={(reviewNotes[p.userId] || "").trim().length < 5} onClick={() => act(() => api(`/admin/verification/${p.userId}`, { method: "PATCH", body: { status: "NEEDS_CHANGES", note: reviewNotes[p.userId] } }), `Review notes sent to ${p.user.name}`)}>Request changes</button></div>
          </div>
        ))}
        {reviews.length === 0 && <div className="empty compact-empty"><b>No profiles waiting for review</b><p className="mut">New provider requests will appear here.</p></div>}
      </div>

      <div className="card">
        <h2>Provider payout accounts</h2>
        <p className="mut">Onboard each provider as a Razorpay Route linked account, then paste the acc_… id here.</p>
        {provs.map((p) => (
          <div className="wk" key={p.userId}>
            <div className="row">
              <div><b>{p.user.name}</b> <span className="mut">{p.user.email}</span><div className="mut">{p.razorpayAccountId || "No linked account yet"}</div></div>
              <div className="row2" style={{ margin: 0 }}>
                <input placeholder="acc_ABC123" value={acc[p.userId] || ""} onChange={(e) => setAcc({ ...acc, [p.userId]: e.target.value })} style={{ margin: 0, width: 170 }} aria-label={`Linked account for ${p.user.name}`} />
                <button onClick={() => act(() => api(`/admin/providers/${p.userId}/linked-account`, { method: "PATCH", body: { accountId: acc[p.userId] } }), "Saved")}>Save</button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
