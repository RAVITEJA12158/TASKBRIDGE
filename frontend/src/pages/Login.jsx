import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../auth.jsx";
import { Err } from "../components/Bits.jsx";

export default function Login() {
  const { login, register } = useAuth();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const [mode, setMode] = useState(params.get("mode") === "register" ? "register" : "login");
  const [f, setF] = useState({ name: "", email: "", password: "", role: params.get("role") === "PROVIDER" ? "PROVIDER" : "CUSTOMER" });
  const [err, setErr] = useState("");
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setErr("");
    try {
      if (mode === "login") await login({ email: f.email, password: f.password });
      else await register(f);
      nav("/");
    } catch (x) { setErr(x.message); }
  }

  return (
    <div className="auth-shell">
      <section className="auth-story">
        <div><Link className="auth-logo" to="/"><i>T</i> TaskBridge</Link><div className="auth-illustration" aria-hidden="true"><span className="orbit orbit-one"/><span className="orbit orbit-two"/><span className="orbit orbit-three"/><span className="illustration-card card-a">✦ <b>Great people</b></span><span className="illustration-card card-b">↗ <b>Good work</b></span><span className="illustration-center">T</span></div></div>
        <div><div className="eyebrow">Work, made more human</div><h1>{mode === "register" ? "Make room for good work." : "Good to see you again."}</h1><p>{mode === "register" ? "Join a community where customers and independent experts find the right fit and do their best work together." : "Your next conversation, project or delivery is just around the corner."}</p><div className="story-note"><span>✓</span> Clear agreements. Thoughtful collaboration. Work you can feel good about.</div></div>
      </section>

      <section className="auth">
        <div className="eyebrow">Welcome to TaskBridge</div>
        <h2 className="auth-title">{mode === "login" ? "Sign in to your account" : "Create your account"}</h2>
        <p className="mut">{mode === "login" ? "Pick up where you left off." : "First, tell us how you’ll use TaskBridge."}</p>
        <div className="tabs" role="tablist" aria-label="Account access">
          <button type="button" role="tab" aria-selected={mode === "login"} className={mode === "login" ? "selected" : ""} onClick={() => { setMode("login"); setErr(""); }}>Sign in</button>
          <button type="button" role="tab" aria-selected={mode === "register"} className={mode === "register" ? "selected" : ""} onClick={() => { setMode("register"); setErr(""); }}>Create account</button>
        </div>
        <Err>{err}</Err>
        <form onSubmit={submit}>
          {mode === "register" && <>
            <label htmlFor="account-name">Your name<input id="account-name" autoComplete="name" placeholder="e.g. Asha Verma" value={f.name} onChange={set("name")} required minLength={2} /></label>
            <label>Choose your account type</label>
            <div className="role-options" role="radiogroup" aria-label="Choose account type">
              <button type="button" role="radio" aria-checked={f.role === "CUSTOMER"} className={`role-option ${f.role === "CUSTOMER" ? "selected" : ""}`} onClick={() => setF({ ...f, role: "CUSTOMER" })}><b>◉ I’m a customer</b><span>I’m looking to hire someone for a project.</span></button>
              <button type="button" role="radio" aria-checked={f.role === "PROVIDER"} className={`role-option ${f.role === "PROVIDER" ? "selected" : ""}`} onClick={() => setF({ ...f, role: "PROVIDER" })}><b>✳ I’m a provider</b><span>I offer a service and want to find clients.</span></button>
            </div>
          </>}
          <label htmlFor="account-email">Email address<input id="account-email" type="email" autoComplete="email" placeholder="you@example.com" value={f.email} onChange={set("email")} required /></label>
          <label htmlFor="account-password">Password{mode === "register" && <span className="label-note"> · 8 characters or more</span>}<input id="account-password" type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} placeholder="Enter your password" value={f.password} onChange={set("password")} required minLength={mode === "register" ? 8 : 1} /></label>
          <button className="wide-button" type="submit">{mode === "login" ? "Sign in" : `Create ${f.role === "CUSTOMER" ? "customer" : "provider"} account`} <span aria-hidden="true">→</span></button>
        </form>
        <div className="auth-foot">{mode === "login" ? <>New to TaskBridge? <button type="button" className="text-button" onClick={() => setMode("register")}>Create an account</button></> : <>Already have an account? <button type="button" className="text-button" onClick={() => setMode("login")}>Sign in</button></>}</div>
      </section>
    </div>
  );
}
