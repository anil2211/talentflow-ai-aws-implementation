import { useEffect, useMemo, useState } from "react";
import {
  Activity, ArrowDownRight, ArrowRight, ArrowUpRight, Bell, BriefcaseBusiness,
  CalendarDays, Check, ChevronDown, ChevronRight, CircleHelp, Clock3, Command,
  FileText, Filter, LayoutDashboard, Menu, MoreHorizontal, Plus, Search,
  Settings2, Sparkles, TrendingUp, Users, X, Zap
} from "lucide-react";

type Job = { id: string; title: string; department: string; location: string; status: string; applicants: number };
type NavItem = { label: string; icon: typeof LayoutDashboard; badge?: string };
const API = import.meta.env.VITE_API_URL ?? "http://localhost:3000";
const navigation: NavItem[] = [
  { label: "Overview", icon: LayoutDashboard },
  { label: "Job openings", icon: BriefcaseBusiness, badge: "12" },
  { label: "Candidates", icon: Users, badge: "48" },
  { label: "Resume screening", icon: FileText },
  { label: "Interviews", icon: CalendarDays, badge: "4" },
];
const candidates = [
  { name: "Olivia Rhye", role: "Senior Product Designer", initials: "OR", color: "bg-violet-100 text-violet-700", score: 96, stage: "Interview", time: "Today, 11:30 AM" },
  { name: "Phoenix Baker", role: "Frontend Engineer", initials: "PB", color: "bg-sky-100 text-sky-700", score: 91, stage: "Shortlisted", time: "Today, 2:00 PM" },
  { name: "Lana Steiner", role: "Product Manager", initials: "LS", color: "bg-amber-100 text-amber-700", score: 88, stage: "Review", time: "Tomorrow, 10:00 AM" },
];
const activities = [
  { title: "New application received", detail: "Olivia Rhye applied for Senior Product Designer", time: "12 min ago", icon: Users, tone: "bg-sky-50 text-sky-600" },
  { title: "Interview scheduled", detail: "Phoenix Baker · Frontend Engineer", time: "1 hour ago", icon: CalendarDays, tone: "bg-violet-50 text-violet-600" },
  { title: "AI screening completed", detail: "8 candidate profiles analyzed", time: "3 hours ago", icon: Sparkles, tone: "bg-emerald-50 text-emerald-600" },
];

function Avatar({ initials, tone = "bg-brand-50 text-brand-700" }: { initials: string; tone?: string }) {
  return <div className={`grid h-9 w-9 shrink-0 place-items-center rounded-full text-[11px] font-bold ${tone}`}>{initials}</div>;
}
function MetricCard({ title, value, delta, icon: Icon, tone, trend = "up" }: { title: string; value: string; delta: string; icon: typeof Users; tone: string; trend?: "up" | "down" }) {
  return <article className="card p-5">
    <div className="flex items-start justify-between"><p className="text-xs font-medium text-slate-500">{title}</p><span className={`grid h-9 w-9 place-items-center rounded-xl ${tone}`}><Icon size={17}/></span></div>
    <div className="mt-4 flex items-end justify-between gap-2"><strong className="font-[Manrope] text-[29px] font-extrabold tracking-tight text-ink-950">{value}</strong><span className={`mb-1 inline-flex items-center gap-1 rounded-full px-2 py-1 text-[10px] font-bold ${trend === "up" ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"}`}>{trend === "up" ? <ArrowUpRight size={12}/> : <ArrowDownRight size={12}/>} {delta}</span></div>
    <p className="mt-1 text-[11px] text-slate-400">Compared to last month</p>
  </article>;
}

export default function App() {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [apiState, setApiState] = useState<"loading" | "online" | "offline">("loading");
  const [activeNav, setActiveNav] = useState("Overview");
  const [query, setQuery] = useState("");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [notice, setNotice] = useState("");
  useEffect(() => {
    let alive = true;
    fetch(`${API}/api/v1/jobs`).then(async (response) => {
      if (!response.ok) throw new Error("API unavailable");
      const body = await response.json() as { data: Job[] };
      if (alive) { setJobs(body.data); setApiState("online"); }
    }).catch(() => { if (alive) setApiState("offline"); });
    return () => { alive = false; };
  }, []);
  const filteredJobs = useMemo(() => jobs.filter((job) => `${job.title} ${job.department} ${job.location}`.toLowerCase().includes(query.toLowerCase())), [jobs, query]);
  const openPositions = jobs.filter((job) => job.status === "OPEN").length;
  const chooseNav = (label: string) => { setActiveNav(label); setMobileOpen(false); if (label !== "Overview") setNotice(`${label} workspace selected. Detailed module is being prepared.`); else setNotice(""); };
  const sidebar = <aside className="flex h-full w-[258px] shrink-0 flex-col border-r border-slate-200/80 bg-white px-5 py-6">
    <div className="mb-10 flex items-center gap-3 px-1"><div className="grid h-10 w-10 place-items-center rounded-[14px] bg-brand-600 text-white shadow-lg shadow-blue-200"><Command size={21}/></div><div><div className="font-[Manrope] text-[17px] font-extrabold tracking-tight text-ink-950">talentflow<span className="text-brand-600">.</span></div><div className="text-[9px] font-bold uppercase tracking-[.2em] text-slate-400">Intelligence suite</div></div></div>
    <div className="mb-3 px-3 text-[9px] font-bold uppercase tracking-[.17em] text-slate-400">Workspace</div>
    <nav className="space-y-1">{navigation.map(({ label, icon: Icon, badge }) => <button key={label} onClick={() => chooseNav(label)} className={`nav-link w-full ${activeNav === label ? "nav-link-active" : ""}`}><Icon size={17}/><span className="flex-1 text-left">{label}</span>{badge && <span className={`rounded-md px-1.5 py-0.5 text-[10px] ${activeNav === label ? "bg-white text-brand-700" : "bg-slate-100 text-slate-500"}`}>{badge}</span>}</button>)}</nav>
    <div className="mb-3 mt-9 px-3 text-[9px] font-bold uppercase tracking-[.17em] text-slate-400">Manage</div>
    <nav className="space-y-1"><button onClick={() => chooseNav("Analytics")} className={`nav-link w-full ${activeNav === "Analytics" ? "nav-link-active" : ""}`}><Activity size={17}/><span className="flex-1 text-left">Analytics</span></button><button onClick={() => chooseNav("Settings")} className={`nav-link w-full ${activeNav === "Settings" ? "nav-link-active" : ""}`}><Settings2 size={17}/><span className="flex-1 text-left">Settings</span></button></nav>
    <div className="mt-auto rounded-2xl bg-gradient-to-br from-ink-950 to-slate-700 p-4 text-white"><div className="mb-2 flex items-center gap-2 text-xs font-semibold"><Zap size={14} className="text-amber-300"/> AI workspace</div><p className="text-[10px] leading-relaxed text-slate-300">Make every hiring decision smarter with AI-powered insights.</p><button onClick={() => chooseNav("AI insights")} className="mt-3 flex items-center gap-1 text-[10px] font-bold text-white">Explore insights <ArrowRight size={12}/></button></div>
    <div className="mt-5 flex items-center gap-3 border-t border-slate-100 pt-5"><Avatar initials="AC" tone="bg-slate-900 text-white"/><div className="min-w-0 flex-1"><p className="truncate text-xs font-bold text-slate-800">Anil Choudhary</p><p className="text-[10px] text-slate-400">Workspace admin</p></div><button aria-label="Account menu" className="text-slate-400"><MoreHorizontal size={18}/></button></div>
  </aside>;
  return <div className="min-h-screen bg-[#f7f8fc] text-ink-900">
    {mobileOpen && <div className="fixed inset-0 z-40 bg-slate-950/30 lg:hidden" onClick={() => setMobileOpen(false)}><div className="h-full w-[270px]" onClick={(event) => event.stopPropagation()}>{sidebar}</div></div>}
    <div className="flex min-h-screen">
      <div className="hidden lg:block">{sidebar}</div>
      <main className="min-w-0 flex-1">
        <header className="sticky top-0 z-20 flex h-[72px] items-center justify-between border-b border-slate-200/80 bg-white/90 px-5 backdrop-blur-xl sm:px-8">
          <div className="flex items-center gap-3"><button className="icon-button lg:hidden" onClick={() => setMobileOpen(true)} aria-label="Open menu"><Menu size={18}/></button><div className="hidden text-xs text-slate-400 sm:block">Workspace <ChevronRight className="mx-1 inline" size={12}/> <span className="font-semibold text-slate-700">{activeNav}</span></div><div className="sm:hidden text-sm font-bold text-slate-800">{activeNav}</div></div>
          <div className="flex items-center gap-2 sm:gap-3"><div className="relative hidden md:block"><Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={15}/><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search jobs, candidates..." className="h-10 w-60 rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 text-xs outline-none transition focus:border-brand-300 focus:bg-white focus:ring-4 focus:ring-brand-50"/></div><button className="icon-button relative" aria-label="Notifications" onClick={() => setNotice("You’re all caught up. No new notifications.")}><Bell size={17}/><span className="absolute right-2.5 top-2.5 h-1.5 w-1.5 rounded-full bg-rose-500 ring-2 ring-white"/></button><div className="hidden h-8 w-px bg-slate-200 sm:block"/><button className="flex items-center gap-2 rounded-xl p-1.5 transition hover:bg-slate-50"><Avatar initials="AC"/><span className="hidden text-left sm:block"><span className="block text-[11px] font-bold text-slate-800">Anil Choudhary</span><span className="block text-[10px] text-slate-400">Admin</span></span><ChevronDown size={14} className="hidden text-slate-400 sm:block"/></button></div>
        </header>
        <div className="mx-auto max-w-[1440px] px-5 py-8 sm:px-8 lg:px-10">
          <div className="mb-7 flex flex-col justify-between gap-5 sm:flex-row sm:items-end"><div><div className="eyebrow mb-2">Friday, December 18, 2026 <span className="mx-1 text-slate-300">/</span> RECRUITMENT OVERVIEW</div><h1 className="font-[Manrope] text-[27px] font-extrabold tracking-tight text-ink-950 sm:text-[31px]">Good morning, Anil <span className="text-amber-400">✦</span></h1><p className="mt-1.5 text-[13px] text-slate-500">Here’s what’s happening across your hiring pipeline today.</p></div><button className="primary-button self-start sm:self-auto" onClick={() => setShowCreate(true)}><Plus size={15}/> Create new job</button></div>
          {notice && <div className="mb-5 flex items-center justify-between rounded-xl border border-brand-100 bg-brand-50 px-4 py-3 text-xs text-brand-700"><span>{notice}</span><button onClick={() => setNotice("")} aria-label="Dismiss"><X size={15}/></button></div>}
          <div className="mb-6 flex items-center gap-2 text-[11px] text-slate-400"><span className={`h-2 w-2 rounded-full ${apiState === "online" ? "bg-emerald-500" : apiState === "offline" ? "bg-rose-400" : "bg-amber-400"}`}/>{apiState === "online" ? "Live API connection" : apiState === "offline" ? "API offline · Showing workspace preview" : "Connecting to API…"}</div>
          <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <MetricCard title="Active job openings" value={apiState === "online" ? String(openPositions).padStart(2, "0") : "12"} delta="+12.5%" icon={BriefcaseBusiness} tone="bg-blue-50 text-blue-600"/>
            <MetricCard title="Total candidates" value="2,480" delta="+8.2%" icon={Users} tone="bg-violet-50 text-violet-600"/>
            <MetricCard title="Interviews scheduled" value="48" delta="+4.6%" icon={CalendarDays} tone="bg-amber-50 text-amber-600"/>
            <MetricCard title="Successful hires" value="126" delta="-2.4%" icon={Check} tone="bg-emerald-50 text-emerald-600" trend="down"/>
          </section>
          <section className="mt-6 grid gap-5 xl:grid-cols-[1.65fr_1fr]">
            <div className="card p-5 sm:p-6"><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-sm font-bold text-ink-950">Hiring activity</h2><p className="mt-1 text-[11px] text-slate-400">Candidate pipeline performance over time</p></div><button className="soft-button">Last 7 days <ChevronDown size={13}/></button></div>
              <div className="mt-7 grid grid-cols-3 gap-3"><div><p className="text-[10px] text-slate-400">Applications</p><p className="mt-1 text-xl font-extrabold text-ink-950">1,284</p><p className="mt-1 text-[10px] font-semibold text-emerald-600">↑ 18.4%</p></div><div><p className="text-[10px] text-slate-400">Shortlisted</p><p className="mt-1 text-xl font-extrabold text-ink-950">386</p><p className="mt-1 text-[10px] font-semibold text-emerald-600">↑ 12.8%</p></div><div><p className="text-[10px] text-slate-400">Hired</p><p className="mt-1 text-xl font-extrabold text-ink-950">42</p><p className="mt-1 text-[10px] font-semibold text-emerald-600">↑ 6.2%</p></div></div>
              <div className="mt-5 flex h-[150px] items-end gap-2 border-b border-slate-100 pb-0 sm:gap-4">{[42,58,48,75,61,88,68,94,72,83,63,100,77,89].map((height,index)=><div key={index} className="group relative flex h-full flex-1 items-end"><div className={`w-full rounded-t-md transition hover:bg-brand-600 ${index===11 ? "bg-brand-500" : "bg-brand-100"}`} style={{height:`${height}%`}}/><div className="absolute -top-6 left-1/2 hidden -translate-x-1/2 rounded bg-ink-950 px-1.5 py-1 text-[9px] text-white group-hover:block">{height*12}</div></div>)}</div>
              <div className="mt-3 flex justify-between text-[9px] font-medium text-slate-400"><span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span>Fri</span><span>Sat</span><span>Sun</span></div>
            </div>
            <div className="card p-5 sm:p-6"><div className="flex items-center justify-between"><div><h2 className="text-sm font-bold text-ink-950">Hiring pipeline</h2><p className="mt-1 text-[11px] text-slate-400">Candidates by current stage</p></div><button className="text-slate-400 hover:text-slate-700" aria-label="Pipeline options"><MoreHorizontal size={19}/></button></div>
              <div className="mt-7 flex items-center gap-5"><div className="relative grid h-[132px] w-[132px] shrink-0 place-items-center rounded-full" style={{background:"conic-gradient(#4169e1 0 34%, #8b7cf6 34% 57%, #f5b94c 57% 77%, #34b48a 77% 91%, #e8edf5 91% 100%)"}}><div className="grid h-[94px] w-[94px] place-items-center rounded-full bg-white"><div className="text-center"><p className="font-[Manrope] text-[25px] font-extrabold text-ink-950">2.4k</p><p className="text-[9px] text-slate-400">Candidates</p></div></div></div>
                <div className="min-w-0 flex-1 space-y-3">{[["Applied","846","#4169e1"],["Screening","572","#8b7cf6"],["Interview","498","#f5b94c"],["Offer","332","#34b48a"]].map(([label,count,color])=><div key={label} className="flex items-center justify-between gap-2 text-[10px]"><span className="flex items-center gap-2 text-slate-500"><i className="h-2 w-2 rounded-full" style={{backgroundColor:color}}/>{label}</span><strong className="text-slate-800">{count}</strong></div>)}</div></div>
              <div className="mt-6 rounded-xl bg-slate-50 p-3.5"><div className="flex items-center gap-2 text-[10px] font-semibold text-slate-700"><TrendingUp size={14} className="text-emerald-600"/> Pipeline conversion</div><p className="mt-1 text-[10px] text-slate-400">Your application-to-interview conversion is <strong className="text-emerald-700">24.6%</strong>, up 3.2% this month.</p></div>
            </div>
          </section>
          <section className="mt-6 grid gap-5 xl:grid-cols-[1.45fr_1fr]">
            <div className="card overflow-hidden"><div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-5 sm:px-6"><div><h2 className="text-sm font-bold text-ink-950">Recent job openings</h2><p className="mt-1 text-[11px] text-slate-400">Monitor your active recruitment campaigns</p></div><div className="flex gap-2"><button className="soft-button"><Filter size={13}/> Filter</button><button onClick={() => setNotice("All job openings view is being prepared.")} className="text-xs font-semibold text-brand-600">View all <ArrowUpRight className="ml-1 inline" size={13}/></button></div></div>
              <div className="overflow-x-auto"><table className="w-full min-w-[570px] text-left"><thead className="bg-slate-50/70 text-[9px] font-bold uppercase tracking-wider text-slate-400"><tr><th className="px-6 py-3">Position</th><th className="px-4 py-3">Department</th><th className="px-4 py-3">Applicants</th><th className="px-4 py-3">Status</th><th className="px-4 py-3"/></tr></thead><tbody className="divide-y divide-slate-100">{filteredJobs.map(job=><tr key={job.id} className="transition hover:bg-slate-50/70"><td className="px-6 py-4"><p className="text-xs font-bold text-slate-800">{job.title}</p><p className="mt-1 text-[10px] text-slate-400">{job.location}</p></td><td className="px-4 py-4 text-[11px] text-slate-500">{job.department}</td><td className="px-4 py-4 text-xs font-semibold text-slate-700">{job.applicants}</td><td className="px-4 py-4"><span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[9px] font-bold text-emerald-700">{job.status}</span></td><td className="px-4 py-4 text-slate-400"><MoreHorizontal size={16}/></td></tr>)}</tbody></table>{filteredJobs.length===0&&<div className="px-6 py-10 text-center text-xs text-slate-400">No matching jobs found.</div>}</div>
            </div>
            <div className="card p-5 sm:p-6"><div className="flex items-center justify-between"><div><h2 className="text-sm font-bold text-ink-950">Upcoming interviews</h2><p className="mt-1 text-[11px] text-slate-400">Your next candidate conversations</p></div><button onClick={() => chooseNav("Interviews")} className="text-xs font-semibold text-brand-600">See all</button></div>
              <div className="mt-5 space-y-4">{candidates.slice(0,3).map((candidate,index)=><div key={candidate.name} className="flex items-center gap-3"><Avatar initials={candidate.initials} tone={candidate.color}/><div className="min-w-0 flex-1"><p className="truncate text-[11px] font-bold text-slate-800">{candidate.name}</p><p className="truncate text-[10px] text-slate-400">{candidate.role}</p><p className="mt-1 flex items-center gap-1 text-[9px] text-slate-400"><Clock3 size={10}/>{candidate.time}</p></div><span className={`rounded-lg px-2 py-1 text-[9px] font-semibold ${index===0?"bg-violet-50 text-violet-700":index===1?"bg-emerald-50 text-emerald-700":"bg-amber-50 text-amber-700"}`}>{candidate.stage}</span></div>)}</div>
              <button onClick={() => chooseNav("Interviews")} className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-slate-200 py-2.5 text-[10px] font-semibold text-slate-500 transition hover:border-brand-200 hover:bg-brand-50 hover:text-brand-700"><Plus size={13}/> Schedule interview</button>
            </div>
          </section>
          <section className="mt-6 grid gap-5 lg:grid-cols-[1.2fr_1fr]">
            <div className="card p-5 sm:p-6"><div className="mb-5 flex items-center justify-between"><div><h2 className="text-sm font-bold text-ink-950">Top candidates</h2><p className="mt-1 text-[11px] text-slate-400">AI-assisted candidate match scores</p></div><span className="flex items-center gap-1 rounded-full bg-violet-50 px-2.5 py-1 text-[9px] font-bold text-violet-700"><Sparkles size={11}/> AI powered</span></div>
              <div className="space-y-4">{candidates.map(candidate=><div key={candidate.name} className="flex items-center gap-3"><Avatar initials={candidate.initials} tone={candidate.color}/><div className="min-w-0 flex-1"><p className="text-[11px] font-bold text-slate-800">{candidate.name}</p><p className="text-[10px] text-slate-400">{candidate.role}</p></div><div className="w-20"><div className="mb-1 flex justify-between text-[9px]"><span className="text-slate-400">Match</span><strong className="text-slate-700">{candidate.score}%</strong></div><div className="h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-brand-500" style={{width:`${candidate.score}%`}}/></div></div></div>)}</div>
            </div>
            <div className="card p-5 sm:p-6"><div className="mb-5 flex items-center justify-between"><div><h2 className="text-sm font-bold text-ink-950">Recent activity</h2><p className="mt-1 text-[11px] text-slate-400">Latest updates from your workspace</p></div><button className="text-slate-400" aria-label="More activity"><MoreHorizontal size={18}/></button></div>
              <div className="space-y-5">{activities.map(({title,detail,time,icon:Icon,tone})=><div key={title} className="flex gap-3"><span className={`grid h-8 w-8 shrink-0 place-items-center rounded-xl ${tone}`}><Icon size={15}/></span><div className="min-w-0 flex-1"><p className="text-[11px] font-semibold text-slate-800">{title}</p><p className="mt-1 text-[10px] leading-relaxed text-slate-400">{detail}</p><p className="mt-1.5 text-[9px] text-slate-400">{time}</p></div></div>)}</div>
            </div>
          </section>
          <footer className="flex flex-col justify-between gap-2 py-7 text-[10px] text-slate-400 sm:flex-row"><span>© 2026 TalentFlow AI. Recruitment, reimagined.</span><span className="flex items-center gap-3"><span className="flex items-center gap-1"><CircleHelp size={12}/> Help center</span><span>Privacy</span><span>System status</span></span></footer>
        </div>
      </main>
    </div>
    {showCreate && <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/40 p-4" onClick={() => setShowCreate(false)}><div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl" onClick={(event) => event.stopPropagation()}><div className="mb-4 flex items-center justify-between"><h3 className="text-base font-bold text-ink-950">Create a new job</h3><button className="icon-button h-8 w-8" onClick={() => setShowCreate(false)} aria-label="Close"><X size={15}/></button></div><p className="text-xs leading-relaxed text-slate-500">The job creation workflow will connect to the recruiting API in the next implementation phase. Your current workspace preview remains unchanged.</p><button className="primary-button mt-5 w-full" onClick={() => {setShowCreate(false);setNotice("Job creation form is queued for the jobs module implementation.");}}>Got it</button></div></div>}
  </div>;
}
