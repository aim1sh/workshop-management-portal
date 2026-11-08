import { DirectoryPage } from "../Directory/DirectoryPage"
import { type Row, type directories } from "../../data"

export function ExpensesPage({
  config,
  onAdd,
  notify,
}: {
  config: typeof directories.expenses
  onAdd: (r: Row) => void
  notify: (s: string) => void
}) {
  return (
    <DirectoryPage
      name="Expenses"
      section="expenses"
      config={config}
      onAdd={onAdd}
      notify={notify}
    />
  )
}
