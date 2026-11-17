import { DirectoryPage } from "../Directory/DirectoryPage"
import { type Row, type directories } from "../../data"

export function InventoryPage({
  config,
  onAdd,
  notify,
}: {
  config: typeof directories.parts
  onAdd: (r: Row) => void
  notify: (s: string) => void
}) {
  return (
    <DirectoryPage
      name="Inventory & Parts"
      section="parts"
      config={config}
      onAdd={onAdd}
      notify={notify}
    />
  )
}
