import { Link, NavLink, Outlet } from "react-router-dom";
import { useAuth } from "../auth.jsx";

export default function Layout() {
  const { user, logout } = useAuth();
  const roleLabel = user?.role === "CUSTOMER" ? "Customer account" : user?.role === "PROVIDER" ? "Provider account" : "Admin account";

  return (
    <>
      <header>
        <div className="bar">
          <Link className="logo" to="/"><i>T</i><span>TaskBridge<small>good work starts here</small></span></Link>
          <nav aria-label="Main navigation">
            <NavLink to="/" end>{user?.role === "PROVIDER" ? "Home" : "Find experts"}</NavLink>
            {user && <NavLink to="/jobs">{user.role === "PROVIDER" ? "My work" : "My projects"}</NavLink>}
            {user?.role === "PROVIDER" && <NavLink to={`/providers/${user.id}`}>My profile</NavLink>}
            {user?.role === "ADMIN" && <NavLink to="/admin">Admin</NavLink>}
          </nav>
          {user ? (
            <div className="who"><span className="user-avatar" aria-hidden="true">{user.name?.[0]?.toUpperCase()}</span><span>{user.name}<small className="role-tag">{roleLabel}</small></span><button className="o" onClick={logout}>Sign out</button></div>
          ) : (
            <Link to="/login"><button className="o">Sign in</button></Link>
          )}
        </div>
      </header>
      <main><Outlet /></main>
      <footer className="site-footer"><span>TaskBridge</span> <span>Good work starts with a good connection.</span></footer>
    </>
  );
}
