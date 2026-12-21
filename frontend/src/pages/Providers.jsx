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
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [err, setErr] = useState("");
  const [retry, setRetry] = useState(0);
  const [verification, setVerification] = useState(null);
  const [providerSummary, setProviderSummary] = useState(null);
  const [summaryError, setSummaryError] = useState("");
  const [reviewSummary, setReviewSummary] = useState(null);
  const [reviewsLoading, setReviewsLoading] = useState(false);
  const [reviewsError, setReviewsError] = useState("");
  const isProvider = user?.role === "PROVIDER";
  const directory = (list || []).filter((p) => !isProvider || p.userId !== user.id);
  const displayed = directory.filter((p) => !verifiedOnly || p.verificationStatus === "VERIFIED");
  const featured = directory.find((p) => p.verificationStatus === "VERIFIED") || directory[0];

  useEffect(() => {
    let active = true;
    const t = setTimeout(() => {
      api(`/providers?q=${encodeURIComponent(q)}&sort=${sort}`).then((d) => { if (active) { setList(d); setErr(""); } }).catch((e) => { if (active) { setErr(e.message); setList([]); } });
    }, 250);
    return () => { active = false; clearTimeout(t); };
  }, [q, sort, retry]);

  useEffect(() => {
    if (isProvider) api("/verification/me").then(setVerification).catch(() => setVerification(null));
  }, [isProvider]);

  useEffect(() => {
    if (isProvider) api("/providers/me/summary").then(setProviderSummary).catch((e) => setSummaryError(e.message));
  }, [isProvider]);

  async function loadReviews() {
    setReviewsLoading(true);
    setReviewsError("");
    try { setReviewSummary(await api("/providers/me/reviews")); }
    catch (e) { setReviewsError(e.message); }
    finally { setReviewsLoading(false); }
  }

  useEffect(() => { if (isProvider) loadReviews(); }, [isProvider]);

  return (
    <>
      {isProvider ? (
        <section className="workspace-head">
          <div><div className="eyebrow">Provider workspace</div><h1>Find your next project.</h1><p>Browse independent experts and manage your work in one place.</p></div>
          <Link to={`/providers/${user.id}`} className="workspace-profile-link">View my profile</Link>
        </section>
      ) : (
        <section className="market-intro">
          <div className="market-copy">
            <div className="eyebrow">Independent talent. Work that moves you forward.</div>
            <h1>Make your next idea happen.</h1>
            <p>Find a skilled person, talk through the details, and agree on the work before you begin.</p>
            <div className="hero-search">
              <span className="search-mark" aria-hidden="true">⌕</span>
              <input aria-label="Search experts by skill or name" placeholder="What do you need help with?" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") document.getElementById("expert-list")?.scrollIntoView(); }} />
              <button onClick={() => document.getElementById("expert-list")?.scrollIntoView()}>Find a provider <span aria-hidden="true">→</span></button>
            </div>
            <div className="hero-points"><span>Clear offers</span><i /> <span>Secure payments</span><i /> <span>Work you can review</span></div>
          </div>
          <div className="featured-wrap">
            {featured ? <Link to={`/providers/${featured.userId}`} className="featured-card">
              <div className="featured-top"><span>MEET A PROVIDER</span><span className="featured-arrow">↗</span></div>
              <div className="featured-person"><Avatar name={featured.user.name} src={featured.user.photoUrl} /><div><b>{featured.user.name}</b><span>{featured.headline || "Independent professional"}</span></div></div>
              <div className="featured-tags">{featured.skills.slice(0, 3).map((skill) => <span key={skill}>{skill}</span>)}</div>
              <div className="featured-bottom"><span>{featured.verificationStatus === "VERIFIED" ? "✓ Verified provider" : "Independent provider"}</span><b>From {inr(featured.startingPrice)}</b></div>
            </Link> : list === null ? <div className="featured-empty"><span>TaskBridge</span><b>Finding a provider to feature…</b></div> : <div className="featured-empty"><span>TaskBridge</span><b>Your next collaboration starts here.</b></div>}
            <span className="featured-caption">A marketplace for skilled independent work</span>
          </div>
        </section>
      )}

      {isProvider && (
        <section className="provider-stats" aria-label="Your work and earnings">
          <article className="card provider-stat-card">
            <span className="eyebrow">Completed tasks</span>
            <strong>{providerSummary ? providerSummary.completedTasks.toLocaleString("en-IN") : "—"}</strong>
            <span className="mut">Customer approved</span>
          </article>
          <article className="card provider-stat-card">
            <span className="eyebrow">Earned so far</span>
            <strong>{providerSummary ? inr(providerSummary.earnedPaise) : "—"}</strong>
            <span className="mut">Your share after the platform fee</span>
          </article>
          <article className="card provider-stat-card">
            <span className="eyebrow">Paid out</span>
            <strong>{providerSummary ? inr(providerSummary.paidOutPaise) : "—"}</strong>
            <span className="mut">{providerSummary ? `${inr(Math.max(0, providerSummary.earnedPaise - providerSummary.paidOutPaise))} not yet paid` : summaryError || "Loading earnings"}</span>
          </article>
        </section>
      )}

      {isProvider && verification && (verification.verificationStatus !== "VERIFIED" || !verification.payoutReady) && (
        <section className="verify-nudge">
          <div>
            <span className="verify-state">{verification.verificationStatus === "PENDING" ? "In review" : verification.verificationStatus === "VERIFIED" ? "Identity approved" : "Not verified"}</span>
            <h2>{verification.verificationStatus === "PENDING" ? "Your identity review is in progress" : verification.verificationStatus === "VERIFIED" ? "Payout setup is in progress" : "Get verified to receive projects"}</h2>
            <p>{verification.verificationStatus === "PENDING" ? "Your ID documents are with the verification team." : verification.verificationStatus === "VERIFIED" ? "Your identity is approved. Customers can pay by QR, and TaskBridge will send your payout manually after the work is approved." : "Submit your ID and payout details to request verification and receive new project requests."}</p>
          </div>
          {verification.verificationStatus !== "PENDING" && verification.verificationStatus !== "VERIFIED" && <Link to={`/providers/${user.id}#verification`}><button>{verification.verificationStatus === "NEEDS_CHANGES" ? "Continue verification" : "Get verified"}</button></Link>}
        </section>
      )}

      {isProvider && (
        <section className="card provider-reviews-panel">
          <div className="provider-reviews-heading">
            <div>
              <div className="eyebrow">Customer feedback</div>
              <h2>Reviews for your work</h2>
              <p className="mut">Customers can leave a review after you complete their job. Reviews are read only.</p>
            </div>
            <div className="provider-reviews-summary">
              <b>â˜… {reviewSummary?.ratingAvg ? reviewSummary.ratingAvg.toFixed(1) : "New"}</b>
              <span>{reviewSummary?.ratingCount || 0} {reviewSummary?.ratingCount === 1 ? "review" : "reviews"}</span>
            </div>
            <button className="o" onClick={loadReviews} disabled={reviewsLoading}>{reviewsLoading ? "Refreshing..." : "Refresh"}</button>
          </div>
          {reviewsError && <p className="err">{reviewsError}</p>}
          {reviewSummary?.reviews?.length ? <div className="provider-review-list">
            {reviewSummary.reviews.map((review) => (
              <article className="provider-review-item" key={review.id}>
                <div className="provider-review-meta"><b>â˜… {review.rating}/5</b><span>{review.job.customer.name} Â· {review.job.title}</span><time dateTime={review.createdAt}>{new Date(review.createdAt).toLocaleDateString()}</time></div>
                <p>{review.comment || <span className="mut">Customer left a rating without a written comment.</span>}</p>
              </article>
            ))}
          </div> : !reviewsLoading && !reviewsError && <p className="mut provider-reviews-empty">No customer reviews yet. Reviews will appear here after a customer completes and rates a job.</p>}
        </section>
      )}

      <div className="market-head">
        <div><div className="eyebrow">Browse the community</div><h2>{isProvider ? "Meet other providers" : "Find your fit"}</h2><p className="mut" style={{ margin: 0 }}>{isProvider ? "See how other professionals present their work." : list === null ? "Finding providers for you…" : `${displayed.length} ${displayed.length === 1 ? "provider" : "providers"} to explore`}</p></div>
        {!isProvider && <div className="directory-controls"><label className="verified-filter"><input type="checkbox" checked={verifiedOnly} onChange={(e) => setVerifiedOnly(e.target.checked)} /> Verified only</label><div className="market-tools"><label htmlFor="provider-sort">Sort</label><select id="provider-sort" value={sort} onChange={(e) => setSort(e.target.value)}><option value="rating">Recommended</option><option value="balanced">Balanced workload</option><option value="jobs">Most experienced</option><option value="price">Lowest starting price</option></select></div></div>}
      </div>
      {isProvider && <div className="searchbar"><input aria-label="Search providers" placeholder="Search by name or skill" value={q} onChange={(e) => setQ(e.target.value)} /><select aria-label="Sort providers" value={sort} onChange={(e) => setSort(e.target.value)}><option value="rating">Recommended</option><option value="balanced">Balanced workload</option><option value="jobs">Most experienced</option><option value="price">Lowest starting price</option></select></div>}
      <div className="quick-skills" aria-label="Popular searches"><span className="mut">Popular:</span>{quickSkills.map((skill) => <button className={q.toLowerCase() === skill.toLowerCase() ? "skill-tag active" : "skill-tag"} key={skill} onClick={() => setQ(q === skill ? "" : skill)}>{skill}</button>)}</div>

      <div id="expert-list" className="provider-results">
        {list === null && !err && <div className="card empty"><h2>Loading providers</h2><p className="mut">Please wait while we load the marketplace.</p></div>}
        {err && <div className="card empty"><h2>Providers aren’t available right now</h2><p className="mut">We couldn’t refresh the marketplace. Please try again.</p><button onClick={() => setRetry(retry + 1)}>Try again</button></div>}
        {!err && displayed.map((p) => (
          <Link key={p.userId} to={`/providers/${p.userId}`} className="provider-link">
            <article className="card pr provider-card click">
              <Avatar name={p.user.name} src={p.user.photoUrl} />
              <div className="grow">
                <div className="provider-name-line"><b className="nm">{p.user.name}</b>{p.verificationStatus === "VERIFIED" ? <span className="verified-badge small"><span>✓</span> Verified</span> : <span className="unverified-badge">{p.verificationStatus === "PENDING" ? "Review pending" : "Not verified"}</span>}{p.ratingAvg > 0 && <span className="rating">★ {p.ratingAvg}</span>}</div>
                <div>{p.headline || "Independent professional"}</div>
                <div className="provider-meta">{p.location || "Remote"} <span className="dot">·</span> {p.jobsDone} projects completed</div>
                {p.activeTasks !== undefined && <div className="provider-meta workload-meta">{p.activeTasks} active {p.activeTasks === 1 ? "task" : "tasks"}</div>}
                <div className="mut sk">{p.skills.slice(0, 5).join("  ·  ")}</div>
              </div>
              <div className="pc"><span className="mut">Starting at</span><b>{inr(p.startingPrice)}</b><span className={p.negotiationEnabled ? "price-style negotiable" : "price-style fixed"}>{p.negotiationEnabled ? "Open to offers" : "Fixed price"}</span><span className="view-profile">View profile <span aria-hidden="true">→</span></span></div>
            </article>
          </Link>
        ))}
        {!err && displayed.length === 0 && <div className="card empty"><h2>{verifiedOnly ? "No verified providers match yet" : "No providers found"}</h2><p className="mut">{verifiedOnly ? "Try again later or explore all providers." : "Try another name or skill."}</p><button className="o" onClick={() => { setQ(""); setVerifiedOnly(false); }}>Show all providers</button></div>}
      </div>
    </>
  );
}
