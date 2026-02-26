import { useState, useEffect, useCallback, useRef } from "react";

// ============================================================
// 🗄️  MINI MONGODB  — in-memory + persistent store
// ============================================================
const MiniMongo = (() => {
  const collections = {};

  function getCollection(name) {
    if (!collections[name]) collections[name] = [];
    return collections[name];
  }

  return {
    async insertOne(col, doc) {
      const coll = getCollection(col);
      const record = { ...doc, _id: `${Date.now()}-${Math.random().toString(36).slice(2)}`, createdAt: new Date().toISOString() };
      coll.push(record);
      // persist
      try { await window.storage.set(`db:${col}`, JSON.stringify(coll)); } catch {}
      return record;
    },
    async find(col, query = {}) {
      // try load from persistent storage first
      let coll = getCollection(col);
      if (coll.length === 0) {
        try {
          const res = await window.storage.get(`db:${col}`);
          if (res) {
            collections[col] = JSON.parse(res.value);
            coll = collections[col];
          }
        } catch {}
      }
      return coll.filter(doc => Object.entries(query).every(([k, v]) => doc[k] === v));
    },
    async deleteOne(col, id) {
      const coll = getCollection(col);
      const idx = coll.findIndex(d => d._id === id);
      if (idx !== -1) coll.splice(idx, 1);
      try { await window.storage.set(`db:${col}`, JSON.stringify(coll)); } catch {}
    },
    async drop(col) {
      collections[col] = [];
      try { await window.storage.delete(`db:${col}`); } catch {}
    }
  };
})();

// ============================================================
// 🚀  MINI BACKEND  — simulated REST API layer
// ============================================================
const Backend = (() => {
  function delay(ms = 60) { return new Promise(r => setTimeout(r, ms)); }

  const routes = {
    "POST /conversions": async (body) => {
      await delay();
      const { amount, from, to, result, rate } = body;
      if (!amount || !from || !to) return { status: 400, data: { error: "Missing fields" } };
      const doc = await MiniMongo.insertOne("conversions", { amount, from, to, result, rate });
      return { status: 201, data: doc };
    },
    "GET /conversions": async () => {
      await delay();
      const docs = await MiniMongo.find("conversions");
      return { status: 200, data: docs.slice(-50).reverse() };
    },
    "DELETE /conversions/:id": async (_, params) => {
      await delay(30);
      await MiniMongo.deleteOne("conversions", params.id);
      return { status: 200, data: { deleted: true } };
    },
    "DELETE /conversions": async () => {
      await delay(30);
      await MiniMongo.drop("conversions");
      return { status: 200, data: { cleared: true } };
    },
    "GET /rates": async () => {
      await delay(40);
      return { status: 200, data: RATES };
    },
    "GET /stats": async () => {
      await delay(50);
      const docs = await MiniMongo.find("conversions");
      const total = docs.length;
      const pairs = {};
      docs.forEach(d => {
        const key = `${d.from}→${d.to}`;
        pairs[key] = (pairs[key] || 0) + 1;
      });
      const topPair = Object.entries(pairs).sort((a,b) => b[1]-a[1])[0];
      return { status: 200, data: { total, topPair: topPair ? topPair[0] : "—", pairs } };
    }
  };

  return {
    async request(method, path, body = null) {
      // match route
      for (const route of Object.keys(routes)) {
        const [rMethod, rPath] = route.split(" ");
        if (rMethod !== method) continue;
        const rParts = rPath.split("/");
        const pParts = path.split("/");
        if (rParts.length !== pParts.length) continue;
        const params = {};
        const match = rParts.every((r, i) => {
          if (r.startsWith(":")) { params[r.slice(1)] = pParts[i]; return true; }
          return r === pParts[i];
        });
        if (match) return routes[route](body, params);
      }
      return { status: 404, data: { error: "Not found" } };
    }
  };
})();

// ============================================================
// 💱  CURRENCY DATA
// ============================================================
const RATES = {
  USD:1, EUR:0.9218, GBP:0.7901, JPY:149.82, CAD:1.3612,
  AUD:1.5234, CHF:0.8847, CNY:7.2341, INR:83.12, MXN:17.15,
  BRL:4.97, KRW:1324.5, SGD:1.3421, HKD:7.8231, NOK:10.562,
  SEK:10.412, DKK:6.872, NZD:1.6234, ZAR:18.632, AED:3.6725,
};
const FLAGS = {
  USD:"🇺🇸",EUR:"🇪🇺",GBP:"🇬🇧",JPY:"🇯🇵",CAD:"🇨🇦",AUD:"🇦🇺",
  CHF:"🇨🇭",CNY:"🇨🇳",INR:"🇮🇳",MXN:"🇲🇽",BRL:"🇧🇷",KRW:"🇰🇷",
  SGD:"🇸🇬",HKD:"🇭🇰",NOK:"🇳🇴",SEK:"🇸🇪",DKK:"🇩🇰",NZD:"🇳🇿",
  ZAR:"🇿🇦",AED:"🇦🇪",
};
const NAMES = {
  USD:"US Dollar",EUR:"Euro",GBP:"British Pound",JPY:"Japanese Yen",
  CAD:"Canadian Dollar",AUD:"Australian Dollar",CHF:"Swiss Franc",
  CNY:"Chinese Yuan",INR:"Indian Rupee",MXN:"Mexican Peso",
  BRL:"Brazilian Real",KRW:"South Korean Won",SGD:"Singapore Dollar",
  HKD:"Hong Kong Dollar",NOK:"Norwegian Krone",SEK:"Swedish Krona",
  DKK:"Danish Krone",NZD:"New Zealand Dollar",ZAR:"South African Rand",
  AED:"UAE Dirham",
};
const CURRENCIES = Object.keys(RATES);

function convertAmount(amount, from, to) {
  return (amount / RATES[from]) * RATES[to];
}
function fmt(n) {
  if (isNaN(n) || n === null) return "—";
  if (Math.abs(n) < 0.01) return n.toFixed(6);
  if (Math.abs(n) < 1) return n.toFixed(4);
  return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function timeAgo(iso) {
  const s = Math.floor((Date.now() - new Date(iso)) / 1000);
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s/60)}m ago`;
  if (s < 86400) return `${Math.floor(s/3600)}h ago`;
  return new Date(iso).toLocaleDateString();
}

// ============================================================
// 🔽  CURRENCY SELECT DROPDOWN
// ============================================================
function CurrencySelect({ value, onChange }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const ref = useRef();

  useEffect(() => {
    function handler(e) { if (ref.current && !ref.current.contains(e.target)) setOpen(false); }
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const filtered = CURRENCIES.filter(c =>
    c.includes(search.toUpperCase()) || NAMES[c].toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div ref={ref} style={{ position: "relative" }}>
      <button onClick={() => { setOpen(!open); setSearch(""); }} style={{
        display:"flex",alignItems:"center",gap:"8px",
        background:"rgba(255,255,255,0.07)",border:"1px solid rgba(255,255,255,0.15)",
        borderRadius:"12px",padding:"10px 14px",cursor:"pointer",
        color:"#fff",fontSize:"15px",fontFamily:"inherit",
        width:"100%",justifyContent:"space-between",transition:"all 0.2s",
      }}>
        <span>{FLAGS[value]} {value}</span>
        <span style={{opacity:0.4,fontSize:"10px",transform:open?"rotate(180deg)":"none",transition:"transform 0.2s"}}>▼</span>
      </button>
      {open && (
        <div style={{
          position:"absolute",top:"calc(100% + 6px)",left:0,zIndex:200,
          background:"#16152e",border:"1px solid rgba(255,255,255,0.12)",
          borderRadius:"14px",padding:"8px",minWidth:"210px",
          boxShadow:"0 20px 60px rgba(0,0,0,0.7)",
        }}>
          <input autoFocus placeholder="Search currency…" value={search}
            onChange={e => setSearch(e.target.value)} style={{
              width:"100%",background:"rgba(255,255,255,0.07)",
              border:"1px solid rgba(255,255,255,0.1)",borderRadius:"8px",
              padding:"8px 10px",color:"#fff",fontSize:"13px",fontFamily:"inherit",
              outline:"none",boxSizing:"border-box",marginBottom:"6px",
            }} />
          <div style={{maxHeight:"220px",overflowY:"auto"}}>
            {filtered.map(c => (
              <button key={c} onClick={() => { onChange(c); setOpen(false); }} style={{
                display:"flex",alignItems:"center",gap:"10px",width:"100%",
                padding:"8px 10px",background:c===value?"rgba(99,102,241,0.3)":"transparent",
                border:"none",borderRadius:"8px",cursor:"pointer",color:"#fff",
                fontSize:"13px",fontFamily:"inherit",textAlign:"left",
              }}
              onMouseEnter={e=>e.currentTarget.style.background=c===value?"rgba(99,102,241,0.35)":"rgba(255,255,255,0.07)"}
              onMouseLeave={e=>e.currentTarget.style.background=c===value?"rgba(99,102,241,0.3)":"transparent"}>
                <span style={{fontSize:"17px"}}>{FLAGS[c]}</span>
                <div>
                  <div style={{fontWeight:600,fontSize:"13px"}}>{c}</div>
                  <div style={{fontSize:"10px",opacity:0.45}}>{NAMES[c]}</div>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ============================================================
// 🧾  HISTORY ITEM
// ============================================================
function HistoryItem({ item, onDelete }) {
  return (
    <div style={{
      display:"flex",alignItems:"center",justifyContent:"space-between",
      padding:"11px 14px",background:"rgba(255,255,255,0.04)",
      border:"1px solid rgba(255,255,255,0.07)",borderRadius:"12px",
      transition:"background 0.15s",gap:"10px",
    }}
    onMouseEnter={e=>e.currentTarget.style.background="rgba(255,255,255,0.07)"}
    onMouseLeave={e=>e.currentTarget.style.background="rgba(255,255,255,0.04)"}>
      <div style={{flex:1,minWidth:0}}>
        <div style={{display:"flex",alignItems:"center",gap:"6px",flexWrap:"wrap"}}>
          <span style={{color:"#fff",fontWeight:600,fontSize:"14px"}}>{fmt(item.amount)} {item.from}</span>
          <span style={{color:"rgba(255,255,255,0.3)",fontSize:"13px"}}>→</span>
          <span style={{color:"#a5b4fc",fontWeight:600,fontSize:"14px"}}>{fmt(item.result)} {item.to}</span>
        </div>
        <div style={{display:"flex",alignItems:"center",gap:"8px",marginTop:"3px"}}>
          <span style={{color:"rgba(255,255,255,0.3)",fontSize:"11px"}}>
            1 {item.from} = {fmt(item.rate)} {item.to}
          </span>
          <span style={{color:"rgba(255,255,255,0.2)",fontSize:"11px"}}>·</span>
          <span style={{color:"rgba(255,255,255,0.25)",fontSize:"11px"}}>{timeAgo(item.createdAt)}</span>
        </div>
      </div>
      <div style={{display:"flex",alignItems:"center",gap:"6px",flexShrink:0}}>
        <span style={{fontSize:"18px"}}>{FLAGS[item.from]}</span>
        <span style={{color:"rgba(255,255,255,0.2)",fontSize:"12px"}}>→</span>
        <span style={{fontSize:"18px"}}>{FLAGS[item.to]}</span>
      </div>
      <button onClick={() => onDelete(item._id)} style={{
        background:"rgba(239,68,68,0.15)",border:"1px solid rgba(239,68,68,0.2)",
        borderRadius:"8px",padding:"5px 8px",cursor:"pointer",color:"#f87171",
        fontSize:"12px",fontFamily:"inherit",flexShrink:0,
        transition:"all 0.15s",
      }}
      onMouseEnter={e=>{ e.currentTarget.style.background="rgba(239,68,68,0.3)"; }}
      onMouseLeave={e=>{ e.currentTarget.style.background="rgba(239,68,68,0.15)"; }}>
        ✕
      </button>
    </div>
  );
}

// ============================================================
// 📊  STATS BADGE
// ============================================================
function StatBadge({ label, value }) {
  return (
    <div style={{
      flex:1,background:"rgba(255,255,255,0.04)",border:"1px solid rgba(255,255,255,0.07)",
      borderRadius:"12px",padding:"12px 14px",textAlign:"center",
    }}>
      <div style={{color:"rgba(255,255,255,0.35)",fontSize:"10px",textTransform:"uppercase",letterSpacing:"1px",marginBottom:"5px"}}>{label}</div>
      <div style={{color:"#a5b4fc",fontWeight:700,fontSize:"18px"}}>{value}</div>
    </div>
  );
}

// ============================================================
// 🖥️  API LOG
// ============================================================
function ApiLog({ logs }) {
  const ref = useRef();
  useEffect(() => { if (ref.current) ref.current.scrollTop = ref.current.scrollHeight; }, [logs]);
  return (
    <div ref={ref} style={{
      background:"#0d0d1a",border:"1px solid rgba(255,255,255,0.08)",borderRadius:"12px",
      padding:"12px",maxHeight:"140px",overflowY:"auto",fontFamily:"monospace",fontSize:"11px",
    }}>
      {logs.length === 0 && <div style={{color:"rgba(255,255,255,0.2)"}}>Waiting for requests…</div>}
      {logs.map((l, i) => (
        <div key={i} style={{marginBottom:"3px"}}>
          <span style={{color: l.status < 300 ? "#34d399" : l.status < 400 ? "#fbbf24" : "#f87171"}}>
            [{l.status}]
          </span>{" "}
          <span style={{color:"#60a5fa"}}>{l.method}</span>{" "}
          <span style={{color:"#e2e8f0"}}>{l.path}</span>{" "}
          <span style={{color:"rgba(255,255,255,0.3)"}}>• {l.time}ms</span>
        </div>
      ))}
    </div>
  );
}

// ============================================================
// 🎯  MAIN APP
// ============================================================
export default function CurrencyConverter() {
  const [amount, setAmount] = useState("100");
  const [from, setFrom] = useState("USD");
  const [to, setTo] = useState("EUR");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [rate, setRate] = useState(null);
  const [history, setHistory] = useState([]);
  const [stats, setStats] = useState({ total: 0, topPair: "—" });
  const [apiLogs, setApiLogs] = useState([]);
  const [activeTab, setActiveTab] = useState("converter"); // converter | history | debug
  const [swapFlip, setSwapFlip] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);

  function addLog(method, path, status, time) {
    setApiLogs(prev => [...prev.slice(-30), { method, path, status, time }]);
  }

  async function apiCall(method, path, body = null) {
    const start = Date.now();
    const res = await Backend.request(method, path, body);
    addLog(method, path, res.status, Date.now() - start);
    return res;
  }

  async function loadHistory() {
    setHistoryLoading(true);
    const res = await apiCall("GET", "/conversions");
    if (res.status === 200) setHistory(res.data);
    setHistoryLoading(false);
  }

  async function loadStats() {
    const res = await apiCall("GET", "/stats");
    if (res.status === 200) setStats(res.data);
  }

  useEffect(() => {
    loadHistory();
    loadStats();
  }, []);

  // auto-compute result
  useEffect(() => {
    const a = parseFloat(amount);
    if (!isNaN(a) && a > 0) {
      const r = convertAmount(a, from, to);
      const rt = convertAmount(1, from, to);
      setResult(r);
      setRate(rt);
    } else {
      setResult(null);
      setRate(null);
    }
  }, [amount, from, to]);

  async function handleSave() {
    const a = parseFloat(amount);
    if (isNaN(a) || a <= 0) return;
    setLoading(true);
    const res = await apiCall("POST", "/conversions", {
      amount: a, from, to,
      result: convertAmount(a, from, to),
      rate: convertAmount(1, from, to),
    });
    if (res.status === 201) {
      setHistory(prev => [res.data, ...prev]);
      await loadStats();
    }
    setLoading(false);
  }

  async function handleDelete(id) {
    await apiCall("DELETE", `/conversions/${id}`, null);
    setHistory(prev => prev.filter(h => h._id !== id));
    await loadStats();
  }

  async function handleClearAll() {
    await apiCall("DELETE", "/conversions", null);
    setHistory([]);
    setStats({ total: 0, topPair: "—" });
  }

  function handleSwap() {
    setSwapFlip(f => !f);
    setFrom(to);
    setTo(from);
  }

  const quickAmounts = [1, 50, 100, 1000];

  // ── RENDER ──
  return (
    <div style={{
      minHeight:"100vh",display:"flex",alignItems:"center",justifyContent:"center",
      background:"linear-gradient(135deg, #0a0918 0%, #1a1535 50%, #0f0e24 100%)",
      fontFamily:"'DM Sans','Segoe UI',sans-serif",padding:"20px",
    }}>
      {/* bg blobs */}
      <div style={{position:"fixed",top:"10%",left:"5%",width:"350px",height:"350px",borderRadius:"50%",
        background:"radial-gradient(circle, rgba(99,102,241,0.12) 0%, transparent 70%)",pointerEvents:"none"}}/>
      <div style={{position:"fixed",bottom:"10%",right:"5%",width:"400px",height:"400px",borderRadius:"50%",
        background:"radial-gradient(circle, rgba(139,92,246,0.1) 0%, transparent 70%)",pointerEvents:"none"}}/>

      <div style={{width:"100%",maxWidth:"520px"}}>

        {/* ── Header ── */}
        <div style={{marginBottom:"20px",display:"flex",alignItems:"center",justifyContent:"space-between"}}>
          <div>
            <div style={{color:"rgba(255,255,255,0.35)",fontSize:"11px",letterSpacing:"3px",textTransform:"uppercase"}}>Mini Backend + MongoDB</div>
            <h1 style={{color:"#fff",margin:"4px 0 0",fontSize:"26px",fontWeight:700,letterSpacing:"-0.5px"}}>Currency Converter</h1>
          </div>
          <div style={{display:"flex",flexDirection:"column",alignItems:"flex-end",gap:"4px"}}>
            <div style={{display:"flex",alignItems:"center",gap:"6px"}}>
              <span style={{width:"7px",height:"7px",borderRadius:"50%",background:"#34d399",boxShadow:"0 0 8px #34d399",display:"inline-block"}}/>
              <span style={{color:"rgba(255,255,255,0.4)",fontSize:"11px"}}>Backend online</span>
            </div>
            <div style={{display:"flex",alignItems:"center",gap:"6px"}}>
              <span style={{width:"7px",height:"7px",borderRadius:"50%",background:"#60a5fa",boxShadow:"0 0 8px #60a5fa",display:"inline-block"}}/>
              <span style={{color:"rgba(255,255,255,0.4)",fontSize:"11px"}}>MongoDB connected</span>
            </div>
          </div>
        </div>

        {/* ── Tabs ── */}
        <div style={{display:"flex",gap:"4px",background:"rgba(255,255,255,0.05)",borderRadius:"14px",padding:"4px",marginBottom:"20px"}}>
          {[["converter","💱 Converter"],["history","📋 History"],["debug","🔌 API Logs"]].map(([id,label]) => (
            <button key={id} onClick={() => setActiveTab(id)} style={{
              flex:1,padding:"9px",border:"none",borderRadius:"10px",cursor:"pointer",
              background:activeTab===id?"rgba(99,102,241,0.5)":"transparent",
              color:activeTab===id?"#fff":"rgba(255,255,255,0.45)",
              fontFamily:"inherit",fontSize:"13px",fontWeight:activeTab===id?600:400,
              transition:"all 0.2s",
            }}>
              {label}
            </button>
          ))}
        </div>

        {/* ── Converter Tab ── */}
        {activeTab === "converter" && (
          <div style={{
            background:"rgba(255,255,255,0.04)",border:"1px solid rgba(255,255,255,0.09)",
            borderRadius:"24px",padding:"28px",
            boxShadow:"0 30px 70px rgba(0,0,0,0.4),inset 0 1px 0 rgba(255,255,255,0.08)",
          }}>
            {/* Amount */}
            <div style={{marginBottom:"18px"}}>
              <label style={{color:"rgba(255,255,255,0.4)",fontSize:"11px",letterSpacing:"1.5px",textTransform:"uppercase",display:"block",marginBottom:"8px"}}>Amount</label>
              <input type="number" value={amount} onChange={e=>setAmount(e.target.value)} style={{
                width:"100%",background:"rgba(255,255,255,0.06)",
                border:"1px solid rgba(255,255,255,0.12)",borderRadius:"14px",
                padding:"14px 16px",color:"#fff",fontSize:"26px",fontWeight:600,
                fontFamily:"inherit",outline:"none",boxSizing:"border-box",
              }}
              onFocus={e=>e.target.style.borderColor="rgba(99,102,241,0.6)"}
              onBlur={e=>e.target.style.borderColor="rgba(255,255,255,0.12)"}/>
              <div style={{display:"flex",gap:"6px",marginTop:"8px"}}>
                {quickAmounts.map(q=>(
                  <button key={q} onClick={()=>setAmount(String(q))} style={{
                    flex:1,padding:"6px",
                    background:amount===String(q)?"rgba(99,102,241,0.35)":"rgba(255,255,255,0.05)",
                    border:"1px solid rgba(255,255,255,0.08)",borderRadius:"9px",
                    color:"rgba(255,255,255,0.65)",fontSize:"12px",cursor:"pointer",fontFamily:"inherit",
                  }}>{q}</button>
                ))}
              </div>
            </div>

            {/* Currency pickers */}
            <div style={{display:"flex",alignItems:"flex-end",gap:"10px",marginBottom:"20px"}}>
              <div style={{flex:1}}>
                <label style={{color:"rgba(255,255,255,0.4)",fontSize:"11px",letterSpacing:"1px",textTransform:"uppercase",display:"block",marginBottom:"7px"}}>From</label>
                <CurrencySelect value={from} onChange={setFrom}/>
              </div>
              <button onClick={handleSwap} style={{
                width:"42px",height:"42px",borderRadius:"50%",flexShrink:0,marginBottom:"2px",
                background:"rgba(99,102,241,0.25)",border:"1px solid rgba(99,102,241,0.4)",
                color:"#fff",cursor:"pointer",fontSize:"17px",display:"flex",alignItems:"center",
                justifyContent:"center",transition:"transform 0.35s",
                transform:swapFlip?"rotate(180deg)":"rotate(0deg)",
              }}>⇄</button>
              <div style={{flex:1}}>
                <label style={{color:"rgba(255,255,255,0.4)",fontSize:"11px",letterSpacing:"1px",textTransform:"uppercase",display:"block",marginBottom:"7px"}}>To</label>
                <CurrencySelect value={to} onChange={setTo}/>
              </div>
            </div>

            {/* Result */}
            <div style={{
              background:"linear-gradient(135deg,rgba(99,102,241,0.18) 0%,rgba(139,92,246,0.12) 100%)",
              border:"1px solid rgba(99,102,241,0.25)",borderRadius:"16px",padding:"20px",marginBottom:"16px",
            }}>
              <div style={{color:"rgba(255,255,255,0.45)",fontSize:"13px",marginBottom:"6px"}}>
                {amount||"0"} {NAMES[from]} =
              </div>
              <div style={{color:"#fff",fontSize:"34px",fontWeight:700,letterSpacing:"-1px",lineHeight:1}}>
                {result !== null ? fmt(result) : "—"}
              </div>
              <div style={{color:"rgba(165,180,252,0.85)",fontSize:"15px",marginTop:"5px"}}>
                {FLAGS[to]} {NAMES[to]}
              </div>
              {rate && (
                <div style={{display:"flex",gap:"16px",marginTop:"12px",paddingTop:"12px",borderTop:"1px solid rgba(255,255,255,0.07)"}}>
                  <span style={{color:"rgba(255,255,255,0.35)",fontSize:"12px"}}>1 {from} = {fmt(rate)} {to}</span>
                  <span style={{color:"rgba(255,255,255,0.2)",fontSize:"12px"}}>·</span>
                  <span style={{color:"rgba(255,255,255,0.35)",fontSize:"12px"}}>1 {to} = {fmt(1/rate)} {from}</span>
                </div>
              )}
            </div>

            {/* Save button */}
            <button onClick={handleSave} disabled={loading || !result} style={{
              width:"100%",padding:"14px",
              background:loading||!result?"rgba(99,102,241,0.2)":"rgba(99,102,241,0.55)",
              border:"1px solid rgba(99,102,241,0.4)",borderRadius:"14px",
              color:loading||!result?"rgba(255,255,255,0.35)":"#fff",
              fontSize:"15px",fontWeight:600,cursor:loading||!result?"not-allowed":"pointer",
              fontFamily:"inherit",transition:"all 0.2s",letterSpacing:"0.3px",
            }}>
              {loading ? "Saving to MongoDB…" : "💾 Save to History"}
            </button>
          </div>
        )}

        {/* ── History Tab ── */}
        {activeTab === "history" && (
          <div style={{
            background:"rgba(255,255,255,0.04)",border:"1px solid rgba(255,255,255,0.09)",
            borderRadius:"24px",padding:"24px",
            boxShadow:"0 30px 70px rgba(0,0,0,0.4),inset 0 1px 0 rgba(255,255,255,0.08)",
          }}>
            {/* Stats */}
            <div style={{display:"flex",gap:"10px",marginBottom:"20px"}}>
              <StatBadge label="Total Conversions" value={stats.total}/>
              <StatBadge label="Top Pair" value={stats.topPair}/>
            </div>

            {/* Header */}
            <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:"14px"}}>
              <div style={{color:"#fff",fontWeight:600,fontSize:"15px"}}>Recent Conversions</div>
              {history.length > 0 && (
                <button onClick={handleClearAll} style={{
                  background:"rgba(239,68,68,0.12)",border:"1px solid rgba(239,68,68,0.2)",
                  borderRadius:"9px",padding:"6px 12px",cursor:"pointer",
                  color:"#f87171",fontSize:"12px",fontFamily:"inherit",
                }}>Clear All</button>
              )}
            </div>

            {/* List */}
            {historyLoading ? (
              <div style={{color:"rgba(255,255,255,0.3)",textAlign:"center",padding:"30px",fontSize:"14px"}}>Loading from MongoDB…</div>
            ) : history.length === 0 ? (
              <div style={{
                textAlign:"center",padding:"40px 20px",
                color:"rgba(255,255,255,0.2)",fontSize:"14px",
              }}>
                <div style={{fontSize:"36px",marginBottom:"10px"}}>📭</div>
                No conversions yet. Save one from the Converter tab!
              </div>
            ) : (
              <div style={{display:"flex",flexDirection:"column",gap:"8px",maxHeight:"380px",overflowY:"auto",paddingRight:"2px"}}>
                {history.map(item => (
                  <HistoryItem key={item._id} item={item} onDelete={handleDelete}/>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ── Debug / API Logs Tab ── */}
        {activeTab === "debug" && (
          <div style={{
            background:"rgba(255,255,255,0.04)",border:"1px solid rgba(255,255,255,0.09)",
            borderRadius:"24px",padding:"24px",
            boxShadow:"0 30px 70px rgba(0,0,0,0.4),inset 0 1px 0 rgba(255,255,255,0.08)",
          }}>
            <div style={{marginBottom:"16px"}}>
              <div style={{color:"#fff",fontWeight:600,fontSize:"15px",marginBottom:"4px"}}>🔌 REST API Monitor</div>
              <div style={{color:"rgba(255,255,255,0.3)",fontSize:"12px"}}>Live request/response log from the mini backend</div>
            </div>
            <ApiLog logs={apiLogs}/>

            {/* API Route Reference */}
            <div style={{marginTop:"18px"}}>
              <div style={{color:"rgba(255,255,255,0.4)",fontSize:"11px",letterSpacing:"1.5px",textTransform:"uppercase",marginBottom:"10px"}}>Available Endpoints</div>
              <div style={{display:"flex",flexDirection:"column",gap:"6px"}}>
                {[
                  ["POST","/conversions","Save a conversion"],
                  ["GET","/conversions","Fetch history"],
                  ["DELETE","/conversions/:id","Delete one record"],
                  ["DELETE","/conversions","Clear all history"],
                  ["GET","/rates","Get exchange rates"],
                  ["GET","/stats","Aggregate stats"],
                ].map(([method,path,desc]) => (
                  <div key={path+method} style={{
                    display:"flex",alignItems:"center",gap:"10px",padding:"9px 12px",
                    background:"rgba(255,255,255,0.03)",border:"1px solid rgba(255,255,255,0.06)",
                    borderRadius:"10px",fontFamily:"monospace",
                  }}>
                    <span style={{
                      color:method==="GET"?"#34d399":method==="POST"?"#60a5fa":"#f87171",
                      fontSize:"11px",fontWeight:700,minWidth:"45px",
                    }}>{method}</span>
                    <span style={{color:"#e2e8f0",fontSize:"12px",flex:1}}>{path}</span>
                    <span style={{color:"rgba(255,255,255,0.25)",fontSize:"11px"}}>{desc}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* DB Info */}
            <div style={{marginTop:"18px",padding:"14px",background:"rgba(96,165,250,0.08)",border:"1px solid rgba(96,165,250,0.15)",borderRadius:"12px"}}>
              <div style={{color:"#60a5fa",fontSize:"12px",fontWeight:600,marginBottom:"6px"}}>🍃 Mini MongoDB Status</div>
              <div style={{color:"rgba(255,255,255,0.4)",fontSize:"12px",lineHeight:"1.7"}}>
                Collection: <span style={{color:"#e2e8f0"}}>conversions</span><br/>
                Documents: <span style={{color:"#e2e8f0"}}>{stats.total}</span><br/>
                Storage: <span style={{color:"#e2e8f0"}}>Persistent (window.storage)</span><br/>
                Engine: <span style={{color:"#e2e8f0"}}>In-memory + key-value persistence</span>
              </div>
            </div>
          </div>
        )}

        <p style={{color:"rgba(255,255,255,0.15)",fontSize:"11px",textAlign:"center",marginTop:"16px"}}>
          Indicative rates · Mini backend runs in-browser · Data persists across sessions
        </p>
      </div>
    </div>
  );
}
