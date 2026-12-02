import React from "react";
import { PipelineField, Property } from "../types/pmos";

const FIELD_TYPES: { value: PipelineField["type"]; label: string }[] = [
  { value: "text", label: "Text" },
  { value: "textarea", label: "Long text" },
  { value: "number", label: "Number" },
  { value: "currency", label: "Currency ($)" },
  { value: "date", label: "Date" },
  { value: "yes_no", label: "Yes / No" },
  { value: "select", label: "Dropdown" },
  { value: "property_select", label: "Property Dropdown" },
  { value: "entity_select", label: "Entity / LLC Dropdown" },
];

export const SPECIAL_PROPERTY_OPTIONS = [
  "Portfolio-Wide",
  "Corporate / Administrative",
  "Not Property-Specific",
];

/**
 * Shared input renderer for dynamic pipeline ticket fields (used in both
 * NewTicketModal and TicketDrawer).
 */
export function PipelineFieldInput({
  field,
  value,
  onChange,
  properties = [],
  onPropertySelect,
  showRequiredMark = false,
}: {
  field: PipelineField;
  value: any;
  onChange: (value: any) => void;
  properties?: Property[];
  onPropertySelect?: (address: string) => void;
  showRequiredMark?: boolean;
}) {
  const val = value ?? "";
  const requiredMark = showRequiredMark && field.required ? <span style={{ color: "#c00" }}>*</span> : null;

  const renderControl = () => {
    switch (field.type) {
      case "textarea":
        return <textarea value={val} onChange={e => onChange(e.target.value)} />;
      case "select":
      case "entity_select":
        return (
          <select value={val} onChange={e => onChange(e.target.value)}>
            <option value="">—</option>
            {(field.options ?? []).map(o => <option key={o} value={o}>{o}</option>)}
          </select>
        );
      case "property_select": {
        const propertyNames = properties.map(p => p.name);
        const allOptions = Array.from(new Set([...propertyNames, ...SPECIAL_PROPERTY_OPTIONS]));
        return (
          <select
            value={val}
            onChange={e => {
              const selectedName = e.target.value;
              onChange(selectedName);
              if (onPropertySelect) {
                const match = properties.find(p => p.name === selectedName);
                if (match?.address) onPropertySelect(match.address);
              }
            }}
          >
            <option value="">—</option>
            {allOptions.map(o => <option key={o} value={o}>{o}</option>)}
          </select>
        );
      }
      case "yes_no":
        return (
          <select value={val} onChange={e => onChange(e.target.value)}>
            <option value="">—</option>
            <option value="Yes">Yes</option>
            <option value="No">No</option>
          </select>
        );
      case "currency":
        return (
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <span style={{ fontWeight: 600, color: "var(--muted)" }}>$</span>
            <input
              type="number"
              step="0.01"
              min="0"
              placeholder="0.00"
              style={{ flex: 1 }}
              value={val}
              onChange={e => onChange(e.target.value)}
            />
          </div>
        );
      case "date":
        return <input type="date" value={val} onChange={e => onChange(e.target.value)} />;
      case "number":
        return <input type="number" value={val} onChange={e => onChange(e.target.value)} />;
      default:
        return <input value={val} onChange={e => onChange(e.target.value)} />;
    }
  };

  return (
    <div className="pmos-field">
      <label>{field.label} {requiredMark}</label>
      {renderControl()}
    </div>
  );
}

// Helper: turn a list of fields into a stable unique key for the ticket form.
export function fieldMeta(item: PipelineField, fallback: string): PipelineField {
  const key = item.key?.trim() || fallback;
  return { ...item, key };
}

export function FieldBuilder({ fields, onChange }: {
  fields: PipelineField[];
  onChange: (fields: PipelineField[]) => void;
}) {
  const update = (i: number, patch: Partial<PipelineField>) =>
    onChange(fields.map((f, idx) => idx === i ? { ...f, ...patch } : f));

  const remove = (i: number) =>
    onChange(fields.filter((_, idx) => idx !== i));

  const add = () =>
    onChange([...fields, { key: "", label: "", type: "text", required: false, options: [] }]);

  return (
    <div className="pmos-field" style={{ margin: 0 }}>
      <label>Ticket form fields — admin picks what appears on the New ticket form</label>
      <div className="pmos-dyn-rows">
        {fields.map((f, i) => (
          <div key={i} className="pmos-dyn-row" style={{ flexWrap: "wrap", gap: 6, border: "1px solid var(--line)", borderRadius: 6, padding: 6 }}>
            <select
              style={{ flex: "0 0 130px" }}
              value={f.type}
              onChange={e => update(i, { type: e.target.value as PipelineField["type"] })}
            >
              {FIELD_TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
            <input
              style={{ flex: "1 1 120px" }}
              placeholder="Field label (e.g. Property, Motivation)"
              value={f.label}
              onChange={e => update(i, { label: e.target.value })}
            />
            <input
              style={{ flex: "1 1 90px" }}
              placeholder="key (e.g. motivation)"
              value={f.key}
              onChange={e => update(i, { key: e.target.value })}
            />
            <label style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 12, flex: "0 0 auto" }}>
              <input type="checkbox" checked={!!f.required} onChange={e => update(i, { required: e.target.checked })} />
              Required
            </label>
            <button type="button" className="pmos-row-x" onClick={() => remove(i)}>&times;</button>
            {(f.type === "select" || f.type === "entity_select") && (
              <input
                style={{ flex: "1 1 100%", marginTop: 4 }}
                placeholder="Dropdown options, comma separated (e.g. Hot, Warm, Cold)"
                value={(f.options ?? []).join(", ")}
                onChange={e => update(i, { options: e.target.value.split(",").map(s => s.trim()).filter(Boolean) })}
              />
            )}
          </div>
        ))}
      </div>
      <button type="button" className="pmos-btn sm" onClick={add}>+ Add field</button>
    </div>
  );
}
