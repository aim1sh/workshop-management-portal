import { DirectoryPage } from "../Directory/DirectoryPage"
import { type Row, type directories } from "../../data"

export function VehiclesPage({
  config,
  onAdd,
  notify,
}: {
  config: typeof directories.vehicles
  onAdd: (r: Row) => void
  notify: (s: string) => void
}) {
  return (
    <DirectoryPage
      name="Vehicles"
      section="vehicles"
      config={config}
      onAdd={onAdd}
      notify={notify}
    />
  )
}
