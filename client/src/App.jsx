import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Cloud, Search, Plus, UploadCloud, FolderPlus, LayoutGrid, List, HardDrive,
  Folder, File, FileImage, FileText, FileVideo, FileArchive, MoreHorizontal,
  Download, Trash2, Share2, Copy, Check, X, ChevronRight, Home, Settings,
  ShieldCheck, Link2, ArrowUpRight, RefreshCw, Menu, ExternalLink, Eye,
  AlertCircle, CloudUpload, Sparkles, KeyRound, FolderOpen, File as FileIcon
} from "lucide-react";

const API = (import.meta.env.VITE_API_URL || "http://localhost:5000").replace(/\/$/, "");
const formatBytes = n => {
  if (!n) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const i = Math.min(Math.floor(Math.log(n) / Math.log(1024)), 3);
  return `${(n / Math.pow(1024, i)).toFixed(i ? 1 : 0)} ${units[i]}`;
};
const fileIcon = type => {
  if (type?.startsWith("image/")) return FileImage;
  if (type?.startsWith("video/")) return FileVideo;
  if (type?.includes("pdf") || type?.includes("document")) return FileText;
  if (type?.includes("zip") || type?.includes("compressed")) return FileArchive;
  return FileIcon;
};
const dateLabel = d => d ? new Date(d).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "—";

function AuthImage({ fileId, apiKey, alt }) {
  const [src, setSrc] = useState("");
  useEffect(() => {
    let objectUrl;
    fetch(`${API}/api/files/${fileId}/view`, { headers: { "x-api-key": apiKey } })
      .then(r => { if (!r.ok) throw new Error("Preview unavailable"); return r.blob(); })
      .then(blob => { objectUrl = URL.createObjectURL(blob); setSrc(objectUrl); })
      .catch(() => {});
    return () => { if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [fileId, apiKey]);
  return src ? <img src={src} alt={alt} /> : <div className="preview-placeholder"><FileImage size={25}/></div>;
}

function SharePage({ token }) {
  const [data, setData] = useState(null), [error, setError] = useState("");
  useEffect(() => { fetch(`${API}/api/public/${token}`).then(async r => { const j = await r.json(); if (!r.ok) throw new Error(j.error || "Share unavailable"); setData(j); }).catch(e => setError(e.message)); }, [token]);
  return <div className="share-page"><div className="share-brand"><div className="brand-mark"><Cloud size={21}/></div><span>Atlas Drive</span></div>
    <div className="share-card">
      {error ? <><div className="empty-icon"><AlertCircle/></div><h2>Link unavailable</h2><p>{error}</p></> : !data ? <div className="loading"><div className="spinner"/>Loading shared content…</div> : <>
        <div className="share-top"><div className="share-icon"><FolderOpen size={26}/></div><div><span className="eyebrow">SHARED WITH YOU</span><h1>{data.type === "file" ? data.file.name : data.folder.name}</h1><p>{data.type === "file" ? `${formatBytes(data.file.size)} · ${data.file.type}` : `${data.files.length} items in this folder`}</p></div></div>
        {data.type === "file" ? <a className="primary-btn full" href={`${API}${data.downloadUrl}`} target="_blank" rel="noreferrer"><Download size={17}/> Open / download file</a> :
          <div className="shared-list">{data.files.length ? data.files.map(f => { const Icon = fileIcon(f.type); return <div className="shared-file" key={f.id}><div className="file-symbol"><Icon size={18}/></div><div className="file-main"><b>{f.name}</b><small>{formatBytes(f.size)}</small></div><a className="icon-btn" href={`${API}${f.downloadUrl}`} title="Download"><Download size={17}/></a></div>; }) : <p className="muted">This folder is empty.</p>}</div>}
        <div className="share-foot"><ShieldCheck size={15}/> Shared securely through a unique link</div>
      </>}
    </div><p className="share-caption">Powered by Atlas Drive · Personal cloud storage</p></div>;
}

function App() {
  const [apiKey, setApiKey] = useState(localStorage.getItem("atlas_api_key") || "");
  const [keyInput, setKeyInput] = useState(apiKey);
  const [configured, setConfigured] = useState(!!apiKey);
  const [files, setFiles] = useState([]), [folders, setFolders] = useState([]), [stats, setStats] = useState({ usedBytes: 0, maxBytes: 512*1024*1024, fileCount: 0, folderCount: 0 });
  const [folderId, setFolderId] = useState(null), [folderName, setFolderName] = useState("My Drive");
  const [folderStack, setFolderStack] = useState([]);
  const [search, setSearch] = useState(""), [view, setView] = useState("grid"), [sort, setSort] = useState("newest");
  const [busy, setBusy] = useState(false), [notice, setNotice] = useState(null), [modal, setModal] = useState("");
  const [newFolder, setNewFolder] = useState(""), [shareUrl, setShareUrl] = useState(""), [selected, setSelected] = useState(null);
  const [dragging, setDragging] = useState(false);
  const [mobileNav, setMobileNav] = useState(false);
  const inputRef = useRef(null);

  const headers = useMemo(() => ({ "x-api-key": apiKey }), [apiKey]);
  const api = useCallback(async (path, options = {}) => {
    const res = await fetch(`${API}${path}`, { ...options, headers: { ...headers, ...(options.headers || {}) } });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Request failed");
    return data;
  }, [headers]);

  const toast = (message, type = "success") => { setNotice({ message, type }); setTimeout(() => setNotice(null), 3500); };

  const refresh = useCallback(async () => {
    if (!apiKey) return;
    setBusy(true);
    try {
      const [f, d, s] = await Promise.all([
        api(`/api/files?folderId=${encodeURIComponent(folderId || "")}`),
        api(`/api/folders?parentId=${encodeURIComponent(folderId || "")}`),
        api("/api/overview")
      ]);
      setFiles(f.files); setFolders(d); setStats(s);
      setConfigured(true);
    } catch (e) { toast(e.message, "error"); if (e.message.includes("Unauthorized")) setConfigured(false); }
    finally { setBusy(false); }
  }, [api, apiKey, folderId]);

  useEffect(() => { refresh(); }, [refresh]);

  const enterFolder = folder => {
    setFolderStack(s => [...s, { id: folderId, name: folderName }]);
    setFolderId(folder.id); setFolderName(folder.name);
  };
  const goRoot = () => { setFolderStack([]); setFolderId(null); setFolderName("My Drive"); };
  const goCrumb = index => {
    if (index === -1) return goRoot();
    const crumb = folderStack[index];
    setFolderStack(folderStack.slice(0, index + 1));
    setFolderId(crumb.id); setFolderName(crumb.name);
  };

  const uploadFiles = async list => {
    if (!list?.length) return;
    setBusy(true);
    let done = 0;
    for (const file of Array.from(list)) {
      const form = new FormData(); form.append("file", file); if (folderId) form.append("folderId", folderId);
      try { await api("/api/files/upload", { method: "POST", body: form }); done++; }
      catch (e) { toast(`${file.name}: ${e.message}`, "error"); }
    }
    setBusy(false); await refresh(); if (done) toast(`${done} file${done > 1 ? "s" : ""} uploaded`);
    if (inputRef.current) inputRef.current.value = "";
  };

  const createFolder = async e => {
    e.preventDefault();
    if (!newFolder.trim()) return;
    try { await api("/api/folders", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: newFolder, parentId: folderId }) }); setNewFolder(""); setModal(""); await refresh(); toast("Folder created"); }
    catch (e) { toast(e.message, "error"); }
  };

  const deleteFile = async file => {
    if (!confirm(`Delete "${file.name}" permanently?`)) return;
    try { await api(`/api/files/${file.id}`, { method: "DELETE" }); await refresh(); toast("File deleted"); }
    catch (e) { toast(e.message, "error"); }
  };
  const deleteFolder = async folder => {
    if (!confirm(`Delete folder "${folder.name}"? It must be empty.`)) return;
    try { await api(`/api/folders/${folder.id}`, { method: "DELETE" }); await refresh(); toast("Folder deleted"); }
    catch (e) { toast(e.message, "error"); }
  };
  const makeShare = async (resourceType, resourceId) => {
    try {
      const result = await api("/api/shares", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ resourceType, resourceId }) });
      setShareUrl(result.url); setModal("share");
    } catch (e) { toast(e.message, "error"); }
  };
  const copyShare = async () => {
    await navigator.clipboard.writeText(shareUrl);
    toast("Share link copied");
  };
  const saveKey = () => {
    if (keyInput.trim().length < 32) return toast("API key must be at least 32 characters.", "error");
    localStorage.setItem("atlas_api_key", keyInput.trim()); setApiKey(keyInput.trim()); setConfigured(true); setModal(""); toast("API key saved in this browser");
  };
  const filteredFiles = files.filter(f => f.name.toLowerCase().includes(search.toLowerCase())).sort((a,b) => sort === "name" ? a.name.localeCompare(b.name) : new Date(b.createdAt)-new Date(a.createdAt));
  const filteredFolders = folders.filter(f => f.name.toLowerCase().includes(search.toLowerCase()));
  const usage = Math.min(100, stats.usedBytes / stats.maxBytes * 100);
  const totalItems = filteredFolders.length + filteredFiles.length;

  const content = (
    <div className="app-shell">
      <aside className={`sidebar ${mobileNav ? "show" : ""}`}>
        <div className="brand"><div className="brand-mark"><Cloud size={21}/></div><span>atlas<span className="brand-light">drive</span></span><button className="mobile-close" onClick={() => setMobileNav(false)}><X size={18}/></button></div>
        <button className="new-button" onClick={() => setModal("new")}><Plus size={17}/> New</button>
        <nav className="nav">
          <button className="nav-item active" onClick={goRoot}><HardDrive size={18}/> My Drive</button>
          <button className="nav-item" onClick={() => setModal("settings")}><Settings size={18}/> Settings</button>
        </nav>
        <div className="side-bottom">
          <div className="storage-card">
            <div className="storage-heading"><span><Cloud size={16}/> Storage</span><b>{usage.toFixed(0)}%</b></div>
            <div className="progress"><span style={{ width: `${usage}%` }}/></div>
            <p>{formatBytes(stats.usedBytes)} of {formatBytes(stats.maxBytes)}</p>
            <small>MongoDB Atlas M0 · Free tier</small>
          </div>
          <div className="profile-row"><div className="avatar">P</div><div><b>Personal workspace</b><small>Private cloud drive</small></div><button className="more-btn" onClick={() => setModal("settings")}><MoreHorizontal size={18}/></button></div>
        </div>
      </aside>
      {mobileNav && <div className="scrim" onClick={() => setMobileNav(false)}/>}
      <main className="main">
        <header className="topbar"><div className="top-left"><button className="mobile-menu" onClick={() => setMobileNav(true)}><Menu/></button><div className="breadcrumb"><span>Workspace</span><ChevronRight size={14}/><b>{folderName}</b></div></div>
          <div className="top-actions"><div className="searchbox"><Search size={17}/><input placeholder="Search files and folders..." value={search} onChange={e => setSearch(e.target.value)}/><kbd>⌘ K</kbd></div><button className="icon-btn refresh-btn" title="Refresh" onClick={refresh}><RefreshCw size={17}/></button><button className="avatar top-avatar" onClick={() => setModal("settings")}>P</button></div>
        </header>
        <section className="page">
          <div className="welcome-row"><div><div className="eyebrow">YOUR PERSONAL CLOUD</div><h1>{folderName}</h1><p className="subtitle">Everything you need, neatly stored in one place.</p></div><div className="welcome-actions"><button className="secondary-btn" onClick={() => setModal("folder")}><FolderPlus size={17}/> New folder</button><button className="primary-btn" onClick={() => inputRef.current?.click()}><UploadCloud size={17}/> Upload files</button><input ref={inputRef} type="file" multiple hidden onChange={e => uploadFiles(e.target.files)}/></div></div>
          <div className="stats-row">
            <div className="stat-card"><div className="stat-icon purple"><FilesIcon/></div><div><span>Total files</span><b>{stats.fileCount}</b></div></div>
            <div className="stat-card"><div className="stat-icon blue"><Folder size={19}/></div><div><span>Folders</span><b>{stats.folderCount}</b></div></div>
            <div className="stat-card"><div className="stat-icon green"><HardDrive size={19}/></div><div><span>Storage used</span><b>{formatBytes(stats.usedBytes)}</b></div></div>
          </div>
          <div className="content-heading"><div><h2>Files & folders</h2><span>{totalItems} items</span></div><div className="content-tools"><select value={sort} onChange={e => setSort(e.target.value)}><option value="newest">Recently added</option><option value="name">Name</option></select><div className="view-toggle"><button className={view === "grid" ? "selected" : ""} onClick={() => setView("grid")}><LayoutGrid size={16}/></button><button className={view === "list" ? "selected" : ""} onClick={() => setView("list")}><List size={17}/></button></div></div></div>
          <div className="breadcrumbs">{<button onClick={goRoot}><Home size={14}/> My Drive</button>}{folderStack.map((f,i) => <React.Fragment key={i}><ChevronRight size={13}/><button onClick={() => goCrumb(i)}>{f.name}</button></React.Fragment>)}{folderId && <><ChevronRight size={13}/><b>{folderName}</b></>}</div>
          <div className={`drop-area ${dragging ? "dragging" : ""}`} onDragOver={e => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={e => { e.preventDefault(); setDragging(false); uploadFiles(e.dataTransfer.files); }}>
            {dragging && <div className="drop-overlay"><CloudUpload size={32}/><b>Drop files to upload</b></div>}
            {busy && <div className="upload-progress"><div className="spinner small"/> Uploading or refreshing…</div>}
            {totalItems === 0 && !busy ? <div className="empty-state"><div className="empty-illustration"><div className="empty-cloud"><Cloud size={38}/></div><div className="empty-folder"><Folder size={54}/></div><Sparkles className="sparkle s1"/><Sparkles className="sparkle s2"/></div><h3>{search ? "No results found" : "Your space, your way."}</h3><p>{search ? "Try another search term." : "Upload your first file or create a folder to get started."}</p><div className="empty-actions"><button className="primary-btn" onClick={() => inputRef.current?.click()}><UploadCloud size={16}/> Upload files</button><button className="secondary-btn" onClick={() => setModal("folder")}><FolderPlus size={16}/> Create folder</button></div></div> :
              <div className={view === "grid" ? "items-grid" : "items-list"}>
                {filteredFolders.map(folder => <div className={`item-card folder-card ${view}`} key={folder.id} onDoubleClick={() => enterFolder(folder)}>
                  <div className="item-visual folder-visual"><Folder size={28} fill="currentColor" strokeWidth={1.4}/></div><div className="item-info" onClick={() => enterFolder(folder)}><b title={folder.name}>{folder.name}</b><small>Folder · {dateLabel(folder.createdAt)}</small></div>
                  <div className="item-actions"><button className="icon-btn" title="Share folder" onClick={() => makeShare("folder", folder.id)}><Share2 size={16}/></button><button className="icon-btn danger-hover" title="Delete folder" onClick={() => deleteFolder(folder)}><Trash2 size={16}/></button></div>
                  <button className="card-open" aria-label={`Open ${folder.name}`} onClick={() => enterFolder(folder)}><ArrowUpRight size={15}/></button>
                </div>)}
                {filteredFiles.map(file => { const Icon = fileIcon(file.type); return <div className={`item-card ${view}`} key={file.id}>
                  <div className={`item-visual file-visual ${file.type.startsWith("image/") ? "image-visual" : ""}`}>{file.type.startsWith("image/") ? <AuthImage fileId={file.id} apiKey={apiKey} alt={file.name}/> : <Icon size={27}/>}</div>
                  <div className="item-info"><b title={file.name}>{file.name}</b><small>{formatBytes(file.size)} · {dateLabel(file.createdAt)}</small></div>
                  <div className="item-actions"><button className="icon-btn" title="Share" onClick={() => makeShare("file", file.id)}><Share2 size={16}/></button><button className="icon-btn" title="Download" onClick={() => downloadFile(file)}><Download size={16}/></button><button className="icon-btn danger-hover" title="Delete" onClick={() => deleteFile(file)}><Trash2 size={16}/></button></div>
                </div>; })}
              </div>}
          </div>
          <footer className="footer"><span><ShieldCheck size={14}/> Your files are stored in your MongoDB Atlas cluster.</span><span>Atlas Drive <i>v2.0</i></span></footer>
        </section>
      </main>
      {notice && <div className={`toast ${notice.type}`}><span>{notice.type === "success" ? <Check size={17}/> : <AlertCircle size={17}/>}</span>{notice.message}<button onClick={() => setNotice(null)}><X size={15}/></button></div>}
      {modal && <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) setModal(""); }}><div className="modal">
        <button className="modal-close" onClick={() => setModal("")}><X size={18}/></button>
        {modal === "new" && <><div className="modal-icon"><Plus/></div><h2>Create something new</h2><p>Organize your cloud workspace.</p><button className="modal-option" onClick={() => setModal("folder")}><div className="option-icon"><FolderPlus/></div><div><b>New folder</b><small>Create a place for your files</small></div><ChevronRight/></button><button className="modal-option" onClick={() => { setModal(""); inputRef.current?.click(); }}><div className="option-icon upload"><UploadCloud/></div><div><b>Upload files</b><small>Add files from your device</small></div><ChevronRight/></button></>}
        {modal === "folder" && <form onSubmit={createFolder}><div className="modal-icon"><FolderPlus/></div><h2>Create a folder</h2><p>Give your new folder a name.</p><input autoFocus className="modal-input" placeholder="e.g. Project assets" value={newFolder} onChange={e => setNewFolder(e.target.value)}/><button className="primary-btn full" type="submit">Create folder</button></form>}
        {modal === "share" && <><div className="modal-icon share-modal-icon"><Link2/></div><h2>Your share link is ready</h2><p>Anyone with this unique link can access the shared content. Keep it private if the files are sensitive.</p><div className="share-link-box"><span>{shareUrl}</span><button onClick={copyShare}><Copy size={16}/></button></div><button className="primary-btn full" onClick={copyShare}><Copy size={16}/> Copy share link</button></>}
        {modal === "settings" && <><div className="modal-icon"><KeyRound/></div><h2>Connection settings</h2><p>Your API key authenticates this private dashboard with your storage API.</p><label className="field-label">API key</label><input className="modal-input" type="password" placeholder="Paste your API key" value={keyInput} onChange={e => setKeyInput(e.target.value)}/><button className="primary-btn full" onClick={saveKey}>Save API key</button><button className="text-button" onClick={() => { localStorage.removeItem("atlas_api_key"); setApiKey(""); setKeyInput(""); setConfigured(false); setModal(""); }}>Remove saved key from this browser</button><div className="security-note"><ShieldCheck size={16}/> The key is stored in this browser's local storage. This is intended for a personal, trusted dashboard, not a public multi-user app.</div></>}
      </div></div>}
    </div>
  );

  async function downloadFile(file) {
    let objectUrl;
    try {
      const response = await fetch(`${API}/api/files/${file.id}/download`, { headers });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw new Error(payload.error || `Download failed (${response.status})`);
      }
      const blob = await response.blob();
      objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = objectUrl;
      anchor.download = file.name;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
    } catch (error) {
      toast(error.message || "Download failed", "error");
    } finally {
      if (objectUrl) window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    }
  }

  if (window.location.pathname.startsWith("/share/")) return <SharePage token={window.location.pathname.split("/")[2]}/>;
  if (!configured) return <div className="setup-screen"><div className="setup-card"><div className="brand centered"><div className="brand-mark"><Cloud size={22}/></div><span>atlas<span className="brand-light">drive</span></span></div><div className="setup-art"><div><Cloud size={48}/></div><FolderOpen size={42}/><Sparkles size={18}/></div><span className="eyebrow">YOUR PRIVATE CLOUD</span><h1>Your files.<br/><span>Everywhere.</span></h1><p>Connect your personal Atlas Drive dashboard to your MongoDB-backed storage API.</p><label className="field-label">Your private API key</label><input className="modal-input" type="password" placeholder="Paste API key from server .env" value={keyInput} onChange={e => setKeyInput(e.target.value)}/><button className="primary-btn full" onClick={saveKey}>Connect to my drive <ArrowUpRight size={17}/></button><small className="setup-help">Your key stays in this browser. Never use this personal dashboard on a shared or untrusted device.</small><div className="setup-secure"><ShieldCheck size={15}/> Private connection · MongoDB Atlas GridFS</div></div></div>;
  return content;
}

function FilesIcon() { return <File size={19}/>; }
export default App;
