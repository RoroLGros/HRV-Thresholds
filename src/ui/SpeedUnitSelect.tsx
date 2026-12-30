import type { SpeedUnit } from '../protocol/protocol'
import { UNIT_LABEL } from './format'

export function SpeedUnitSelect({ label, value, onChange }: { label: string; value: SpeedUnit; onChange: (u: SpeedUnit) => void }) {
  return (
    <label className="field">
      {label}
      <select value={value} onChange={(e) => onChange(e.target.value as SpeedUnit)}>
        <option value="kmh">{UNIT_LABEL.kmh}</option>
        <option value="mph">{UNIT_LABEL.mph}</option>
      </select>
    </label>
  )
}
