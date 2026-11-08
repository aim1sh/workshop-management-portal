import { DirectoryPage } from "../Directory/DirectoryPage"
import { type Row, type directories } from "../../data"

export function RedemptionsPage({
  config,
  onAdd,
  notify,
}: {
  config: typeof directories.redemptions
  onAdd: (r: Row) => void
  notify: (s: string) => void
}) {
  return (
    <DirectoryPage
      name="Perk Redemptions"
      section="redemptions"
      config={config}
      onAdd={onAdd}
      notify={notify}
    />
  )
}
