import { useEffect, useMemo, useState } from "react"
import { Link, useNavigate, useParams } from "react-router-dom"
import {
  ArrowLeft,
  Building2,
  Eye,
  Layers,
  Loader2,
  Plus,
  Save,
  ShieldAlert,
} from "lucide-react"
import { fetchBackendApi } from "../../api/client"
import { Badge, Button, CardHead, PageHeading } from "../../components/ui"
import { categoryLabel } from "./BusinessOnboardingPage"

const EDITION_AUDIENCE: Record<string, { who: string; businessTypes: string[] }> = {
  workshop: {
    who: "Independent automotive workshops, multi-bay service centers, and fleet maintenance facilities.",
    businessTypes: ["Independent Workshop", "Fleet Maintenance"],
  },
  dealer: {
    who: "New and used vehicle dealerships focused on showroom stock, CRM leads, bookings, and deliveries.",
    businessTypes: ["Vehicle Dealership"],
  },
  erp: {
    who: "Full 3S dealerships combining vehicle sales, workshop service, spare parts inventory, cashier, and GL finance.",
    businessTypes: ["3S Dealership & Workshop", "Vehicle Dealership", "Independent Workshop"],
  },
  custom: {
    who: "Specialized automotive groups requiring a tailored mix of modules, sub-features, and custom navigation.",
    businessTypes: ["Independent Workshop", "Vehicle Dealership", "3S Dealership & Workshop", "Fleet Maintenance"],
  },
}

// ============================================================================
// Edition Comparison Page (/platform/editions/compare)
// ============================================================================
export function EditionComparisonPage({ notify }: { notify: (msg: string) => void }) {
  const navigate = useNavigate()
  const [catalog, setCatalog] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState("")

  useEffect(() => {
    setLoading(true)
    fetchBackendApi<any>("platform/onboarding/catalog")
      .then((res) => setCatalog(res))
      .catch((err: any) => notify(err?.message || "Failed to load edition comparison"))
      .finally(() => setLoading(false))
  }, [])

  const stdEditions = useMemo(() => {
    if (!catalog?.editions) return []
    const order = ["workshop", "dealer", "erp", "custom"]
    return order
      .map((k) => catalog.editions.find((e: any) => e.key === k))
      .filter(Boolean)
  }, [catalog])

  const groupedModules = useMemo(() => {
    if (!catalog?.modules) return []
    const filtered = catalog.modules.filter(
      (m: any) =>
        !search.trim() ||
        m.name.toLowerCase().includes(search.toLowerCase()) ||
        m.key.toLowerCase().includes(search.toLowerCase())
    )
    const groups = new Map<string, any[]>()
    for (const m of filtered) {
      const cat = categoryLabel(m.category)
      if (!groups.has(cat)) groups.set(cat, [])
      groups.get(cat)!.push(m)
    }
    return Array.from(groups.entries())
  }, [catalog, search])

  function cellStatus(ed: any, mod: any) {
    if (!mod.is_implemented) return "Not Yet Implemented"
    if (ed.key === "custom") return mod.is_core ? "Included" : "Configurable"
    const em = (ed.modules || []).find((x: any) => x.module_key === mod.key)
    if (mod.is_core || em?.default_enabled) return "Included"
    if (em?.availability === "optional") return "Optional"
    return "Not Included"
  }

  return (
    <>
      <PageHeading
        title="Compare AutoCare Product Editions"
        description="Side-by-side comparison generated directly from the canonical Module & Feature Registry."
      >
        <Button variant="secondary" onClick={() => navigate("/platform/editions")}>
          <ArrowLeft size={14} /> Back to Editions
        </Button>
        <Button variant="primary" onClick={() => navigate("/platform/businesses/onboard")}>
          <Plus size={14} /> Onboard New Business
        </Button>
      </PageHeading>

      <div className="panel" style={{ marginBottom: "14px" }}>
        <div className="filter-bar">
          <input
            placeholder="Filter capabilities or module keys..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ minWidth: "260px" }}
          />
          <span className="muted" style={{ fontSize: "12px" }}>
            Click any edition header to inspect its full details, dependencies, and workspace preview.
          </span>
        </div>
      </div>

      {loading ? (
        <div className="panel muted" style={{ padding: "40px", textAlign: "center" }}>
          <Loader2 size={18} className="animate-spin" style={{ margin: "0 auto 8px" }} />
          Loading edition comparison...
        </div>
      ) : (
        <div className="panel">
          <div className="table-wrap" role="region" tabIndex={0} aria-label="Edition capability comparison table">
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col" style={{ minWidth: "240px" }}>Capability / Module</th>
                  {stdEditions.map((ed: any) => (
                    <th key={ed.id} scope="col" style={{ minWidth: "150px" }}>
                      <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                        <Link to={`/platform/editions/${ed.key}`} className="record-link">
                          {ed.name}
                        </Link>
                        <Link
                          to={`/platform/businesses/onboard?edition=${ed.key}`}
                          style={{ fontSize: "10px", fontWeight: 500, color: "var(--brand)" }}
                        >
                          Onboard with this →
                        </Link>
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {groupedModules.map(([cat, mods]) => (
                  <>
                    <tr key={`cat-${cat}`} style={{ background: "#f7f8fa" }}>
                      <td colSpan={1 + stdEditions.length} style={{ fontWeight: 700, fontSize: "11px", textTransform: "uppercase", letterSpacing: "0.04em", color: "#4b5563" }}>
                        {cat}
                      </td>
                    </tr>
                    {mods.map((mod: any) => (
                      <tr key={mod.key}>
                        <td>
                          <strong>{mod.name}</strong>
                          <div className="muted" style={{ fontSize: "11px" }}><code>{mod.key}</code></div>
                        </td>
                        {stdEditions.map((ed: any) => {
                          const label = cellStatus(ed, mod)
                          return (
                            <td key={ed.id}>
                              <Badge>{label}</Badge>
                            </td>
                          )
                        })}
                      </tr>
                    ))}
                  </>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </>
  )
}

// ============================================================================
// Detailed Edition Page (/platform/editions/:editionKey)
// ============================================================================
export function EditionDetailPage({ notify }: { notify: (msg: string) => void }) {
  const { editionKey } = useParams<{ editionKey: string }>()
  const navigate = useNavigate()
  const [detail, setDetail] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [editMode, setEditMode] = useState(false)
  const [moduleDraft, setModuleDraft] = useState<Record<string, { availability: string; defaultEnabled: boolean }>>({})
  const [impact, setImpact] = useState<any>(null)
  const [saving, setSaving] = useState(false)

  async function loadDetail() {
    if (!editionKey) return
    setLoading(true)
    setError("")
    try {
      const res = await fetchBackendApi<any>(`platform/editions/${editionKey}`)
      setDetail(res)
      const draft: Record<string, { availability: string; defaultEnabled: boolean }> = {}
      for (const m of res.modules || []) {
        draft[m.key] = { availability: m.availability, defaultEnabled: Boolean(m.default_enabled) }
      }
      setModuleDraft(draft)
    } catch (err: any) {
      setError(err?.message || "Edition not found")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadDetail()
  }, [editionKey])

  async function previewGlobalImpact() {
    if (!detail?.edition?.id) return
    try {
      const moduleAssignments = Object.entries(moduleDraft).map(([moduleKey, v]) => ({
        moduleKey,
        availability: v.availability,
        defaultEnabled: v.defaultEnabled,
      }))
      const res = await fetchBackendApi<any>(`platform/editions/${detail.edition.id}/impact-preview`, {
        method: "POST",
        body: JSON.stringify({ moduleAssignments }),
      })
      setImpact(res)
    } catch (err: any) {
      notify(err?.message || "Failed to preview impact")
    }
  }

  async function saveEditionChanges() {
    if (!detail?.edition?.id) return
    setSaving(true)
    try {
      const moduleAssignments = Object.entries(moduleDraft).map(([moduleKey, v]) => ({
        moduleKey,
        availability: v.availability,
        defaultEnabled: v.defaultEnabled,
      }))
      await fetchBackendApi(`platform/editions/${detail.edition.id}`, {
        method: "PATCH",
        body: JSON.stringify({ moduleAssignments }),
      })
      notify(`Saved configuration for ${detail.edition.name}.`)
      setEditMode(false)
      setImpact(null)
      loadDetail()
    } catch (err: any) {
      notify(err?.message || "Failed to save edition")
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return <div className="panel muted" style={{ padding: "40px", textAlign: "center" }}>Loading edition details...</div>
  }

  if (error || !detail?.edition) {
    return (
      <div className="panel" style={{ padding: "32px" }}>
        <ShieldAlert size={24} style={{ color: "var(--red)", marginBottom: "8px" }} />
        <h3>Edition Not Found</h3>
        <p className="muted">{error}</p>
        <Button variant="secondary" onClick={() => navigate("/platform/editions")} style={{ marginTop: "10px" }}>
          <ArrowLeft size={14} /> Back to Editions
        </Button>
      </div>
    )
  }

  const ed = detail.edition
  const audience = EDITION_AUDIENCE[ed.key] || { who: "Registered AutoCare tenants.", businessTypes: [] }
  const modules = detail.modules || []
  const includedMods = modules.filter((m: any) => m.default_enabled && m.is_implemented)
  const optionalMods = modules.filter((m: any) => m.availability === "optional" && !m.default_enabled && m.is_implemented)
  const excludedMods = modules.filter((m: any) => m.availability === "unavailable" && m.is_implemented)
  const unimplementedMods = modules.filter((m: any) => !m.is_implemented)
  const enabledKeySet = new Set(modules.filter((m: any) => (moduleDraft[m.key]?.defaultEnabled ?? m.default_enabled)).map((m: any) => m.key))
  const visiblePages = (detail.pages || []).filter((p: any) => enabledKeySet.has(p.module_key) && (p.is_visible ?? p.is_default_visible))

  return (
    <>
      <PageHeading title={ed.name} description={ed.description || "Product edition specification and module matrix."}>
        <Button variant="ghost" onClick={() => navigate("/platform/businesses")}>
          <Building2 size={14} /> Businesses
        </Button>
        <Button variant="secondary" onClick={() => navigate("/platform/editions/compare")}>
          <Layers size={14} /> Compare Editions
        </Button>
        <Button variant="secondary" onClick={() => navigate("/platform/editions")}>
          <ArrowLeft size={14} /> Back to Editions
        </Button>
        <Button variant="primary" onClick={() => navigate(`/platform/businesses/onboard?edition=${ed.key}`)}>
          <Plus size={14} /> Onboard with {ed.name}
        </Button>
      </PageHeading>

      {/* Overview & KPIs */}
      <div className="kpi-grid" style={{ marginBottom: "18px" }}>
        <div className="kpi-card"><span className="kpi-label">Included Modules</span><strong className="kpi-value">{includedMods.length}</strong></div>
        <div className="kpi-card"><span className="kpi-label">Optional Modules</span><strong className="kpi-value">{optionalMods.length}</strong></div>
        <div className="kpi-card"><span className="kpi-label">Excluded Modules</span><strong className="kpi-value">{excludedMods.length}</strong></div>
        <div className="kpi-card"><span className="kpi-label">Assigned Businesses</span><strong className="kpi-value">{detail.assignedBusinesses?.length || 0}</strong></div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))", gap: "18px", marginBottom: "18px" }}>
        <div className="panel" style={{ padding: "20px" }}>
          <CardHead title="Edition Overview & Target Audience" />
          <div style={{ fontSize: "13px", lineHeight: 1.7 }}>
            <p style={{ marginTop: 0 }}>{ed.description}</p>
            <div><strong>Who should use this:</strong> {audience.who}</div>
            {audience.businessTypes.length > 0 && (
              <div style={{ marginTop: "8px", display: "flex", gap: "6px", flexWrap: "wrap", alignItems: "center" }}>
                <strong>Supported business types:</strong>
                {audience.businessTypes.map((bt) => <Badge key={bt}>{bt}</Badge>)}
              </div>
            )}
            <div className="muted" style={{ fontSize: "11px", marginTop: "10px" }}>
              Edition Key: <code>{ed.key}</code> · Type: {ed.is_system ? "System Edition" : "Custom Template"} · Last updated:{" "}
              {ed.updated_at ? new Date(ed.updated_at).toLocaleString("en-GB") : "—"}
            </div>
          </div>
        </div>

        <div className="panel" style={{ padding: "20px" }}>
          <CardHead title="Effective Navigation Preview" count={visiblePages.length} />
          <div style={{ background: "#1b1d22", color: "#e5e7eb", borderRadius: "10px", padding: "12px", fontSize: "12px", maxHeight: "220px", overflowY: "auto" }}>
            {visiblePages.map((p: any) => (
              <div key={p.key} style={{ display: "flex", justifyContent: "space-between", padding: "5px 8px", borderRadius: "6px", marginBottom: "3px", background: "rgba(255,255,255,0.05)" }}>
                <span>{p.custom_label || p.default_label}</span>
                <span style={{ opacity: 0.55, fontSize: "10px" }}>{p.custom_group || p.default_group}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Module Configuration & Builder */}
      <div className="panel" style={{ padding: "20px", marginBottom: "18px" }}>
        <CardHead title={ed.key === "custom" ? "Interactive Custom Edition Module Registry" : "Module Matrix & Configuration"} count={modules.length}>
          <Button variant={editMode ? "ghost" : "secondary"} onClick={() => { setEditMode(!editMode); setImpact(null) }}>
            {editMode ? "Cancel Edit" : "Edit Configuration"}
          </Button>
        </CardHead>

        {impact && (
          <div style={{ padding: "12px", marginBottom: "12px", borderRadius: "8px", border: "1px solid #fde68a", background: "#fffbeb", fontSize: "12px" }}>
            <strong>Global Impact Preview ({impact.affectedBusinessesCount} business(es) assigned to {ed.name}):</strong>
            {(impact.impacts || []).map((imp: any) => (
              <div key={imp.dealershipId} style={{ marginTop: "4px" }}>
                <strong>{imp.name} ({imp.code}):</strong>{" "}
                {imp.modulesGained?.length > 0 && <span style={{ color: "#15803d" }}>+{imp.modulesGained.join(", ")} </span>}
                {imp.modulesLost?.length > 0 && <span style={{ color: "#b91c1c" }}>-{imp.modulesLost.join(", ")} </span>}
                {imp.preservedByOverride?.length > 0 && <span className="muted">Preserved by override: {imp.preservedByOverride.join(", ")}</span>}
              </div>
            ))}
          </div>
        )}

        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Module</th>
                <th scope="col">Category</th>
                <th scope="col">Implementation</th>
                <th scope="col">Dependencies</th>
                <th scope="col">Availability</th>
                <th scope="col">Default Enabled</th>
              </tr>
            </thead>
            <tbody>
              {modules.map((m: any) => {
                const d = moduleDraft[m.key] || { availability: m.availability, defaultEnabled: m.default_enabled }
                return (
                  <tr key={m.key}>
                    <td>
                      <strong>{m.name}</strong> {m.is_core && <Badge>Core</Badge>}
                      <div className="muted" style={{ fontSize: "11px" }}><code>{m.key}</code></div>
                    </td>
                    <td>{categoryLabel(m.category)}</td>
                    <td><Badge>{m.is_implemented ? "Active" : "Pending"}</Badge></td>
                    <td className="muted" style={{ fontSize: "11px" }}>{(m.depends_on || []).join(", ") || "—"}</td>
                    <td>
                      {editMode && !m.is_core ? (
                        <select
                          value={d.availability}
                          onChange={(e) =>
                            setModuleDraft((prev) => ({
                              ...prev,
                              [m.key]: { ...d, availability: e.target.value, defaultEnabled: e.target.value === "unavailable" ? false : d.defaultEnabled },
                            }))
                          }
                        >
                          <option value="included">Included</option>
                          <option value="optional">Optional</option>
                          <option value="unavailable">Unavailable</option>
                        </select>
                      ) : (
                        <Badge>{d.availability}</Badge>
                      )}
                    </td>
                    <td>
                      {editMode && !m.is_core ? (
                        <input
                          type="checkbox"
                          disabled={d.availability === "unavailable"}
                          checked={d.defaultEnabled}
                          onChange={(e) =>
                            setModuleDraft((prev) => ({ ...prev, [m.key]: { ...d, defaultEnabled: e.target.checked } }))
                          }
                        />
                      ) : (
                        <Badge>{d.defaultEnabled ? "Included" : "Not Included"}</Badge>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>

        {editMode && (
          <div style={{ display: "flex", justifyContent: "space-between", marginTop: "14px", paddingTop: "12px", borderTop: "1px solid var(--border)" }}>
            <Button variant="secondary" onClick={previewGlobalImpact}>
              <Eye size={14} /> Preview Tenant Impact
            </Button>
            <Button variant="primary" onClick={saveEditionChanges} disabled={saving}>
              <Save size={14} /> {saving ? "Saving..." : "Save Global Edition Configuration"}
            </Button>
          </div>
        )}
      </div>

      {/* Features List */}
      <div className="panel" style={{ padding: "20px" }}>
        <CardHead title="Features in This Edition" count={detail.features?.length || 0} />
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr><th scope="col">Feature</th><th scope="col">Module</th><th scope="col">Availability</th><th scope="col">Default</th></tr>
            </thead>
            <tbody>
              {(detail.features || []).map((f: any) => (
                <tr key={f.feature_id}>
                  <td><strong>{f.name}</strong> <code style={{ fontSize: "11px" }}>({f.key})</code></td>
                  <td><code>{f.module_key}</code></td>
                  <td><Badge>{f.availability}</Badge></td>
                  <td><Badge>{f.default_enabled ? "Active" : "Not Included"}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {unimplementedMods.length > 0 && (
          <p className="muted" style={{ fontSize: "11px", marginTop: "10px" }}>
            Note: {unimplementedMods.length} planned module(s) are marked Not Yet Implemented and are never advertised as operational.
          </p>
        )}
      </div>
    </>
  )
}
