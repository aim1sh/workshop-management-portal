import React, { useEffect, useState } from "react"
import { Link, useNavigate } from "react-router-dom"
import {
  CheckCircle2,
  Eye,
  GitBranch,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  ShieldAlert,
  Trash2,
} from "lucide-react"
import { fetchBackendApi } from "../../api/client"
import { Badge, Button, CardHead, Modal, PageHeading } from "../../components/ui"

// ==========================================
// 6. Product Editions (/platform/editions)
// ==========================================
export function ProductEditionsPage({ notify }: { notify: (msg: string) => void }) {
  const navigate = useNavigate()
  const [editions, setEditions] = useState<any[]>([])
  const [allModules, setAllModules] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [includeInactive, setIncludeInactive] = useState(false)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [detail, setDetail] = useState<any>(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [detailTab, setDetailTab] = useState<"general" | "modules" | "features" | "pages" | "businesses">("modules")
  const [moduleDraft, setModuleDraft] = useState<Record<string, { availability: string; defaultEnabled: boolean }>>({})
  const [featureDraft, setFeatureDraft] = useState<Record<string, { availability: string; defaultEnabled: boolean }>>({})
  const [impactPreview, setImpactPreview] = useState<any>(null)
  const [saving, setSaving] = useState(false)
  const [showCreate, setShowCreate] = useState(false)
  const [showCompare, setShowCompare] = useState(false)
  const [createForm, setCreateForm] = useState({
    key: "",
    name: "",
    description: "",
    defaultUserLimit: "",
    baseEditionKey: "workshop",
  })

  async function loadEditions() {
    setLoading(true)
    try {
      const res = await fetchBackendApi<{ items: any[]; allModules: any[] }>(
        `platform/editions?includeInactive=${includeInactive}`
      )
      setEditions(res?.items || [])
      setAllModules(res?.allModules || [])
    } catch (err: any) {
      notify(err?.message || "Failed to load editions")
    } finally {
      setLoading(false)
    }
  }

  async function openEditionDetail(id: string) {
    setSelectedId(id)
    setDetailLoading(true)
    setImpactPreview(null)
    setDetailTab("modules")
    try {
      const res = await fetchBackendApi<any>(`platform/editions/${id}`)
      setDetail(res)
      const mDraft: Record<string, { availability: string; defaultEnabled: boolean }> = {}
      for (const m of res.modules || []) {
        mDraft[m.key] = { availability: m.availability, defaultEnabled: Boolean(m.default_enabled) }
      }
      setModuleDraft(mDraft)
      const fDraft: Record<string, { availability: string; defaultEnabled: boolean }> = {}
      for (const f of res.features || []) {
        fDraft[f.key] = { availability: f.availability, defaultEnabled: Boolean(f.default_enabled) }
      }
      setFeatureDraft(fDraft)
    } catch (err: any) {
      notify(err?.message || "Failed to load edition details")
      setSelectedId(null)
    } finally {
      setDetailLoading(false)
    }
  }

  useEffect(() => {
    loadEditions()
  }, [includeInactive])

  async function runImpactPreview() {
    if (!selectedId) return
    try {
      const moduleAssignments = Object.entries(moduleDraft).map(([moduleKey, v]) => ({
        moduleKey,
        availability: v.availability,
        defaultEnabled: v.defaultEnabled,
      }))
      const res = await fetchBackendApi<any>(`platform/editions/${selectedId}/impact-preview`, {
        method: "POST",
        body: JSON.stringify({ moduleAssignments }),
      })
      setImpactPreview(res)
    } catch (err: any) {
      notify(err?.message || "Failed to compute impact preview")
    }
  }

  async function saveEditionConfig() {
    if (!selectedId || !detail?.edition) return
    setSaving(true)
    try {
      const moduleAssignments = Object.entries(moduleDraft).map(([moduleKey, v]) => ({
        moduleKey,
        availability: v.availability,
        defaultEnabled: v.defaultEnabled,
      }))
      const featureAssignments = Object.entries(featureDraft).map(([featureKey, v]) => ({
        featureKey,
        availability: v.availability,
        defaultEnabled: v.defaultEnabled,
      }))
      await fetchBackendApi(`platform/editions/${selectedId}`, {
        method: "PATCH",
        body: JSON.stringify({
          name: detail.edition.name,
          description: detail.edition.description,
          defaultUserLimit: detail.edition.default_user_limit ? Number(detail.edition.default_user_limit) : null,
          moduleAssignments,
          featureAssignments,
        }),
      })
      notify("Edition configuration saved.")
      setImpactPreview(null)
      loadEditions()
      openEditionDetail(selectedId)
    } catch (err: any) {
      notify(err?.message || "Failed to save edition")
    } finally {
      setSaving(false)
    }
  }

  async function toggleEditionActive(ed: any) {
    try {
      await fetchBackendApi(`platform/editions/${ed.id}`, {
        method: "PATCH",
        body: JSON.stringify({ isActive: !ed.is_active }),
      })
      notify(ed.is_active ? `Edition '${ed.name}' deactivated.` : `Edition '${ed.name}' activated.`)
      loadEditions()
    } catch (err: any) {
      notify(err?.message || "Cannot update edition status")
    }
  }

  async function handleCreateTemplate(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    try {
      await fetchBackendApi("platform/editions", {
        method: "POST",
        body: JSON.stringify({
          key: createForm.key.trim().toLowerCase(),
          name: createForm.name.trim(),
          description: createForm.description.trim(),
          defaultUserLimit: createForm.defaultUserLimit ? Number(createForm.defaultUserLimit) : null,
          baseEditionKey: createForm.baseEditionKey,
        }),
      })
      notify("Custom edition template created.")
      setShowCreate(false)
      setCreateForm({ key: "", name: "", description: "", defaultUserLimit: "", baseEditionKey: "workshop" })
      loadEditions()
    } catch (err: any) {
      notify(err?.message || "Failed to create edition template")
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <PageHeading
        title="Product Editions"
        description="Manage AutoCare Dealer, Workshop, ERP, and Custom Edition templates, module availability, and tenant impact."
      >
        <Button variant="secondary" onClick={() => navigate("/platform/editions/compare")}>
          <Layers size={14} /> Compare Editions
        </Button>
        <Button variant="primary" onClick={() => setShowCreate(true)}>
          <Plus size={14} /> New Edition Template
        </Button>
      </PageHeading>

      <div className="panel">
        <div className="filter-bar">
          <label style={{ display: "inline-flex", alignItems: "center", gap: "8px", fontSize: "12px", cursor: "pointer" }}>
            <input type="checkbox" checked={includeInactive} onChange={(e) => setIncludeInactive(e.target.checked)} />
            Show inactive editions
          </label>
          <Button variant="ghost" onClick={loadEditions}>
            <RefreshCw size={14} /> Refresh
          </Button>
        </div>

        {loading ? (
          <div style={{ padding: "36px", textAlign: "center" }} className="muted">
            <Loader2 size={18} className="spin" /> Loading product editions...
          </div>
        ) : (
          <div className="table-wrap" role="region" tabIndex={0} aria-label="Product editions table">
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">Edition</th>
                  <th scope="col">Type</th>
                  <th scope="col">Status</th>
                  <th scope="col">Included Modules</th>
                  <th scope="col">Optional Modules</th>
                  <th scope="col">Assigned Businesses</th>
                  <th scope="col">Updated</th>
                  <th scope="col" className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {editions.map((ed) => (
                  <tr key={ed.id}>
                    <td>
                      <strong className="text-main">{ed.name}</strong>
                      <div className="muted" style={{ fontSize: "11px" }}><code>{ed.key}</code> · {ed.description || "—"}</div>
                    </td>
                    <td><Badge>{ed.is_system ? "System" : "Template"}</Badge></td>
                    <td><Badge>{ed.is_active ? "Active" : "Inactive"}</Badge></td>
                    <td>{ed.included_module_count || 0}</td>
                    <td>{ed.optional_module_count || 0}</td>
                    <td><strong>{ed.business_count || 0}</strong></td>
                    <td className="muted" style={{ fontSize: "11px" }}>
                      {ed.updated_at ? new Date(ed.updated_at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "—"}
                    </td>
                    <td className="text-right">
                      <div style={{ display: "inline-flex", gap: "6px" }}>
                        <Link to={`/platform/editions/${ed.key}`}>
                          <Button variant="ghost">Details</Button>
                        </Link>
                        <Button variant="secondary" onClick={() => openEditionDetail(ed.id)}>Configure</Button>
                        {!ed.is_system && (
                          <Button variant="ghost" onClick={() => toggleEditionActive(ed)}>
                            {ed.is_active ? "Deactivate" : "Activate"}
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {selectedId && (
        <Modal
          title={detail?.edition ? `Configure Edition: ${detail.edition.name}` : "Configure Edition"}
          onClose={() => setSelectedId(null)}
        >
          {detailLoading || !detail ? (
            <div style={{ padding: "30px", textAlign: "center" }} className="muted">Loading edition configuration...</div>
          ) : (
            <div className="form">
              <div className="tabs" role="tablist" style={{ marginBottom: "14px" }}>
                {(["modules", "features", "general", "businesses"] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    role="tab"
                    aria-selected={detailTab === t}
                    className={`tab ${detailTab === t ? "active" : ""}`}
                    onClick={() => setDetailTab(t)}
                  >
                    {t === "modules" ? "Module Defaults" : t === "features" ? "Feature Defaults" : t === "general" ? "General Info" : `Businesses (${detail.assignedBusinesses?.length || 0})`}
                  </button>
                ))}
              </div>

              {detailTab === "general" && (
                <div className="form">
                  <label>
                    Edition Name
                    <input
                      value={detail.edition.name}
                      onChange={(e) => setDetail({ ...detail, edition: { ...detail.edition, name: e.target.value } })}
                    />
                  </label>
                  <label>
                    Description
                    <input
                      value={detail.edition.description || ""}
                      onChange={(e) => setDetail({ ...detail, edition: { ...detail.edition, description: e.target.value } })}
                    />
                  </label>
                  <label>
                    Default User Limit (blank = unlimited)
                    <input
                      type="number"
                      value={detail.edition.default_user_limit ?? ""}
                      onChange={(e) => setDetail({ ...detail, edition: { ...detail.edition, default_user_limit: e.target.value } })}
                    />
                  </label>
                </div>
              )}

              {detailTab === "modules" && (
                <div style={{ maxHeight: "360px", overflowY: "auto", border: "1px solid var(--border)", borderRadius: "8px" }}>
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th scope="col">Module</th>
                        <th scope="col">Availability</th>
                        <th scope="col">Default Enabled</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(detail.modules || []).map((m: any) => {
                        const d = moduleDraft[m.key] || { availability: m.availability, defaultEnabled: m.default_enabled }
                        return (
                          <tr key={m.key}>
                            <td>
                              <strong>{m.name}</strong> {m.is_core && <Badge>Core</Badge>}
                              <div className="muted" style={{ fontSize: "11px" }}><code>{m.key}</code> · {m.category}</div>
                            </td>
                            <td>
                              <select
                                disabled={m.is_core}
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
                            </td>
                            <td>
                              <input
                                type="checkbox"
                                disabled={m.is_core || d.availability === "unavailable"}
                                checked={m.is_core ? true : d.defaultEnabled}
                                onChange={(e) =>
                                  setModuleDraft((prev) => ({ ...prev, [m.key]: { ...d, defaultEnabled: e.target.checked } }))
                                }
                              />
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              {detailTab === "features" && (
                <div style={{ maxHeight: "360px", overflowY: "auto", border: "1px solid var(--border)", borderRadius: "8px" }}>
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th scope="col">Feature</th>
                        <th scope="col">Availability</th>
                        <th scope="col">Default Enabled</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(detail.features || []).map((f: any) => {
                        const d = featureDraft[f.key] || { availability: f.availability, defaultEnabled: f.default_enabled }
                        return (
                          <tr key={f.key}>
                            <td>
                              <strong>{f.name}</strong>
                              <div className="muted" style={{ fontSize: "11px" }}><code>{f.key}</code></div>
                            </td>
                            <td>
                              <select
                                value={d.availability}
                                onChange={(e) =>
                                  setFeatureDraft((prev) => ({ ...prev, [f.key]: { ...d, availability: e.target.value } }))
                                }
                              >
                                <option value="included">Included</option>
                                <option value="optional">Optional</option>
                                <option value="unavailable">Unavailable</option>
                              </select>
                            </td>
                            <td>
                              <input
                                type="checkbox"
                                disabled={d.availability === "unavailable"}
                                checked={d.defaultEnabled}
                                onChange={(e) =>
                                  setFeatureDraft((prev) => ({ ...prev, [f.key]: { ...d, defaultEnabled: e.target.checked } }))
                                }
                              />
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              {detailTab === "businesses" && (
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th scope="col">Business</th>
                        <th scope="col">City</th>
                        <th scope="col">Status</th>
                        <th scope="col">Subscription</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(detail.assignedBusinesses || []).map((b: any) => (
                        <tr key={b.id}>
                          <td><strong>{b.name}</strong> ({b.code})</td>
                          <td>{b.city || "—"}</td>
                          <td><Badge>{b.status}</Badge></td>
                          <td><Badge>{b.subscription_status}</Badge></td>
                        </tr>
                      ))}
                      {(detail.assignedBusinesses || []).length === 0 && (
                        <tr><td colSpan={4} className="muted" style={{ textAlign: "center" }}>No businesses assigned to this edition.</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              )}

              {impactPreview && (
                <div style={{ padding: "12px", borderRadius: "8px", border: "1px solid #fde68a", background: "#fffbeb", fontSize: "12px" }}>
                  <strong>Impact Preview ({impactPreview.affectedBusinessesCount} business(es) on this edition):</strong>
                  {(impactPreview.impacts || []).map((imp: any) => (
                    <div key={imp.dealershipId} style={{ marginTop: "6px" }}>
                      <strong>{imp.name} ({imp.code}):</strong>{" "}
                      {imp.modulesGained?.length > 0 && <span style={{ color: "#15803d" }}>+{imp.modulesGained.join(", ")} </span>}
                      {imp.modulesLost?.length > 0 && <span style={{ color: "#b91c1c" }}>-{imp.modulesLost.join(", ")} </span>}
                      {imp.preservedByOverride?.length > 0 && <span className="muted">Preserved by override: {imp.preservedByOverride.join(", ")}</span>}
                      {imp.modulesGained?.length === 0 && imp.modulesLost?.length === 0 && <span className="muted">No effective module changes</span>}
                    </div>
                  ))}
                </div>
              )}

              <div style={{ display: "flex", justifyContent: "space-between", gap: "8px", marginTop: "8px" }}>
                <Button type="button" variant="secondary" onClick={runImpactPreview}>
                  <Eye size={14} /> Preview Tenant Impact
                </Button>
                <div style={{ display: "flex", gap: "8px" }}>
                  <Button type="button" variant="ghost" onClick={() => setSelectedId(null)}>Cancel</Button>
                  <Button type="button" variant="primary" onClick={saveEditionConfig} disabled={saving}>
                    {saving ? "Saving..." : "Save Edition Configuration"}
                  </Button>
                </div>
              </div>
            </div>
          )}
        </Modal>
      )}

      {showCompare && (
        <Modal title="Edition Comparison Matrix" onClose={() => setShowCompare(false)}>
          <div style={{ maxHeight: "460px", overflow: "auto" }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">Module</th>
                  {editions.filter((e) => e.is_active).map((ed) => (
                    <th key={ed.id} scope="col">{ed.name}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {allModules.map((m) => (
                  <tr key={m.key}>
                    <td><strong>{m.name}</strong><div className="muted" style={{ fontSize: "10px" }}>{m.category}</div></td>
                    {editions.filter((e) => e.is_active).map((ed) => {
                      const assign = (ed.modules || []).find((em: any) => em.key === m.key)
                      const label = assign?.default_enabled ? "Included" : assign?.availability === "optional" ? "Optional" : "—"
                      return <td key={ed.id}><Badge>{label}</Badge></td>
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Modal>
      )}

      {showCreate && (
        <Modal title="Create Custom Edition Template" onClose={() => setShowCreate(false)}>
          <form className="form" onSubmit={handleCreateTemplate}>
            <label>
              Template Key (lowercase, e.g. `quick_lube_pro`)
              <input required value={createForm.key} onChange={(e) => setCreateForm({ ...createForm, key: e.target.value })} />
            </label>
            <label>
              Template Name
              <input required value={createForm.name} onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })} />
            </label>
            <label>
              Description
              <input value={createForm.description} onChange={(e) => setCreateForm({ ...createForm, description: e.target.value })} />
            </label>
            <label>
              Clone Defaults From
              <select value={createForm.baseEditionKey} onChange={(e) => setCreateForm({ ...createForm, baseEditionKey: e.target.value })}>
                <option value="workshop">AutoCare Workshop</option>
                <option value="dealer">AutoCare Dealer</option>
                <option value="erp">AutoCare ERP</option>
                <option value="custom">Custom Edition</option>
              </select>
            </label>
            <label>
              Default User Limit
              <input type="number" value={createForm.defaultUserLimit} onChange={(e) => setCreateForm({ ...createForm, defaultUserLimit: e.target.value })} />
            </label>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: "8px" }}>
              <Button type="button" variant="ghost" onClick={() => setShowCreate(false)}>Cancel</Button>
              <Button type="submit" variant="primary" disabled={saving}>{saving ? "Creating..." : "Create Template"}</Button>
            </div>
          </form>
        </Modal>
      )}
    </>
  )
}

// ==========================================
// 7. Modules & Features (/platform/modules)
// ==========================================
export function ModulesFeaturesPage({ notify }: { notify: (msg: string) => void }) {
  const [modules, setModules] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState("")
  const [category, setCategory] = useState("all")
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [detail, setDetail] = useState<any>(null)
  const [detailTab, setDetailTab] = useState<"general" | "features" | "dependencies" | "editions" | "navigation">("general")
  const [showCreateMod, setShowCreateMod] = useState(false)
  const [modForm, setModForm] = useState({ key: "", name: "", category: "operations", description: "" })
  const [featForm, setFeatForm] = useState({ key: "", name: "", description: "", isOptional: true, defaultEnabled: true })
  const [saving, setSaving] = useState(false)

  async function loadModules() {
    setLoading(true)
    try {
      const qs = new URLSearchParams()
      if (search.trim()) qs.set("search", search.trim())
      if (category !== "all") qs.set("category", category)
      const res = await fetchBackendApi<{ items: any[] }>(`platform/modules?${qs.toString()}`)
      setModules(res?.items || [])
    } catch (err: any) {
      notify(err?.message || "Failed to load modules")
    } finally {
      setLoading(false)
    }
  }

  async function openModuleDetail(id: string) {
    setSelectedId(id)
    setDetailTab("general")
    try {
      const res = await fetchBackendApi<any>(`platform/modules/${id}`)
      setDetail(res)
    } catch (err: any) {
      notify(err?.message || "Failed to load module details")
      setSelectedId(null)
    }
  }

  useEffect(() => {
    loadModules()
  }, [search, category])

  async function handleCreateModule(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    try {
      await fetchBackendApi("platform/modules", {
        method: "POST",
        body: JSON.stringify(modForm),
      })
      notify("Module registered.")
      setShowCreateMod(false)
      setModForm({ key: "", name: "", category: "operations", description: "" })
      loadModules()
    } catch (err: any) {
      notify(err?.message || "Failed to create module")
    } finally {
      setSaving(false)
    }
  }

  async function saveModuleGeneral() {
    if (!detail?.module) return
    setSaving(true)
    try {
      await fetchBackendApi(`platform/modules/${detail.module.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          name: detail.module.name,
          description: detail.module.description,
          category: detail.module.category,
          isActive: detail.module.is_active,
          editionAvailability: (detail.editions || []).map((ed: any) => ({
            editionId: ed.edition_id,
            availability: ed.availability,
            defaultEnabled: ed.default_enabled,
          })),
        }),
      })
      notify("Module updated.")
      loadModules()
      openModuleDetail(detail.module.id)
    } catch (err: any) {
      notify(err?.message || "Failed to update module")
    } finally {
      setSaving(false)
    }
  }

  async function handleAddFeature(e: React.FormEvent) {
    e.preventDefault()
    if (!detail?.module) return
    try {
      await fetchBackendApi("platform/features", {
        method: "POST",
        body: JSON.stringify({ moduleId: detail.module.id, ...featForm }),
      })
      notify("Feature added.")
      setFeatForm({ key: "", name: "", description: "", isOptional: true, defaultEnabled: true })
      openModuleDetail(detail.module.id)
    } catch (err: any) {
      notify(err?.message || "Failed to add feature")
    }
  }

  async function toggleFeatureActive(f: any) {
    try {
      await fetchBackendApi(`platform/features/${f.id}`, {
        method: "PATCH",
        body: JSON.stringify({ isActive: !f.is_active }),
      })
      notify("Feature status updated.")
      if (detail?.module) openModuleDetail(detail.module.id)
    } catch (err: any) {
      notify(err?.message || "Failed to update feature")
    }
  }

  const categories = Array.from(new Set(modules.map((m) => m.category).filter(Boolean)))

  return (
    <>
      <PageHeading
        title="Modules & Features"
        description="Canonical registry of platform modules, sub-features, edition availability rules, and navigation pages."
      >
        <Button variant="primary" onClick={() => setShowCreateMod(true)}>
          <Plus size={14} /> Register Module
        </Button>
      </PageHeading>

      <div className="panel">
        <div className="filter-bar">
          <input
            placeholder="Search module name or key..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ minWidth: "240px" }}
          />
          <select value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="all">All Categories</option>
            {categories.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>

        {loading ? (
          <div style={{ padding: "36px", textAlign: "center" }} className="muted">Loading modules...</div>
        ) : (
          <div className="table-wrap" role="region" tabIndex={0} aria-label="Modules registry table">
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">Module</th>
                  <th scope="col">Category</th>
                  <th scope="col">Status</th>
                  <th scope="col">Features</th>
                  <th scope="col">Editions</th>
                  <th scope="col">Dependencies</th>
                  <th scope="col" className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {modules.map((m) => (
                  <tr key={m.id}>
                    <td>
                      <strong className="text-main">{m.name}</strong> {m.is_core && <Badge>Core</Badge>}
                      <div className="muted" style={{ fontSize: "11px" }}><code>{m.key}</code> · {m.description || "—"}</div>
                    </td>
                    <td><Badge>{m.category}</Badge></td>
                    <td><Badge>{m.is_active ? "Active" : "Inactive"}</Badge></td>
                    <td>{m.feature_count || 0}</td>
                    <td>{m.edition_count || 0}</td>
                    <td>{m.dependency_count || 0}</td>
                    <td className="text-right">
                      <Button variant="secondary" onClick={() => openModuleDetail(m.id)}>Inspect</Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {selectedId && detail?.module && (
        <Modal title={`Module: ${detail.module.name}`} onClose={() => setSelectedId(null)}>
          <div className="form">
            <div className="tabs" role="tablist">
              {(["general", "features", "dependencies", "editions", "navigation"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  role="tab"
                  aria-selected={detailTab === t}
                  className={`tab ${detailTab === t ? "active" : ""}`}
                  onClick={() => setDetailTab(t)}
                >
                  {t.charAt(0).toUpperCase() + t.slice(1)}
                </button>
              ))}
            </div>

            {detailTab === "general" && (
              <div className="form">
                <label>
                  Module Name
                  <input value={detail.module.name} onChange={(e) => setDetail({ ...detail, module: { ...detail.module, name: e.target.value } })} />
                </label>
                <label>
                  Description
                  <input value={detail.module.description || ""} onChange={(e) => setDetail({ ...detail, module: { ...detail.module, description: e.target.value } })} />
                </label>
                <label>
                  Category
                  <input value={detail.module.category} onChange={(e) => setDetail({ ...detail, module: { ...detail.module, category: e.target.value } })} />
                </label>
                <label style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <input
                    type="checkbox"
                    disabled={detail.module.is_core}
                    checked={detail.module.is_active}
                    onChange={(e) => setDetail({ ...detail, module: { ...detail.module, is_active: e.target.checked } })}
                  />
                  Module Active {detail.module.is_core && "(Core modules cannot be deactivated)"}
                </label>
                <div style={{ display: "flex", justifyContent: "flex-end" }}>
                  <Button type="button" variant="primary" onClick={saveModuleGeneral} disabled={saving}>Save Changes</Button>
                </div>
              </div>
            )}

            {detailTab === "features" && (
              <div className="form">
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr><th scope="col">Feature</th><th scope="col">Optional</th><th scope="col">Status</th><th scope="col">Action</th></tr>
                    </thead>
                    <tbody>
                      {(detail.features || []).map((f: any) => (
                        <tr key={f.id}>
                          <td><strong>{f.name}</strong><div className="muted" style={{ fontSize: "11px" }}><code>{f.key}</code></div></td>
                          <td>{f.is_optional ? "Yes" : "Required"}</td>
                          <td><Badge>{f.is_active ? "Active" : "Inactive"}</Badge></td>
                          <td><Button type="button" variant="ghost" onClick={() => toggleFeatureActive(f)}>{f.is_active ? "Disable" : "Enable"}</Button></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <form onSubmit={handleAddFeature} style={{ display: "grid", gridTemplateColumns: "1fr 1fr auto", gap: "8px", alignItems: "end", paddingTop: "10px", borderTop: "1px solid var(--border)" }}>
                  <label>Feature Key<input required placeholder="e.g. sales.lead_scoring" value={featForm.key} onChange={(e) => setFeatForm({ ...featForm, key: e.target.value })} /></label>
                  <label>Feature Name<input required placeholder="Lead Scoring" value={featForm.name} onChange={(e) => setFeatForm({ ...featForm, name: e.target.value })} /></label>
                  <Button type="submit" variant="primary">Add Feature</Button>
                </form>
              </div>
            )}

            {detailTab === "dependencies" && (
              <div className="form">
                <div>
                  <strong>Module-level dependencies (`depends_on`):</strong>
                  <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", marginTop: "6px" }}>
                    {(detail.module.depends_on || []).length > 0
                      ? detail.module.depends_on.map((d: string) => <Badge key={d}>{d}</Badge>)
                      : <span className="muted">None</span>}
                  </div>
                </div>
                <div>
                  <strong>Feature-level dependencies:</strong>
                  {(detail.featureDependencies || []).length === 0 ? (
                    <p className="muted">No feature dependencies configured for this module.</p>
                  ) : (
                    <ul style={{ margin: "6px 0 0 18px", fontSize: "12px" }}>
                      {detail.featureDependencies.map((fd: any) => (
                        <li key={fd.id}><code>{fd.feature_key}</code> requires <code>{fd.depends_on_module_key || fd.depends_on_feature_key}</code></li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            )}

            {detailTab === "editions" && (
              <div className="form">
                <table className="data-table">
                  <thead>
                    <tr><th scope="col">Edition</th><th scope="col">Availability</th><th scope="col">Default Enabled</th></tr>
                  </thead>
                  <tbody>
                    {(detail.editions || []).map((ed: any, idx: number) => (
                      <tr key={ed.edition_id}>
                        <td><strong>{ed.edition_name}</strong></td>
                        <td>
                          <select
                            value={ed.availability}
                            onChange={(e) => {
                              const next = [...detail.editions]
                              next[idx] = { ...ed, availability: e.target.value }
                              setDetail({ ...detail, editions: next })
                            }}
                          >
                            <option value="included">Included</option>
                            <option value="optional">Optional</option>
                            <option value="unavailable">Unavailable</option>
                          </select>
                        </td>
                        <td>
                          <input
                            type="checkbox"
                            checked={ed.default_enabled}
                            onChange={(e) => {
                              const next = [...detail.editions]
                              next[idx] = { ...ed, default_enabled: e.target.checked }
                              setDetail({ ...detail, editions: next })
                            }}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div style={{ display: "flex", justifyContent: "flex-end" }}>
                  <Button type="button" variant="primary" onClick={saveModuleGeneral} disabled={saving}>Save Edition Rules</Button>
                </div>
              </div>
            )}

            {detailTab === "navigation" && (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr><th scope="col">Page Label</th><th scope="col">Route</th><th scope="col">Group</th><th scope="col">Visible</th></tr>
                  </thead>
                  <tbody>
                    {(detail.pages || []).map((p: any) => (
                      <tr key={p.id}>
                        <td><strong>{p.default_label}</strong></td>
                        <td><code>{p.route_path}</code></td>
                        <td>{p.default_group || "—"}</td>
                        <td><Badge>{p.is_default_visible ? "Visible" : "Hidden"}</Badge></td>
                      </tr>
                    ))}
                    {(detail.pages || []).length === 0 && (
                      <tr><td colSpan={4} className="muted" style={{ textAlign: "center" }}>No navigation pages linked to this module.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </Modal>
      )}

      {showCreateMod && (
        <Modal title="Register Platform Module" onClose={() => setShowCreateMod(false)}>
          <form className="form" onSubmit={handleCreateModule}>
            <label>Module Key (lowercase_snake_case)<input required value={modForm.key} onChange={(e) => setModForm({ ...modForm, key: e.target.value })} /></label>
            <label>Module Name<input required value={modForm.name} onChange={(e) => setModForm({ ...modForm, name: e.target.value })} /></label>
            <label>Category<input required value={modForm.category} onChange={(e) => setModForm({ ...modForm, category: e.target.value })} /></label>
            <label>Description<input value={modForm.description} onChange={(e) => setModForm({ ...modForm, description: e.target.value })} /></label>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: "8px" }}>
              <Button type="button" variant="ghost" onClick={() => setShowCreateMod(false)}>Cancel</Button>
              <Button type="submit" variant="primary" disabled={saving}>Register Module</Button>
            </div>
          </form>
        </Modal>
      )}
    </>
  )
}

// ==========================================
// 8. Feature Dependencies (/platform/dependencies)
// ==========================================
export function FeatureDependenciesPage({ notify }: { notify: (msg: string) => void }) {
  const [data, setData] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [featureId, setFeatureId] = useState("")
  const [targetType, setTargetType] = useState<"module" | "feature">("module")
  const [targetId, setTargetId] = useState("")

  async function loadDeps() {
    setLoading(true)
    try {
      const res = await fetchBackendApi<any>("platform/dependencies")
      setData(res)
    } catch (err: any) {
      notify(err?.message || "Failed to load dependency graph")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadDeps()
  }, [])

  async function handleAddDependency(e: React.FormEvent) {
    e.preventDefault()
    if (!featureId || !targetId) return
    try {
      await fetchBackendApi("platform/dependencies", {
        method: "POST",
        body: JSON.stringify({
          featureId,
          dependsOnModuleId: targetType === "module" ? targetId : undefined,
          dependsOnFeatureId: targetType === "feature" ? targetId : undefined,
        }),
      })
      notify("Dependency rule added.")
      setTargetId("")
      loadDeps()
    } catch (err: any) {
      notify(err?.message || "Dependency rejected")
    }
  }

  async function removeDependency(id: string) {
    try {
      await fetchBackendApi(`platform/dependencies/${id}`, { method: "DELETE" })
      notify("Dependency rule removed.")
      loadDeps()
    } catch (err: any) {
      notify(err?.message || "Failed to remove dependency")
    }
  }

  const diag = data?.diagnostics

  return (
    <>
      <PageHeading
        title="Feature Dependencies"
        description="Inspect module & feature dependency graphs, detect circular dependencies, and resolve edition conflicts."
      >
        <Button variant="secondary" onClick={loadDeps}>
          <RefreshCw size={14} /> Re-validate Graph
        </Button>
      </PageHeading>

      {loading ? (
        <div className="panel muted" style={{ padding: "36px", textAlign: "center" }}>Validating dependency graph...</div>
      ) : (
        <>
          <div
            className="panel"
            style={{
              marginBottom: "14px",
              borderColor: diag?.isHealthy ? "#bbf7d0" : "#fecaca",
              background: diag?.isHealthy ? "#f0fdf4" : "#fef2f2",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
              {diag?.isHealthy ? <CheckCircle2 size={18} color="#16a34a" /> : <ShieldAlert size={18} color="#dc2626" />}
              <div>
                <strong>{diag?.isHealthy ? "Dependency Graph Healthy" : "Dependency Diagnostics Detected Issues"}</strong>
                <div className="muted" style={{ fontSize: "12px" }}>
                  Circular dependencies: {diag?.circularDependencies?.length || 0} · Missing targets: {diag?.missingDependencies?.length || 0} · Edition conflicts: {diag?.editionConflicts?.length || 0}
                </div>
              </div>
            </div>
          </div>

          <div className="two-col" style={{ marginBottom: "14px" }}>
            <div className="panel">
              <CardHead title="Module Dependency Chain" />
              <div className="table-wrap">
                <table className="data-table">
                  <thead><tr><th scope="col">Module</th><th scope="col">Depends On</th></tr></thead>
                  <tbody>
                    {(data?.modules || []).filter((m: any) => (m.depends_on || []).length > 0).map((m: any) => (
                      <tr key={m.id}>
                        <td><strong>{m.name}</strong> <code style={{ fontSize: "11px" }}>({m.key})</code></td>
                        <td><div style={{ display: "flex", gap: "4px", flexWrap: "wrap" }}>{m.depends_on.map((d: string) => <Badge key={d}>{d}</Badge>)}</div></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="panel">
              <CardHead title="Add Feature Dependency" />
              <form className="form" onSubmit={handleAddDependency}>
                <label>
                  Feature
                  <select required value={featureId} onChange={(e) => setFeatureId(e.target.value)}>
                    <option value="">Select feature...</option>
                    {(data?.features || []).map((f: any) => <option key={f.id} value={f.id}>{f.name} ({f.key})</option>)}
                  </select>
                </label>
                <label>
                  Requires Type
                  <select value={targetType} onChange={(e) => { setTargetType(e.target.value as any); setTargetId("") }}>
                    <option value="module">Module</option>
                    <option value="feature">Feature</option>
                  </select>
                </label>
                <label>
                  Required Target
                  <select required value={targetId} onChange={(e) => setTargetId(e.target.value)}>
                    <option value="">Select target...</option>
                    {targetType === "module"
                      ? (data?.modules || []).map((m: any) => <option key={m.id} value={m.id}>{m.name} ({m.key})</option>)
                      : (data?.features || []).map((f: any) => <option key={f.id} value={f.id}>{f.name} ({f.key})</option>)}
                  </select>
                </label>
                <Button type="submit" variant="primary"><GitBranch size={14} /> Add Dependency</Button>
              </form>
            </div>
          </div>

          <div className="panel">
            <CardHead title="Configured Feature Dependencies" />
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr><th scope="col">Feature</th><th scope="col">Depends On</th><th scope="col" className="text-right">Action</th></tr>
                </thead>
                <tbody>
                  {(data?.featureDependencies || []).map((fd: any) => (
                    <tr key={fd.id}>
                      <td><strong>{fd.feature_name}</strong> <code>({fd.feature_key})</code></td>
                      <td><Badge>{fd.depends_on_module_key ? `module:${fd.depends_on_module_key}` : `feature:${fd.depends_on_feature_key}`}</Badge></td>
                      <td className="text-right">
                        <Button variant="ghost" onClick={() => removeDependency(fd.id)}><Trash2 size={14} /></Button>
                      </td>
                    </tr>
                  ))}
                  {(data?.featureDependencies || []).length === 0 && (
                    <tr><td colSpan={3} className="muted" style={{ textAlign: "center" }}>No explicit feature-level dependencies configured.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </>
  )
}

// ==========================================
// 9. Page & Menu Builder (/platform/page-builder)
// ==========================================
export function PageMenuBuilderPage({ notify }: { notify: (msg: string) => void }) {
  const [registry, setRegistry] = useState<any>(null)
  const [scopeType, setScopeType] = useState<"edition" | "tenant">("edition")
  const [scopeId, setScopeId] = useState("")
  const [pagesConfig, setPagesConfig] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [showCreatePage, setShowCreatePage] = useState(false)
  const [newPage, setNewPage] = useState({
    key: "",
    moduleId: "",
    routePath: "/",
    defaultLabel: "",
    defaultGroup: "OPERATIONS",
    requiredResource: "overview",
  })

  async function loadBuilder() {
    setLoading(true)
    try {
      const res = await fetchBackendApi<any>("platform/page-builder")
      setRegistry(res)
      if (!scopeId && res?.editions?.length > 0) {
        setScopeId(res.editions[0].id)
      }
    } catch (err: any) {
      notify(err?.message || "Failed to load page builder")
    } finally {
      setLoading(false)
    }
  }

  async function loadScopePages(type: "edition" | "tenant", id: string) {
    if (!id) return
    try {
      const url = type === "edition" ? `platform/editions/${id}/pages` : `platform/tenants/${id}/pages`
      const res = await fetchBackendApi<{ pages: any[] }>(url)
      setPagesConfig(res?.pages || [])
    } catch (err: any) {
      notify(err?.message || "Failed to load scope navigation")
    }
  }

  useEffect(() => {
    loadBuilder()
  }, [])

  useEffect(() => {
    if (scopeId) loadScopePages(scopeType, scopeId)
  }, [scopeType, scopeId])

  async function saveNavigation() {
    if (!scopeId) return
    setSaving(true)
    try {
      const payload = pagesConfig.map((p, idx) => ({
        pageKey: p.key,
        customLabel: p.label ?? p.custom_label ?? p.default_label,
        customGroup: p.group_name ?? p.group ?? p.default_group,
        sortOrder: Number(p.sort_order ?? p.order ?? (idx + 1) * 10),
        isVisible: Boolean(p.is_visible ?? p.configuredVisible ?? true),
      }))
      const url = scopeType === "edition" ? `platform/editions/${scopeId}/pages` : `platform/tenants/${scopeId}/pages`
      await fetchBackendApi(url, {
        method: "PUT",
        body: JSON.stringify({ pages: payload }),
      })
      notify("Navigation layout saved.")
      loadScopePages(scopeType, scopeId)
    } catch (err: any) {
      notify(err?.message || "Failed to save navigation layout")
    } finally {
      setSaving(false)
    }
  }

  async function handleCreatePage(e: React.FormEvent) {
    e.preventDefault()
    try {
      await fetchBackendApi("platform/pages", {
        method: "POST",
        body: JSON.stringify(newPage),
      })
      notify("Page registered.")
      setShowCreatePage(false)
      loadBuilder()
      if (scopeId) loadScopePages(scopeType, scopeId)
    } catch (err: any) {
      notify(err?.message || "Failed to register page")
    }
  }

  const visiblePreview = pagesConfig.filter((p) => (p.is_visible ?? p.configuredVisible) && (scopeType === "edition" ? p.module_enabled_in_edition !== false : true))

  return (
    <>
      <PageHeading
        title="Page & Menu Builder"
        description="Configure registered pages, sidebar labels, groups, ordering, and visibility per edition or business."
      >
        <Button variant="secondary" onClick={() => setShowCreatePage(true)}>
          <Plus size={14} /> Register Page
        </Button>
        <Button variant="primary" onClick={saveNavigation} disabled={saving || !scopeId}>
          {saving ? "Saving..." : "Save Navigation"}
        </Button>
      </PageHeading>

      <div className="panel" style={{ marginBottom: "14px" }}>
        <div className="filter-bar">
          <select
            value={scopeType}
            onChange={(e) => {
              const next = e.target.value as "edition" | "tenant"
              setScopeType(next)
              const list = next === "edition" ? registry?.editions : registry?.tenants
              setScopeId(list?.[0]?.id || "")
            }}
          >
            <option value="edition">Edition Default Navigation</option>
            <option value="tenant">Business Override Navigation</option>
          </select>
          <select value={scopeId} onChange={(e) => setScopeId(e.target.value)}>
            {(scopeType === "edition" ? registry?.editions || [] : registry?.tenants || []).map((item: any) => (
              <option key={item.id} value={item.id}>{item.name} {item.code ? `(${item.code})` : ""}</option>
            ))}
          </select>
          <span className="muted" style={{ fontSize: "11px" }}>
            Note: Sidebar visibility never bypasses backend RBAC or module/feature authorization.
          </span>
        </div>
      </div>

      {loading ? (
        <div className="panel muted" style={{ padding: "36px", textAlign: "center" }}>Loading page builder...</div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: "16px", alignItems: "start" }}>
          <div className="panel">
            <CardHead title="Menu Items Configuration" />
            <div className="table-wrap" style={{ maxHeight: "520px", overflowY: "auto" }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th scope="col">Visible</th>
                    <th scope="col">Label</th>
                    <th scope="col">Group</th>
                    <th scope="col">Order</th>
                    <th scope="col">Route</th>
                  </tr>
                </thead>
                <tbody>
                  {pagesConfig.map((p, idx) => (
                    <tr key={p.key}>
                      <td>
                        <input
                          type="checkbox"
                          checked={Boolean(p.is_visible ?? p.configuredVisible)}
                          onChange={(e) => {
                            const next = [...pagesConfig]
                            next[idx] = { ...p, is_visible: e.target.checked, configuredVisible: e.target.checked }
                            setPagesConfig(next)
                          }}
                        />
                      </td>
                      <td>
                        <input
                          value={p.label ?? p.default_label ?? ""}
                          onChange={(e) => {
                            const next = [...pagesConfig]
                            next[idx] = { ...p, label: e.target.value }
                            setPagesConfig(next)
                          }}
                        />
                      </td>
                      <td>
                        <input
                          value={p.group_name ?? p.group ?? p.default_group ?? ""}
                          onChange={(e) => {
                            const next = [...pagesConfig]
                            next[idx] = { ...p, group_name: e.target.value, group: e.target.value }
                            setPagesConfig(next)
                          }}
                        />
                      </td>
                      <td style={{ width: "80px" }}>
                        <input
                          type="number"
                          value={p.sort_order ?? p.order ?? 100}
                          onChange={(e) => {
                            const next = [...pagesConfig]
                            next[idx] = { ...p, sort_order: Number(e.target.value), order: Number(e.target.value) }
                            setPagesConfig(next)
                          }}
                        />
                      </td>
                      <td><code style={{ fontSize: "11px" }}>{p.route_path}</code></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="panel">
            <CardHead title="Live Sidebar Preview" count={visiblePreview.length} />
            <div style={{ background: "#1b1d22", color: "#e5e7eb", borderRadius: "10px", padding: "14px", fontSize: "12px" }}>
              {visiblePreview.map((p) => (
                <div key={p.key} style={{ display: "flex", justifyContent: "space-between", padding: "6px 8px", borderRadius: "6px", marginBottom: "2px", background: "rgba(255,255,255,0.04)" }}>
                  <span>{p.label ?? p.default_label}</span>
                  <span style={{ opacity: 0.55, fontSize: "10px" }}>{p.group_name ?? p.group ?? "MAIN"}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {showCreatePage && (
        <Modal title="Register Platform Page" onClose={() => setShowCreatePage(false)}>
          <form className="form" onSubmit={handleCreatePage}>
            <label>Page Key<input required value={newPage.key} onChange={(e) => setNewPage({ ...newPage, key: e.target.value })} /></label>
            <label>
              Module
              <select required value={newPage.moduleId} onChange={(e) => setNewPage({ ...newPage, moduleId: e.target.value })}>
                <option value="">Select module...</option>
                {(registry?.modules || []).map((m: any) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
            </label>
            <label>Route Path<input required value={newPage.routePath} onChange={(e) => setNewPage({ ...newPage, routePath: e.target.value })} /></label>
            <label>Default Label<input required value={newPage.defaultLabel} onChange={(e) => setNewPage({ ...newPage, defaultLabel: e.target.value })} /></label>
            <label>Default Group<input value={newPage.defaultGroup} onChange={(e) => setNewPage({ ...newPage, defaultGroup: e.target.value })} /></label>
            <label>Required Resource<input required value={newPage.requiredResource} onChange={(e) => setNewPage({ ...newPage, requiredResource: e.target.value })} /></label>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: "8px" }}>
              <Button type="button" variant="ghost" onClick={() => setShowCreatePage(false)}>Cancel</Button>
              <Button type="submit" variant="primary">Register Page</Button>
            </div>
          </form>
        </Modal>
      )}
    </>
  )
}
