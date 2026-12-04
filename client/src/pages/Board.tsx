import React, { useState, useEffect, useCallback } from "react";
import { useNavigate, Link } from "react-router-dom";
import { AnnouncementsBell } from "../components/AnnouncementsBell";
import { useQueryClient } from "@tanstack/react-query";
import { DragDropContext, Droppable, Draggable, DropResult } from "@hello-pangea/dnd";
import { pmosApi } from "../services/pmosApi";
import { Pipeline, Ticket, User, Note, NoteActivity, ActivityItem, PipelineField, Property, TicketAttachment } from "../types/pmos";
import { PipelineFieldInput } from "../components/FieldBuilder";
import { avatarSwatch, initials, ageDays, fmtDate } from "../utils/ui";
import { SAVED_VIEWS, SavedViewId, filterTicketsBySavedView, groupTickets, isTicketOverdue } from "../utils/savedViews";
import { usePipelines, useTickets, useUsers, useMe, useDepartments, QUERY_KEYS } from "../hooks/useApi";
import toast from "react-hot-toast";

/* ── helpers ── */
function Avatar({ name, size = 22 }: { name: string; size?: number }) {
  const sw = avatarSwatch(name);
  return (
    <span
      className="pmos-avatar"
      style={{ width: size, height: size, fontSize: Math.round(size * 0.42), background: sw.color }}
    >
      {initials(name)}
    </span>
  );
}

/* ── Draggable ticket card ── */
function TicketCard({ ticket, pipeline, index, onOpen }: {
  ticket: Ticket; pipeline: Pipeline; index: number; onOpen: () => void;
}) {
  const tagOpt = (pipeline.tag_field as any)?.options?.find((o: any) => o.name === ticket.tag);
  const sw = tagOpt ? avatarSwatch(tagOpt.swatch || tagOpt.name) : null;
  const age = ageDays(ticket.stage_entered_at);
  const slaDays = tagOpt?.slaDays ?? 7;
  const overdue = ticket.stage_index < (pipeline.stages as string[]).length - 1 && age >= slaDays;

  const dueMs = ticket.due_date ? new Date(ticket.due_date).getTime() : null;
  const dueDays = dueMs !== null ? Math.floor((dueMs - Date.now()) / 86400000) : null;
  const dueOverdue = dueDays !== null && dueDays < 0;

  return (
    <Draggable draggableId={ticket.id} index={index}>
      {(provided, snapshot) => (
        <div
          ref={provided.innerRef}
          {...provided.draggableProps}
          {...provided.dragHandleProps}
          className={`pmos-card ${snapshot.isDragging ? "dragging" : ""}`}
          style={{ ...provided.draggableProps.style, "--tag-color": sw?.color, "--tag-soft": sw?.soft } as any}
          onClick={onOpen}
        >
          <div className="ctitle">{ticket.title}</div>
          <div className="cmeta">
            {ticket.tag && sw && (
              <span className="pmos-tag" style={{ background: sw.soft, color: sw.color }}>{ticket.tag}</span>
            )}
            {ticket.category && <span className="pmos-cat">{ticket.category}</span>}
            {(ticket.fields as any)?.category && <span className="pmos-cat">{(ticket.fields as any).category}</span>}
            {ticket.fields && Object.entries(ticket.fields)
              .filter(([k]) => k !== "category")
              .map(([k, v]) =>
                v !== "" && v != null ? <span key={k} className="pmos-cat">{k}: {v}</span> : null
              )}
          </div>
          <div className="cfoot">
            {ticket.assigned_to ? (
              <div className="who">
                <Avatar name={ticket.assigned_to} size={18} />
                <span className="nm">{ticket.assigned_to}</span>
              </div>
            ) : <span />}
            <div className="cright" style={{ display: "flex", gap: 6 }}>
              {dueOverdue ? (
                <span className="age mono flag">Past due</span>
              ) : dueDays !== null ? (
                <span className="age mono">{dueDays}d left</span>
              ) : null}
              <span className={`age mono ${overdue ? "flag" : ""}`}>{age}d</span>
            </div>
          </div>
        </div>
      )}
    </Draggable>
  );
}

/* ── Droppable board column ── */
function BoardColumn({ pipeline, stage, stageIndex, tickets, onOpen, onAddTicket }: {
  pipeline: Pipeline; stage: string; stageIndex: number; tickets: Ticket[]; onOpen: (t: Ticket) => void; onAddTicket: () => void;
}) {
  return (
    <div className="pmos-col">
      <div className="pmos-col-head">
        <div className="name">
          <span>{stage}</span>
          <span className="count mono">{tickets.length}</span>
        </div>
      </div>
      <Droppable droppableId={String(stageIndex)}>
        {(provided, snapshot) => (
          <div
            ref={provided.innerRef}
            {...provided.droppableProps}
            className={`pmos-col-body ${snapshot.isDraggingOver ? "drag-over" : ""}`}
          >
            {tickets.map((t, i) => (
              <TicketCard key={t.id} ticket={t} pipeline={pipeline} index={i} onOpen={() => onOpen(t)} />
            ))}
            {provided.placeholder}
          </div>
        )}
      </Droppable>
      <button className="pmos-add-stage" onClick={onAddTicket}>+ Add ticket here</button>
    </div>
  );
}

/* ── Ticket drawer ── */
function TicketDrawer({ ticket, pipeline, users, properties = [], me, onClose, onDeleted }: {
  ticket: Ticket | null; pipeline: Pipeline | null; users: User[]; properties?: Property[]; me: any; onClose: () => void; onDeleted: (id: string) => void;
}) {
  const [notes, setNotes] = useState<Note[]>([]);
  const [attachments, setAttachments] = useState<TicketAttachment[]>([]);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [uploadingEvidence, setUploadingEvidence] = useState(false);
  const [previewAttachment, setPreviewAttachment] = useState<{ attachment: TicketAttachment; url: string } | null>(null);
  const [noteText, setNoteText] = useState("");
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [editingNoteText, setEditingNoteText] = useState("");
  const [title, setTitle] = useState("");
  const [taskDetails, setTaskDetails] = useState("");
  const [property, setProperty] = useState("");
  const [unit, setUnit] = useState("");
  const [assignedTo, setAssignedTo] = useState("");
  const [tag, setTag] = useState("");
  const [checklist, setChecklist] = useState<any[]>([]);
  const [stageIndex, setStageIndex] = useState(0);
  const [completedAt, setCompletedAt] = useState<string | null | undefined>(null);
  const [dueDate, setDueDate] = useState("");
  const [fields, setFields] = useState<Record<string, any>>({});
  const [saving, setSaving] = useState(false);
  
  const canEdit = me?.role === "admin" || me?.role === "team_lead" || me?.staff_type?.permissions?.includes("edit");
  const canComment = me?.role === "admin" || me?.role === "team_lead" || me?.staff_type?.permissions?.includes("comment");
  const canChangeStatus = me?.role === "admin" || me?.role === "team_lead" || me?.staff_type?.permissions?.includes("change_status");

  useEffect(() => {
    if (ticket) {
      setTitle(ticket.title);
      setTaskDetails(ticket.task_details ?? (ticket.fields as any)?.task_description ?? "");
      setProperty(ticket.property ?? "");
      setUnit(ticket.unit ?? "");
      setAssignedTo(ticket.assigned_to ?? "");
      setTag(ticket.tag ?? "");
      setChecklist(ticket.checklist as any[]);
      setStageIndex(ticket.stage_index);
      setCompletedAt(ticket.completed_at);
      setDueDate(ticket.due_date ? ticket.due_date.split('T')[0] : "");
      setFields(ticket.fields ?? {});
      pmosApi.getNotes(ticket.id).then(setNotes).catch(() => {});
      pmosApi.getTicketAttachments(ticket.id).then(setAttachments).catch(() => {});
    } else {
      setNotes([]); setAttachments([]); setPreviewAttachment(null); setTitle(""); setTaskDetails(""); setProperty(""); setUnit(""); setAssignedTo(""); setTag(""); setChecklist([]); setCompletedAt(null); setFields({});
    }
  }, [ticket]);

  const addNote = async () => {
    if (!ticket || !noteText.trim()) return;
    const note = await pmosApi.createNote(ticket.id, { text: noteText.trim() });
    setNotes(prev => [...prev, note]);
    setNoteText("");
  };

  const handleUploadNoteFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!ticket || !file) return;
    setUploadingFile(true);
    try {
      const res = await pmosApi.uploadTicketNoteFile(ticket.id, file, stageIndex);
      if (res.extracted) {
        setNotes(prev => [...prev, res.note]);
        toast.success(`Extracted note from ${file.name}`);
      } else {
        setAttachments(prev => [res.attachment, ...prev]);
        toast.success(`Saved ${file.name} to attachments`);
      }
    } catch (err: any) {
      toast.error(err.message || "Failed to upload file");
    } finally {
      setUploadingFile(false);
    }
  };

  const handleUploadEvidence = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!ticket || !file) return;
    setUploadingEvidence(true);
    try {
      const res = await pmosApi.uploadTicketEvidence(ticket.id, file);
      if (res.extracted) {
        toast.error("This file could not be saved as evidence");
      } else {
        setAttachments(prev => [res.attachment, ...prev]);
        toast.success(`Saved ${file.name} as evidence`);
      }
    } catch (err: any) {
      toast.error(err.message || "Failed to upload evidence");
    } finally {
      setUploadingEvidence(false);
    }
  };

  const openAttachmentPreview = async (attachment: TicketAttachment) => {
    try {
      const url = await pmosApi.fetchTicketAttachmentBlobUrl(attachment.id);
      setPreviewAttachment({ attachment, url });
    } catch (err: any) {
      toast.error(err.message || "Failed to load attachment");
    }
  };

  const closeAttachmentPreview = () => {
    if (previewAttachment?.url) URL.revokeObjectURL(previewAttachment.url);
    setPreviewAttachment(null);
  };

  const deleteAttachment = async (attachmentId: string) => {
    try {
      await pmosApi.deleteTicketAttachment(attachmentId);
      setAttachments(prev => prev.filter(a => a.id !== attachmentId));
      if (previewAttachment?.attachment.id === attachmentId) closeAttachmentPreview();
      toast.success("Attachment deleted");
    } catch (err: any) {
      toast.error(err.message || "Failed to delete attachment");
    }
  };

  const saveNote = async (noteId: string) => {
    if (!editingNoteText.trim()) return;
    await pmosApi.request(`/client/notes/${noteId}`, {
      method: "PATCH",
      body: JSON.stringify({ text: editingNoteText.trim() }),
    });
    setNotes(prev => prev.map(n => n.id === noteId ? { ...n, text: editingNoteText.trim() } : n));
    setEditingNoteId(null);
  };

  const deleteNote = async (noteId: string) => {
    if (!confirm("Delete this note?")) return;
    await pmosApi.deleteNote(noteId);
    setNotes(prev => prev.filter(n => n.id !== noteId));
  };

  const deleteTicket = async () => {
    if (!ticket || !confirm("Delete this ticket?")) return;
    await pmosApi.deleteTicket(ticket.id);
    onDeleted(ticket.id);
    onClose();
  };

  const save = async () => {
    if (!ticket) return;
    if (!canEdit) { toast.error("No permission to edit"); return; }
    setSaving(true);
    try {
      const dueDateIso = dueDate ? new Date(dueDate + 'T00:00:00.000Z').toISOString() : null;
      await pmosApi.updateTicket(ticket.id, { title, task_details: taskDetails, property, unit, assigned_to: assignedTo, tag, stage_index: stageIndex, due_date: dueDateIso, fields });
      if (checklist.length > 0) {
        await pmosApi.updateChecklist(ticket.id, checklist);
      }
      (window as any).__pmos_refresh?.();
      onClose();
    } catch (e: any) {
      toast.error(e.message || "Save failed");
    } finally {
      setSaving(false);
    }
  };

  const toggleChecklist = (i: number) => {
    setChecklist(prev => prev.map((item, idx) => idx === i ? { ...item, done: !item.done } : item));
  };

  const markComplete = async () => {
    if (!ticket || !pipeline) return;
    const stages = pipeline.stages as string[];
    const completedIdx = stages.findIndex(s => {
      const n = s.trim().toLowerCase();
      return n === "completed" || n === "resolved / completed";
    });
    const targetIndex = completedIdx >= 0 ? completedIdx : stages.length - 1;
    try {
      const updated = await pmosApi.updateTicket(ticket.id, { stage_index: targetIndex });
      setCompletedAt(updated.completed_at);
      setStageIndex(targetIndex);
      (window as any).__pmos_refresh?.();
    } catch (e: any) {
      toast.error(e.message || "Cannot complete task");
    }
  };

  const reopen = async () => {
    if (!ticket) return;
    const updated = await pmosApi.updateTicket(ticket.id, { stage_index: 0 });
    setCompletedAt(updated.completed_at);
    setStageIndex(0);
    (window as any).__pmos_refresh?.();
  };

  const stages = pipeline?.stages as string[] | undefined;
  const age = ticket ? ageDays(ticket.stage_entered_at) : 0;
  const evidenceAttachments = attachments.filter(a => a.kind === "evidence");
  const otherAttachments = attachments.filter(a => a.kind !== "evidence");

  return (
    <>
      <div className={`pmos-overlay ${ticket ? "show" : ""}`} onClick={onClose} />
      <div className={`pmos-drawer ${ticket ? "show" : ""}`}>
        <div className="pmos-drawer-head">
          <button className="pmos-x" onClick={onClose}>×</button>
        </div>

        {ticket && pipeline && (
          <div className="pmos-drawer-body">
            <div className="pmos-field">
              <label>Renter / Title</label>
              <input value={title} onChange={e => setTitle(e.target.value)} />
            </div>
            <div className="pmos-row2">
              {((pipeline.ticket_fields as PipelineField[] | undefined)?.find(f => f.key === "property")?.type === "property_select") ? (
                <PipelineFieldInput
                  field={(pipeline.ticket_fields as PipelineField[]).find(f => f.key === "property")!}
                  value={property}
                  properties={properties}
                  onChange={v => setProperty(v)}
                  onPropertySelect={addr => setFields(prev => ({ ...prev, property_address: addr }))}
                />
              ) : (
                <div className="pmos-field">
                  <label>Property</label>
                  <input value={property} onChange={e => setProperty(e.target.value)} />
                </div>
              )}
              <div className="pmos-field">
                <label>Unit</label>
                <input value={unit} onChange={e => setUnit(e.target.value)} />
              </div>
            </div>
            <div className="pmos-field">
              <label>Stage</label>
              <select value={stageIndex} onChange={e => setStageIndex(Number(e.target.value))}>
                {(stages ?? []).map((s, i) => <option key={i} value={i}>{s}</option>)}
              </select>
            </div>
            <div className="pmos-field" style={{ display: "flex", flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
              {completedAt ? (
                <>
                  <span style={{ fontSize: 13, color: "var(--ink-soft)" }}>Completed {fmtDate(completedAt)}</span>
                  {canChangeStatus && <button className="pmos-btn sm" onClick={reopen}>Reopen</button>}
                </>
              ) : (
                <>
                  <span style={{ fontSize: 13, color: "var(--ink-soft)" }}>In progress</span>
                  {canChangeStatus && <button className="pmos-btn primary sm" onClick={markComplete}>Mark complete</button>}
                </>
              )}
            </div>
            <div className="pmos-field">
              <label>Due by</label>
              <input type="date" value={dueDate} onChange={e => setDueDate(e.target.value)} />
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 12, fontSize: 12, color: "var(--ink-soft)", marginBottom: 10 }}>
              <span>Created: <b>{fmtDate(ticket.created_at)}</b></span>
              {ticket.last_updated_at && <span>Last updated: <b>{fmtDate(ticket.last_updated_at)}</b></span>}
              {completedAt && <span>Completed: <b>{fmtDate(completedAt)}</b></span>}
            </div>
            <div className="pmos-row2">
              <div className="pmos-field">
                <label>Assigned to</label>
                <select value={assignedTo} onChange={e => setAssignedTo(e.target.value)}>
                  <option value="">—</option>
                  {users.map(u => <option key={u.id} value={u.display_name}>{u.display_name}</option>)}
                </select>
              </div>
              <div className="pmos-field">
                <label>{(pipeline.tag_field as any)?.label ?? "Tag"}</label>
                <select value={tag} onChange={e => setTag(e.target.value)}>
                  <option value="">—</option>
                  {((pipeline.tag_field as any)?.options ?? []).map((o: any) => (
                    <option key={o.name} value={o.name}>{o.name}</option>
                  ))}
                </select>
              </div>
            </div>
            {((pipeline.ticket_fields as PipelineField[] | undefined) ?? []).length > 0 && (
              <div className="pmos-custom-fields">
                {((pipeline.ticket_fields as PipelineField[] | undefined) ?? [])
                  .filter(f => !["property", "unit", "tag", "task_description", "completion_summary"].includes(f.key))
                  .map(f => (
                    <PipelineFieldInput
                      key={f.key}
                      field={f}
                      value={fields[f.key]}
                      properties={properties}
                      onChange={v => setFields(prev => ({ ...prev, [f.key]: v }))}
                      onPropertySelect={addr => setFields(prev => ({ ...prev, property_address: addr }))}
                    />
                  ))}
              </div>
            )}
            <div className="pmos-field">
              <label>Checklist</label>
              <div className="pmos-checklist">
                {checklist.length === 0 ? (
                  <div className="pmos-note-empty">No checklist defined for this service.</div>
                ) : checklist.map((item, i) => (
                  <label key={i}>
                    <input type="checkbox" checked={item.done} onChange={() => toggleChecklist(i)} /> {item.label}
                  </label>
                ))}
              </div>
            </div>
            <hr className="pmos-divider" />
            <div className="pmos-field">
              <label>Task Details</label>
              <textarea
                placeholder="What needs to be done on this task…"
                value={taskDetails}
                onChange={e => setTaskDetails(e.target.value)}
                style={{ width: "100%", minHeight: 90, fontSize: 13, padding: "7px 9px", border: "1px solid var(--line)", borderRadius: 6, background: "var(--bg)" }}
              />
              <div style={{ fontSize: 11, color: "var(--ink-soft)", marginTop: 4 }}>
                Instructions for the task. Notes below are for the report and progress updates.
              </div>
            </div>
            <hr className="pmos-divider" />
            <div className="pmos-field">
              <label>Notes</label>
            </div>
            <div className="pmos-notes-list">
              {notes.length === 0 && <div className="pmos-note-empty">No notes yet.</div>}
              {notes.map(n => (
                <div key={n.id} className="pmos-note">
                  <div className="meta">
                    <span className="author">{n.author}</span>
                    <span>{fmtDate(n.created_at)}</span>
                  </div>
                  {editingNoteId === n.id ? (
                    <div className="pmos-note-form">
                      <textarea
                        value={editingNoteText}
                        onChange={e => setEditingNoteText(e.target.value)}
                        className="pmos-field"
                        style={{ width: "100%", fontSize: 13, padding: "7px 9px", border: "1px solid var(--line)", borderRadius: 6 }}
                      />
                      <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
                        <button className="pmos-btn primary sm" onClick={() => saveNote(n.id)}>Save</button>
                        <button className="pmos-btn sm" onClick={() => setEditingNoteId(null)}>Cancel</button>
                      </div>
                    </div>
                  ) : (
                    <div className="txt" style={{ whiteSpace: "pre-wrap" }}>
                      {n.text}
                      {canComment && n.author === me?.display_name && (
                        <>
                          <button className="pmos-btn sm" style={{ marginLeft: 8 }} onClick={() => { setEditingNoteId(n.id); setEditingNoteText(n.text); }}>Edit</button>
                          <button className="pmos-btn sm" style={{ marginLeft: 4 }} onClick={() => deleteNote(n.id)}>Delete</button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
            {canComment && (
              <div className="pmos-note-form">
                <textarea
                  placeholder="Add a note…"
                  value={noteText}
                  onChange={e => setNoteText(e.target.value)}
                  style={{ width: "100%", fontSize: 13, padding: "7px 9px", border: "1px solid var(--line)", borderRadius: 6, background: "var(--bg)" }}
                />
                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                  <button className="pmos-btn primary sm" onClick={addNote}>Add note</button>
                  <label className="pmos-btn sm" style={{ cursor: uploadingFile ? "wait" : "pointer", margin: 0 }}>
                    {uploadingFile ? "Uploading…" : "Upload note / file"}
                    <input
                      type="file"
                      accept=".txt,.md,.csv,.pdf,.docx,.png,.jpg,.jpeg,.webp,.xlsx,.xls"
                      style={{ display: "none" }}
                      disabled={uploadingFile}
                      onChange={handleUploadNoteFile}
                    />
                  </label>
                </div>
              </div>
            )}
            <hr className="pmos-divider" />
            <div className="pmos-field">
              <label>Completion Evidence (optional)</label>
              <div style={{ fontSize: 11, color: "var(--ink-soft)", marginBottom: 8 }}>
                Upload an image or PDF as proof a task was completed. Available on all tickets.
              </div>
              {canComment && (
                <div style={{ marginBottom: 10 }}>
                  <label className="pmos-btn sm" style={{ cursor: uploadingEvidence ? "wait" : "pointer", margin: 0 }}>
                    {uploadingEvidence ? "Uploading…" : "Upload image / PDF"}
                    <input
                      type="file"
                      accept="image/*,.pdf"
                      style={{ display: "none" }}
                      disabled={uploadingEvidence}
                      onChange={handleUploadEvidence}
                    />
                  </label>
                </div>
              )}
              {evidenceAttachments.length === 0 ? (
                <div className="pmos-note-empty">No completion evidence uploaded.</div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {evidenceAttachments.map(a => {
                    const stageLabel =
                      a.stage_index !== null && a.stage_index !== undefined
                        ? (stages?.[a.stage_index] ?? `Stage ${a.stage_index + 1}`)
                        : null;
                    return (
                      <div
                        key={a.id}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 10,
                          padding: 8,
                          border: "1px solid var(--line)",
                          borderRadius: 6,
                          fontSize: 12,
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0, flex: 1 }}>
                          <div style={{ width: 56, height: 56, borderRadius: 4, border: "1px solid var(--line)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 11, fontWeight: 700, color: "var(--ink-soft)", flexShrink: 0 }}>
                            {a.mime_type.startsWith("image/") ? "IMG" : "PDF"}
                          </div>
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div style={{ fontWeight: 500, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                              {a.file_name}
                            </div>
                            <div style={{ color: "var(--ink-soft)", fontSize: 11 }}>
                              {Math.max(1, Math.round(a.size / 1024))} KB
                              {stageLabel ? ` · ${stageLabel}` : ""}
                              {` · ${a.uploaded_by}`}
                            </div>
                          </div>
                        </div>
                        <div style={{ display: "flex", gap: 4, flexShrink: 0 }}>
                          <button type="button" className="pmos-btn sm" onClick={() => openAttachmentPreview(a)}>Preview</button>
                          {(canComment || canEdit || me?.role === "admin") && (
                            <button type="button" className="pmos-btn sm" onClick={() => deleteAttachment(a.id)}>Delete</button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
            {otherAttachments.length > 0 && (
              <>
                <hr className="pmos-divider" />
                <div className="pmos-field">
                  <label>Other Attachments</label>
                  {otherAttachments.length === 0 ? (
                    <div className="pmos-note-empty">No attachments uploaded.</div>
                  ) : (
                    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                      {otherAttachments.map(a => {
                    const stageLabel =
                      a.stage_index !== null && a.stage_index !== undefined
                        ? (stages?.[a.stage_index] ?? `Stage ${a.stage_index + 1}`)
                        : null;
                    return (
                      <div
                        key={a.id}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 8,
                          padding: "6px 8px",
                          border: "1px solid var(--line)",
                          borderRadius: 6,
                          fontSize: 12,
                        }}
                      >
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ fontWeight: 500, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            {a.file_name}
                          </div>
                          <div style={{ color: "var(--ink-soft)", fontSize: 11 }}>
                            {Math.max(1, Math.round(a.size / 1024))} KB
                            {stageLabel ? ` · ${stageLabel}` : ""}
                            {` · ${a.uploaded_by}`}
                          </div>
                        </div>
                        <div style={{ display: "flex", gap: 4, flexShrink: 0 }}>
                          <button type="button" className="pmos-btn sm" onClick={() => openAttachmentPreview(a)}>
                            View
                          </button>
                          {(canComment || canEdit || me?.role === "admin") && (
                            <button type="button" className="pmos-btn sm" onClick={() => deleteAttachment(a.id)}>
                              Delete
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
              </>
            )}
          </div>
        )}

        <div className="pmos-drawer-foot">
          {me?.role === "admin" && <button className="pmos-btn ghost-danger" onClick={deleteTicket}>Delete ticket</button>}
          <span className="mono" style={{ fontSize: 11, color: "var(--ink-soft)", marginLeft: "auto" }}>{age}d old</span>
          {canEdit && <button className="pmos-btn primary" onClick={save} disabled={saving}>{saving ? "Saving…" : "Save"}</button>}
        </div>
      </div>
      {previewAttachment && (
        <div className="pmos-modal-bg show" onClick={closeAttachmentPreview}>
          <div className="pmos-modal" style={{ maxWidth: 760, width: "92vw" }} onClick={e => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
              <h3 style={{ margin: 0, fontSize: 15, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {previewAttachment.attachment.file_name}
              </h3>
              <div style={{ display: "flex", gap: 8 }}>
                <a
                  className="pmos-btn sm"
                  href={previewAttachment.url}
                  download={previewAttachment.attachment.file_name}
                >
                  Download
                </a>
                <button type="button" className="pmos-btn sm" onClick={closeAttachmentPreview}>Close</button>
              </div>
            </div>
            {previewAttachment.attachment.mime_type.startsWith("image/") ? (
              <img
                src={previewAttachment.url}
                alt={previewAttachment.attachment.file_name}
                style={{ maxWidth: "100%", maxHeight: "70vh", display: "block", margin: "0 auto", borderRadius: 6 }}
              />
            ) : previewAttachment.attachment.mime_type === "application/pdf" ? (
              <iframe
                src={previewAttachment.url}
                title={previewAttachment.attachment.file_name}
                style={{ width: "100%", height: "70vh", border: "1px solid var(--line)", borderRadius: 6 }}
              />
            ) : (
              <p style={{ fontSize: 13, color: "var(--ink-soft)" }}>
                Inline preview is not available for this file type. Use <strong>Download</strong> above to open it.
              </p>
            )}
          </div>
        </div>
      )}
    </>
  );
}

/* ── Activity modal (notes + stage transitions) ── */
function ActivityModal({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const [activity, setActivity] = useState<ActivityItem[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setLoading(true);
      pmosApi.getActivity().then(setActivity).catch(() => {}).finally(() => setLoading(false));
    }
  }, [isOpen]);

  return (
    <div className={`pmos-modal-bg ${isOpen ? "show" : ""}`} onClick={onClose}>
      <div className="pmos-modal wide" onClick={e => e.stopPropagation()}>
        <h3>Recent activity</h3>
        <div style={{ display: "flex", flexDirection: "column", gap: 0, maxHeight: "60vh", overflowY: "auto" }}>
          {loading ? (
            <div className="pmos-note-empty" style={{ textAlign: "center", padding: 24 }}>Loading activity…</div>
          ) : activity.length === 0 ? (
            <div className="pmos-note-empty">No activity yet.</div>
          ) : activity.map((item, i) => {
            const isTransition = "type" in item && item.type === "stage_transition";
            const key = isTransition ? `t-${(item as any).ticket_id}-${i}` : (item as NoteActivity).id;
            const ticketTitle = (item as any).ticket_title || "";
            const pipelineLabel = (item as any).pipeline_label || "";
            return (
              <div key={key} className="pmos-activity-row">
                <Avatar name={item.author} size={26} />
                <div>
                  <div className="txt">
                    <b>{item.author}</b>
                    {isTransition
                      ? <> moved <em>{ticketTitle}</em> {item.text}</>
                      : <> left a note on <em>{ticketTitle}</em></>
                    }
                  </div>
                  <div className="meta">
                    <span>{fmtDate(item.created_at)}</span>
                    {pipelineLabel && <span>{pipelineLabel}</span>}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        <div className="pmos-modal-actions">
          <button className="pmos-btn" onClick={() => setActivity([])}>Clear</button>
          <button className="pmos-btn" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}

/* ── New ticket modal ── */
function NewTicketModal({ pipeline, stageIndex = 0, users, properties = [], onClose, onCreated }: {
  pipeline: Pipeline | null; stageIndex?: number; users: User[]; properties?: Property[]; onClose: () => void; onCreated: (t: Ticket) => void;
}) {
  const [title, setTitle] = useState("");
  const [taskDetails, setTaskDetails] = useState("");
  const [assignedTo, setAssignedTo] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [values, setValues] = useState<Record<string, any>>({});

  const fields = (pipeline?.ticket_fields ?? []).filter(f => !["task_description", "completion_summary"].includes(f.key));

  // Standard tag/priority, property, and unit are plain columns on a ticket,
  // so when an admin defines fields with those keys we store them there instead
  // of in `fields` (keeps SLA overdue + card chips working).
  const COLUMN_KEYS = ["property", "unit", "tag"];

  const create = async () => {
    if (!pipeline || !title.trim()) return;
    const { tag, property, unit, ...rest } = values;
    const payload: any = {
      title,
      task_details: taskDetails.trim() || undefined,
      assigned_to: assignedTo,
      pipeline_id: pipeline.id,
      stage_index: stageIndex,
      due_date: dueDate ? new Date(dueDate + 'T00:00:00.000Z').toISOString() : undefined,
    };
    if (tag) payload.tag = tag;
    if (property) payload.property = property;
    if (unit) payload.unit = unit;
    if (Object.keys(rest).length > 0) payload.fields = rest;
    try {
      const ticket = await pmosApi.createTicket(payload);
      onCreated(ticket);
      onClose();
    } catch (e: any) {
      toast.error(e.message || "Failed to create ticket");
    }
  };

  const setValue = (key: string, v: any) => setValues(prev => ({ ...prev, [key]: v }));

  const renderField = (f: PipelineField) => (
    <PipelineFieldInput
      key={f.key}
      field={f}
      value={values[f.key]}
      properties={properties}
      showRequiredMark
      onChange={v => setValue(f.key, v)}
      onPropertySelect={addr => setValue("property_address", addr)}
    />
  );

  if (!pipeline) return null;

  const isGeneralOps =
    pipeline.department?.name === "General Operations" ||
    ["utilities", "financial_ops", "taxes_compliance", "financing_banking", "general_admin"].includes(pipeline.id);
  const reqMark = isGeneralOps ? <span style={{ color: "#c00" }}>*</span> : null;

  return (
    <div className="pmos-modal-bg show" onClick={onClose}>
      <div className="pmos-modal" onClick={e => e.stopPropagation()}>
        <h3>New ticket</h3>
        <div className="pmos-field">
          <label>Title <span style={{ color: "#c00" }}>*</span></label>
          <input
            id="n-title"
            placeholder="e.g. Maplewood #5A — Jane Doe"
            value={title}
            onChange={e => setTitle(e.target.value)}
            autoFocus
          />
        </div>
        <div className="pmos-field">
          <label>Task Details</label>
          <textarea
            placeholder="What needs to be done on this task…"
            value={taskDetails}
            onChange={e => setTaskDetails(e.target.value)}
            style={{ width: "100%", minHeight: 90, fontSize: 13, padding: "7px 9px", border: "1px solid var(--line)", borderRadius: 6, background: "var(--bg)" }}
          />
          <div style={{ fontSize: 11, color: "var(--ink-soft)", marginTop: 4 }}>
            Instructions for the task. Notes added later are for the report and progress updates.
          </div>
        </div>

        {fields.map(f => renderField(f))}

        <div className="pmos-field">
          <label>Assigned To {reqMark}</label>
          <select value={assignedTo} onChange={e => setAssignedTo(e.target.value)}>
            <option value="">—</option>
            {users.map(u => <option key={u.id} value={u.display_name}>{u.display_name}</option>)}
          </select>
        </div>
        <div className="pmos-field">
          <label>Due by {reqMark}</label>
          <input type="date" value={dueDate} onChange={e => setDueDate(e.target.value)} />
        </div>
        <div className="pmos-field">
          <label>Starting stage</label>
          <input value={(pipeline.stages as string[])[stageIndex] || ""} disabled />
        </div>
        <div className="pmos-modal-actions">
          <button className="pmos-btn" onClick={onClose}>Cancel</button>
          <button className="pmos-btn primary" onClick={create}>Create ticket</button>
        </div>
      </div>
    </div>
  );
}

/* ═══════════════════════════════════
   Board page (main app view)
═══════════════════════════════════ */
export const Board: React.FC = () => {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [activePipelineId, setActivePipelineId] = useState<string | null>(null);
  const [activeDeptId, setActiveDeptId] = useState<string | null>(null);
  const [activeView, setActiveView] = useState<"board" | "history">("board");
  const [filterMine, setFilterMine] = useState(false);
  const [savedView, setSavedView] = useState<SavedViewId>("all");
  const [openTicket, setOpenTicket] = useState<Ticket | null>(null);
  const [showActivity, setShowActivity] = useState(false);
  const [showNewTicket, setShowNewTicket] = useState(false);
  const [newTicketStage, setNewTicketStage] = useState(0);
  const [pipelineCounts, setPipelineCounts] = useState<Record<string, number>>({});
  const [properties, setProperties] = useState<Property[]>([]);

  useEffect(() => {
    pmosApi.getClientProperties().then(setProperties).catch(() => {});
  }, []);

  const { data: me } = useMe();
  const { data: allPipelines = [] } = usePipelines();
  const { data: departments = [] } = useDepartments();
  const { data: tickets = [], isLoading: ticketsLoading } = useTickets(activePipelineId, filterMine);

  // RBAC: filter pipelines based on role and staff type permissions.
  // Team leads see the full department/pipeline navigation like an admin
  // (tickets remain scoped to their team on the server).
  const isPrivileged = me?.role === "admin" || me?.role === "team_lead";
  const isTeamLead = me?.role === "team_lead";

  // A Team Lead's board scope = the union of their team members' staff type scopes.
  // Empty allowed lists on a staff type mean unrestricted, so one unrestricted
  // member makes the whole team's scope unrestricted.
  const leadScope = React.useMemo(() => {
    if (!isTeamLead) return null;
    const members = me?.team?.members ?? [];
    const unrestricted = members.some(m =>
      (m.staff_type?.allowed_departments ?? []).length === 0
      && (m.staff_type?.allowed_pipelines ?? []).length === 0
    );
    const allowedDepartments: string[] = [];
    const allowedPipelines: string[] = [];
    for (const m of members) {
      for (const d of (m.staff_type?.allowed_departments ?? [])) {
        if (!allowedDepartments.includes(d)) allowedDepartments.push(d);
      }
      for (const p of (m.staff_type?.allowed_pipelines ?? [])) {
        if (!allowedPipelines.includes(p)) allowedPipelines.push(p);
      }
    }
    return { unrestricted, allowedDepartments, allowedPipelines };
  }, [isTeamLead, me?.team?.members]);

  const visiblePipelines = React.useMemo(() => {
    if (!me) return allPipelines;
    if (isPrivileged) return allPipelines;
    if (isTeamLead) {
      if (!leadScope || leadScope.unrestricted) return allPipelines;
      return allPipelines.filter(p => {
        const inDept = leadScope.allowedDepartments.length === 0 || leadScope.allowedDepartments.includes(p.department_id);
        const inPipeline = leadScope.allowedPipelines.length === 0 || leadScope.allowedPipelines.includes(p.id);
        return inDept && inPipeline;
      });
    }
    const allowedPipelines = me.staff_type?.allowed_pipelines ?? [];
    const allowedDepts = me.staff_type?.allowed_departments ?? [];
    if (allowedPipelines.length === 0 && allowedDepts.length === 0) return allPipelines;
    return allPipelines.filter(p => {
      const inDept = allowedDepts.length === 0 || allowedDepts.includes(p.department_id);
      const inPipeline = allowedPipelines.length === 0 || allowedPipelines.includes(p.id);
      return inDept && inPipeline;
    });
  }, [allPipelines, me, isPrivileged, isTeamLead, leadScope]);

  // Departments shown as tabs.
  // - Admin: every department, including ones without pipelines.
  // - Team Lead: departments covered by their team's combined staff type scope.
  // - Staff: only their allowed departments.
  const visibleDepts = React.useMemo(() => {
    if (isPrivileged) return departments;
    if (isTeamLead) {
      if (!leadScope || leadScope.unrestricted) return departments;
      if (leadScope.allowedDepartments.length === 0) return departments;
      return departments.filter(d => leadScope.allowedDepartments.includes(d.id));
    }
    const allowedDepts = me?.staff_type?.allowed_departments ?? [];
    if (allowedDepts.length === 0) return departments;
    return departments.filter(d => allowedDepts.includes(d.id));
  }, [departments, me, isPrivileged, isTeamLead, leadScope]);

  // PIPELINE_IDS:
  //  Any department tab, see that dept's pipelines.
  //  "all" (or none selected), see every visible pipeline across departments.
  const ALL_DEPTS = "all";
  const effectiveDeptId = activeDeptId ?? ALL_DEPTS;
  const pipelines = React.useMemo(() =>
    effectiveDeptId === ALL_DEPTS
      ? visiblePipelines
      : visiblePipelines.filter(p => p.department_id === effectiveDeptId),
  [visiblePipelines, effectiveDeptId]);

  // Persist per-pipeline ticket counts across tab switches
  useEffect(() => {
    if (activePipelineId) {
      setPipelineCounts(prev => ({ ...prev, [activePipelineId]: tickets.length }));
    }
  }, [activePipelineId, tickets.length]);

  // Pre-fetch ticket counts for all pipelines on mount so tab badges populate
  useEffect(() => {
    if (pipelines.length > 0) {
      pipelines.forEach(p => {
        qc.prefetchQuery({
          queryKey: QUERY_KEYS.tickets(p.id, false),
          queryFn: () => pmosApi.getTickets(p.id, false),
          staleTime: 30 * 1000,
        }).then(() => {
          const data = qc.getQueryData<Ticket[]>(QUERY_KEYS.tickets(p.id, false));
          if (data) setPipelineCounts(prev => ({ ...prev, [p.id]: data.length }));
        }).catch(() => {});
      });
    }
  }, [pipelines, qc]);
  const { data: users = [] } = useUsers();

  const activePipeline = pipelines.find(p => p.id === activePipelineId) ?? null;

  const refreshTickets = useCallback(() => {
    if (activePipelineId) qc.invalidateQueries({ queryKey: QUERY_KEYS.tickets(activePipelineId, filterMine) });
  }, [activePipelineId, filterMine, qc]);

  // Expose refresh globally so TicketDrawer can trigger it
  useEffect(() => {
    (window as any).__pmos_refresh = refreshTickets;
    return () => { delete (window as any).__pmos_refresh; };
  }, [refreshTickets]);

  // Auth guard
  useEffect(() => {
    const token = localStorage.getItem("token");
    if (!token) navigate("/login");
  }, [navigate]);

  // Auto-select "All" departments tab on first load so every pipeline is visible
  useEffect(() => {
    if (!activeDeptId && visibleDepts.length >= 0) {
      setActiveDeptId(null); // null = "All" (shows every pipeline)
    }
  }, [visibleDepts, activeDeptId]);

  // Auto-select first pipeline in active dept
  useEffect(() => {
    if (pipelines.length > 0 && !activePipelineId) {
      setActivePipelineId(pipelines[0].id);
    } else if (pipelines.length > 0 && !pipelines.find(p => p.id === activePipelineId)) {
      // Selected pipeline not in this dept anymore, reset
      setActivePipelineId(pipelines[0].id);
    }
  }, [pipelines, activePipelineId]);

  const getTicketsKey = () => activePipelineId ? QUERY_KEYS.tickets(activePipelineId, filterMine) : [];

  const handleTicketDeleted = (id: string) => {
    qc.setQueryData<Ticket[]>(getTicketsKey(), prev => prev?.filter(t => t.id !== id) ?? []);
  };
  const handleTicketCreated = (t: Ticket) => {
    qc.setQueryData<Ticket[]>(getTicketsKey(), prev => prev ? [...prev, t] : [t]);
  };

  const logout = () => {
    localStorage.removeItem("token");
    localStorage.removeItem("pmos_user");
    navigate("/login");
  };

  const handleDragEnd = async (result: DropResult) => {
    const canChangeStatus = me?.role === "admin" || me?.role === "team_lead" || me?.staff_type?.permissions?.includes("change_status");
    if (!canChangeStatus) {
      toast.error("You don't have permission to change ticket status.");
      return;
    }

    if (!result.destination || !activePipeline) return;
    const sourceStage = parseInt(result.source.droppableId, 10);
    const destStage = parseInt(result.destination.droppableId, 10);
    if (sourceStage === destStage) return;

    const ticketId = result.draggableId;
    const stages = activePipeline.stages as string[];
    if (destStage < 0 || destStage >= stages.length) return;

    // Optimistic update
    qc.setQueryData<Ticket[]>(getTicketsKey(), prev =>
      prev?.map(t => t.id === ticketId ? { ...t, stage_index: destStage } : t) ?? []
    );

    try {
      await pmosApi.updateTicket(ticketId, { stage_index: destStage });
      refreshTickets();
    } catch (e: any) {
      toast.error(e.message || "Stage update failed");
      refreshTickets();
    }
  };

  const stages = activePipeline ? (activePipeline.stages as string[]) : [];
  const tagOpts = activePipeline ? (activePipeline.tag_field as any)?.options ?? [] : [];
  const slaNoteText = tagOpts.map((o: any) => `${o.name} ${o.slaDays}d`).join(' · ');

  const visibleTickets = React.useMemo(
    () => filterTicketsBySavedView(tickets, savedView, activePipeline, me?.display_name),
    [tickets, savedView, activePipeline, me?.display_name]
  );

  const completedTickets = tickets.filter(t => t.completed_at);

  const open = visibleTickets.filter(t => !t.completed_at).length;
  const overdue = visibleTickets.filter(t => isTicketOverdue(t, tagOpts)).length;

  if (!me) return null;

  const sw = avatarSwatch(me.display_name);
  const canCreate = me?.role === "admin" || me?.role === "team_lead" || me?.staff_type?.permissions?.includes("create");

  return (
    <div id="pmos-root">
      {/* ── Top bar ── */}
      <div className="pmos-topbar">
        <div className="pmos-title-row">
          <div className="pmos-title">AB Investment Groups</div>
          <div className="pmos-nav-links">
            <Link to="/operations-dashboard" className="pmos-btn sm">Operations Overview</Link>
            <Link to="/history" className="pmos-btn sm">History</Link>
            <Link to="/directory" className="pmos-btn sm">Directory</Link>
            <Link to="/dashboard" className="pmos-btn sm">Knowledge Base</Link>
          </div>
          <div className="pmos-right-cluster">
            <div className="pmos-actions">
              <AnnouncementsBell />
              <button className="pmos-btn" onClick={() => setShowActivity(true)}>Activity</button>
              {me.role === "admin" && (
                <button className="pmos-btn" onClick={() => navigate("/admin")}>Admin settings</button>
              )}
              {me.role === "team_lead" && (
                <button className="pmos-btn" onClick={() => navigate("/admin")}>Post announcement</button>
              )}
              {canCreate && <button className="pmos-btn primary" onClick={() => { setNewTicketStage(0); setShowNewTicket(true); }}>+ New ticket</button>}
            </div>
            <div className="pmos-user-pill">
              <span className="pmos-avatar" style={{ width: 26, height: 26, fontSize: 11, background: sw.color }}>
                {initials(me.display_name)}
              </span>
              <span className="name">{me.display_name}</span>
              <span className={`pmos-role-badge ${me.role}`}>{me.role}</span>
            </div>
            <button className="pmos-btn sm" onClick={logout}>Log out</button>
          </div>
        </div>
        {/* Department tabs */}
        <div className="pmos-dept-tabs">
          <div
            className={`pmos-dept-tab ${activeDeptId === null ? "active" : ""}`}
            onClick={() => {
              setActiveDeptId(null);
              setActivePipelineId(visiblePipelines[0]?.id ?? null);
            }}
          >
            All
          </div>
          {visibleDepts.map(dept => (
            <div
              key={dept.id}
              className={`pmos-dept-tab ${dept.id === activeDeptId ? "active" : ""}`}
              onClick={() => {
                setActiveDeptId(dept.id);
                const firstPipe = visiblePipelines.find(p => p.department_id === dept.id);
                if (firstPipe) setActivePipelineId(firstPipe.id);
              }}
            >
              {dept.name}
            </div>
          ))}
        </div>
        {/* Pipeline tabs (filtered by active dept, or all when "All" is selected) */}
        <div className="pmos-tabs">
          {pipelines.map(p => {
            const count = p.id === activePipelineId ? tickets.length : (pipelineCounts[p.id] ?? 0);
            return (
              <div
                key={p.id}
                className={`pmos-tab ${p.id === activePipelineId ? "active" : ""}`}
                onClick={() => setActivePipelineId(p.id)}
              >
                <span>{p.code} · {p.label}</span>
                <span className="count mono">{count}</span>
              </div>
            );
          })}
          {pipelines.length === 0 && activeDeptId && (
            <div className="pmos-tab" style={{ opacity: 0.5, cursor: "default", fontStyle: "italic" }}>
              No pipelines in this department
            </div>
          )}
        </div>
      </div>

      {/* ── Sub bar ── */}
      <div className="pmos-subbar">
        <div className="pmos-segment">
          <button
            className={`pmos-seg-btn ${activeView === "board" ? "active" : ""}`}
            onClick={() => setActiveView("board")}
          >Board</button>
          <button
            className={`pmos-seg-btn ${activeView === "history" ? "active" : ""}`}
            onClick={() => setActiveView("history")}
          >History</button>
        </div>
        <div className="pmos-kpi">
          <div className="stat"><b>{open}</b> active</div>
          <div className="stat"><b>{Math.round(open ? visibleTickets.reduce((sum, t) => sum + ageDays(t.stage_entered_at), 0) / open : 0)}d</b> avg age</div>
          <div className={`stat ${overdue > 0 ? "overdue" : ""}`}><b>{overdue}</b> overdue</div>
          <div className="stat"><b>{completedTickets.length}</b> done</div>
        </div>
        <div className="pmos-filter" style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <select
            aria-label="Saved Views"
            value={savedView}
            onChange={e => {
              const next = e.target.value as SavedViewId;
              setSavedView(next);
              setFilterMine(next === "my_tasks");
            }}
          >
            {SAVED_VIEWS.map(v => (
              <option key={v.id} value={v.id}>{v.label}</option>
            ))}
          </select>
        </div>
      </div>
      {activePipeline && slaNoteText && (
        <div className="pmos-sla-note">SLA — {slaNoteText}</div>
      )}

      {/* ── Board / History ── */}
      <div className="pmos-board-wrap">
        {activeView === "board" ? (
          ticketsLoading ? (
            <div className="pmos-empty">Loading tickets…</div>
          ) : !activePipeline ? (
            <div className="pmos-empty">No pipeline selected.</div>
          ) : stages.length === 0 ? (
            <div className="pmos-empty">No stages defined.</div>
          ) : (savedView === "by_employee" || savedView === "by_property") ? (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: 14, padding: 16 }}>
              {groupTickets(visibleTickets, savedView).length === 0 ? (
                <div className="pmos-empty">No open tickets match this view.</div>
              ) : groupTickets(visibleTickets, savedView).map(g => (
                <div key={g.group} className="pmos-col" style={{ minWidth: 0 }}>
                  <div className="pmos-col-head">
                    <span>{g.group}</span>
                    <span className="count mono">{g.items.length}</span>
                  </div>
                  <div className="pmos-col-body">
                    {g.items.map(t => (
                      <div key={t.id} className="pmos-card" onClick={() => setOpenTicket(t)} style={{ cursor: "pointer" }}>
                        <div className="pmos-card-title">{t.title}</div>
                        <div className="pmos-card-sub">
                          {t.property || "—"} · {stages[t.stage_index] ?? `Stage ${t.stage_index + 1}`}
                        </div>
                        <div className="pmos-card-foot">
                          {t.tag && <span className="pmos-chip">{t.tag}</span>}
                          {t.due_date && <span className="mono" style={{ fontSize: 11 }}>{fmtDate(t.due_date)}</span>}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <DragDropContext onDragEnd={handleDragEnd}>
              <div className="pmos-board">
                {stages.map((stage, i) => (
                  <BoardColumn
                    key={i}
                    pipeline={activePipeline}
                    stage={stage}
                    stageIndex={i}
                    tickets={visibleTickets.filter(t =>
                      t.stage_index === i && (savedView === "completed_month" ? true : !t.completed_at)
                    )}
                    onOpen={setOpenTicket}
                    onAddTicket={() => { 
                      if (!canCreate) { toast.error("No permission to create tickets"); return; }
                      setNewTicketStage(i); setShowNewTicket(true); 
                    }}
                  />
                ))}
              </div>
            </DragDropContext>
          )
        ) : (
          <div className="pmos-history-wrap">
            <table className="pmos-history-table">
              <thead>
                <tr>
                  <th>Ticket</th>
                  <th>Property</th>
                  <th>Tag</th>
                  <th>Assigned</th>
                  <th>Completed</th>
                </tr>
              </thead>
              <tbody>
                {completedTickets.length === 0 ? (
                  <tr><td colSpan={5} style={{ textAlign: "center", color: "var(--ink-soft)", fontStyle: "italic" }}>No completed tickets.</td></tr>
                ) : (
                  completedTickets.map(t => (
                    <tr key={t.id} onClick={() => setOpenTicket(t)} style={{ cursor: "pointer" }}>
                      <td>{t.title}</td>
                      <td>{[t.property, t.unit].filter(Boolean).join(" · ")}</td>
                      <td>{t.tag ?? "—"}</td>
                      <td>{t.assigned_to ?? "—"}</td>
                      <td>{t.completed_at ? fmtDate(t.completed_at) : "—"}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ── Modals & Drawer ── */}
      <TicketDrawer
        ticket={openTicket}
        pipeline={activePipeline}
        users={users}
        properties={properties}
        me={me}
        onClose={() => setOpenTicket(null)}
        onDeleted={handleTicketDeleted}
      />
      {showActivity && <ActivityModal isOpen={showActivity} onClose={() => setShowActivity(false)} />}
      {showNewTicket && (
        <NewTicketModal
          pipeline={activePipeline}
          stageIndex={newTicketStage}
          users={users}
          properties={properties}
          onClose={() => setShowNewTicket(false)}
          onCreated={handleTicketCreated}
        />
      )}
    </div>
  );
};
