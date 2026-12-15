import { GanttChart, LayoutGrid, Workflow } from 'lucide-react'
import { SegmentedControl } from '@agenthix/ui/primitives'
import type { RoadmapMode } from '../../paths'

export function ShowAs({ mode, onChange }: { mode: RoadmapMode; onChange: (mode: RoadmapMode) => void }) {
  return (
    <SegmentedControl<RoadmapMode>
      kind="tabs" label="Show as" value={mode} onChange={onChange}
      options={[
        { value: 'cards', label: 'Cards', icon: <LayoutGrid size={14} aria-hidden /> },
        { value: 'flow', label: 'Flow', icon: <Workflow size={14} aria-hidden /> },
        { value: 'timeline', label: 'Timeline', icon: <GanttChart size={14} aria-hidden /> },
      ]}
    />
  )
}
