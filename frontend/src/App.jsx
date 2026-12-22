import { Navigate, Route, Routes } from "react-router-dom";
import Layout from "./components/Layout.jsx";
import { useAuth } from "./auth.jsx";
import Login from "./pages/Login.jsx";
import Providers from "./pages/Providers.jsx";
import Profile from "./pages/Profile.jsx";
import Jobs from "./pages/Jobs.jsx";
import Job from "./pages/Job.jsx";
import Admin from "./pages/Admin.jsx";
import Verification from "./pages/Verification.jsx";

function Guard({ roles, children }) {
  const { user, ready } = useAuth();
  if (!ready) return <div className="card empty" role="status"><h2>Loading your account</h2><p className="mut">Restoring your session…</p></div>;
  if (!user) return <Navigate to="/login" replace />;
  if (roles && !roles.includes(user.role)) return <Navigate to="/" replace />;
  return children;
}

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Providers />} />
        <Route path="login" element={<Login />} />
        <Route path="providers/:id" element={<Profile />} />
        <Route path="jobs" element={<Guard><Jobs /></Guard>} />
        <Route path="jobs/:id" element={<Guard><Job /></Guard>} />
        <Route path="admin" element={<Guard roles={["ADMIN"]}><Admin /></Guard>} />
        <Route path="verification" element={<Guard roles={["ADMIN", "REVIEWER"]}><Verification /></Guard>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
