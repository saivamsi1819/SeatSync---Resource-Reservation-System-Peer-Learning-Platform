import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Calendar,
  CheckCircle,
  Clock,
  Plus,
  Trash2,
  Wrench,
} from 'lucide-react';
import { adminApi, type MaintenanceWindow, type Resource } from '../../lib/api';
import { formatLongDate, formatTime } from '../../lib/time';

export function AdminMaintenancePage() {
  const [items, setItems] = useState<MaintenanceWindow[]>([]);
  const [resources, setResources] = useState<Resource[]>([]);
  const [loading, setLoading] = useState(true);
  const [openCreate, setOpenCreate] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [form, setForm] = useState({
    resourceId: '',
    startTime: '',
    endTime: '',
    reason: '',
  });

  // Cancel Maintenance Confirmation Modal
  const [cancellingMaintenance, setCancellingMaintenance] = useState<MaintenanceWindow | null>(null);
  const [cancelling, setCancelling] = useState(false);

  const loadData = useCallback(async () => {
    try {
      setError(null);
      const [maint, resList] = await Promise.all([adminApi.maintenance(), adminApi.resources()]);
      setItems(maint);
      setResources(resList);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load maintenance schedules.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      const res = await adminApi.createMaintenance({
        resourceId: Number(form.resourceId),
        startTime: new Date(form.startTime).toISOString(),
        endTime: new Date(form.endTime).toISOString(),
        reason: form.reason.trim(),
      });
      setOpenCreate(false);
      setNotice(
        res.data?.cancelledBookings && res.data.cancelledBookings > 0
          ? `Maintenance window scheduled. ${res.data.cancelledBookings} overlapping student booking(s) were automatically cancelled.`
          : 'Maintenance window scheduled successfully.'
      );
      setForm({ resourceId: '', startTime: '', endTime: '', reason: '' });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not schedule maintenance window.');
    }
  };

  const handleConfirmCancel = async () => {
    if (!cancellingMaintenance) return;
    setCancelling(true);
    setError(null);
    setNotice(null);
    try {
      await adminApi.deleteMaintenance(cancellingMaintenance.maintenanceId);
      setNotice(
        `Maintenance window for “${cancellingMaintenance.resourceCode || `Resource ${cancellingMaintenance.resourceId}`}” was cancelled. Facility availability is now restored.`
      );
      setCancellingMaintenance(null);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not cancel maintenance window.');
    } finally {
      setCancelling(false);
    }
  };

  return (
    <div className="admin-page">
      <header className="page-head">
        <div>
          <p className="eyebrow">Facility Protection</p>
          <h1>Resource Maintenance</h1>
          <p className="page-lede">
            Maintenance windows hold priority over campus reservations and prevent double-booking during repairs,
            inspections, or software upgrades.
          </p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => setOpenCreate(true)}>
          <Plus size={16} /> Schedule maintenance
        </button>
      </header>

      {notice && (
        <div className="alert alert-success">
          <CheckCircle size={16} /> {notice}
        </div>
      )}
      {error && (
        <div className="alert alert-error">
          <AlertCircle size={16} /> {error}
        </div>
      )}

      {loading ? (
        <div className="detail-loading">
          <span className="spinner" /> Loading maintenance windows…
        </div>
      ) : items.length === 0 ? (
        <div className="empty-state">
          <h2>No maintenance windows scheduled</h2>
          <p>All facilities are operational and available for normal booking slots.</p>
        </div>
      ) : (
        <div className="admin-table-wrapper">
          <table className="admin-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Resource</th>
                <th>Start (IST)</th>
                <th>End (IST)</th>
                <th>Reason &amp; Scope</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {items.map((m) => {
                const isPast = new Date(m.endTime) < new Date();
                const isCurrent = new Date(m.startTime) <= new Date() && new Date(m.endTime) >= new Date();

                return (
                  <tr key={m.maintenanceId}>
                    <td>#{m.maintenanceId}</td>
                    <td>
                      <span className="mono-val">{m.resourceCode || `Resource ${m.resourceId}`}</span>
                      {m.resourceName && (
                        <div style={{ fontSize: '11px', color: 'var(--muted)' }}>{m.resourceName}</div>
                      )}
                    </td>
                    <td>
                      <div>{formatLongDate(m.startTime)}</div>
                      <div style={{ fontSize: '11px', color: 'var(--muted)' }}>{formatTime(m.startTime)} IST</div>
                    </td>
                    <td>
                      <div>{formatLongDate(m.endTime)}</div>
                      <div style={{ fontSize: '11px', color: 'var(--muted)' }}>{formatTime(m.endTime)} IST</div>
                    </td>
                    <td>
                      <strong>{m.reason}</strong>
                    </td>
                    <td>
                      <span
                        className={`chip ${
                          isCurrent ? 'chip-amber' : isPast ? 'chip-muted' : 'chip-success'
                        }`}
                      >
                        {isCurrent ? 'In progress' : isPast ? 'Completed' : 'Scheduled'}
                      </span>
                    </td>
                    <td>
                      {!isPast && (
                        <button
                          type="button"
                          className="btn btn-outline btn-small"
                          onClick={() => setCancellingMaintenance(m)}
                        >
                          <Trash2 size={13} /> Remove
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Schedule Modal */}
      {openCreate && (
        <div className="modal-backdrop">
          <form className="modal" onSubmit={handleCreate}>
            <div className="modal-head">
              <div>
                <p className="eyebrow">Preventive Service</p>
                <h2>Schedule Maintenance</h2>
              </div>
            </div>

            <label className="field">
              <span>Target facility</span>
              <select
                className="input"
                required
                value={form.resourceId}
                onChange={(e) => setForm({ ...form, resourceId: e.target.value })}
              >
                <option value="">Select a room or lab</option>
                {resources.map((r) => (
                  <option key={r.resourceId} value={r.resourceId}>
                    {r.code} — {r.name} ({r.kind})
                  </option>
                ))}
              </select>
            </label>

            <label className="field">
              <span>Start time (IST)</span>
              <input
                className="input"
                type="datetime-local"
                required
                value={form.startTime}
                onChange={(e) => setForm({ ...form, startTime: e.target.value })}
              />
            </label>

            <label className="field">
              <span>End time (IST)</span>
              <input
                className="input"
                type="datetime-local"
                required
                value={form.endTime}
                onChange={(e) => setForm({ ...form, endTime: e.target.value })}
              />
            </label>

            <label className="field">
              <span>Reason &amp; Work Description (min 10 characters)</span>
              <textarea
                className="input textarea"
                rows={3}
                required
                placeholder="e.g. Projector replacement and operating system updates across workstation cluster..."
                value={form.reason}
                onChange={(e) => setForm({ ...form, reason: e.target.value })}
              />
            </label>

            <div className="modal-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setOpenCreate(false)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary">
                Confirm schedule
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Cancel Maintenance Confirmation Modal */}
      {cancellingMaintenance && (
        <div className="modal-backdrop" onClick={() => setCancellingMaintenance(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <div>
                <p className="eyebrow" style={{ color: 'var(--clay)' }}>
                  Dangerous Action
                </p>
                <h2>Cancel Maintenance Window</h2>
              </div>
            </div>

            <p className="modal-text">
              Are you sure you want to cancel the maintenance window for{' '}
              <strong>{cancellingMaintenance.resourceCode || `Resource #${cancellingMaintenance.resourceId}`}</strong>
              {cancellingMaintenance.resourceName && ` (${cancellingMaintenance.resourceName})`}?
            </p>

            <div className="alert alert-amber" style={{ margin: '16px 0' }}>
              <AlertTriangle size={16} />
              <div>
                <strong>Facility availability:</strong> Removing this maintenance window will restore general
                booking availability for this resource during this time slot.
              </div>
            </div>

            <div className="modal-actions">
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setCancellingMaintenance(null)}
                disabled={cancelling}
              >
                Keep Maintenance
              </button>
              <button
                type="button"
                className="btn btn-primary"
                style={{ background: 'var(--clay)', borderColor: 'var(--clay)' }}
                onClick={handleConfirmCancel}
                disabled={cancelling}
              >
                {cancelling ? 'Removing…' : 'Confirm Remove'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

