import { DirectoryPage } from "../Directory/DirectoryPage"
import { type Row, type directories } from "../../data"

export function ServicesPage({
  config,
  onAdd,
  notify,
}: {
  config: typeof directories.services
  onAdd: (r: Row) => void
  notify: (s: string) => void
}) {
  return (
    <DirectoryPage
      name="Service Catalog"
      section="services"
      config={config}
      onAdd={onAdd}
      notify={notify}
    />
  )
}
