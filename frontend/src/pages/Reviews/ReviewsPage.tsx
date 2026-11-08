import { Star } from "lucide-react"
import { PageHeading } from "../../components/ui"

export function ReviewsPage() {
  return (
    <>
      <PageHeading
        title="Reviews & feedback"
        description="Listen to your customers. Make every visit better."
      />
      <div className="card empty">
        <Star size={34} />
        <h2>No verified reviews connected</h2>
        <p>
          Customer ratings and feedback will appear here when the PitPerks
          review API is connected.
          <br />
          We do not generate fake customer reviews or ratings.
        </p>
      </div>
    </>
  )
}
