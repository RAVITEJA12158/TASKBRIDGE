import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, inr } from "../api";
import { useAuth } from "../auth.jsx";
import { Pill, Err } from "../components/Bits.jsx";

export default function Jobs() {
  const { user } = useAuth();
  const [jobs, setJobs] = useState(null);
  const [err, setErr] = useState("");
  useEffect(() => { api("/jobs").then(setJobs).catch((e) => setErr(e.message)); }, []);
  const provider = user.role === "PROVIDER";

  return (
    <>
      <div className="page-heading"><div className="eyebrow">{provider ? "Your provider workspace" : "Your TaskBridge workspace"}</div><h1>{provider ? "My work" : "My projects"}</h1><p className="mut">{provider ? "Follow client conversations, offers and deliveries from one place." : "Keep conversations, offers and active projects in one place."}</p></div>
      <Err>{err}</Err>
      {jobs?.map((j) => (
        <Link key={j.id} to={`/jobs/${j.id}`} className="provider-link">
          <div className="card click row job-row">
            <div className="grow">
              <div className="eyebrow">{provider ? `Client · ${j.customer.name}` : `Expert · ${j.provider.name}`}</div>
              <b className="job-title">{j.title}</b>
              <div className="mut job-meta">{j.agreement ? `Agreed price · ${inr(j.agreement.amount)}` : "Conversation started"}</div>
            </div>
            <div className="job-right">{j.agreement && <b className="job-price">{inr(j.agreement.amount)}</b>}<Pill s={j.status} /><span className="view-profile">Open project →</span></div>
          </div>
        </Link>
      ))}
      {jobs?.length === 0 && <div className="card empty"><div className="empty-icon">✦</div><h2>{provider ? "Your next client starts here" : "Your next great project starts here"}</h2><p className="mut">{provider ? "Customers will reach out through your profile. Make sure it shows the kind of work you want to do." : "Browse expert profiles and start a conversation about what you need."}</p>{provider ? <Link to={`/providers/${user.id}`}><button>Complete my profile →</button></Link> : <Link to="/"><button>Find an expert →</button></Link>}</div>}
      {jobs === null && !err && <div className="card empty"><div className="empty-icon">✦</div><h2>Loading your projects…</h2><p className="mut">Your workspace will be ready in a moment.</p></div>}
    </>
  );
}
