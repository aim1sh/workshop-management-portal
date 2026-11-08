import { DirectoryPage } from "../Directory/DirectoryPage"
import { type Row, type directories } from "../../data"

export function OffersPage({
  config,
  onAdd,
  notify,
}: {
  config: typeof directories.offers
  onAdd: (r: Row) => void
  notify: (s: string) => void
}) {
  return (
    <DirectoryPage
      name="Special Offers"
      section="offers"
      config={config}
      onAdd={onAdd}
      notify={notify}
    />
  )
}
