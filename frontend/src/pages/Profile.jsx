import { useEffect, useState } from "react";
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
  const own = user?.id === id;

  const load = async () => {
    try {
      const profile = await api(`/providers/${id}`);
      setP(profile);
      if (own) setVerification(await api("/providers/me/verification"));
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

  async function requestVerification() {
    setErr("");
    try { await api("/providers/me/verification-request", { method: "POST" }); await load(); }
    catch (e) { setErr(e.message); }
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
      {!own && <><Link to="/"><button className="o">← All providers</button></Link><br /><br /></>}
      <div className="cols">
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
            <div className="card nopad">
              <div className="cover" />
              <div className="pin">
                <Avatar name={p.user.name} />
                {pen("intro", { name: p.user.name, headline: p.headline, location: p.location, price: p.startingPrice / 100, negotiationEnabled: p.negotiationEnabled })}
                <div className="profile-name-line"><h1>{p.user.name}</h1>{p.verificationStatus === "VERIFIED" && <span className="verified-badge" title="TaskBridge reviewed this provider’s profile and portfolio"><span>✓</span> Profile reviewed</span>}</div>
                {p.verificationStatus === "VERIFIED" && <p className="verification-caption">TaskBridge reviewed this profile and portfolio.</p>}
                <div>{p.headline || (own ? "Add a headline" : "")}</div>
                <div className="mut">{p.location} · ★ {p.ratingAvg || "New"} · {p.jobsDone} jobs done · <b>From {inr(p.startingPrice)}</b></div>
                <span className={p.negotiationEnabled ? "price-style negotiable" : "price-style fixed"}>{p.negotiationEnabled ? "Open to price offers" : "Fixed price"}</span>
              </div>
            </div>
          )}

          <div className="card">
            <div className="row"><h2>About</h2>{pen("about", { about: p.about })}</div>
            {ed === "about" ? (<><textarea rows={5} value={d.about} onChange={set("about")} /><Buttons onSave={() => save(() => patch({ about: d.about }))} /></>) : <p>{p.about || (own ? "Tell customers what you do." : "")}</p>}
          </div>

          <div className="card">
            <div className="row"><h2>Featured work</h2>{own && !ed && <button className="ic" aria-label="Add work" onClick={() => start("w-new", { title: "", description: "", link: "" })}>+</button>}</div>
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
            <div className="row"><h2>Skills</h2>{pen("skills", { skills: p.skills.join(", ") })}</div>
            {ed === "skills" ? (
              <><label>Comma separated<input value={d.skills} onChange={set("skills")} /></label>
                <Buttons onSave={() => save(() => patch({ skills: d.skills.split(",").map((s) => s.trim()).filter(Boolean) }))} /></>
            ) : p.skills.map((s) => <span className="chip" key={s}>{s}</span>)}
          </div>

          <div className="card">
            <h2>Reviews</h2>
            {p.reviews.map((r, i) => (
              <div className="wk" key={i}><b>★ {r.rating}</b> {r.comment}<div className="mut">{r.job.customer.name} · {r.job.title}</div></div>
            ))}
            {p.reviews.length === 0 && <p className="mut">No reviews yet.</p>}
          </div>
        </div>

        <aside>
          {own ? (
            <>
              <div className="card verification-card">
                <div className="eyebrow">Trust on TaskBridge</div>
                <h2>{verification?.verificationStatus === "VERIFIED" ? "Your profile is reviewed" : verification?.verificationStatus === "PENDING" ? "Your profile is in review" : verification?.verificationStatus === "NEEDS_CHANGES" ? "A few updates are needed" : "Request a profile review"}</h2>
                {verification?.verificationStatus === "VERIFIED" ? <><div className="verified-badge"><span>✓</span> Profile reviewed</div><p className="mut" style={{ marginTop: 12 }}>Customers can see that TaskBridge reviewed your public profile and portfolio.</p></> : verification?.verificationStatus === "PENDING" ? <p className="mut">Your public profile and work samples are in the review queue. We’ll update this status when the review is complete.</p> : <>
                  {verification?.verificationStatus === "NEEDS_CHANGES" && <div className="review-feedback"><b>Review note</b><br />{verification.verificationNote}</div>}
                  <p className="mut">A reviewer checks your public profile and portfolio. This review does not include identity or background checks.</p>
                  <ul className="verification-checklist"><li className={p.headline.trim().length >= 8 ? "complete" : ""}>A clear service headline</li><li className={p.about.trim().length >= 80 ? "complete" : ""}>An about section with at least 80 characters</li><li className={p.skills.length ? "complete" : ""}>At least one skill</li><li className={p.works.length ? "complete" : ""}>At least one work sample</li></ul>
                  <button disabled={p.headline.trim().length < 8 || p.about.trim().length < 80 || !p.skills.length || !p.works.length} onClick={requestVerification}>{verification?.verificationStatus === "NEEDS_CHANGES" ? "Resubmit for review" : "Request profile review"}</button>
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
        </aside>
      </div>
    </>
  );
}
