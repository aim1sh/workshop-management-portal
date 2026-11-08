import { DirectoryPage } from "../Directory/DirectoryPage"
import { type Row, type directories } from "../../data"

export function CustomersPage({
  config,
  onAdd,
  notify,
}: {
  config: typeof directories.customers
  onAdd: (r: Row) => void
  notify: (s: string) => void
}) {
  return (
    <DirectoryPage
      name="Customers"
      section="customers"
      config={config}
      onAdd={onAdd}
      notify={notify}
    />
  )
}
