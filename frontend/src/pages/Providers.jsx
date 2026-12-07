import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, inr } from "../api";
import { useAuth } from "../auth.jsx";
import { Avatar } from "../components/Bits.jsx";

const quickSkills = ["Python", "Excel automation", "Blog posts", "React", "Figma"];

export default function Providers() {
  const { user } = useAuth();
  const [list, setList] = useState(null);
  const [q, setQ] = useState("");
  const [sort, setSort] = useState("rating");
  const [err, setErr] = useState("");
  const [retry, setRetry] = useState(0);
  const isProvider = user?.role === "PROVIDER";

  useEffect(() => {
    const t = setTimeout(() => {
      api(`/providers?q=${encodeURIComponent(q)}&sort=${sort}`).then((d) => { setList(d); setErr(""); }).catch((e) => { setErr(e.message); setList([]); });
    }, 250);
    return () => clearTimeout(t);
  }, [q, sort, retry]);

  return (
    <>
      {isProvider ? (
        <section className="hero hero-row">
          <div>
            <div className="eyebrow">Provider workspace</div>
            <h1>Great work deserves great clients.</h1>
            <p>Build a profile that shows what you do best, then keep every conversation, offer and delivery organized in one place.</p>
          </div>
          <div className="hero-side">
            <b>Your next step</b>
            <span>Complete your public profile so customers can discover and hire you.</span>
            <div style={{ marginTop: 14 }}><Link to={`/providers/${user.id}`}><button className="light-cta">Edit my profile</button></Link></div>
          </div>
        </section>
      ) : (
        <section className="hero hero-row">
          <div>
            <div className="eyebrow">Good work starts with the right person</div>
            <h1>Find your person for the work that matters.</h1>
            <p>Meet independent experts, talk through your project and agree on a clear price before you pay.</p>
            <div className="hero-search">
              <span className="hero-search-icon" aria-hidden="true">⌕</span>
              <input aria-label="Search experts by skill or name" placeholder="What do you need help with? Try “a website”" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") document.getElementById("expert-list")?.scrollIntoView({ behavior: "smooth" }); }} />
              <button onClick={() => document.getElementById("expert-list")?.scrollIntoView({ behavior: "smooth" })}>Explore experts <span aria-hidden="true">→</span></button>
            </div>
          </div>
          <div className="hero-side">
            <b>Thoughtful work. Clear agreements.</b>
            <span>Chat first, approve the offer together, and release payment when the work is done.</span>
          </div>
        </section>
      )}

      <div className="market-head">
        <div><div className="eyebrow">The TaskBridge community</div><h2>{isProvider ? "Explore the expert community" : "Meet independent experts"}</h2><p className="mut" style={{ margin: 0 }}>{isProvider ? "See how other professionals present their work and services." : "Browse trusted people and find the right fit for your project."}</p></div>
        <div className="mut" style={{ fontSize: ".83rem" }}>{isProvider ? "Your profile is how customers find you." : "One conversation can get it moving."}</div>
      </div>
      {isProvider ? <div className="searchbar">
        <input aria-label="Search providers" placeholder="Search other experts by skill or name" value={q} onChange={(e) => setQ(e.target.value)} />
        <select aria-label="Sort providers" value={sort} onChange={(e) => setSort(e.target.value)}>
          <option value="rating">Recommended</option><option value="jobs">Most experienced</option><option value="price">Lowest starting price</option>
        </select>
      </div> : <div className="market-tools"><span>Sort experts</span><select aria-label="Sort providers" value={sort} onChange={(e) => setSort(e.target.value)}><option value="rating">Recommended</option><option value="jobs">Most experienced</option><option value="price">Lowest starting price</option></select></div>}
      <div className="quick-skills" aria-label="Popular searches">
        <span className="mut">Popular:</span>{quickSkills.map((skill) => <button className={q.toLowerCase() === skill.toLowerCase() ? "skill-tag active" : "skill-tag"} key={skill} onClick={() => setQ(q === skill ? "" : skill)}>{skill}</button>)}
      </div>

      <div id="expert-list" className="cols market-grid">
        <div>
          {list === null && !err && <div className="card empty"><div className="empty-icon">✦</div><h2>Finding your people…</h2><p className="mut">Loading available experts.</p></div>}
          {err && <div className="card empty"><div className="empty-icon">↻</div><h2>Experts aren’t available right now</h2><p className="mut">We couldn’t refresh the marketplace. Please try again.</p><button onClick={() => setRetry(retry + 1)}>Try again</button></div>}
          {!err && list?.map((p) => (
            <Link key={p.userId} to={`/providers/${p.userId}`} className="provider-link">
              <article className="card pr provider-card click">
                <Avatar name={p.user.name} />
                <div className="grow">
                  <div className="provider-name-line"><b className="nm">{p.user.name}</b>{p.verificationStatus === "VERIFIED" && <span className="verified-badge small"><span>✓</span> Reviewed</span>}{p.ratingAvg > 0 && <span className="rating">★ {p.ratingAvg}</span>}</div>
                  <div>{p.headline || "Independent professional"}</div>
                  <div className="provider-meta">{p.location || "Remote"} <span className="dot">·</span> {p.jobsDone} projects completed</div>
                  <div className="mut sk">{p.skills.slice(0, 5).join("  ·  ")}</div>
                </div>
                <div className="pc"><span className="mut">Starting at</span><b>{inr(p.startingPrice)}</b><span className="view-profile">View profile <span aria-hidden="true">→</span></span></div>
              </article>
            </Link>
          ))}
          {!err && list?.length === 0 && <div className="card empty"><div className="empty-icon">⌕</div><h2>No experts found yet</h2><p className="mut">Try a different name or skill to find a match.</p><button className="o" onClick={() => setQ("")}>Clear search</button></div>}
        </div>
        <aside>
          <div className="card">
            <div className="eyebrow">A simple, secure process</div><h2>From hello to handoff</h2>
            <ul className="checklist">
              <li><span className="check">✓</span><span><b>Find the right fit</b><br />Explore profiles and past work.</span></li>
              <li><span className="check">✓</span><span><b>Agree together</b><br />Message, discuss scope and accept an offer.</span></li>
              <li><span className="check">✓</span><span><b>Pay with confidence</b><br />Payment is held until you approve delivery.</span></li>
            </ul>
          </div>
          {!user && <div className="card join-card"><div className="eyebrow">Have a skill to share?</div><h2>Make your work discoverable.</h2><p className="mut">Create a provider account and meet customers looking for what you do.</p><Link to="/login?mode=register&role=PROVIDER"><button className="wide-button">Join as a provider <span aria-hidden="true">→</span></button></Link></div>}
          {user?.role === "CUSTOMER" && <div className="card join-card"><div className="eyebrow">Your projects</div><h2>Keep everything together.</h2><p className="mut">See your conversations, offers and active work in one place.</p><Link to="/jobs" className="muted-link">Go to my jobs →</Link></div>}
        </aside>
      </div>
    </>
  );
}
