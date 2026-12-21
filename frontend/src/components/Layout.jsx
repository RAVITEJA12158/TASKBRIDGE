import { useEffect, useState } from "react";
import { Link, NavLink, Outlet } from "react-router-dom";
import { useAuth } from "../auth.jsx";
import { connect } from "../socket";

const accents = [
  ["graphite", "Graphite", "#71675c"], ["crimson", "Crimson", "#a8494b"],
  ["indigo", "Indigo", "#685b91"], ["teal", "Teal", "#397c78"],
  ["emerald", "Emerald", "#4b795e"], ["orange", "Orange", "#bd674d"],
  ["midnight", "Midnight", "#8290b6"],
];

function Appearance() {
  const [accent, setAccent] = useState(() => localStorage.getItem("tb-accent-v2") || "orange");
  const [mode, setMode] = useState(() => localStorage.getItem("tb-mode") || "light");
  const [open, setOpen] = useState(false);
  useEffect(() => {
    document.documentElement.dataset.accent = accent;
    document.documentElement.dataset.mode = mode;
    localStorage.setItem("tb-accent-v2", accent);
    localStorage.setItem("tb-mode", mode);
  }, [accent, mode]);
  return (
    <div className="appearance">
      <button className="appearance-trigger" aria-expanded={open} aria-label="Appearance settings" onClick={() => setOpen(!open)}><span className="appearance-dot" /> Appearance</button>
      {open && <div className="appearance-panel">
        <div className="appearance-panel-head"><b>Appearance</b><button className="appearance-close" aria-label="Close appearance settings" onClick={() => setOpen(false)}>x</button></div>
        <div className="mode-switch" aria-label="Color mode"><button className={mode === "light" ? "chosen" : ""} onClick={() => setMode("light")}>Light</button><button className={mode === "dark" ? "chosen" : ""} onClick={() => setMode("dark")}>Dark</button></div>
        <span className="appearance-label">Accent color</span>
        <div className="swatches">{accents.map(([key, name, color]) => <button key={key} className={accent === key ? "swatch selected" : "swatch"} style={{ "--swatch": color }} aria-label={`${name} accent`} aria-pressed={accent === key} title={name} onClick={() => { setAccent(key); if (key === "midnight") setMode("dark"); }} />)}</div>
        <div className="swatch-names">{accents.map(([key, name]) => <button key={key} className={accent === key ? "selected" : ""} onClick={() => { setAccent(key); if (key === "midnight") setMode("dark"); }}>{name}</button>)}</div>
      </div>}
    </div>
  );
}

export default function Layout() {
  const { user, logout } = useAuth();
  const [messages, setMessages] = useState([]);
  const roleLabel = user?.role === "CUSTOMER" ? "Customer account" : user?.role === "PROVIDER" ? "Provider account" : user?.role === "REVIEWER" ? "Verification reviewer" : "Admin account";

  useEffect(() => {
    if (!user) { setMessages([]); return; }
    const socket = connect();
    const notify = (message) => {
      setMessages((current) => [...current, message].slice(-3));
      setTimeout(() => setMessages((current) => current.filter((item) => item.id !== message.id)), 7000);
    };
    socket.on("message:notification", notify);
    return () => socket.disconnect();
  }, [user?.id]);

  const dismissMessage = (id) => setMessages((current) => current.filter((message) => message.id !== id));

  return (
    <>
      <header>
        <div className="bar">
          <Link className="logo" to="/"><i>T</i><span>TaskBridge<small>good work starts here</small></span></Link>
          <nav aria-label="Main navigation">
            <NavLink to="/" end>{user?.role === "PROVIDER" ? "Home" : "Find experts"}</NavLink>
            {user && user.role !== "REVIEWER" && <NavLink to="/jobs">{user.role === "PROVIDER" ? "My work" : "My projects"}</NavLink>}
            {user?.role === "PROVIDER" && <NavLink to={`/providers/${user.id}`}>My profile</NavLink>}
            {user?.role === "ADMIN" && <NavLink to="/admin">Admin</NavLink>}
            {(user?.role === "ADMIN" || user?.role === "REVIEWER") && <NavLink to="/verification">Verification</NavLink>}
          </nav>
          <Appearance />
          {user ? (
            <div className="who"><span className="user-avatar" aria-hidden="true">{user.name?.[0]?.toUpperCase()}</span><span>{user.name}<small className="role-tag">{roleLabel}</small></span><button className="o" onClick={logout}>Sign out</button></div>
          ) : (
            <Link to="/login"><button className="o">Sign in</button></Link>
          )}
        </div>
      </header>
      <main><Outlet /></main>
      <footer className="site-footer"><span>TaskBridge</span> <span>Good work starts with a good connection.</span></footer>
      <div className="message-notifications" aria-live="polite" aria-relevant="additions">
        {messages.map((message) => <div className="message-notification" role="status" key={message.id}>
          <Link to={`/jobs/${message.jobId}`} onClick={() => dismissMessage(message.id)}>
            <b>{message.title || `${message.senderName} sent you a message`}</b>
            <span>{message.jobTitle}</span>
            <p>{message.preview}</p>
          </Link>
          <button className="o" aria-label="Dismiss message notification" onClick={() => dismissMessage(message.id)}>×</button>
        </div>)}
      </div>
    </>
  );
}
