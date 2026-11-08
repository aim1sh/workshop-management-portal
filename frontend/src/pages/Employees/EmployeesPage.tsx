import { DirectoryPage } from "../Directory/DirectoryPage"
import { type Row, type directories } from "../../data"

export function EmployeesPage({
  config,
  onAdd,
  notify,
}: {
  config: typeof directories.employees
  onAdd: (r: Row) => void
  notify: (s: string) => void
}) {
  return (
    <DirectoryPage
      name="Employees"
      section="employees"
      config={config}
      onAdd={onAdd}
      notify={notify}
    />
  )
}
