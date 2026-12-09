import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api, inr } from "../api";
import { useAuth } from "../auth.jsx";
import { Avatar, Err } from "../components/Bits.jsx";

const isUrl = (s) => /^https?:\/\//i.test(s || "");

export default function Profile() {
  const { id } = useParams();
  const { user } = useAuth();
  const nav = useNavigate();
  const [p, setP] = useState(null);
  const [verification, setVerification] = useState(null);
  const [ed, setEd] = useState(null); // which section is being edited
  const [d, setD] = useState({});
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [verificationForm, setVerificationForm] = useState({ legalName: "", phone: "", idType: "PAN", accountHolder: "", accountNumber: "", ifsc: "", accountType: "SAVINGS", consent: false, bankConsent: false });
  const [verificationFiles, setVerificationFiles] = useState([]);
  const [submittingVerification, setSubmittingVerification] = useState(false);
  const verificationFileInput = useRef(null);
  const profilePhotoInput = useRef(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const own = user?.id === id;
  const hasProfileAside = own || user?.role === "CUSTOMER" || !user;

  const load = async () => {
    try {
      const profile = await api(`/providers/${id}`);
      setP(profile);
      if (own) setVerification(await api("/verification/me"));
    } catch (e) { setErr(e.message); }
  };
  useEffect(() => { load(); }, [id, own]);

  const start = (k, init) => { setEd(k); setD(init); setErr(""); };
  const save = async (fn) => {
    try { await fn(); setEd(null); await load(); } catch (e) { setErr(e.message); }
  };
  const patch = (body) => api("/providers/me", { method: "PATCH", body });
  const set = (k) => (e) => setD({ ...d, [k]: e.target.value });
  async function send() {
    try {
      const r = await api("/jobs", { method: "POST", body: { providerId: id, message: msg } });
      nav(`/jobs/${r.id}`);
    } catch (e) { setErr(e.message); }
  }

  async function updateProfilePhoto(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setErr("");
    setUploadingPhoto(true);
    try {
      const form = new FormData();
      form.append("photo", file);
      await api("/providers/me/photo", { method: "POST", form });
      await load();
    } catch (e) { setErr(e.message); }
    finally { setUploadingPhoto(false); e.target.value = ""; }
  }

  async function requestVerification(e) {
    e.preventDefault();
    setErr("");
    setSubmittingVerification(true);
    try {
      const form = new FormData();
      Object.entries(verificationForm).forEach(([key, value]) => form.append(key, String(value)));
      verificationFiles.forEach((file) => form.append("documents", file));
      await api("/verification/me", { method: "POST", form });
      setVerificationFiles([]);
      setVerificationForm({ legalName: "", phone: "", idType: "PAN", accountHolder: "", accountNumber: "", ifsc: "", accountType: "SAVINGS", consent: false, bankConsent: false });
      if (verificationFileInput.current) verificationFileInput.current.value = "";
      await load();
    } catch (e) { setErr(e.message); }
    finally { setSubmittingVerification(false); }
  }

  if (!p) return err ? <Err>{err}</Err> : <p className="mut">Loading…</p>;

  const pen = (k, init) => own && !ed && <button className="ic" aria-label="Edit" onClick={() => start(k, init)}>✎</button>;
  const Buttons = ({ onSave, extra }) => (
    <div className="row2"><button onClick={onSave}>Save</button><button className="o" onClick={() => setEd(null)}>Cancel</button>{extra}</div>
  );
  const WorkForm = ({ onSave, extra }) => (
    <div className="wk">
      <label>Title<input value={d.title} onChange={set("title")} /></label>
      <label>Description<textarea value={d.description} onChange={set("description")} /></label>
      <label>Link (optional)<input value={d.link} onChange={set("link")} placeholder="https://" /></label>
      <Buttons onSave={onSave} extra={extra} />
    </div>
  );
  const workBody = () => ({ title: d.title, description: d.description, link: d.link });

  return (
    <>
      <div className={`provider-profile ${own ? "is-own" : ""}`}>
      {!own && <Link className="profile-back" to="/">Back to the studio directory</Link>}
      <div className={`cols ${own ? "own-profile" : ""} ${hasProfileAside ? "" : "profile-wide"}`}>
        <div>
          <Err>{err}</Err>
          {ed === "intro" ? (
            <div className="card">
              <h2>Edit intro</h2>
              <label>Full name<input value={d.name} onChange={set("name")} /></label>
              <label>Headline<input value={d.headline} onChange={set("headline")} /></label>
              <label>Location<input value={d.location} onChange={set("location")} /></label>
              <label>Starting price (₹)<input type="number" min="1" value={d.price} onChange={set("price")} /></label>
              <fieldset className="price-setting"><legend>How should customers discuss price?</legend>
                <label className={d.negotiationEnabled ? "price-choice selected" : "price-choice"}><input type="radio" name="negotiation" checked={d.negotiationEnabled} onChange={() => setD({ ...d, negotiationEnabled: true })} /><span><b>Open to offers</b><small>Customers can send a counteroffer.</small></span></label>
                <label className={!d.negotiationEnabled ? "price-choice selected" : "price-choice"}><input type="radio" name="negotiation" checked={!d.negotiationEnabled} onChange={() => setD({ ...d, negotiationEnabled: false })} /><span><b>Fixed price</b><small>Customers can chat, but only you send price offers.</small></span></label>
              </fieldset>
              <Buttons onSave={() => save(() => patch({ name: d.name, headline: d.headline, location: d.location, startingPrice: Math.round(Number(d.price) * 100), negotiationEnabled: d.negotiationEnabled }))} />
            </div>
          ) : (
            <div className="card nopad profile-hero">
              <div className="cover"><span>THE TASKBRIDGE STUDIO DIRECTORY</span><i aria-hidden="true">✳</i></div>
              <div className="pin">
                <div className="profile-avatar-wrap">
                  <Avatar name={p.user.name} src={p.user.photoUrl} />
                  {own && <><input ref={profilePhotoInput} className="profile-photo-input" type="file" accept="image/jpeg,image/png,image/webp" onChange={updateProfilePhoto} /><button type="button" className="profile-photo-button" onClick={() => profilePhotoInput.current?.click()} disabled={uploadingPhoto}>{uploadingPhoto ? "Uploading..." : "Change photo"}</button></>}
                </div>
                {pen("intro", { name: p.user.name, headline: p.headline, location: p.location, price: p.startingPrice / 100, negotiationEnabled: p.negotiationEnabled })}
                <div className="profile-intro-copy">
                  <div className="profile-name-line"><h1>{p.user.name}</h1>{p.verificationStatus === "VERIFIED" ? <span className="verified-badge" title="TaskBridge reviewed this provider’s identity documents"><span>✓</span> Verified</span> : <span className="unverified-badge">{p.verificationStatus === "PENDING" ? "Verification pending" : "Not verified"}</span>}</div>
                  {p.verificationStatus === "VERIFIED" && <p className="verification-caption">Identity reviewed by TaskBridge.</p>}
                  <p className="profile-headline">{p.headline || (own ? "Add a headline" : "Independent TaskBridge provider")}</p>
                  <div className="profile-facts"><span>{p.location || "Location not added"}</span><span><b>★ {p.ratingAvg || "New"}</b> average rating</span><span><b>{p.jobsDone}</b> completed jobs</span></div>
                  <span className={p.negotiationEnabled ? "price-style negotiable" : "price-style fixed"}>{p.negotiationEnabled ? "Open to price offers" : "Fixed price"}</span>
                </div>
              </div>
            </div>
          )}

          <div className="card">
            <div className="row"><h2>The story</h2>{pen("about", { about: p.about })}</div>
            {ed === "about" ? (<><textarea rows={5} value={d.about} onChange={set("about")} /><Buttons onSave={() => save(() => patch({ about: d.about }))} /></>) : <p>{p.about || (own ? "Tell customers what you do." : "")}</p>}
          </div>

          <div className="card">
            <div className="row"><h2>Selected projects</h2>{own && !ed && <button className="ic" aria-label="Add work" onClick={() => start("w-new", { title: "", description: "", link: "" })}>+</button>}</div>
            {ed === "w-new" && <WorkForm onSave={() => save(() => api("/providers/me/works", { method: "POST", body: workBody() }))} />}
            {p.works.map((w) => ed === w.id ? (
              <WorkForm key={w.id} onSave={() => save(() => api(`/providers/me/works/${w.id}`, { method: "PATCH", body: workBody() }))}
                extra={<button className="o dg" onClick={() => save(() => api(`/providers/me/works/${w.id}`, { method: "DELETE" }))}>Delete</button>} />
            ) : (
              <div className="wk" key={w.id}>
                <div className="row"><b>{w.title}</b>{pen(w.id, { title: w.title, description: w.description, link: w.link || "" })}</div>
                <p>{w.description}</p>
                {isUrl(w.link) && <a href={w.link} target="_blank" rel="noopener noreferrer">View project</a>}
              </div>
            ))}
            {p.works.length === 0 && ed !== "w-new" && <p className="mut">No work added yet.</p>}
          </div>

          <div className="card">
            <div className="row"><h2>What I bring</h2>{pen("skills", { skills: p.skills.join(", ") })}</div>
            {ed === "skills" ? (
              <><label>Comma separated<input value={d.skills} onChange={set("skills")} /></label>
                <Buttons onSave={() => save(() => patch({ skills: d.skills.split(",").map((s) => s.trim()).filter(Boolean) }))} /></>
            ) : p.skills.map((s) => <span className="chip" key={s}>{s}</span>)}
          </div>

          <div className="card">
            <h2>Kind words</h2>
            {p.reviews.map((r, i) => (
              <div className="wk" key={i}><b>★ {r.rating}</b> {r.comment}<div className="mut">{r.job.customer.name} · {r.job.title}</div></div>
            ))}
            {p.reviews.length === 0 && <p className="mut">No reviews yet.</p>}
          </div>
        </div>

        {hasProfileAside && <aside>
          {own ? (
            <>
              <div className="card verification-card" id="verification">
                <div className="eyebrow">Provider verification</div>
                <h2>{verification?.verificationStatus === "VERIFIED" ? "You’re verified" : verification?.verificationStatus === "PENDING" ? "Verification in progress" : "Get verified"}</h2>
                {verification?.verificationStatus === "VERIFIED" ? <><div className="verified-badge"><span>✓</span> Verified</div><p className="mut" style={{ marginTop: 12 }}>Your identity documents were reviewed. Customers can pay you after Razorpay Route onboarding is complete.</p></> : verification?.verificationStatus === "PENDING" ? <><p className="mut">Your identity documents are with the verification team. We’ll update your status after review.</p><p className="mut">Submitted {verification.request?.createdAt ? new Date(verification.request.createdAt).toLocaleDateString() : "recently"}</p></> : <>
                  {verification?.request?.rejectionReason && <div className="review-feedback"><b>What needs attention</b><br />{verification.request.rejectionReason}</div>}
                  <p className="mut">Submit one accepted ID document and your bank account details. Scans are available to verification staff only and deleted after the decision.</p>
                  <form className="verification-form" onSubmit={requestVerification}>
                    <label>Legal name<input required minLength={2} maxLength={100} value={verificationForm.legalName} onChange={(e) => setVerificationForm({ ...verificationForm, legalName: e.target.value })} autoComplete="name" /></label>
                    <label>Mobile number<input required type="tel" placeholder="9876543210" value={verificationForm.phone} onChange={(e) => setVerificationForm({ ...verificationForm, phone: e.target.value })} autoComplete="tel" /></label>
                    <label>ID document type<select value={verificationForm.idType} onChange={(e) => setVerificationForm({ ...verificationForm, idType: e.target.value })}><option value="PAN">PAN card</option><option value="PASSPORT">Passport</option><option value="DRIVING_LICENSE">Driving licence</option><option value="VOTER_ID">Voter ID</option></select></label>
                    <label>ID scan<input ref={verificationFileInput} required type="file" accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg" multiple onChange={(e) => { const next = [...e.target.files]; if (next.length > 3) { setErr("Choose up to 3 documents"); setVerificationFiles([]); e.target.value = ""; } else if (next.some((file) => file.size > 8 * 1024 * 1024)) { setErr("Each document must be 8 MB or smaller"); setVerificationFiles([]); e.target.value = ""; } else { setErr(""); setVerificationFiles(next); } }} /><small>PDF, PNG or JPEG · up to 3 files · 8 MB each</small></label>
                    <div className="verification-bank-title">Payout bank account</div>
                    <label>Account holder name<input required minLength={2} maxLength={100} value={verificationForm.accountHolder} onChange={(e) => setVerificationForm({ ...verificationForm, accountHolder: e.target.value })} autoComplete="name" /></label>
                    <label>Account number<input required inputMode="numeric" autoComplete="off" value={verificationForm.accountNumber} onChange={(e) => setVerificationForm({ ...verificationForm, accountNumber: e.target.value.replace(/\D/g, "").slice(0, 18) })} /></label>
                    <div className="fl"><label>IFSC<input required maxLength={11} value={verificationForm.ifsc} onChange={(e) => setVerificationForm({ ...verificationForm, ifsc: e.target.value.toUpperCase() })} autoComplete="off" /></label><label>Account type<select value={verificationForm.accountType} onChange={(e) => setVerificationForm({ ...verificationForm, accountType: e.target.value })}><option value="SAVINGS">Savings</option><option value="CURRENT">Current</option></select></label></div>
                    <label className="verification-consent"><input type="checkbox" checked={verificationForm.consent} onChange={(e) => setVerificationForm({ ...verificationForm, consent: e.target.checked })} /> I consent to TaskBridge using these details and ID documents to review my provider account.</label>
                    <label className="verification-consent"><input type="checkbox" checked={verificationForm.bankConsent} onChange={(e) => setVerificationForm({ ...verificationForm, bankConsent: e.target.checked })} /> I consent to sharing my payout bank details with Razorpay for linked-account onboarding and payments.</label>
                    <p className="verification-security-note">Payout details are encrypted and visible only to founders while your Razorpay Route linked account is set up. We delete them from TaskBridge after setup; Razorpay handles its own payout KYC.</p>
                    {(!verificationFiles.length || !verificationForm.consent || !verificationForm.bankConsent) && <p className="verification-blocked">Add at least one ID scan and accept both consent statements to submit.</p>}
                    <button type="submit" disabled={submittingVerification || !verificationFiles.length || !verificationForm.consent || !verificationForm.bankConsent}>{submittingVerification ? "Submitting…" : verification?.verificationStatus === "NEEDS_CHANGES" ? "Resubmit verification" : "Submit for verification"}</button>
                  </form>
                  <div className="review-feedback"><b>Before real users:</b> Get legal advice on collecting identity documents and personal data under Indian law.</div>
                </>}
              </div>
              <div className="card"><h2>Your public profile</h2><p className="mut">This is what customers see. Select the edit icon on any section to update it.</p></div>
            </>
          ) : user?.role === "CUSTOMER" ? (
            <div className="card">
              <div className="eyebrow">Start a private conversation</div>
              <h2>Chat with {p.user.name.split(" ")[0]}</h2>
              <p className="mut">Share what you need. Chat and agree on scope first{p.negotiationEnabled ? ", then make or counter an offer" : ", then the provider will send a price offer"}. Payment starts only after you accept the final offer.</p>
              <label>Your project message<textarea placeholder="A little context helps the provider understand what you need…" value={msg} onChange={(e) => setMsg(e.target.value)} /></label>
              <button onClick={send} disabled={msg.trim().length < 2}>Start chat <span aria-hidden="true">→</span></button>
            </div>
          ) : !user ? (
            <div className="card"><h2>Want to hire {p.user.name.split(" ")[0]}?</h2><Link to="/login"><button>Sign in to message</button></Link></div>
          ) : null}
        </aside>}
      </div>
      </div>
    </>
  );
}
