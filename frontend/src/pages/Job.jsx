import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api, inr, fileUrl, kb, day } from "../api";
import { useAuth } from "../auth.jsx";
import { connect } from "../socket";
import { Pill, Steps, Err } from "../components/Bits.jsx";

const isUrl = (s) => /^https?:\/\//i.test(s || "");
const plusDays = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
export default function Job() {
  const { id } = useParams();
  const { user } = useAuth();
  const [job, setJob] = useState(null);
  const [err, setErr] = useState("");
  const [text, setText] = useState("");
  const [offer, setOffer] = useState({ amount: "", revisions: 1, deadline: plusDays(7) });
  const [sub, setSub] = useState({ link: "", note: "", files: [] });
  const [reason, setReason] = useState("");
  const [rev, setRev] = useState({ rating: 5, comment: "" });
  const [paymentInfo, setPaymentInfo] = useState(null);
  const [qrSecondsLeft, setQrSecondsLeft] = useState(60);
  const chat = useRef(null);

  const load = useCallback(() => api(`/jobs/${id}`).then(setJob).catch((e) => setErr(e.message)), [id]);
  useEffect(() => {
    load();
    const s = connect();
    s.emit("job:join", id);
    s.on("job:changed", load);
    return () => s.disconnect();
  }, [id, load]);
  useEffect(() => { if (chat.current) chat.current.scrollTop = chat.current.scrollHeight; }, [job?.messages.length, job?.offers.length]);
  useEffect(() => {
    if (!paymentInfo) return;
    const expiresAt = Date.now() + 60_000;
    setQrSecondsLeft(60);
    const timer = setInterval(() => {
      const left = Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000));
      setQrSecondsLeft(left);
      if (left === 0) {
        clearInterval(timer);
        setPaymentInfo(null);
      }
    }, 250);
    return () => clearInterval(timer);
  }, [paymentInfo]);

  const act = async (fn) => { setErr(""); try { await fn(); await load(); } catch (e) { setErr(e.message); } };
  const post = (path, body) => api(`/jobs/${id}${path}`, { method: "POST", body });

  if (!job) return err ? <Err>{err}</Err> : <p className="mut">Loading…</p>;

  const me = user.id, isCustomer = job.customerId === me, isProvider = job.providerId === me, part = isCustomer || isProvider;
  const st = job.status, ag = job.agreement, pay = ag?.payment;
  const chatOn = part && ["NEGOTIATING", "AGREED", "IN_PROGRESS", "SUBMITTED", "REVISION_REQUESTED", "DISPUTED"].includes(st);
  const live = part && st === "NEGOTIATING";
  const last = job.offers[job.offers.length - 1];
  const items = [...job.messages.map((x) => ({ t: x.createdAt, m: x })), ...job.offers.map((x) => ({ t: x.createdAt, o: x }))].sort((a, b) => new Date(a.t) - new Date(b.t));
  const name = (uid) => (uid === job.customerId ? job.customer.name : job.provider.name);

  async function startPayment() {
    setPaymentInfo(await api(`/payments/jobs/${id}/order`, { method: "POST" }));
  }

  async function reportPayment() {
    await api(`/payments/${paymentInfo.paymentId}/mark-sent`, { method: "POST" });
    setPaymentInfo(null);
    await load();
  }

  function submitWork() {
    const fd = new FormData();
    fd.append("link", sub.link);
    fd.append("note", sub.note);
    sub.files.forEach((f) => fd.append("files", f));
    return act(() => api(`/jobs/${id}/deliverables`, { method: "POST", form: fd }).then(() => setSub({ link: "", note: "", files: [] })));
  }

  return (
    <>
      <Link to="/jobs"><button className="o">← Back to jobs</button></Link><br /><br />
      <div className="cols">
        <div>
          <Err>{err}</Err>
          <div className="card">
            <div className="row"><h1>{job.title}</h1><Pill s={st} /></div>
            <div className="mut">{job.customer.name} and {job.provider.name}</div>
            <Steps status={st} />
          </div>

          <div className="card">
            <h2>Conversation</h2>
            <div className="chat" ref={chat}>
              {items.map(({ m, o }) => m ? (
                m.kind === "SYSTEM" ? <div className="msg sys" key={m.id}>{m.body}</div>
                : <div className={"msg" + (m.senderId === me ? " me" : "")} key={m.id}><small>{m.sender?.name}</small>{m.body}</div>
              ) : (
                <div className={"msg of" + (o.senderId === me ? " me" : "")} key={o.id}>
                  <small>{name(o.senderId)} sent an offer</small>
                  <b>{inr(o.amount)}</b> · {o.revisions} revision(s) · due {day(o.deadline)} <Pill s={o.status} />
                  {live && o.status === "PENDING" && o.senderId !== me && (
                    <div className="row2">
                      <button onClick={() => act(() => api(`/jobs/offers/${o.id}/respond`, { method: "POST", body: { action: "accept" } }))}>Accept offer</button>
                      <button className="o" onClick={() => act(() => api(`/jobs/offers/${o.id}/respond`, { method: "POST", body: { action: "reject" } }))}>Decline</button>
                    </div>
                  )}
                </div>
              ))}
            </div>
            {chatOn && (
              <div className="row2">
                <input aria-label="Message" placeholder="Write a message and press Enter" value={text} onChange={(e) => setText(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter" && text.trim()) { e.preventDefault(); act(() => post("/messages", { body: text }).then(() => setText(""))); } }} />
                <button disabled={!text.trim()} onClick={() => act(() => post("/messages", { body: text }).then(() => setText("")))}>Send</button>
              </div>
            )}
            {live && isCustomer && !job.provider.provider?.negotiationEnabled && <p className="fixed-price-note">This provider uses fixed pricing. Keep chatting here; they’ll send you a clear offer to review.</p>}
            {live && (isProvider || job.provider.provider?.negotiationEnabled) && (
              <details>
                <summary>Send a price offer</summary>
                <div className="fl">
                  <label>Price (₹)<input type="number" min="1" value={offer.amount || (last ? last.amount / 100 : "")} onChange={(e) => setOffer({ ...offer, amount: e.target.value })} /></label>
                  <label>Revisions<input type="number" min="0" max="10" value={offer.revisions} onChange={(e) => setOffer({ ...offer, revisions: e.target.value })} /></label>
                  <label>Deadline<input type="date" value={offer.deadline} onChange={(e) => setOffer({ ...offer, deadline: e.target.value })} /></label>
                </div>
                <button onClick={() => act(() => post("/offers", { amount: Math.round(Number(offer.amount || (last ? last.amount / 100 : 0)) * 100), revisions: Number(offer.revisions), deadline: offer.deadline }))}>Send offer</button>
              </details>
            )}
            {isCustomer && st === "NEGOTIATING" && <p><button className="o dg" onClick={() => act(() => post("/cancel"))}>Cancel this conversation</button></p>}
          </div>

          {st === "AGREED" && isCustomer && (
            <div className="card">
              <div className="row"><span>Pay {inr(ag.amount)} using the TaskBridge QR. Work starts after the admin confirms payment.</span>{!paymentInfo && pay?.status !== "AWAITING_CONFIRMATION" && <button onClick={() => act(startPayment)}>Show payment QR</button>}</div>
              {paymentInfo && <div className="manual-payment"><img src={paymentInfo.qrImageUrl} alt="TaskBridge payment QR code" /><p>Scan and pay <b>{inr(paymentInfo.amount)}</b>{paymentInfo.upiId && <> to <b>{paymentInfo.upiId}</b></>}.</p><p className="mut">QR closes in 00:{String(qrSecondsLeft).padStart(2, "0")}. After paying, report it here. Your job starts once we verify the payment.</p><button onClick={() => act(reportPayment)}>I’ve paid</button></div>}
              {pay?.status === "AWAITING_CONFIRMATION" && <p className="mut">Payment reported. Waiting for the admin to confirm it.</p>}
            </div>
          )}
          {st === "AGREED" && isProvider && <div className="card mut">Waiting for the customer’s payment.</div>}

          {isProvider && ["IN_PROGRESS", "REVISION_REQUESTED"].includes(st) && (
            <div className="card">
              <h2>Submit your work</h2>
              <label>Link (Drive, GitHub, YouTube or anything else)<input placeholder="https://" value={sub.link} onChange={(e) => setSub({ ...sub, link: e.target.value })} /></label>
              <label>Or upload files (images, video, audio, documents, zip; 50 MB each)<input type="file" multiple onChange={(e) => setSub({ ...sub, files: [...e.target.files] })} /></label>
              <label>Notes for the customer<textarea value={sub.note} onChange={(e) => setSub({ ...sub, note: e.target.value })} /></label>
              <button onClick={submitWork}>Submit deliverable</button>
            </div>
          )}

          {job.deliverables.length > 0 && (
            <div className="card">
              <h2>Deliverables</h2>
              {job.deliverables.map((dv) => (
                <div className="wk" key={dv.id}>
                  <div className="mut">Submitted {new Date(dv.createdAt).toLocaleString()}</div>
                  {dv.link && <p>{isUrl(dv.link) ? <a href={dv.link} target="_blank" rel="noopener noreferrer">{dv.link}</a> : dv.link}</p>}
                  {dv.note && <p className="mut">{dv.note}</p>}
                  {dv.files.map((f) => <div className="deliverable-file" key={f.id}>
                    {f.mime.startsWith("image/") && !f.mime.includes("svg") ? <img className="pv" src={fileUrl(f.id)} alt={f.name} />
                      : f.mime.startsWith("video/") ? <video className="pv" src={fileUrl(f.id)} controls />
                        : f.mime.startsWith("audio/") ? <audio src={fileUrl(f.id)} controls /> : null}
                    <div className="deliverable-file-actions"><span><b>{f.name}</b><small className="mut">{kb(f.size)}</small></span><a className="deliverable-download" href={fileUrl(f.id, true)} download={f.name}>Download</a></div>
                  </div>)}
                </div>
              ))}
            </div>
          )}

          {isCustomer && st === "SUBMITTED" && (
            <div className="card row">
              <span>Does the work meet what you agreed?</span>
              <span className="row2">
                <button onClick={() => act(() => post("/approve"))}>Approve and release</button>
                <button className="o" onClick={() => act(() => post("/revision"))}>Request revision</button>
              </span>
            </div>
          )}
        </div>

        <aside>
          {ag ? (
            <div className="card">
              <h2>Agreement</h2>
              <div className="kv">
                <span>Customer accepted</span><b>{day(ag.customerAcceptedAt)}</b>
                <span>Provider accepted</span><b>{day(ag.providerAcceptedAt)}</b>
                <span>Price</span><b>{inr(ag.amount)}</b>
                <span>Deadline</span><b>{day(ag.deadline)}</b>
                <span>Revisions left</span><b>{ag.revisionsLeft} of {ag.revisions}</b>
                {!isCustomer && <><span>Platform fee ({ag.commissionRate}%)</span><b>{inr(ag.commissionAmount)}</b>
                <span>Provider receives</span><b>{inr(ag.providerAmount)}</b></>}
              </div>
            </div>
          ) : <div className="card mut">The agreement and payment details appear here once you both accept an offer.</div>}

          {pay && (
            <div className="card">
              <h2>Payment</h2>
              <div className="kv">
                <span>Status</span><Pill s={pay.status} />
                {pay.payout && <><span>Provider payout</span><Pill s={pay.payout.status} /></>}
              </div>
              {pay.payout?.failureReason && isCustomer === false && <p className="mut">{pay.payout.failureReason}</p>}
            </div>
          )}

          {part && ["IN_PROGRESS", "SUBMITTED", "REVISION_REQUESTED"].includes(st) && (
            <div className="card">
              <h2>Report a problem</h2>
              <label>What went wrong?<input value={reason} onChange={(e) => setReason(e.target.value)} /></label>
              <button className="o dg" disabled={reason.trim().length < 5} onClick={() => act(() => post("/dispute", { reason }).then(() => setReason("")))}>Raise a dispute</button>
            </div>
          )}
          {job.dispute && <div className="card"><h2>Dispute</h2><p>{job.dispute.reason}</p><Pill s={job.dispute.status} /></div>}

          {isCustomer && st === "COMPLETED" && !job.review && (
            <div className="card">
              <h2>Leave a review</h2>
              <label>Rating<select value={rev.rating} onChange={(e) => setRev({ ...rev, rating: Number(e.target.value) })}>{[5, 4, 3, 2, 1].map((n) => <option key={n}>{n}</option>)}</select></label>
              <label>Comment<input value={rev.comment} onChange={(e) => setRev({ ...rev, comment: e.target.value })} /></label>
              <button onClick={() => act(() => post("/review", rev))}>Submit review</button>
            </div>
          )}
          {job.review && <div className="card"><h2>Review</h2>★ {job.review.rating} {job.review.comment}</div>}
        </aside>
      </div>
    </>
  );
}
