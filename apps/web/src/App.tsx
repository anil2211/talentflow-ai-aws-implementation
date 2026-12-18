import { Fragment, useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import {
  Activity, ArrowDownRight, ArrowUpRight, Bell, BriefcaseBusiness, CalendarDays,
  CheckCircle2, ChevronDown, CircleHelp, Command, FileText, LayoutDashboard,
  LogOut, Menu, Plus, Search, Settings2, Sparkles, Users, X, Zap
} from "lucide-react";

const API = import.meta.env.VITE_API_URL ?? "http://localhost:3000";
type User = { id: string; name: string; email: string; role: "ADMIN" | "RECRUITER" | "CANDIDATE" };
type Job = { id: string; title: string; department: string; location: string; status: string; applicants: number; employment: string; createdAt: string };
type Candidate = { id: string; fullName: string; email: string; location?: string | null; skills: string[]; _count: { applications: number } };
type Application = { id: string; status: string; matchScore?: number | null; createdAt: string; candidate: { id: string; fullName: string; email: string; skills: string[] }; job: { id: string; title: string; department: string }; interviews: Array<{ id: string; scheduledAt: string }> };
type Interview = { id: string; scheduledAt: string; durationMins: number; interviewer: string; status: string; application: { candidate: { fullName: string; email: string }; job: { title: string } } };
type Overview = { openJobs: number; candidates: number; applications: number; scheduledInterviews: number; hires: number };
type ScreeningResult = { assessment: { score: number; matchedSkills: string[]; missingSkills: string[]; recommendation: string }; narrative: { provider: "ollama" | "deterministic"; summary: string; strengths: string[]; gaps: string[]; fallbackReason?: string }; disclaimer: string };
type Section = "Overview" | "Job openings" | "Candidates" | "Applications" | "Resume screening" | "Interviews" | "Analytics" | "Settings";
type ApiResult<T> = { data: T };

const nav: Array<{ label: Section; icon: typeof LayoutDashboard }> = [
  { label: "Overview", icon: LayoutDashboard }, { label: "Job openings", icon: BriefcaseBusiness },
  { label: "Candidates", icon: Users }, { label: "Applications", icon: FileText },
  { label: "Resume screening", icon: Sparkles }, { label: "Interviews", icon: CalendarDays },
  { label: "Analytics", icon: Activity }, { label: "Settings", icon: Settings2 }
];

class ApiError extends Error {
  readonly status: number;
  readonly code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

function friendlyHttpError(status: number, serverMessage?: string): string {
  const known: Record<number, string> = {
    400: "Some information is missing or invalid. Please review the form and try again.",
    401: "Your session is invalid or has expired. Please sign in again.",
    403: "You do not have permission to perform this action.",
    404: "The requested information could not be found. Refresh the page and try again.",
    409: "This action conflicts with an existing record. Refresh the page and review your changes.",
    413: "The submitted file or request is too large.",
    415: "This file or request format is not supported.",
    422: "The submitted information could not be processed. Please check it and try again.",
    429: "Too many requests. Please wait a moment before trying again.",
    500: "Something went wrong on our server. Please try again shortly.",
    502: "The service is temporarily unavailable. Please try again shortly.",
    503: "The service is temporarily unavailable. Please try again later.",
    504: "The server took too long to respond. Please try again."
  };
  if (status >= 500) return known[status] ?? "A server error occurred. Please try again later.";
  return serverMessage?.trim() || known[status] || `The request could not be completed (HTTP ${status}).`;
}

async function request<T>(path: string, token?: string, init?: RequestInit): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 25_000);
  let response: Response;
  try {
    response = await fetch(`${API.replace(/\/$/, "")}${path}`, {
      ...init,
      signal: init?.signal ?? controller.signal,
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}), ...init?.headers }
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new ApiError("The request timed out. Check your connection and try again.", 0, "REQUEST_TIMEOUT");
    }
    if (error instanceof TypeError) {
      throw new ApiError("Unable to connect to TalentFlow. Check that the API server is running and your internet connection is available.", 0, "NETWORK_ERROR");
    }
    throw new ApiError("An unexpected connection error occurred. Please try again.", 0, "CONNECTION_ERROR");
  } finally {
    clearTimeout(timeout);
  }

  const raw = await response.text();
  let body: ({ error?: string; message?: string; code?: string } & T) | null = null;
  if (raw) {
    try { body = JSON.parse(raw) as { error?: string; message?: string; code?: string } & T; }
    catch {
      if (response.ok) throw new ApiError("The server returned an unreadable response. Please try again.", response.status, "INVALID_RESPONSE");
    }
  }
  if (!response.ok) {
    const serverMessage = body?.error ?? body?.message;
    throw new ApiError(friendlyHttpError(response.status, serverMessage), response.status, body?.code);
  }
  if (!body) throw new ApiError("The server returned an empty response. Please try again.", response.status, "EMPTY_RESPONSE");
  return body;
}
function initials(name: string) { return name.split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? "").join(""); }
function date(value: string) { return new Intl.DateTimeFormat("en-IN", { dateStyle: "medium" }).format(new Date(value)); }
function dateTime(value: string) { return new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value)); }

function Avatar({ name, small = false }: { name: string; small?: boolean }) {
  return <div className={`grid shrink-0 place-items-center rounded-full bg-brand-50 font-bold text-brand-700 ${small ? "h-8 w-8 text-[10px]" : "h-10 w-10 text-xs"}`}>{initials(name)}</div>;
}
function Metric({ label, value, icon: Icon, hint }: { label: string; value: number; icon: typeof Users; hint: string }) {
  return <article className="card p-5"><div className="flex items-start justify-between"><p className="text-xs font-semibold text-slate-500">{label}</p><span className="grid h-9 w-9 place-items-center rounded-xl bg-brand-50 text-brand-600"><Icon size={17}/></span></div><p className="mt-4 font-[Manrope] text-3xl font-extrabold tracking-tight text-ink-950">{value.toLocaleString("en-IN")}</p><p className="mt-1 text-[11px] text-slate-400">{hint}</p></article>;
}
function Empty({ title, detail }: { title: string; detail: string }) {
  return <div className="px-6 py-16 text-center"><div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-slate-100 text-slate-400"><FileText size={20}/></div><p className="mt-4 text-sm font-bold text-slate-700">{title}</p><p className="mt-1 text-xs text-slate-400">{detail}</p></div>;
}
function Login({ onLogin, onRegister }: { onLogin: (email: string, password: string) => Promise<void>; onRegister: (name: string, email: string, password: string) => Promise<void> }) {
  const [email, setEmail] = useState(""); const [password, setPassword] = useState(""); const [name, setName] = useState(""); const [registerMode, setRegisterMode] = useState(false);
  const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  async function submit(event: FormEvent) { event.preventDefault(); setBusy(true); setError(""); try { if (registerMode) { if (password.length < 12) throw new Error("Password must contain at least 12 characters."); await onRegister(name, email, password); } else await onLogin(email, password); } catch (e) { setError(e instanceof Error ? e.message : "Unable to sign in"); } finally { setBusy(false); } }
  return <div className="flex min-h-screen items-center justify-center bg-[#f5f7fc] px-5 py-12"><div className="w-full max-w-[420px]"><div className="mb-8 flex items-center justify-center gap-3"><div className="grid h-11 w-11 place-items-center rounded-2xl bg-brand-600 text-white shadow-lg shadow-blue-200"><Command size={22}/></div><div><p className="font-[Manrope] text-xl font-extrabold text-ink-950">talentflow<span className="text-brand-600">.</span></p><p className="text-[9px] font-bold uppercase tracking-[.2em] text-slate-400">Intelligence suite</p></div></div><form onSubmit={submit} className="card p-8"><p className="eyebrow">{registerMode ? "CANDIDATE REGISTRATION" : "WELCOME BACK"}</p><h1 className="mt-2 font-[Manrope] text-2xl font-extrabold text-ink-950">{registerMode ? "Create your candidate account" : "Sign in to your workspace"}</h1><p className="mt-2 text-xs leading-5 text-slate-500">{registerMode ? "Create an account to apply for roles and track your applications." : "Sign in with your recruiter, administrator or candidate account."}</p>{error && <p role="alert" className="mt-5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-700">{error}</p>}{registerMode && <label className="mt-6 block text-xs font-semibold text-slate-600">Full name<input required minLength={2} maxLength={120} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} className="field mt-2" placeholder="Your full name"/></label>}<label className="mt-6 block text-xs font-semibold text-slate-600">Email<input required type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} className="field mt-2" placeholder="name@company.com"/></label><label className="mt-4 block text-xs font-semibold text-slate-600">Password<input required type="password" autoComplete={registerMode ? "new-password" : "current-password"} minLength={registerMode ? 12 : 1} value={password} onChange={(e) => setPassword(e.target.value)} className="field mt-2" placeholder="Enter your password"/></label><button disabled={busy} className="primary-button mt-6 w-full py-3 disabled:cursor-wait disabled:opacity-60">{busy ? "Please wait…" : registerMode ? "Create candidate account" : "Sign in"}</button><button type="button" onClick={() => { setRegisterMode(!registerMode); setError(""); }} className="mt-4 w-full text-xs font-semibold text-brand-700 hover:text-brand-800">{registerMode ? "Already registered? Sign in" : "New candidate? Create an account"}</button><p className="mt-5 text-center text-[10px] text-slate-400">Secure access · JWT authentication · Role-based permissions</p></form><p className="mt-5 text-center text-[10px] text-slate-400">TalentFlow AI · Recruitment operations platform</p></div></div>;
}

type CandidateProfile = { id: string; fullName: string; email: string; phone?: string | null; location?: string | null; skills: string[] };
type CandidateApplication = { id: string; status: string; createdAt: string; job: { id: string; title: string; department: string; location: string } };
type ResumeItem = { id: string; originalName: string; mimeType: string; sizeBytes: number; status: string; extractionStatus: "PENDING" | "PROCESSING" | "COMPLETED" | "FAILED"; createdAt: string };
type CandidateInterview = { id: string; scheduledAt: string; durationMins: number; interviewer: string; meetingUrl?: string | null; status: string; application: { job: { title: string; department: string; location: string } } };

function CandidatePortal({ user, token, onLogout }: { user: User; token: string; onLogout: () => void }) {
  const [profile, setProfile] = useState<CandidateProfile | null>(null);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [applications, setApplications] = useState<CandidateApplication[]>([]);
  const [resumes, setResumes] = useState<ResumeItem[]>([]);
  const [interviews, setInterviews] = useState<CandidateInterview[]>([]);
  const [coverLetter, setCoverLetter] = useState("");
  const [selectedJob, setSelectedJob] = useState<Job | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [tab, setTab] = useState<"jobs" | "applications" | "interviews" | "resumes" | "profile">("jobs");
  const [profileName, setProfileName] = useState("");
  const [profilePhone, setProfilePhone] = useState("");
  const [profileLocation, setProfileLocation] = useState("");
  const [profileSkills, setProfileSkills] = useState("");

  const load = useCallback(async () => {
    setBusy(true); setError("");
    try {
      const [p, j, a, r, i] = await Promise.all([
        request<ApiResult<CandidateProfile>>("/api/v1/candidates/me", token),
        request<ApiResult<Job[]>>("/api/v1/jobs", token),
        request<ApiResult<CandidateApplication[]>>("/api/v1/candidates/me/applications", token),
        request<ApiResult<ResumeItem[]>>("/api/v1/resumes", token),
        request<ApiResult<CandidateInterview[]>>("/api/v1/candidates/me/interviews", token)
      ]);
      setProfile(p.data);
      setProfileName(p.data.fullName ?? user.name);
      setProfilePhone(p.data.phone ?? "");
      setProfileLocation(p.data.location ?? "");
      setProfileSkills(Array.isArray(p.data.skills) ? p.data.skills.join(", ") : "");
      setJobs(Array.isArray(j.data) ? j.data : []);
      setApplications(Array.isArray(a.data) ? a.data : []);
      setResumes(Array.isArray(r.data) ? r.data : []);
      setInterviews(Array.isArray(i.data) ? i.data : []);
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to load candidate portal"); }
    finally { setBusy(false); }
  }, [token]);
  useEffect(() => { void load(); }, [load]);

  async function saveProfile(event: FormEvent) {
    event.preventDefault();
    setBusy(true); setError(""); setNotice("");
    try {
      const skills = [...new Set(profileSkills.split(",").map((skill) => skill.trim()).filter(Boolean))];
      const result = await request<ApiResult<CandidateProfile>>("/api/v1/candidates/me", token, {
        method: "PATCH",
        body: JSON.stringify({ fullName: profileName, phone: profilePhone, location: profileLocation, skills })
      });
      setProfile(result.data);
      setNotice("Your candidate profile has been updated.");
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to update profile"); }
    finally { setBusy(false); }
  }

  async function apply(job: Job) {
    if (!profile) return;
    setBusy(true); setError(""); setNotice("");
    try {
      await request("/api/v1/applications", token, { method: "POST", body: JSON.stringify({
        jobId: job.id, coverLetter: coverLetter.trim() || undefined
      }) });
      setSelectedJob(null); setCoverLetter(""); setNotice("Application submitted. You can track its progress under My applications."); setTab("applications"); await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to submit application"); }
    finally { setBusy(false); }
  }

  async function uploadResume(event: FormEvent) {
    event.preventDefault();
    if (!file) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const extension = file.name.toLocaleLowerCase().split(".").pop();
      const mimeType = file.type === "application/pdf" || (!file.type && extension === "pdf") ? "application/pdf" :
        file.type === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" || (!file.type && extension === "docx")
          ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document" : "";
      if (!mimeType) throw new Error("Only PDF and DOCX files are supported.");
      if (file.size > 10 * 1024 * 1024) throw new Error("Resume must be 10 MB or smaller.");
      const signed = await request<ApiResult<{ uploadUrl: string; storageKey: string; headers: Record<string, string> }>>(
        "/api/v1/resumes/upload-url", token, { method: "POST", body: JSON.stringify({ fileName: file.name, mimeType, sizeBytes: file.size }) }
      );
      const put = await fetch(signed.data.uploadUrl, { method: "PUT", headers: signed.data.headers, body: file });
      if (!put.ok) throw new Error("Secure storage upload failed. Please try again.");
      await request("/api/v1/resumes/confirm", token, { method: "POST", body: JSON.stringify({
        fileName: file.name, mimeType, sizeBytes: file.size, storageKey: signed.data.storageKey
      }) });
      setFile(null); setNotice("Resume uploaded and placed in the security-scanning queue."); await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Resume upload failed"); }
    finally { setBusy(false); }
  }

  const tabs = [{ id: "jobs", label: "Open jobs" }, { id: "applications", label: "My applications" }, { id: "interviews", label: "My interviews" }, { id: "resumes", label: "My resumes" }, { id: "profile", label: "My profile" }] as const;
  return <div className="min-h-screen bg-[#f7f8fc] text-ink-900">
    <header className="border-b border-slate-200 bg-white"><div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-4"><div><p className="font-[Manrope] text-lg font-extrabold text-ink-950">talentflow<span className="text-brand-600">.</span></p><p className="text-[10px] text-slate-400">Candidate portal</p></div><div className="flex items-center gap-3"><Avatar name={user.name} small/><span className="hidden text-xs font-semibold text-slate-600 sm:block">{user.name}</span><button onClick={onLogout} className="soft-button"><LogOut size={14}/> Sign out</button></div></div></header>
    <main className="mx-auto max-w-6xl px-5 py-9"><div className="mb-7"><p className="eyebrow">CANDIDATE WORKSPACE</p><h1 className="mt-2 font-[Manrope] text-3xl font-extrabold tracking-tight text-ink-950">Welcome, {profile?.fullName ?? user.name}</h1><p className="mt-2 text-sm text-slate-500">Discover opportunities and keep track of your applications.</p></div>
      {error && <div role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700">{error}</div>}
      {notice && <div className="mb-4 rounded-xl border border-emerald-100 bg-emerald-50 p-3 text-xs text-emerald-700">{notice}</div>}
      <div className="mb-6 flex flex-wrap gap-2">{tabs.map((item) => <button key={item.id} onClick={() => setTab(item.id)} className={tab === item.id ? "primary-button" : "soft-button"}>{item.label}</button>)}<button onClick={() => void load()} className="soft-button ml-auto" disabled={busy}>Refresh</button></div>
      {tab === "profile" && <form onSubmit={saveProfile} className="card max-w-2xl p-6"><h2 className="text-sm font-bold text-ink-950">Personal information</h2><p className="mt-1 text-xs text-slate-500">Keep your candidate details current for hiring teams.</p><label className="mt-5 block text-xs font-semibold text-slate-600">Full name<input required minLength={2} maxLength={120} value={profileName} onChange={(e) => setProfileName(e.target.value)} className="field mt-2"/></label><label className="mt-4 block text-xs font-semibold text-slate-600">Email address<input readOnly value={profile?.email ?? ""} className="field mt-2 bg-slate-50 text-slate-500"/></label><label className="mt-4 block text-xs font-semibold text-slate-600">Phone<input maxLength={30} value={profilePhone} onChange={(e) => setProfilePhone(e.target.value)} className="field mt-2" placeholder="Your contact number"/></label><label className="mt-4 block text-xs font-semibold text-slate-600">Location<input maxLength={120} value={profileLocation} onChange={(e) => setProfileLocation(e.target.value)} className="field mt-2" placeholder="City, State"/></label><label className="mt-4 block text-xs font-semibold text-slate-600">Skills <span className="font-normal text-slate-400">(comma-separated)</span><textarea rows={3} value={profileSkills} onChange={(e) => setProfileSkills(e.target.value)} className="field mt-2 resize-y" placeholder="AWS, Linux, Docker, Terraform"/></label><button disabled={busy || !profile} className="primary-button mt-5 disabled:opacity-50">{busy ? "Saving…" : "Save profile"}</button></form>}
      {tab === "jobs" && <section className="grid gap-4 md:grid-cols-2">{jobs.map((job) => <article key={job.id} className="card p-5"><div className="flex items-start justify-between gap-3"><div><h2 className="text-sm font-bold text-ink-950">{job.title}</h2><p className="mt-1 text-xs text-slate-500">{job.department} · {job.location}</p></div><span className="rounded-full bg-brand-50 px-2.5 py-1 text-[10px] font-semibold text-brand-700">{job.employment.replace("_", " ")}</span></div><p className="mt-4 text-xs text-slate-500">{job.applicants} applicants</p><button onClick={() => setSelectedJob(job)} className="primary-button mt-4">Apply for this role</button></article>)}{!jobs.length && <div className="card md:col-span-2"><Empty title="No open positions right now" detail="Please check back later for new opportunities."/></div>}</section>}
      {tab === "applications" && (
        <section className="card overflow-hidden">
          <div className="border-b border-slate-100 p-5">
            <h2 className="text-sm font-bold text-ink-950">Application history</h2>
            <p className="mt-1 text-xs text-slate-400">Track each application submitted from this account.</p>
          </div>
          {applications.length > 0 ? (
            applications.map((item) => (
              <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
                <div>
                  <p className="text-xs font-bold text-slate-800">{item.job.title}</p>
                  <p className="mt-1 text-[10px] text-slate-400">{item.job.department} · {item.job.location} · {date(item.createdAt)}</p>
                </div>
                <span className="rounded-full bg-slate-100 px-3 py-1.5 text-[10px] font-bold text-slate-600">{item.status}</span>
              </div>
            ))
          ) : (
            <Empty title="No applications yet" detail="Browse open jobs and submit your first application." />
          )}
        </section>
      )}
      {tab === "interviews" && (
        <section className="card overflow-hidden">
          <div className="border-b border-slate-100 p-5"><h2 className="text-sm font-bold text-ink-950">Interview schedule</h2><p className="mt-1 text-xs text-slate-400">Upcoming and previous interview details shared by the hiring team.</p></div>
          {interviews.length > 0 ? interviews.map((item) => (
            <article key={item.id} className="flex flex-col gap-3 border-b border-slate-100 px-5 py-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0"><p className="text-sm font-bold text-ink-950">{item.application.job.title}</p><p className="mt-1 text-xs text-slate-500">{item.application.job.department} · {item.application.job.location}</p><p className="mt-2 text-xs text-slate-600">Interviewer: {item.interviewer} · {item.durationMins} minutes</p></div>
              <div className="flex flex-wrap items-center gap-3"><div><p className="text-xs font-semibold text-slate-700">{dateTime(item.scheduledAt)}</p><p className="mt-1 text-[10px] text-slate-400">{item.status}</p></div>{item.meetingUrl && <a href={item.meetingUrl} target="_blank" rel="noreferrer" className="primary-button">Join meeting</a>}</div>
            </article>
          )) : <Empty title="No interviews scheduled" detail="When the hiring team schedules an interview, its date and details will appear here." />}
        </section>
      )}
      {tab === "resumes" && (
        <section className="grid gap-5 lg:grid-cols-[.8fr_1.2fr]">
          <form onSubmit={uploadResume} className="card p-5">
            <h2 className="text-sm font-bold text-ink-950">Upload your resume</h2>
            <p className="mt-1 text-xs leading-5 text-slate-500">PDF or DOCX · Maximum 10 MB. Files are stored privately and held for security scanning.</p>
            <input type="file" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="mt-5 block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-brand-50 file:px-3 file:py-2 file:text-xs file:font-semibold file:text-brand-700" />
            <button disabled={!file || busy} className="primary-button mt-4 disabled:opacity-50">{busy ? "Uploading…" : "Upload resume"}</button>
          </form>
          <div className="card overflow-hidden">
            <div className="border-b border-slate-100 p-5"><h2 className="text-sm font-bold text-ink-950">Uploaded files</h2></div>
            {resumes.length > 0 ? (
              resumes.map((resume) => (
                <div key={resume.id} className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
                  <div className="flex items-center gap-3">
                    <FileText className="text-slate-400" size={18} />
                    <div>
                      <p className="text-xs font-semibold text-slate-700">{resume.originalName}</p>
                      <p className="mt-1 text-[10px] text-slate-400">{(resume.sizeBytes / 1024 / 1024).toFixed(2)} MB · {date(resume.createdAt)}</p><p className="mt-1 text-[10px] text-slate-500">Text extraction: {resume.extractionStatus.toLowerCase()}</p>
                    </div>
                  </div>
                  <span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${resume.status === "AVAILABLE" ? "bg-emerald-50 text-emerald-700" : resume.status === "REJECTED" || resume.status === "SCAN_FAILED" ? "bg-rose-50 text-rose-700" : "bg-amber-50 text-amber-700"}`}>{resume.status.replace("_", " ")}</span>
                </div>
              ))
            ) : (
              <Empty title="No resumes uploaded" detail="Upload a PDF or DOCX resume to your private profile." />
            )}
          </div>
        </section>
      )}
    </main>
    {selectedJob && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4" onClick={() => setSelectedJob(null)}><form onSubmit={(e) => { e.preventDefault(); void apply(selectedJob); }} onClick={(e) => e.stopPropagation()} className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl"><h2 className="text-lg font-extrabold text-ink-950">Apply: {selectedJob.title}</h2><p className="mt-1 text-xs text-slate-500">Submitting as {profile?.email}</p><label className="mt-5 block text-xs font-semibold text-slate-600">Cover letter <span className="font-normal text-slate-400">(optional)</span><textarea rows={5} maxLength={10000} value={coverLetter} onChange={(e) => setCoverLetter(e.target.value)} className="field mt-2 resize-y" placeholder="Tell the hiring team why this role interests you."/></label><div className="mt-5 flex justify-end gap-2"><button type="button" className="soft-button" onClick={() => setSelectedJob(null)}>Cancel</button><button disabled={busy || !profile} className="primary-button">Submit application</button></div></form></div>}
  </div>;
}

export default function App() {
  const [token, setToken] = useState(() => localStorage.getItem("talentflow_token") ?? "");
  const [user, setUser] = useState<User | null>(() => { try { const raw = localStorage.getItem("talentflow_user"); return raw ? JSON.parse(raw) as User : null; } catch { return null; } });
  const [section, setSection] = useState<Section>("Overview");
  const [overview, setOverview] = useState<Overview | null>(null);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [applications, setApplications] = useState<Application[]>([]);
  const [interviews, setInterviews] = useState<Interview[]>([]);
  const [screeningResults, setScreeningResults] = useState<Record<string, ScreeningResult>>({});
  const [screeningBusyId, setScreeningBusyId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [showJobForm, setShowJobForm] = useState(false);
  const [showInterviewForm, setShowInterviewForm] = useState(false);
  const [interviewForm, setInterviewForm] = useState({ applicationId: "", scheduledAt: "", durationMins: 45, interviewer: "", meetingUrl: "" });
  const [jobForm, setJobForm] = useState({ title: "", department: "", location: "", description: "", requirements: "", status: "OPEN" });

  const load = useCallback(async () => {
    if (!token) return;
    setBusy(true); setError("");
    try {
      const [stats, jobResult, candidateResult, applicationResult, interviewResult] = await Promise.all([
        request<ApiResult<Overview>>("/api/v1/analytics/overview", token),
        request<ApiResult<Job[]>>("/api/v1/jobs?status=OPEN", token),
        request<ApiResult<Candidate[]>>("/api/v1/candidates?pageSize=50", token),
        request<ApiResult<Application[]>>("/api/v1/applications", token),
        request<ApiResult<Interview[]>>("/api/v1/interviews", token)
      ]);
      setOverview(stats.data);
      setJobs(Array.isArray(jobResult.data) ? jobResult.data : []);
      setCandidates(Array.isArray(candidateResult.data) ? candidateResult.data : []);
      setApplications(Array.isArray(applicationResult.data) ? applicationResult.data : []);
      setInterviews(Array.isArray(interviewResult.data) ? interviewResult.data : []);
    } catch (e) {
      const message = e instanceof Error ? e.message : "Unable to load workspace";
      setError(message);
      if (message.includes("Authentication") || message.includes("token")) logout();
    } finally { setBusy(false); }
  }, [token]);

  function logout() { localStorage.removeItem("talentflow_token"); localStorage.removeItem("talentflow_user"); setToken(""); setUser(null); }
  async function login(email: string, password: string) {
    const result = await request<ApiResult<{ user: User; token: string }>>("/api/v1/auth/login", undefined, { method: "POST", body: JSON.stringify({ email, password }) });
    localStorage.setItem("talentflow_token", result.data.token); localStorage.setItem("talentflow_user", JSON.stringify(result.data.user));
    setToken(result.data.token); setUser(result.data.user);
  }
  useEffect(() => {
    // Candidate pages load their own candidate-scoped resources. Do not invoke
    // recruiter/admin analytics and directory endpoints for candidate tokens.
    if (token && user && user.role !== "CANDIDATE") void load();
  }, [token, user, load]);

  const filteredJobs = useMemo(() => (Array.isArray(jobs) ? jobs : []).filter((job) => `${job.title} ${job.department} ${job.location}`.toLowerCase().includes(search.toLowerCase())), [jobs, search]);
  const filteredCandidates = useMemo(() => (Array.isArray(candidates) ? candidates : []).filter((candidate) => `${candidate.fullName} ${candidate.email} ${candidate.skills.join(" ")}`.toLowerCase().includes(search.toLowerCase())), [candidates, search]);
  const filteredApplications = useMemo(() => (Array.isArray(applications) ? applications : []).filter((application) => `${application.candidate.fullName} ${application.job.title} ${application.status}`.toLowerCase().includes(search.toLowerCase())), [applications, search]);

  async function createJob(event: FormEvent) {
    event.preventDefault(); setError(""); setNotice("");
    try {
      await request("/api/v1/jobs", token, { method: "POST", body: JSON.stringify({ ...jobForm, employment: "FULL_TIME", requirements: jobForm.requirements.split(",").map((item) => item.trim()).filter(Boolean) }) });
      setShowJobForm(false); setJobForm({ title: "", department: "", location: "", description: "", requirements: "", status: "OPEN" });
      setNotice("Job opening created successfully."); await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to create job"); }
  }
  async function createInterview(event: FormEvent) {
    event.preventDefault(); setError(""); setNotice("");
    try {
      await request("/api/v1/interviews", token, { method: "POST", body: JSON.stringify({ ...interviewForm, scheduledAt: new Date(interviewForm.scheduledAt).toISOString(), durationMins: Number(interviewForm.durationMins), meetingUrl: interviewForm.meetingUrl || undefined }) });
      setShowInterviewForm(false); setInterviewForm({ applicationId: "", scheduledAt: "", durationMins: 45, interviewer: "", meetingUrl: "" });
      setNotice("Interview scheduled successfully."); await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to schedule interview"); }
  }
  async function updateStatus(id: string, status: string) {
    try { await request(`/api/v1/applications/${id}/status`, token, { method: "PATCH", body: JSON.stringify({ status }) }); setNotice("Application stage updated."); await load(); }
    catch (e) { setError(e instanceof Error ? e.message : "Unable to update application"); }
  }

  async function runScreening(application: Application) {
    setScreeningBusyId(application.id); setError(""); setNotice("");
    try {
      const result = await request<ApiResult<ScreeningResult>>("/api/v1/screening/match", token, {
        method: "POST",
        body: JSON.stringify({ jobId: application.job.id, candidateId: application.candidate.id })
      });
      setScreeningResults((current) => ({ ...current, [application.id]: result.data }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to run screening");
    } finally {
      setScreeningBusyId("");
    }
  }

  if (!token || !user) return <Login onLogin={login} onRegister={async (name, email, password) => { const result = await request<ApiResult<{ user: User; token: string }>>("/api/v1/auth/register", undefined, { method: "POST", body: JSON.stringify({ name, email, password }) }); localStorage.setItem("talentflow_token", result.data.token); localStorage.setItem("talentflow_user", JSON.stringify(result.data.user)); setToken(result.data.token); setUser(result.data.user); }} />;
  if (user.role === "CANDIDATE") return <CandidatePortal user={user} token={token} onLogout={logout}/>;
  const sidebar = <aside className="flex h-full w-[258px] shrink-0 flex-col border-r border-slate-200/80 bg-white px-5 py-6"><div className="mb-10 flex items-center gap-3 px-1"><div className="grid h-10 w-10 place-items-center rounded-[14px] bg-brand-600 text-white shadow-lg shadow-blue-200"><Command size={21}/></div><div><div className="font-[Manrope] text-[17px] font-extrabold tracking-tight text-ink-950">talentflow<span className="text-brand-600">.</span></div><div className="text-[9px] font-bold uppercase tracking-[.2em] text-slate-400">Intelligence suite</div></div></div><div className="mb-3 px-3 text-[9px] font-bold uppercase tracking-[.17em] text-slate-400">Workspace</div><nav className="space-y-1">{nav.slice(0, 6).map(({ label, icon: Icon }) => <button key={label} onClick={() => { setSection(label); setMobileOpen(false); }} className={`nav-link w-full ${section === label ? "nav-link-active" : ""}`}><Icon size={17}/><span className="flex-1 text-left">{label}</span></button>)}</nav><div className="mb-3 mt-9 px-3 text-[9px] font-bold uppercase tracking-[.17em] text-slate-400">Manage</div><nav className="space-y-1">{nav.slice(6).map(({ label, icon: Icon }) => <button key={label} onClick={() => { setSection(label); setMobileOpen(false); }} className={`nav-link w-full ${section === label ? "nav-link-active" : ""}`}><Icon size={17}/><span className="flex-1 text-left">{label}</span></button>)}</nav><div className="mt-auto rounded-2xl bg-gradient-to-br from-ink-950 to-slate-700 p-4 text-white"><div className="mb-2 flex items-center gap-2 text-xs font-semibold"><Zap size={14} className="text-amber-300"/> AI workspace</div><p className="text-[10px] leading-relaxed text-slate-300">Transparent skills insights to support human-led hiring decisions.</p><button onClick={() => setSection("Resume screening")} className="mt-3 flex items-center gap-1 text-[10px] font-bold text-white">Explore screening <Sparkles size={12}/></button></div><div className="mt-5 flex items-center gap-3 border-t border-slate-100 pt-5"><Avatar name={user.name} small/><div className="min-w-0 flex-1"><p className="truncate text-xs font-bold text-slate-800">{user.name}</p><p className="text-[10px] text-slate-400">{user.role.toLowerCase()}</p></div><button onClick={logout} title="Sign out" className="text-slate-400 hover:text-rose-600"><LogOut size={17}/></button></div></aside>;

  const pageTitle: Record<Section, string> = { Overview: "Recruitment overview", "Job openings": "Job openings", Candidates: "Candidate directory", Applications: "Application pipeline", "Resume screening": "Resume screening", Interviews: "Interview schedule", Analytics: "Recruitment analytics", Settings: "Workspace settings" };
  const action = section === "Job openings" ? <button onClick={() => setShowJobForm(true)} className="primary-button"><Plus size={15}/> Create job</button> : section === "Interviews" ? <button onClick={() => setShowInterviewForm(true)} className="primary-button"><Plus size={15}/> Schedule interview</button> : null;

  let content: ReactNode;
  if (section === "Overview" || section === "Analytics") content = <><section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5"><Metric label="Open positions" value={overview?.openJobs ?? 0} icon={BriefcaseBusiness} hint="Currently accepting applications"/><Metric label="Candidates" value={overview?.candidates ?? 0} icon={Users} hint="Profiles in your talent pool"/><Metric label="Applications" value={overview?.applications ?? 0} icon={FileText} hint="Total applications received"/><Metric label="Interviews" value={overview?.scheduledInterviews ?? 0} icon={CalendarDays} hint="Upcoming scheduled interviews"/><Metric label="Successful hires" value={overview?.hires ?? 0} icon={CheckCircle2} hint="Candidates marked as hired"/></section><section className="mt-6 grid gap-5 xl:grid-cols-[1.4fr_1fr]"><div className="card overflow-hidden"><div className="border-b border-slate-100 px-5 py-5"><h2 className="text-sm font-bold text-ink-950">Latest job openings</h2><p className="mt-1 text-[11px] text-slate-400">Live data from your recruitment database</p></div>{jobs.length ? <div className="divide-y divide-slate-100">{jobs.slice(0, 6).map((job) => <div key={job.id} className="flex items-center gap-3 px-5 py-4"><div className="grid h-10 w-10 place-items-center rounded-xl bg-brand-50 text-brand-600"><BriefcaseBusiness size={17}/></div><div className="min-w-0 flex-1"><p className="truncate text-xs font-bold text-slate-800">{job.title}</p><p className="mt-1 text-[10px] text-slate-400">{job.department} · {job.location}</p></div><div className="text-right"><p className="text-xs font-bold text-slate-700">{job.applicants}</p><p className="text-[9px] text-slate-400">applicants</p></div></div>)}</div> : <Empty title="No open positions yet" detail="Create a job opening to start receiving applications."/>}</div><div className="card p-5"><h2 className="text-sm font-bold text-ink-950">Upcoming interviews</h2><p className="mt-1 text-[11px] text-slate-400">Your next candidate conversations</p>{interviews.length ? <div className="mt-5 space-y-4">{interviews.slice(0, 5).map((item) => <div key={item.id} className="flex gap-3"><Avatar name={item.application.candidate.fullName} small/><div className="min-w-0 flex-1"><p className="truncate text-xs font-bold text-slate-800">{item.application.candidate.fullName}</p><p className="truncate text-[10px] text-slate-400">{item.application.job.title}</p><p className="mt-1 text-[10px] font-semibold text-brand-700">{dateTime(item.scheduledAt)}</p></div></div>)}</div> : <Empty title="No interviews scheduled" detail="Scheduled interviews will appear here."/>}</div></section></>;
  else if (section === "Job openings") content = <div className="card overflow-hidden"><div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-5"><div><h2 className="text-sm font-bold text-ink-950">Open positions</h2><p className="mt-1 text-[11px] text-slate-400">{filteredJobs.length} positions matching your search</p></div><span className="rounded-full bg-emerald-50 px-3 py-1.5 text-[10px] font-bold text-emerald-700">Live database</span></div>{filteredJobs.length ? <div className="overflow-x-auto"><table className="w-full min-w-[650px] text-left"><thead className="bg-slate-50 text-[9px] font-bold uppercase tracking-wider text-slate-400"><tr><th className="px-5 py-3">Position</th><th className="px-4 py-3">Department</th><th className="px-4 py-3">Type</th><th className="px-4 py-3">Applicants</th><th className="px-4 py-3">Created</th></tr></thead><tbody className="divide-y divide-slate-100">{filteredJobs.map((job) => <tr key={job.id} className="hover:bg-slate-50/70"><td className="px-5 py-4"><p className="text-xs font-bold text-slate-800">{job.title}</p><p className="mt-1 text-[10px] text-slate-400">{job.location}</p></td><td className="px-4 py-4 text-xs text-slate-500">{job.department}</td><td className="px-4 py-4 text-xs text-slate-500">{job.employment.replace("_", " ")}</td><td className="px-4 py-4 text-xs font-bold text-slate-700">{job.applicants}</td><td className="px-4 py-4 text-[10px] text-slate-400">{date(job.createdAt)}</td></tr>)}</tbody></table></div> : <Empty title="No jobs found" detail="Try another search or create your first job opening."/>}</div>;
  else if (section === "Candidates") content = <div className="card overflow-hidden"><div className="border-b border-slate-100 p-5"><h2 className="text-sm font-bold text-ink-950">Candidate directory</h2><p className="mt-1 text-[11px] text-slate-400">Candidate profiles and declared skills · {filteredCandidates.length} results</p></div>{filteredCandidates.length ? <div className="overflow-x-auto"><table className="w-full min-w-[620px] text-left"><thead className="bg-slate-50 text-[9px] font-bold uppercase tracking-wider text-slate-400"><tr><th className="px-5 py-3">Candidate</th><th className="px-4 py-3">Location</th><th className="px-4 py-3">Skills</th><th className="px-4 py-3">Applications</th></tr></thead><tbody className="divide-y divide-slate-100">{filteredCandidates.map((candidate) => <tr key={candidate.id} className="hover:bg-slate-50/70"><td className="px-5 py-4"><div className="flex items-center gap-3"><Avatar name={candidate.fullName} small/><div><p className="text-xs font-bold text-slate-800">{candidate.fullName}</p><p className="mt-1 text-[10px] text-slate-400">{candidate.email}</p></div></div></td><td className="px-4 py-4 text-xs text-slate-500">{candidate.location || "—"}</td><td className="px-4 py-4"><div className="flex max-w-[300px] flex-wrap gap-1">{candidate.skills.slice(0, 4).map((skill) => <span key={skill} className="rounded-md bg-slate-100 px-2 py-1 text-[9px] text-slate-600">{skill}</span>)}</div></td><td className="px-4 py-4 text-xs font-semibold text-slate-700">{candidate._count.applications}</td></tr>)}</tbody></table></div> : <Empty title="No candidate profiles yet" detail="Candidates appear here after they register or apply to a job."/>}</div>;
  else if (section === "Applications") content = <div className="card overflow-hidden">
    <div className="border-b border-slate-100 p-5">
      <h2 className="text-sm font-bold text-ink-950">Application pipeline</h2>
      <p className="mt-1 text-[11px] text-slate-400">Review candidate evidence, request an AI-assisted summary and update the recruitment stage.</p>
    </div>
    {filteredApplications.length ? <div className="overflow-x-auto">
      <table className="w-full min-w-[920px] text-left">
        <thead className="bg-slate-50 text-[9px] font-bold uppercase tracking-wider text-slate-400"><tr>
          <th className="px-5 py-3">Candidate</th><th className="px-4 py-3">Position</th><th className="px-4 py-3">Skills</th><th className="px-4 py-3">Applied</th><th className="px-4 py-3">Stage</th><th className="px-4 py-3">Evidence review</th>
        </tr></thead>
        <tbody className="divide-y divide-slate-100">
          {filteredApplications.map((application) => <Fragment key={application.id}>
            <tr>
              <td className="px-5 py-4"><p className="text-xs font-bold text-slate-800">{application.candidate.fullName}</p><p className="mt-1 text-[10px] text-slate-400">{application.candidate.email}</p></td>
              <td className="px-4 py-4 text-xs text-slate-600">{application.job.title}</td>
              <td className="px-4 py-4 text-[10px] text-slate-500">{application.candidate.skills.slice(0, 3).join(", ") || "—"}</td>
              <td className="px-4 py-4 text-[10px] text-slate-400">{date(application.createdAt)}</td>
              <td className="px-4 py-4"><select aria-label={"Stage for " + application.candidate.fullName} value={application.status} onChange={(e) => void updateStatus(application.id, e.target.value)} className="rounded-lg border border-slate-200 bg-white px-2 py-2 text-[10px] font-semibold text-slate-700">{["RECEIVED","SCREENING","SHORTLISTED","INTERVIEW","OFFER","HIRED","REJECTED"].map((status) => <option key={status}>{status}</option>)}</select></td>
              <td className="px-4 py-4"><button onClick={() => void runScreening(application)} disabled={screeningBusyId === application.id} className="soft-button whitespace-nowrap disabled:opacity-50">{screeningBusyId === application.id ? "Reviewing…" : "Run review"}</button></td>
            </tr>
            {screeningResults[application.id] && <tr>
              <td colSpan={6} className="bg-slate-50/80 px-5 py-4">
                <div className="grid gap-4 md:grid-cols-[auto_1fr]">
                  <div className="rounded-xl border border-slate-200 bg-white p-4 text-center"><p className="text-2xl font-extrabold text-ink-950">{screeningResults[application.id].assessment.score}%</p><p className="mt-1 text-[9px] font-bold uppercase tracking-wider text-slate-400">Skill overlap</p><p className="mt-2 text-[10px] font-semibold text-brand-700">{screeningResults[application.id].assessment.recommendation.replace("_", " ")}</p></div>
                  <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><p className="text-xs font-bold text-slate-800">Evidence summary</p><span className="rounded-full bg-violet-50 px-2 py-1 text-[9px] font-semibold text-violet-700">{screeningResults[application.id].narrative.provider === "ollama" ? "Ollama-assisted" : "Deterministic fallback"}</span></div><p className="mt-2 text-xs leading-5 text-slate-600">{screeningResults[application.id].narrative.summary}</p>
                    <div className="mt-3 grid gap-3 sm:grid-cols-2"><div><p className="text-[10px] font-bold text-emerald-700">Matched skills</p><p className="mt-1 text-[10px] text-slate-600">{screeningResults[application.id].assessment.matchedSkills.join(", ") || "No exact matches"}</p></div><div><p className="text-[10px] font-bold text-amber-700">Missing requirements</p><p className="mt-1 text-[10px] text-slate-600">{screeningResults[application.id].assessment.missingSkills.join(", ") || "No listed gaps"}</p></div></div>
                    {screeningResults[application.id].narrative.fallbackReason && <p className="mt-2 text-[10px] text-amber-700">AI fallback: {screeningResults[application.id].narrative.fallbackReason}</p>}
                    <p className="mt-3 text-[10px] leading-4 text-slate-400">{screeningResults[application.id].disclaimer}</p>
                  </div>
                </div>
              </td>
            </tr>}
          </Fragment>)}
        </tbody>
      </table>
    </div> : <Empty title="No applications yet" detail="Applications submitted for open jobs will appear in this pipeline."/>}
  </div>;
  else if (section === "Interviews") content = <div className="card overflow-hidden"><div className="border-b border-slate-100 p-5"><h2 className="text-sm font-bold text-ink-950">Upcoming interviews</h2><p className="mt-1 text-[11px] text-slate-400">Scheduled candidate interviews</p></div>{interviews.length ? <div className="divide-y divide-slate-100">{interviews.map((item) => <div key={item.id} className="flex flex-wrap items-center gap-4 px-5 py-4"><Avatar name={item.application.candidate.fullName}/><div className="min-w-0 flex-1"><p className="text-xs font-bold text-slate-800">{item.application.candidate.fullName}</p><p className="mt-1 text-[10px] text-slate-400">{item.application.job.title} · {item.interviewer}</p></div><div className="text-right"><p className="text-xs font-semibold text-slate-700">{dateTime(item.scheduledAt)}</p><p className="mt-1 text-[10px] text-slate-400">{item.durationMins} minutes</p></div></div>)}</div> : <Empty title="No upcoming interviews" detail="Interview scheduling is available through the API; connect an application to schedule one."/>}</div>;
  else if (section === "Resume screening") content = <div className="card p-6 sm:p-8"><div className="flex items-start gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-violet-50 text-violet-600"><Sparkles size={19}/></span><div><h2 className="text-sm font-bold text-ink-950">Transparent skills matching</h2><p className="mt-1 max-w-2xl text-xs leading-5 text-slate-500">Screening computes a deterministic skill-overlap score from candidate-declared skills and source-validated skills extracted from AVAILABLE resumes. When AI_PROVIDER=ollama, Ollama can summarize only the supplied matched and missing skill evidence; invalid or unavailable AI output falls back to the deterministic summary. No model can change the score or make a hiring decision.</p></div></div><div className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-xs leading-5 text-emerald-800"><strong>Evidence boundary:</strong> Only resumes that have passed ClamAV scanning and completed source-evidence validation contribute extracted skills. Files that are pending, rejected or failed extraction are excluded from screening.</div><h3 className="mt-7 text-xs font-bold text-slate-800">Current data coverage</h3><div className="mt-3 grid gap-3 sm:grid-cols-3"><div className="rounded-xl bg-slate-50 p-4"><p className="text-2xl font-extrabold text-ink-950">{candidates.length}</p><p className="mt-1 text-[10px] text-slate-500">Candidate profiles loaded</p></div><div className="rounded-xl bg-slate-50 p-4"><p className="text-2xl font-extrabold text-ink-950">{jobs.length}</p><p className="mt-1 text-[10px] text-slate-500">Open jobs loaded</p></div><div className="rounded-xl bg-slate-50 p-4"><p className="text-2xl font-extrabold text-ink-950">{applications.length}</p><p className="mt-1 text-[10px] text-slate-500">Applications to review</p></div></div></div>;
  else content = <div className="card p-6"><h2 className="text-sm font-bold text-ink-950">{section === "Settings" ? "Workspace configuration" : "Analytics"}</h2><p className="mt-2 text-xs leading-5 text-slate-500">{section === "Settings" ? "Environment configuration is managed through protected server-side environment variables. Never place database credentials, JWT secrets or AWS keys in frontend settings." : "Analytics are currently based on live aggregate counts. Historical trend charts will be added when event-level reporting is available."}</p></div>;

  return <div className="min-h-screen bg-[#f7f8fc] text-ink-900">{mobileOpen && <div className="fixed inset-0 z-40 bg-slate-950/30 lg:hidden" onClick={() => setMobileOpen(false)}><div className="h-full w-[270px]" onClick={(event) => event.stopPropagation()}>{sidebar}</div></div>}<div className="flex min-h-screen"><div className="hidden lg:block">{sidebar}</div><main className="min-w-0 flex-1"><header className="sticky top-0 z-20 flex h-[72px] items-center justify-between border-b border-slate-200/80 bg-white/90 px-5 backdrop-blur-xl sm:px-8"><div className="flex items-center gap-3"><button className="icon-button lg:hidden" onClick={() => setMobileOpen(true)} aria-label="Open menu"><Menu size={18}/></button><div><p className="hidden text-[10px] text-slate-400 sm:block">Workspace / <span className="font-semibold text-slate-700">{section}</span></p><p className="text-sm font-bold text-slate-800 sm:hidden">{section}</p></div></div><div className="flex items-center gap-2 sm:gap-3"><div className="relative hidden md:block"><Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={15}/><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search workspace..." className="h-10 w-64 rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 text-xs outline-none transition focus:border-brand-300 focus:bg-white focus:ring-4 focus:ring-brand-50"/></div><button className="icon-button" aria-label="Help" onClick={() => setNotice("Contact your workspace administrator for access and configuration support.")}><CircleHelp size={17}/></button><div className="hidden h-8 w-px bg-slate-200 sm:block"/><div className="flex items-center gap-2"><Avatar name={user.name} small/><span className="hidden text-left sm:block"><span className="block text-[11px] font-bold text-slate-800">{user.name}</span><span className="block text-[10px] text-slate-400">{user.role}</span></span></div></div></header><div className="mx-auto max-w-[1440px] px-5 py-8 sm:px-8 lg:px-10"><div className="mb-7 flex flex-col justify-between gap-5 sm:flex-row sm:items-end"><div><div className="eyebrow mb-2">TALENTFLOW AI <span className="mx-1 text-slate-300">/</span> WORKSPACE</div><h1 className="font-[Manrope] text-[27px] font-extrabold tracking-tight text-ink-950 sm:text-[31px]">{section === "Overview" ? `Good to see you, ${user.name.split(" ")[0]}` : pageTitle[section]}</h1><p className="mt-1.5 text-[13px] text-slate-500">{section === "Overview" ? "A clear view of your hiring pipeline, powered by live workspace data." : "Manage recruitment operations with secure, role-based access."}</p></div><div className="flex items-center gap-2">{action}<button onClick={() => void load()} disabled={busy} className="soft-button disabled:opacity-50">{busy ? "Refreshing…" : "Refresh data"}</button></div></div>{notice && <div className="mb-5 flex items-center justify-between rounded-xl border border-emerald-100 bg-emerald-50 px-4 py-3 text-xs text-emerald-700"><span>{notice}</span><button onClick={() => setNotice("")} aria-label="Dismiss"><X size={15}/></button></div>}{error && <div role="alert" className="mb-5 flex items-center justify-between rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700"><span>{error}</span><button onClick={() => setError("")} aria-label="Dismiss"><X size={15}/></button></div>}<div className="mb-5 flex items-center gap-2 text-[10px] text-slate-400"><span className="h-2 w-2 rounded-full bg-emerald-500"/>{busy ? "Refreshing live data…" : "Authenticated · Live API data"}</div>{content}<footer className="mt-8 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 pt-5 text-[10px] text-slate-400"><span>© 2026 TalentFlow AI · Recruitment operations</span><span>Human-led hiring · Secure workspace</span></footer></div></main></div>
    {showInterviewForm && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4" onClick={() => setShowInterviewForm(false)}><form onSubmit={createInterview} onClick={(e) => e.stopPropagation()} className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl"><div className="flex items-center justify-between"><div><p className="eyebrow">INTERVIEW PLANNER</p><h2 className="mt-1 text-lg font-extrabold text-ink-950">Schedule an interview</h2></div><button type="button" onClick={() => setShowInterviewForm(false)} className="icon-button" aria-label="Close"><X size={17}/></button></div><div className="mt-5 space-y-4"><label className="block text-xs font-semibold text-slate-600">Application<select required className="field mt-2" value={interviewForm.applicationId} onChange={(e) => setInterviewForm({ ...interviewForm, applicationId: e.target.value })}><option value="">Select candidate and position</option>{applications.map((item) => <option key={item.id} value={item.id}>{item.candidate.fullName} · {item.job.title}</option>)}</select></label><label className="block text-xs font-semibold text-slate-600">Date and time<input required type="datetime-local" min={new Date(Date.now() + 60000).toISOString().slice(0, 16)} className="field mt-2" value={interviewForm.scheduledAt} onChange={(e) => setInterviewForm({ ...interviewForm, scheduledAt: e.target.value })}/></label><div className="grid gap-4 sm:grid-cols-2"><label className="text-xs font-semibold text-slate-600">Duration<select className="field mt-2" value={interviewForm.durationMins} onChange={(e) => setInterviewForm({ ...interviewForm, durationMins: Number(e.target.value) })}><option value={30}>30 minutes</option><option value={45}>45 minutes</option><option value={60}>60 minutes</option><option value={90}>90 minutes</option></select></label><label className="text-xs font-semibold text-slate-600">Interviewer<input required minLength={2} className="field mt-2" value={interviewForm.interviewer} onChange={(e) => setInterviewForm({ ...interviewForm, interviewer: e.target.value })} placeholder="Interviewer name"/></label></div><label className="block text-xs font-semibold text-slate-600">Meeting URL <span className="font-normal text-slate-400">(optional)</span><input type="url" className="field mt-2" value={interviewForm.meetingUrl} onChange={(e) => setInterviewForm({ ...interviewForm, meetingUrl: e.target.value })} placeholder="https://meet.example.com/..."/></label></div><div className="mt-6 flex justify-end gap-2"><button type="button" onClick={() => setShowInterviewForm(false)} className="soft-button">Cancel</button><button disabled={!applications.length} className="primary-button disabled:opacity-50">Confirm interview</button></div>{!applications.length && <p className="mt-3 text-[10px] text-amber-700">Create or receive an application before scheduling an interview.</p>}</form></div>}
    {showJobForm && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4" onClick={() => setShowJobForm(false)}><form onSubmit={createJob} onClick={(e) => e.stopPropagation()} className="w-full max-w-xl rounded-2xl bg-white p-6 shadow-2xl"><div className="flex items-center justify-between"><div><p className="eyebrow">NEW POSITION</p><h2 className="mt-1 text-lg font-extrabold text-ink-950">Create a job opening</h2></div><button type="button" onClick={() => setShowJobForm(false)} className="icon-button" aria-label="Close"><X size={17}/></button></div><div className="mt-5 grid gap-4 sm:grid-cols-2"><label className="text-xs font-semibold text-slate-600 sm:col-span-2">Job title<input required minLength={3} maxLength={120} className="field mt-2" value={jobForm.title} onChange={(e) => setJobForm({ ...jobForm, title: e.target.value })} placeholder="e.g. Cloud DevOps Engineer"/></label><label className="text-xs font-semibold text-slate-600">Department<input required className="field mt-2" value={jobForm.department} onChange={(e) => setJobForm({ ...jobForm, department: e.target.value })} placeholder="Engineering"/></label><label className="text-xs font-semibold text-slate-600">Location<input required className="field mt-2" value={jobForm.location} onChange={(e) => setJobForm({ ...jobForm, location: e.target.value })} placeholder="Indore / Remote"/></label><label className="text-xs font-semibold text-slate-600 sm:col-span-2">Required skills <span className="font-normal text-slate-400">(comma separated)</span><input className="field mt-2" value={jobForm.requirements} onChange={(e) => setJobForm({ ...jobForm, requirements: e.target.value })} placeholder="AWS, Terraform, Docker, Linux"/></label><label className="text-xs font-semibold text-slate-600 sm:col-span-2">Job description<textarea required minLength={20} rows={4} className="field mt-2 resize-y" value={jobForm.description} onChange={(e) => setJobForm({ ...jobForm, description: e.target.value })} placeholder="Describe the role, responsibilities and expectations."/></label><label className="text-xs font-semibold text-slate-600">Publish status<select className="field mt-2" value={jobForm.status} onChange={(e) => setJobForm({ ...jobForm, status: e.target.value })}><option value="OPEN">Open</option><option value="DRAFT">Draft</option></select></label></div><div className="mt-6 flex justify-end gap-2"><button type="button" onClick={() => setShowJobForm(false)} className="soft-button">Cancel</button><button className="primary-button">Create position</button></div></form></div>}
  </div>;
}
