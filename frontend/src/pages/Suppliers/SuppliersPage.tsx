import { DirectoryPage } from "../Directory/DirectoryPage"
import { type Row, type directories } from "../../data"

export function SuppliersPage({
  config,
  onAdd,
  notify,
}: {
  config: typeof directories.suppliers
  onAdd: (r: Row) => void
  notify: (s: string) => void
}) {
  return (
    <DirectoryPage
      name="Suppliers"
      section="suppliers"
      config={config}
      onAdd={onAdd}
      notify={notify}
    />
  )
}
