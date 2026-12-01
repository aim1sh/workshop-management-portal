import { DirectoryPage } from "../Directory/DirectoryPage"
import { type Row, type directories } from "../../data"

export function CustomersPage({
  config,
  onAdd,
  notify,
  canCreate = true,
}: {
  config: typeof directories.customers
  onAdd: (r: Row) => void
  notify: (s: string) => void
  canCreate?: boolean
}) {
  return (
    <DirectoryPage
      name="Customers"
      section="customers"
      config={config}
      onAdd={onAdd}
      notify={notify}
      canCreate={canCreate}
    />
  )
}
