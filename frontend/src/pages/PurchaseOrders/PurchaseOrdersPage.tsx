import { DirectoryPage } from "../Directory/DirectoryPage"
import { type Row, type directories } from "../../data"

export function PurchaseOrdersPage({
  config,
  onAdd,
  notify,
}: {
  config: typeof directories["purchase-orders"]
  onAdd: (r: Row) => void
  notify: (s: string) => void
}) {
  return (
    <DirectoryPage
      name="Purchase Orders"
      section="purchase-orders"
      config={config}
      onAdd={onAdd}
      notify={notify}
    />
  )
}
