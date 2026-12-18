import { useEffect, useState } from "react";
import { Activity, ArrowUpRight, Bell, BriefcaseBusiness, CalendarDays, CheckCircle2, CircleUserRound, FileText, LayoutDashboard, Search, Users } from "lucide-react";

type Job = { id: string; title: string; department: string; location: string; status: string; applicants: number };
const API = import.meta.env.VITE_API_URL ?? "http://localhost:3000";

export default function App() {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [apiState, setApiState] = useState<"loading" | "online" | "offline">("loading");
  useEffect(() => {
    fetch(`${API}/api/v1/jobs`).then(async (r) => {
      if (!r.ok) throw new Error("API unavailable");
      const body = await r.json() as { data: Job[] };
      setJobs(body.data); setApiState("online");
    }).catch(() => setApiState("offline"));
  }, []);

  return <div className="shell">
    <aside className="sidebar">
      <div className="brand"><span className="brand-mark">T</span><span>talentflow<span className="brand-ai"> AI</span></span></div>
      <div className="workspace-label">WORKSPACE</div>
      <nav>
        <a className="active"><LayoutDashboard size={18}/> Overview</a>
        <a><BriefcaseBusiness size={18}/> Job openings</a>
        <a><Users size={18}/> Candidates</a>
        <a><FileText size={18}/> Resume screening</a>
        <a><CalendarDays size={18}/> Interviews</a>
        <a><Activity size={18}/> Analytics</a>
      </nav>
      <div className="sidebar-bottom"><div className="avatar">AC</div><div><strong>Workspace Admin</strong><small>Administrator</small></div></div>
    </aside>
    <main className="main">
      <header className="topbar"><div className="crumb">Workspace <span>/</span> Overview</div><div className="top-actions"><button aria-label="Search"><Search size={18}/></button><button aria-label="Notifications"><Bell size={18}/></button><div className="avatar small">AC</div></div></header>
      <section className="content">
        <div className="welcome"><div><div className="eyebrow">RECRUITMENT WORKSPACE</div><h1>Good morning, Admin <span>✦</span></h1><p>Here’s what’s happening across your hiring pipeline.</p></div><button className="primary" onClick={() => document.getElementById("openings")?.scrollIntoView({ behavior: "smooth" })}>Explore openings <ArrowUpRight size={16}/></button></div>
        <div className="status-line"><span className={apiState === "online" ? "dot" : "dot muted"}/>{apiState === "online" ? "API connected" : apiState === "offline" ? "API offline — start the backend to load live data" : "Connecting to API…"}</div>
        <div className="stats">
          <article className="stat"><div className="stat-top"><span>Open positions</span><BriefcaseBusiness/></div><strong>{jobs.filter(j => j.status === "OPEN").length || "—"}</strong><small>Active job listings</small></article>
          <article className="stat"><div className="stat-top"><span>Total candidates</span><Users/></div><strong>—</strong><small>Connect candidate records</small></article>
          <article className="stat"><div className="stat-top"><span>Interviews scheduled</span><CalendarDays/></div><strong>—</strong><small>Upcoming interviews</small></article>
          <article className="stat"><div className="stat-top"><span>Screening completed</span><CheckCircle2/></div><strong>—</strong><small>AI-assisted evaluations</small></article>
        </div>
        <section className="panel" id="openings"><div className="panel-heading"><div><h2>Current openings</h2><p>Roles currently accepting applications</p></div><button className="text-button">View all <ArrowUpRight size={15}/></button></div>
          <div className="table-wrap"><table><thead><tr><th>POSITION</th><th>DEPARTMENT</th><th>LOCATION</th><th>STATUS</th><th>APPLICANTS</th></tr></thead><tbody>{jobs.map(job => <tr key={job.id}><td><strong>{job.title}</strong><small>{job.id}</small></td><td>{job.department}</td><td>{job.location}</td><td><span className="pill">{job.status}</span></td><td>{job.applicants}</td></tr>)}</tbody></table>{jobs.length === 0 && <div className="empty">No openings loaded yet.</div>}</div>
        </section>
        <div className="footnote"><CircleUserRound size={16}/> Demo workspace · Sample job records only · Candidate metrics are not connected yet.</div>
      </section>
    </main>
  </div>;
}
