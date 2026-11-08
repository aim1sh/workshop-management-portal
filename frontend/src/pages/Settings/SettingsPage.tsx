import { useEffect, useRef, useState } from "react"
import { ChevronRight, ShieldCheck } from "lucide-react"
import { Avatar, Button, PageHeading, CardHead } from "../../components/ui"

export type SettingsDrafts = Record<string, Record<string, string | boolean>>

interface SettingsProps {
  notify: (s: string) => void
  drafts: SettingsDrafts
  setDrafts: (drafts: SettingsDrafts) => void
}

export function SettingsPage({ notify, drafts, setDrafts }: SettingsProps) {
  const [tab, setTab] = useState("Workshop profile")
  const formRef = useRef<HTMLFormElement>(null)

  useEffect(() => {
    const controls =
      formRef.current?.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(
        "input,select,textarea",
      )
    controls?.forEach((control, index) => {
      const value = drafts[tab]?.[String(index)]
      if (value === undefined) return
      if (control instanceof HTMLInputElement && control.type === "checkbox")
        control.checked = Boolean(value)
      else control.value = String(value)
    })
  }, [tab])

  return (
    <>
      <PageHeading
        title="Settings"
        description="Make PitPerks work the way your workshop does."
      />
      <div className="settings-layout">
        <div className="card settings-nav">
          {[
            "Workshop profile",
            "Business hours",
            "Booking rules",
            "Currency & taxes",
            "Notifications",
            "Account & security",
          ].map((t) => (
            <button
              key={t}
              className={t === tab ? "selected" : ""}
              onClick={() => setTab(t)}
            >
              {t}
              <ChevronRight size={14} />
            </button>
          ))}
        </div>
        <div className="card">
          <CardHead title={tab} />
          <form
            ref={formRef}
            key={tab}
            className="form"
            onChange={() => {
              const values: Record<string, string | boolean> = {}
              formRef.current
                ?.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(
                  "input,select,textarea",
                )
                .forEach((control, index) => {
                  values[String(index)] =
                    control instanceof HTMLInputElement &&
                    control.type === "checkbox"
                      ? control.checked
                      : control.value
                })
              setDrafts({ ...drafts, [tab]: values })
            }}
            onSubmit={(e) => {
              e.preventDefault()
              notify(
                "Settings retained in this demo session. Backend persistence is not connected.",
              )
            }}
          >
            {tab === "Workshop profile" ? (
              <>
                <label>
                  Workshop name
                  <input defaultValue="AutoCare Workshop" required />
                </label>
                <div className="form-grid">
                  <label>
                    Phone
                    <input defaultValue="042 35761234" required />
                  </label>
                  <label>
                    Email
                    <input
                      type="email"
                      defaultValue="hello@autocare.example"
                      required
                    />
                  </label>
                </div>
                <label>
                  Address
                  <input defaultValue="24 Main Boulevard, Gulberg III, Lahore" />
                </label>
                <label>
                  Workshop description
                  <textarea defaultValue="Your trusted neighborhood workshop for maintenance, diagnostics and repairs." />
                </label>
                <div className="warning-box">
                  <ShieldCheck size={18} />
                  Verification status is managed by PitPerks and cannot be
                  edited here.
                </div>
              </>
            ) : tab === "Currency & taxes" ? (
              <>
                <label>
                  Currency
                  <select>
                    <option>PKR · Pakistani Rupee</option>
                    <option>USD · US Dollar</option>
                  </select>
                </label>
                <label>
                  Timezone
                  <select>
                    <option>Asia/Karachi</option>
                    <option>UTC</option>
                  </select>
                </label>
                <label>
                  Tax label
                  <input placeholder="Configure your applicable tax" />
                </label>
                <label>
                  Tax rate (%)
                  <input type="number" min="0" max="100" defaultValue="0" />
                </label>
                <p className="muted">
                  Taxes must be configured for your business; no statutory rate
                  is assumed.
                </p>
              </>
            ) : tab === "Business hours" ? (
              <>
                {[
                  "Monday",
                  "Tuesday",
                  "Wednesday",
                  "Thursday",
                  "Friday",
                  "Saturday",
                ].map((d) => (
                  <div className="hours-row" key={d}>
                    <strong>{d}</strong>
                    <input
                      aria-label={`${d} opening time`}
                      type="time"
                      defaultValue="09:00"
                    />
                    <span>to</span>
                    <input
                      aria-label={`${d} closing time`}
                      type="time"
                      defaultValue="18:00"
                    />
                  </div>
                ))}
                <p className="muted">Sunday closed · Asia/Karachi</p>
              </>
            ) : tab === "Booking rules" ? (
              <>
                <label>
                  Minimum advance notice
                  <select>
                    <option>2 hours</option>
                    <option>4 hours</option>
                    <option>1 day</option>
                  </select>
                </label>
                <label>
                  Default estimate validity (days)
                  <input type="number" min="1" defaultValue="7" />
                </label>
                <label className="check-row">
                  <input type="checkbox" defaultChecked />
                  Require manual booking confirmation
                </label>
              </>
            ) : tab === "Notifications" ? (
              <>
                {[
                  "New booking requests",
                  "Estimate approval updates",
                  "Low-stock alerts",
                  "Overdue work orders",
                ].map((n) => (
                  <label className="check-row" key={n}>
                    <input type="checkbox" defaultChecked />
                    {n}
                  </label>
                ))}
                <p className="muted">
                  In-app only. Email, SMS and WhatsApp providers are not configured.
                </p>
              </>
            ) : (
              <>
                <div className="account-profile">
                  <Avatar name="Hassan Ahmed" />
                  <div>
                    <h3>Hassan Ahmed</h3>
                    <p>Workshop owner · Demo session</p>
                  </div>
                </div>
                <div className="warning-box">
                  <ShieldCheck size={18} />
                  Authentication, password changes, active sessions and
                  revocation require the existing PitPerks identity service. No
                  tokens are stored in this demo.
                </div>
              </>
            )}
            {tab !== "Account & security" && (
              <Button variant="primary" type="submit">
                Save demo settings
              </Button>
            )}
          </form>
        </div>
      </div>
    </>
  )
}
