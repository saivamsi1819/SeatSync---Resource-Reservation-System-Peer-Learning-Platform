import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Box,
  CheckCircle,
  Edit2,
  Layers,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Wrench,
} from 'lucide-react';
import {
  adminApi,
  type AdminEquipmentLoan,
  type Equipment,
} from '../../lib/api';
import { formatLongDate, formatTime } from '../../lib/time';

export function AdminEquipmentPage() {
  const [items, setItems] = useState<Equipment[]>([]);
  const [loans, setLoans] = useState<AdminEquipmentLoan[]>([]);
  const [tab, setTab] = useState<'inventory' | 'loans'>('inventory');
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Add Equipment Modal
  const [openAdd, setOpenAdd] = useState(false);
  const [addForm, setAddForm] = useState({
    name: '',
    category: 'electronics',
    description: '',
    totalQuantity: '10',
  });

  // Edit Stock Modal
  const [editingItem, setEditingItem] = useState<Equipment | null>(null);
  const [editTotal, setEditTotal] = useState('');
  const [editActive, setEditActive] = useState(true);

  // Delete Equipment Modal
  const [deletingItem, setDeletingItem] = useState<Equipment | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadData = useCallback(async () => {
    try {
      setError(null);
      const [allEquip, allLoans] = await Promise.all([adminApi.equipment(), adminApi.loans()]);
      setItems(allEquip);
      setLoans(allLoans);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load equipment inventory.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      await adminApi.createEquipment({
        name: addForm.name.trim(),
        category: addForm.category.trim(),
        description: addForm.description.trim(),
        totalQuantity: Number(addForm.totalQuantity),
      });
      setOpenAdd(false);
      setNotice(`Added “${addForm.name}” to equipment inventory.`);
      setAddForm({ name: '', category: 'electronics', description: '', totalQuantity: '10' });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add equipment.');
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem) return;
    setError(null);
    setNotice(null);
    try {
      await adminApi.updateEquipment(editingItem.equipmentId, {
        totalQuantity: Number(editTotal),
        isActive: editActive,
      });
      setEditingItem(null);
      setNotice(`Updated stock for “${editingItem.name}”.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update equipment stock.');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingItem) return;
    setDeleting(true);
    setError(null);
    setNotice(null);
    try {
      await adminApi.deleteEquipment(deletingItem.equipmentId);
      setNotice(`Removed “${deletingItem.name}” from equipment inventory.`);
      setDeletingItem(null);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete equipment.');
    } finally {
      setDeleting(false);
    }
  };

  const filteredItems = items.filter(
    (i) =>
      i.name.toLowerCase().includes(search.toLowerCase()) ||
      i.category.toLowerCase().includes(search.toLowerCase())
  );

  const filteredLoans = loans.filter(
    (l) =>
      l.equipmentName.toLowerCase().includes(search.toLowerCase()) ||
      l.borrowerName.toLowerCase().includes(search.toLowerCase()) ||
      l.borrowerRoll.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="admin-page">
      <header className="page-head">
        <div>
          <p className="eyebrow">Inventory &amp; Asset Management</p>
          <h1>Equipment &amp; Campus Loans</h1>
          <p className="page-lede">
            Track hardware stock quantities, active loans, and overdue equipment across workshop and electronics desks.
          </p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => setOpenAdd(true)}>
          <Plus size={16} /> New equipment item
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

      {/* Tabs */}
      <div className="tab-pill-bar">
        <button
          type="button"
          className={`tab-pill ${tab === 'inventory' ? 'active' : ''}`}
          onClick={() => setTab('inventory')}
        >
          <Layers size={13} style={{ display: 'inline', marginRight: 4 }} /> Inventory Items ({items.length})
        </button>
        <button
          type="button"
          className={`tab-pill ${tab === 'loans' ? 'active' : ''}`}
          onClick={() => setTab('loans')}
        >
          <Wrench size={13} style={{ display: 'inline', marginRight: 4 }} /> All Campus Loans ({loans.length})
        </button>
      </div>

      <div className="filter-bar">
        <label className="filter-search">
          <Search size={16} />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              tab === 'inventory' ? 'Search items or category…' : 'Search loans by student roll, name, or item…'
            }
          />
        </label>
      </div>

      {loading ? (
        <div className="detail-loading">
          <span className="spinner" /> Loading equipment desk data…
        </div>
      ) : tab === 'inventory' ? (
        <div className="admin-table-wrapper">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Item</th>
                <th>Category</th>
                <th>Total Stock</th>
                <th>Available</th>
                <th>On Loan</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {filteredItems.map((i) => {
                const onLoan = i.totalQuantity - i.availableQuantity;
                return (
                  <tr key={i.equipmentId}>
                    <td>
                      <strong>{i.name}</strong>
                      <div style={{ fontSize: '11px', color: 'var(--muted)' }}>{i.description}</div>
                    </td>
                    <td>
                      <span className="mono-label">{i.category}</span>
                    </td>
                    <td>{i.totalQuantity} units</td>
                    <td>
                      <span
                        className={`chip ${i.availableQuantity > 0 ? 'chip-success' : 'chip-muted'}`}
                      >
                        {i.availableQuantity} available
                      </span>
                    </td>
                    <td>{onLoan} out</td>
                    <td>
                      <span className={`chip ${i.isActive ? 'chip-success' : 'chip-muted'}`}>
                        {i.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td>
                      <div className="inline-actions" style={{ margin: 0 }}>
                        <button
                          type="button"
                          className="btn btn-outline btn-small"
                          onClick={() => {
                            setEditingItem(i);
                            setEditTotal(String(i.totalQuantity));
                            setEditActive(i.isActive);
                          }}
                        >
                          <Edit2 size={13} /> Edit stock
                        </button>
                        <button
                          type="button"
                          className="btn btn-outline btn-small"
                          style={{ color: 'var(--clay)', borderColor: 'var(--clay)' }}
                          onClick={() => setDeletingItem(i)}
                          title={onLoan > 0 ? `Cannot delete: ${onLoan} item(s) currently on loan` : 'Remove equipment'}
                        >
                          <Trash2 size={13} /> Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="admin-table-wrapper">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Loan ID</th>
                <th>Item</th>
                <th>Borrower</th>
                <th>Qty</th>
                <th>Purpose</th>
                <th>Borrowed At</th>
                <th>Due Date (IST)</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {filteredLoans.map((l) => (
                <tr key={l.loanId}>
                  <td>#{l.loanId}</td>
                  <td>
                    <strong>{l.equipmentName}</strong>
                    <div className="mono-label">{l.category}</div>
                  </td>
                  <td>
                    <div>{l.borrowerName}</div>
                    <span className="mono-val">{l.borrowerRoll}</span>
                  </td>
                  <td>{l.quantity}</td>
                  <td style={{ maxWidth: '240px' }}>{l.purpose}</td>
                  <td>
                    {formatLongDate(l.borrowedAt)} · {formatTime(l.borrowedAt)}
                  </td>
                  <td>
                    <div>{formatLongDate(l.dueAt)}</div>
                    <div style={{ fontSize: '11px', color: 'var(--muted)' }}>{formatTime(l.dueAt)}</div>
                  </td>
                  <td>
                    <span
                      className={`status status-${
                        l.status === 'overdue'
                          ? 'cancelled'
                          : l.status === 'returned'
                            ? 'completed'
                            : 'confirmed'
                      }`}
                    >
                      {l.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Add Modal */}
      {openAdd && (
        <div className="modal-backdrop">
          <form className="modal" onSubmit={handleAdd}>
            <div className="modal-head">
              <div>
                <p className="eyebrow">Inventory Item</p>
                <h2>Register Equipment</h2>
              </div>
            </div>

            <label className="field">
              <span>Item name</span>
              <input
                className="input"
                required
                placeholder="e.g. Oscilloscope 50MHz"
                value={addForm.name}
                onChange={(e) => setAddForm({ ...addForm, name: e.target.value })}
              />
            </label>

            <label className="field">
              <span>Category</span>
              <select
                className="input"
                value={addForm.category}
                onChange={(e) => setAddForm({ ...addForm, category: e.target.value })}
              >
                <option value="electronics">Electronics</option>
                <option value="mechanical">Mechanical</option>
                <option value="robotics">Robotics</option>
                <option value="computing">Computing</option>
              </select>
            </label>

            <label className="field">
              <span>Initial total quantity</span>
              <input
                className="input"
                type="number"
                min="1"
                max="1000"
                required
                value={addForm.totalQuantity}
                onChange={(e) => setAddForm({ ...addForm, totalQuantity: e.target.value })}
              />
            </label>

            <label className="field">
              <span>Description (min 10 characters)</span>
              <textarea
                className="input textarea"
                rows={3}
                required
                placeholder="Specifications, model number, lab restrictions..."
                value={addForm.description}
                onChange={(e) => setAddForm({ ...addForm, description: e.target.value })}
              />
            </label>

            <div className="modal-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setOpenAdd(false)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary">
                Add to catalogue
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Modal */}
      {editingItem && (
        <div className="modal-backdrop">
          <form className="modal" onSubmit={handleSaveEdit}>
            <div className="modal-head">
              <div>
                <p className="eyebrow">Adjust Stock</p>
                <h2>{editingItem.name}</h2>
              </div>
            </div>

            <label className="field">
              <span>Total inventory quantity</span>
              <input
                className="input"
                type="number"
                min="1"
                max="2000"
                required
                value={editTotal}
                onChange={(e) => setEditTotal(e.target.value)}
              />
            </label>

            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', margin: '14px 0' }}>
              <input
                type="checkbox"
                checked={editActive}
                onChange={(e) => setEditActive(e.target.checked)}
              />
              <span>Available for student borrowing</span>
            </label>

            <div className="modal-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setEditingItem(null)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary">
                Save stock
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deletingItem && (
        <div className="modal-backdrop" onClick={() => setDeletingItem(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <div>
                <p className="eyebrow" style={{ color: 'var(--clay)' }}>
                  Dangerous Action
                </p>
                <h2>Remove Equipment Item</h2>
              </div>
            </div>

            <p className="modal-text">
              Are you sure you want to remove <strong>{deletingItem.name}</strong> ({deletingItem.category})?
            </p>

            {deletingItem.totalQuantity - deletingItem.availableQuantity > 0 ? (
              <div className="alert alert-error" style={{ margin: '16px 0' }}>
                <AlertCircle size={16} />
                <div>
                  <strong>Active loans in progress:</strong> There are currently{' '}
                  {deletingItem.totalQuantity - deletingItem.availableQuantity} unit(s) out on loan.
                  You cannot delete equipment until all units have been returned to the equipment desk.
                </div>
              </div>
            ) : (
              <p className="modal-text" style={{ fontSize: '13px', color: 'var(--muted)' }}>
                If this item was never borrowed, it will be permanently removed. If past completed loans exist,
                it will be safely decommissioned so student loan history remains intact.
              </p>
            )}

            <div className="modal-actions">
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setDeletingItem(null)}
                disabled={deleting}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-primary"
                style={{ background: 'var(--clay)', borderColor: 'var(--clay)' }}
                onClick={handleConfirmDelete}
                disabled={deleting || deletingItem.totalQuantity - deletingItem.availableQuantity > 0}
              >
                {deleting ? 'Removing…' : 'Confirm Remove'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

