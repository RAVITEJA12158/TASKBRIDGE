import { useEffect, useState } from "react";
import { api, apiFile } from "../api";
import { useAuth } from "../auth.jsx";
import { Err, Pill } from "../components/Bits.jsx";

const idNames = { PAN: "PAN", PASSPORT: "Passport", DRIVING_LICENSE: "Driving licence", VOTER_ID: "Voter ID" };

export default function Verification() {
  const { user } = useAuth();
  const [requests, setRequests] = useState([]);
  const [notes, setNotes] = useState({});
  const [bankDetails, setBankDetails] = useState({});
  const [preview, setPreview] = useState(null);
  const [err, setErr] = useState("");
  const [notice, setNotice] = useState("");

  const load = () => api("/verification/requests").then(setRequests).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, []);
  useEffect(() => () => { if (preview?.url) URL.revokeObjectURL(preview.url); }, [preview]);

  async function openDocument(doc) {
    setErr("");
    try {
      const blob = await apiFile(`/verification/documents/${doc.id}`);
      const viewableBlob = new Blob([blob], { type: doc.mime });
      setPreview({ url: URL.createObjectURL(viewableBlob), mime: doc.mime, name: doc.name });
    } catch (e) { setErr(e.message); }
  }

  async function decide(request, decision) {
    setErr(""); setNotice("");
    try {
      await api(`/verification/requests/${request.id}/decision`, { method: "PATCH", body: { decision, reason: notes[request.id] || "" } });
      setNotice(decision === "APPROVED" ? `${request.provider.user.name} is verified.` : `Changes requested from ${request.provider.user.name}.`);
      if (preview) { URL.revokeObjectURL(preview.url); setPreview(null); }
      await load();
    } catch (e) { setErr(e.message); }
  }

  async function showBankDetails(requestId) {
    setErr("");
    try { setBankDetails({ ...bankDetails, [requestId]: await api(`/verification/admin/requests/${requestId}/bank-details`) }); }
    catch (e) { setErr(e.message); }
  }

  return (
    <>
      <div className="page-heading"><div className="eyebrow">TaskBridge trust</div><h1>Provider verification</h1><p className="mut">Review identity documents and confirm the provider profile before applying a decision.</p></div>
      <Err>{err}</Err>{notice && <div className="ok-note">{notice}</div>}
      <div className="review-policy card"><b>Review checklist</b><span>Confirm the name matches the ID, the scan is clear and unexpired, and the provider profile and listed skills are credible.</span></div>
      {requests.map((request) => (
        <article className="card staff-review-card" key={request.id}>
          <div className="staff-review-heading"><div><div className="eyebrow">Submitted {new Date(request.createdAt).toLocaleDateString()}</div><h2>{request.provider.user.name}</h2><p className="mut">{request.provider.user.email} · {request.provider.headline || "No service headline"}</p></div><Pill s={request.status} /></div>
          {request.status === "PENDING" ? <>
            <div className="staff-review-details"><span>Legal name</span><b>{request.legalName}</b><span>Phone</span><b>{request.phone}</b><span>ID type</span><b>{idNames[request.idType] || request.idType}</b><span>Skills</span><b>{request.provider.skills.join(", ") || "None listed"}</b><span>Portfolio samples</span><b>{request.provider.works.length}</b></div>
            <div className="document-list"><b>Submitted documents</b><div className="document-buttons">{request.documents.map((doc) => <button key={doc.id} className="o" onClick={() => openDocument(doc)}>View {doc.name} <small>({Math.ceil(doc.size / 1024)} KB)</small></button>)}</div></div>
          </> : <p className="verification-security-note">Identity review approved. Set up the provider’s Razorpay Route linked account to enable payouts.</p>}
          {user.role === "ADMIN" && <div className="admin-bank-tools">
            {bankDetails[request.id] ? <div className="bank-details-reveal"><b>Payout details</b><div className="staff-review-details"><span>Account holder</span><b>{bankDetails[request.id].accountHolder}</b><span>Account number</span><b>{bankDetails[request.id].accountNumber}</b><span>IFSC</span><b>{bankDetails[request.id].ifsc}</b><span>Account type</span><b>{bankDetails[request.id].accountType}</b></div><p className="mut">Use these details to onboard the provider as a Razorpay Route linked account. Save its <code>acc_…</code> ID in Admin after Razorpay accepts the onboarding.</p></div> : <button className="o" onClick={() => showBankDetails(request.id)}>View payout details</button>}
          </div>}
          {request.status === "PENDING" && <><label>Reason (required if requesting changes)<textarea value={notes[request.id] || ""} onChange={(e) => setNotes({ ...notes, [request.id]: e.target.value })} placeholder="Tell the provider what needs to change" /></label>
            <div className="row2"><button onClick={() => decide(request, "APPROVED")}>Approve verification</button><button className="o" disabled={(notes[request.id] || "").trim().length < 5} onClick={() => decide(request, "REJECTED")}>Request changes</button></div></>}
        </article>
      ))}
      {requests.length === 0 && <div className="card empty"><h2>No reviews waiting</h2><p className="mut">New provider submissions will appear here.</p></div>}
      {preview && <div className="document-modal" role="dialog" aria-modal="true" aria-label="Verification document">
        <div className="document-modal-head"><b>{preview.name}</b><button className="o" onClick={() => { URL.revokeObjectURL(preview.url); setPreview(null); }}>Close</button></div>
        {preview.mime === "application/pdf" ? <iframe title={preview.name} src={preview.url} /> : <img src={preview.url} alt={preview.name} />}
      </div>}
    </>
  );
}
