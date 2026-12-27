import { CONNECTION_GROUPS, CONNECTION_GROUP_INFO, type ConnectionGroup } from '../../shared/connections'

/** What a connection may do, one box each: when it is made, and when it is changed. */
export function PermissionChoices({ value, onChange }: { value: ReadonlySet<ConnectionGroup>; onChange: (pressed: ConnectionGroup) => void }) {
  return (
    <div className="space-y-2">
      {CONNECTION_GROUPS.map(g => (
        <label key={g} className="flex items-start gap-2.5 cursor-pointer max-sm:min-h-11">
          <input type="checkbox" className="mt-0.5 accent-accent" checked={value.has(g)} onChange={() => onChange(g)} />
          <span>
            <span className="block text-body text-text-primary">{CONNECTION_GROUP_INFO[g].label}</span>
            <span className="block text-small text-text-muted">{CONNECTION_GROUP_INFO[g].covers}</span>
          </span>
        </label>
      ))}
    </div>
  )
}
