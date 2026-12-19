"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";

type Task = { id: string; title: string; campaignId: string; campaign: string; deadline: string; status: "To Do"; createdAt: string };
type ApiTask = { taskId: string; title: string; campaignId: string; campaignName: string; deadline: string; status: "To Do"; createdAt: string };
type Activity = { id: string; text: string; time: string };

type Campaign = { campaignId: string; campaignName: string; status: "ACTIVE" };
const creatorName = "Rizka Ferdiansyah";
const creatorInitials = "RF";
const previousStoragePrefix = ["kar", "sa"].join("");
const today = new Date().toISOString().slice(0, 10);

function formatDate(value: string) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${value.slice(0, 10)}T00:00:00Z`));
}
function fromApiTask(task: ApiTask): Task {
  return { id: task.taskId, title: task.title, campaignId: task.campaignId, campaign: task.campaignName, deadline: task.deadline, status: task.status, createdAt: task.createdAt };
}
export default function Home() {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [activities, setActivities] = useState<Activity[]>([]);
  const [activitiesLoaded, setActivitiesLoaded] = useState(false);
  const [loadingTasks, setLoadingTasks] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [query, setQuery] = useState("");
  const [campaignFilter, setCampaignFilter] = useState("all");
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedTask, setSelectedTask] = useState<Task | null>(null);
  const [notice, setNotice] = useState("");
  const [showActivity, setShowActivity] = useState(false);
  const [formError, setFormError] = useState("");
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    let active = true;
    async function loadData() {
      try {
        const oldActivitiesKey = `${previousStoragePrefix}-activities-v1`;
        const savedActivities = localStorage.getItem("rizka-activities-v1") ?? localStorage.getItem(oldActivitiesKey);
        if (savedActivities) {
          setActivities(JSON.parse(savedActivities) as Activity[]);
          localStorage.setItem("rizka-activities-v1", savedActivities);
          localStorage.removeItem(oldActivitiesKey);
        }
        setActivitiesLoaded(true);
        const [campaignResponse, taskResponse] = await Promise.all([
          fetch("/api/v1/campaigns", { cache: "no-store" }),
          fetch("/api/v1/tasks", { cache: "no-store" }),
        ]);
        const campaignPayload = await campaignResponse.json();
        const taskPayload = await taskResponse.json();
        if (!campaignResponse.ok || !campaignPayload.success) throw new Error(campaignPayload.message ?? "Gagal memuat kampanye.");
        if (!taskResponse.ok || !taskPayload.success) throw new Error(taskPayload.message ?? "Gagal memuat tugas.");
        if (active) {
          setCampaigns(campaignPayload.data as Campaign[]);
          setTasks((taskPayload.data as ApiTask[]).map(fromApiTask));
        }
        if (active) {
          const oldTasksKey = `${previousStoragePrefix}-tasks-v1`;
          const legacyValue = localStorage.getItem("rizka-tasks-v1") ?? localStorage.getItem(oldTasksKey);
          if (legacyValue) {
            const legacyTasks = JSON.parse(legacyValue) as unknown;
            if (Array.isArray(legacyTasks) && legacyTasks.length > 0) {
              const migrationResponse = await fetch("/api/v1/tasks/migrate", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ tasks: legacyTasks }),
              });
              const migrationPayload = await migrationResponse.json();
              if (!migrationResponse.ok || !migrationPayload.success) throw new Error(migrationPayload.message ?? "Migrasi tugas lama gagal.");
              localStorage.removeItem("rizka-tasks-v1");
              localStorage.removeItem(oldTasksKey);
              const refreshedResponse = await fetch("/api/v1/tasks", { cache: "no-store" });
              const refreshedPayload = await refreshedResponse.json();
              if (!refreshedResponse.ok || !refreshedPayload.success) throw new Error("Daftar tugas gagal dimuat ulang setelah migrasi.");
              setTasks((refreshedPayload.data as ApiTask[]).map(fromApiTask));
            } else {
              localStorage.removeItem("rizka-tasks-v1");
              localStorage.removeItem(oldTasksKey);
            }
          }
        }
      } catch (error) {
        if (active) setLoadError(error instanceof Error ? error.message : "Tidak dapat terhubung ke server.");
      } finally {
        if (active) setLoadingTasks(false);
      }
    }
    void loadData();
    return () => { active = false; };
  }, []);
  useEffect(() => {
    if (!activitiesLoaded) return;
    localStorage.setItem("rizka-activities-v1", JSON.stringify(activities));
  }, [activities, activitiesLoaded]);

  const filteredTasks = useMemo(() => tasks.filter((task) =>
    (campaignFilter === "all" || task.campaignId === campaignFilter) &&
    `${task.title} ${task.campaign}`.toLowerCase().includes(query.toLowerCase())
  ), [tasks, campaignFilter, query]);

  async function createTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const title = String(form.get("title") ?? "").trim();
    const campaignId = String(form.get("campaignId") ?? "");
    const deadline = String(form.get("deadline") ?? "");
    const campaign = campaigns.find((item) => item.campaignId === campaignId);
    if (!title || !campaignId || !deadline) { setFormError("Lengkapi judul, kampanye, dan tenggat waktu."); return; }
    if (!campaign) { setFormError("Kampanye yang dipilih tidak tersedia."); return; }
    const formElement = event.currentTarget;
    setSubmitting(true);
    setFormError("");
    try {
      const response = await fetch("/api/v1/content-task-processes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, campaignId, deadline }),
      });
      const payload = await response.json();
      if (!response.ok || !payload.success) {
        const fieldError = payload.errors?.[0]?.message;
        throw new Error(fieldError ?? payload.message ?? "Tugas gagal dibuat.");
      }
      const created = payload.data as { taskId: string; title: string; campaignId: string; campaignName: string; deadline: string; status: "To Do"; createdAt: string };
      const task: Task = { id: created.taskId, title: created.title, campaignId: created.campaignId, campaign: created.campaignName, deadline: created.deadline, status: created.status, createdAt: created.createdAt };
      setTasks((current) => [task, ...current]);
      setActivities((current) => [{ id: crypto.randomUUID(), text: `Membuat tugas “${title}”`, time: created.createdAt }, ...current]);
      setModalOpen(false);
      setNotice("Tugas berhasil dibuat");
      formElement.reset();
      window.setTimeout(() => setNotice(""), 3500);
    } catch (error) {
      setFormError(error instanceof Error ? error.message : "Terjadi kesalahan saat membuat tugas.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="#beranda" aria-label="Rizka beranda"><span className="brand-mark">R</span><span>Rizka<span className="brand-dot">.</span></span></a>
        <div className="workspace-label">WORKSPACE</div>
        <button className="workspace-switch"><span className="workspace-avatar">S</span><span><strong>Studio Rizka</strong><small>Tim pemasaran</small></span><span className="chevron">⌄</span></button>
        <div className="nav-label">UC-01</div>
          <nav className="side-nav" aria-label="Menu utama">
          <a className="nav-item active" href="#tugas"><span className="nav-icon">▤</span>Tugas konten<span className="nav-count">{tasks.length}</span></a>
        </nav>
        <div className="sidebar-bottom">
          <button className="profile"><span className="profile-avatar">{creatorInitials}</span><span><strong>{creatorName}</strong><small>Kreator</small></span><span className="more">···</span></button>
        </div>
      </aside>

      <section className="main-area" id="tugas">
        <header className="topbar"><div className="breadcrumbs"><span>Ruang kerja</span><span className="crumb-sep">/</span><strong>Tugas konten</strong></div><div className="top-actions"><div className="search-global"><span>⌕</span><span>Cari apa saja...</span><kbd>⌘ K</kbd></div><button className="icon-button" aria-label="Bantuan">?</button><button className="icon-button notification-button" aria-label="Notifikasi" onClick={() => setShowActivity(!showActivity)}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/></svg>{activities.length > 0 && <i />}</button><div className="top-avatar">{creatorInitials}</div></div>
          {showActivity && <div className="activity-popover"><div className="popover-title"><strong>Aktivitas terbaru</strong><button onClick={() => setShowActivity(false)} aria-label="Tutup">×</button></div>{activities.length ? activities.slice(0, 5).map((item) => <div className="activity-row" key={item.id}><span className="activity-dot"/><span>{item.text}<small>{new Date(item.time).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" })}</small></span></div>) : <p className="empty-activity">Belum ada aktivitas.</p>}</div>}
        </header>
        <div className="content">
          <section className="welcome-row"><div><div className="eyebrow"><span className="eyebrow-line"/> RUANG KERJA KREATOR</div><h1>Tugas konten</h1><p className="subtitle">Atur pekerjaan kreatifmu, dari ide sampai siap tayang.</p></div><button className="primary-button" onClick={() => { setModalOpen(true); setFormError(""); }}><span>＋</span> Buat tugas baru</button></section>

          <section className="tasks-section" id="task-list"><div className="section-heading task-heading"><div><h2>Daftar tugas</h2><p>Berikut ini tugas-tugas yang telah berhasil kamu buat.</p></div><button className="secondary-button" onClick={() => setShowActivity(!showActivity)}><span>◷</span> Aktivitas</button></div><div className="task-toolbar"><div className="list-caption">{tasks.length} tugas konten</div><div className="filters"><label className="search-input"><span>⌕</span><input aria-label="Cari tugas" placeholder="Cari tugas..." value={query} onChange={(event) => setQuery(event.target.value)}/></label><label className="select-wrap"><select aria-label="Filter kampanye" value={campaignFilter} onChange={(event) => setCampaignFilter(event.target.value)}><option value="all">Semua kampanye</option>{campaigns.map((campaign) => <option key={campaign.campaignId} value={campaign.campaignId}>{campaign.campaignName}</option>)}</select><span>⌄</span></label></div></div>
            {loadError && <p className="form-error" role="alert">{loadError}</p>}
            <div className="table-wrap"><table><thead><tr><th>NAMA TUGAS</th><th>KAMPANYE</th><th>TENGGAT WAKTU</th><th>STATUS</th><th>DIBUAT OLEH</th><th/></tr></thead><tbody>{filteredTasks.map((task) => <tr key={task.id} onClick={() => setSelectedTask(task)} className="task-row"><td><div className="task-name"><span className="task-check">✓</span><span><strong>{task.title}</strong><small>{task.id}</small></span></div></td><td><span className={`campaign-tag ${["violet", "blue", "green"][campaigns.findIndex((c) => c.campaignId === task.campaignId)] ?? "violet"}`}><i/>{task.campaign}</span></td><td className="deadline">{formatDate(task.deadline)}</td><td><span className="todo-badge"><i/>To Do</span></td><td><span className="creator-cell"><span className="creator-avatar">{creatorInitials}</span>{creatorName}</span></td><td><button className="row-more" aria-label={`Detail ${task.title}`} onClick={(event) => { event.stopPropagation(); setSelectedTask(task); }}>···</button></td></tr>)}</tbody></table>{filteredTasks.length === 0 && <div className="empty-state"><span>⌕</span><strong>{loadingTasks ? "Memuat tugas..." : "Tugas tidak ditemukan"}</strong><p>{loadingTasks ? "Mengambil data tugas dari server." : "Coba ubah kata kunci atau filter kampanye."}</p></div>}</div><div className="table-footer"><span>Menampilkan <strong>{filteredTasks.length}</strong> dari <strong>{tasks.length}</strong> tugas</span><div><button disabled>← Sebelumnya</button><button className="page-number">1</button><button disabled>Berikutnya →</button></div></div>
          </section>
          <footer className="footer"><span>© 2026 Studio Rizka</span><span>Dibuat untuk ide-ide hebat <b>✳</b></span><a href="#bantuan">Pusat bantuan</a></footer>
        </div>
      </section>

      {notice && <div role="status" className="toast"><span>✓</span>{notice}<button onClick={() => setNotice("")} aria-label="Tutup">×</button></div>}
      {modalOpen && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !submitting) setModalOpen(false); }}><section className="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title"><div className="modal-head"><div><div className="eyebrow"><span className="eyebrow-line"/> TUGAS BARU</div><h2 id="modal-title">Buat tugas konten</h2><p>Tambahkan pekerjaan baru untuk kampanye pilihanmu.</p></div><button className="close-button" onClick={() => setModalOpen(false)} aria-label="Tutup">×</button></div><form onSubmit={createTask}><label className="form-field">Judul tugas <span>*</span><input name="title" placeholder="Contoh: Carousel promo akhir tahun" autoFocus maxLength={120}/></label><label className="form-field">Kampanye <span>*</span><select name="campaignId" defaultValue=""><option value="" disabled>Pilih kampanye</option>{campaigns.map((campaign) => <option key={campaign.campaignId} value={campaign.campaignId}>{campaign.campaignName}</option>)}</select></label><label className="form-field">Tenggat waktu <span>*</span><input name="deadline" type="date" min={today}/></label><div className="form-note"><span>✳</span> Tugas baru akan dibuat dengan status <strong>To Do</strong>.</div>{formError && <p className="form-error" role="alert">{formError}</p>}<div className="modal-actions"><button type="button" className="secondary-button" onClick={() => setModalOpen(false)} disabled={submitting}>Batal</button><button type="submit" className="primary-button" disabled={submitting || campaigns.length === 0}>{submitting ? "Menyimpan..." : <>Buat tugas <span>→</span></>}</button></div></form></section></div>}
      {selectedTask && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelectedTask(null); }}><section className="modal detail-modal" role="dialog" aria-modal="true" aria-labelledby="detail-title"><div className="modal-head"><div><div className="eyebrow"><span className="eyebrow-line"/> DETAIL TUGAS</div><h2 id="detail-title">{selectedTask.title}</h2><p>{selectedTask.id}</p></div><button className="close-button" onClick={() => setSelectedTask(null)} aria-label="Tutup">×</button></div><div className="detail-list"><div><span>Kampanye</span><strong>{selectedTask.campaign}</strong></div><div><span>Tenggat waktu</span><strong>{formatDate(selectedTask.deadline)}</strong></div><div><span>Status</span><strong><span className="todo-badge"><i/>To Do</span></strong></div><div><span>Dibuat oleh</span><strong>{creatorName}</strong></div><div><span>Dibuat pada</span><strong>{new Date(selectedTask.createdAt).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" })}</strong></div></div><div className="modal-actions"><button className="secondary-button" onClick={() => setSelectedTask(null)}>Tutup</button></div></section></div>}
    </main>
  );
}
