import { DirectoryPage } from "../Directory/DirectoryPage"
import { type Row, type directories } from "../../data"

export function InvoicesPage({
  config,
  onAdd,
  notify,
}: {
  config: typeof directories.invoices
  onAdd: (r: Row) => void
  notify: (s: string) => void
}) {
  return (
    <DirectoryPage
      name="Invoices"
      section="invoices"
      config={config}
      onAdd={onAdd}
      notify={notify}
    />
  )
}
