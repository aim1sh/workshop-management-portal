import { DirectoryPage } from "../Directory/DirectoryPage"
import { type Row, type directories } from "../../data"

export function EstimatesPage({
  config,
  onAdd,
  notify,
}: {
  config: typeof directories.estimates
  onAdd: (r: Row) => void
  notify: (s: string) => void
}) {
  return (
    <DirectoryPage
      name="Estimates"
      section="estimates"
      config={config}
      onAdd={onAdd}
      notify={notify}
    />
  )
}
