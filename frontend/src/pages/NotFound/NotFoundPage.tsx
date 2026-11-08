import { Link } from "react-router-dom"
import { Wrench } from "lucide-react"

export function NotFoundPage() {
  return (
    <div className="card empty" style={{ minHeight: "400px", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
      <Wrench size={40} style={{ color: "var(--accent-orange, #f97316)", marginBottom: "1rem" }} />
      <h1>Page not found</h1>
      <p className="muted" style={{ maxWidth: "400px", textAlign: "center", margin: "0.5rem 0 1.5rem" }}>
        The page you are looking for does not exist in the Workshop Management Portal.
      </p>
      <Link to="/" className="btn btn-primary">
        Return to Overview
      </Link>
    </div>
  )
}
