import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle,
  Edit2,
  Filter,
  Image,
  Plus,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { adminApi, type Resource } from '../../lib/api';

export function AdminResourcesPage() {
  const [items, setItems] = useState<Resource[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterKind, setFilterKind] = useState('all');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Create Resource Modal
  const [openCreate, setOpenCreate] = useState(false);
  const [createForm, setCreateForm] = useState({
    code: '',
    name: '',
    blockCode: 'AD',
    floor: '1',
    kind: 'classroom' as 'classroom' | 'lab' | 'workshop' | 'seminar_hall',
    capacity: '60',
    minOccupancy: '1',
    description: '',
  });

  // Edit Resource Modal
  const [editing, setEditing] = useState<Resource | null>(null);
  const [editForm, setEditForm] = useState({
    name: '',
    capacity: 0,
    isActive: true,
    dataVerified: true,
    description: '',
  });

  // Image Upload Modal
  const [imageResource, setImageResource] = useState<Resource | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);

  // Delete Confirmation Modal
  const [deletingResource, setDeletingResource] = useState<Resource | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadData = useCallback(async () => {
    try {
      setError(null);
      const res = await adminApi.resources();
      setItems(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load resources.');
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
      await adminApi.createResource({
        code: createForm.code.trim().toUpperCase(),
        name: createForm.name.trim(),
        blockCode: createForm.blockCode || null,
        floor: Number(createForm.floor),
        kind: createForm.kind,
        capacity: Number(createForm.capacity),
        minOccupancy: Number(createForm.minOccupancy),
        description: createForm.description.trim(),
      });
      setOpenCreate(false);
      setNotice(`Resource “${createForm.code}” registered in the catalogue.`);
      setCreateForm({
        code: '',
        name: '',
        blockCode: 'AD',
        floor: '1',
        kind: 'classroom',
        capacity: '60',
        minOccupancy: '0',
        description: '',
      });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to register resource.');
    }
  };

  const handleStartEdit = (r: Resource) => {
    setEditing(r);
    setEditForm({
      name: r.name,
      capacity: r.capacity,
      isActive: r.isActive,
      dataVerified: r.dataVerified,
      description: r.description,
    });
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setError(null);
    setNotice(null);
    try {
      await adminApi.updateResource(editing.resourceId, {
        name: editForm.name.trim(),
        capacity: Number(editForm.capacity),
        isActive: editForm.isActive,
        dataVerified: editForm.dataVerified,
        description: editForm.description.trim(),
      });
      setEditing(null);
      setNotice(`Updated resource “${editing.code}”.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update resource.');
    }
  };

  const handleUploadImage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!imageResource || !selectedFile) return;
    setUploading(true);
    setError(null);
    setNotice(null);
    try {
      await adminApi.uploadImage(imageResource.resourceId, selectedFile);
      setImageResource(null);
      setSelectedFile(null);
      setNotice(`Uploaded photo BLOB for “${imageResource.code}”. Stored as BYTEA in PostgreSQL.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload photo.');
    } finally {
      setUploading(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingResource) return;
    setDeleting(true);
    setError(null);
    setNotice(null);
    try {
      await adminApi.deleteResource(deletingResource.resourceId);
      setNotice(`Successfully removed facility “${deletingResource.code}” (${deletingResource.name}).`);
      setDeletingResource(null);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete resource.');
    } finally {
      setDeleting(false);
    }
  };

  const filtered = items.filter((r) => {
    const matchesSearch =
      r.code.toLowerCase().includes(search.toLowerCase()) ||
      r.name.toLowerCase().includes(search.toLowerCase()) ||
      (r.blockName && r.blockName.toLowerCase().includes(search.toLowerCase()));
    const matchesKind = filterKind === 'all' || r.kind === filterKind;
    return matchesSearch && matchesKind;
  });

  return (
    <div className="admin-page">
      <header className="page-head">
        <div>
          <p className="eyebrow">Campus Catalogue Management</p>
          <h1>Rooms, Labs &amp; Workshops</h1>
          <p className="page-lede">
            Maintain campus facilities, capacity bounds, seminar occupancy thresholds, and primary photos stored as
            PostgreSQL BYTEA BLOBs.
          </p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => setOpenCreate(true)}>
          <Plus size={16} /> Add resource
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

      {/* Filter bar */}
      <div className="filter-bar">
        <label className="filter-search">
          <Search size={16} />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by room code, name, or block…"
          />
        </label>
        <label className="filter-search" style={{ maxWidth: '240px' }}>
          <Filter size={16} />
          <select
            className="input"
            style={{ border: 'none', background: 'transparent', padding: '0 8px' }}
            value={filterKind}
            onChange={(e) => setFilterKind(e.target.value)}
          >
            <option value="all">All facility types</option>
            <option value="classroom">Classroom</option>
            <option value="lab">Laboratory</option>
            <option value="seminar_hall">Seminar Hall</option>
            <option value="workshop">Workshop</option>
          </select>
        </label>
      </div>

      {loading ? (
        <div className="detail-loading">
          <span className="spinner" /> Loading catalogue facilities…
        </div>
      ) : (
        <div className="admin-table-wrapper">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Code</th>
                <th>Name</th>
                <th>Block / Floor</th>
                <th>Kind</th>
                <th>Capacity</th>
                <th>Status</th>
                <th>Verification</th>
                <th>Photo (BYTEA)</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => (
                <tr key={r.resourceId}>
                  <td>
                    <span className="mono-val">{r.code}</span>
                  </td>
                  <td>
                    <strong>{r.name}</strong>
                  </td>
                  <td>
                    {r.blockCode || '—'} · Floor {r.floor ?? '—'}
                  </td>
                  <td>
                    <span className="mono-label">{r.kind}</span>
                  </td>
                  <td>
                    {r.capacity} seats {r.minOccupancy > 0 && `(min ${r.minOccupancy})`}
                  </td>
                  <td>
                    <span className={`chip ${r.isActive ? 'chip-success' : 'chip-muted'}`}>
                      {r.isActive ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td>
                    <span className={`chip ${r.dataVerified ? 'chip-success' : 'chip-amber'}`}>
                      {r.dataVerified ? 'Verified' : 'Unconfirmed'}
                    </span>
                  </td>
                  <td>
                    {r.hasImage ? (
                      <span className="mono-label" style={{ color: 'var(--forest)' }}>
                        Stored BLOB
                      </span>
                    ) : (
                      <span className="mono-label" style={{ color: 'var(--muted)' }}>
                        No photo
                      </span>
                    )}
                  </td>
                  <td>
                    <div className="inline-actions" style={{ margin: 0 }}>
                      <button
                        type="button"
                        className="btn btn-outline btn-small"
                        onClick={() => handleStartEdit(r)}
                        title="Edit details"
                      >
                        <Edit2 size={13} /> Edit
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline btn-small"
                        onClick={() => {
                          setImageResource(r);
                          setSelectedFile(null);
                        }}
                        title="Upload BYTEA photo"
                      >
                        <Upload size={13} /> Photo
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline btn-small"
                        style={{ color: 'var(--clay)', borderColor: 'var(--clay)' }}
                        onClick={() => setDeletingResource(r)}
                        title="Delete resource"
                      >
                        <Trash2 size={13} /> Delete
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Create Modal */}
      {openCreate && (
        <div className="modal-backdrop">
          <form className="modal" onSubmit={handleCreate}>
            <div className="modal-head">
              <div>
                <p className="eyebrow">New Facility</p>
                <h2>Add Campus Resource</h2>
              </div>
            </div>

            <div className="form-grid" style={{ gridTemplateColumns: '1fr 1fr' }}>
              <label className="field">
                <span>Resource Code</span>
                <input
                  className="input"
                  required
                  placeholder="e.g. ME-204"
                  value={createForm.code}
                  onChange={(e) => setCreateForm({ ...createForm, code: e.target.value })}
                />
              </label>

              <label className="field">
                <span>Facility Name</span>
                <input
                  className="input"
                  required
                  placeholder="e.g. Robotics & Controls Lab"
                  value={createForm.name}
                  onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })}
                />
              </label>

              <label className="field">
                <span>Block Code</span>
                <select
                  className="input"
                  value={createForm.blockCode}
                  onChange={(e) => setCreateForm({ ...createForm, blockCode: e.target.value })}
                >
                  <option value="AD">AD (Admin Block)</option>
                  <option value="CS">CS (Computer Science)</option>
                  <option value="EC">EC (Electronics)</option>
                  <option value="ME">ME (Mechanical)</option>
                  <option value="SEM">SEM (Seminar Complex)</option>
                </select>
              </label>

              <label className="field">
                <span>Floor Number</span>
                <input
                  className="input"
                  type="number"
                  min="0"
                  max="5"
                  required
                  value={createForm.floor}
                  onChange={(e) => setCreateForm({ ...createForm, floor: e.target.value })}
                />
              </label>

              <label className="field">
                <span>Facility Kind</span>
                <select
                  className="input"
                  value={createForm.kind}
                  onChange={(e) =>
                    setCreateForm({
                      ...createForm,
                      kind: e.target.value as 'classroom' | 'lab' | 'workshop' | 'seminar_hall',
                    })
                  }
                >
                  <option value="classroom">Classroom</option>
                  <option value="lab">Laboratory</option>
                  <option value="workshop">Workshop</option>
                  <option value="seminar_hall">Seminar Hall</option>
                </select>
              </label>

              <label className="field">
                <span>Capacity</span>
                <input
                  className="input"
                  type="number"
                  min="1"
                  max="1000"
                  required
                  value={createForm.capacity}
                  onChange={(e) => setCreateForm({ ...createForm, capacity: e.target.value })}
                />
              </label>

              <label className="field field-wide">
                <span>Description (min 20 characters)</span>
                <textarea
                  className="input textarea"
                  rows={3}
                  required
                  placeholder="Details regarding hardware, projectors, software, or specialized facilities..."
                  value={createForm.description}
                  onChange={(e) => setCreateForm({ ...createForm, description: e.target.value })}
                />
              </label>
            </div>

            <div className="modal-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setOpenCreate(false)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary">
                Add resource
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Modal */}
      {editing && (
        <div className="modal-backdrop">
          <form className="modal" onSubmit={handleSaveEdit}>
            <div className="modal-head">
              <div>
                <p className="eyebrow">Modify Resource</p>
                <h2>{editing.code}</h2>
              </div>
            </div>

            <label className="field">
              <span>Name</span>
              <input
                className="input"
                required
                value={editForm.name}
                onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
              />
            </label>

            <label className="field">
              <span>Capacity</span>
              <input
                className="input"
                type="number"
                min="1"
                required
                value={editForm.capacity}
                onChange={(e) => setEditForm({ ...editForm, capacity: Number(e.target.value) })}
              />
            </label>

            <label className="field">
              <span>Description</span>
              <textarea
                className="input textarea"
                rows={3}
                required
                value={editForm.description}
                onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
              />
            </label>

            <div style={{ display: 'flex', gap: '18px', margin: '14px 0' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={editForm.isActive}
                  onChange={(e) => setEditForm({ ...editForm, isActive: e.target.checked })}
                />
                <span>Active (Available for booking)</span>
              </label>

              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={editForm.dataVerified}
                  onChange={(e) => setEditForm({ ...editForm, dataVerified: e.target.checked })}
                />
                <span>Data verified</span>
              </label>
            </div>

            <div className="modal-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setEditing(null)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary">
                Save changes
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Image Upload Modal */}
      {imageResource && (
        <div className="modal-backdrop">
          <form className="modal" onSubmit={handleUploadImage}>
            <div className="modal-head">
              <div>
                <p className="eyebrow">PostgreSQL BYTEA BLOB Upload</p>
                <h2>{imageResource.name}</h2>
              </div>
            </div>

            <p className="modal-text">
              Select an image file (PNG, JPEG, WebP, max 5 MB). The binary data will be written into{' '}
              <code className="mono-val">resource_images.image_data</code>.
            </p>

            <label className="field">
              <span>Choose photo</span>
              <input
                className="input"
                type="file"
                accept="image/png, image/jpeg, image/webp"
                required
                onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
              />
            </label>

            <div className="modal-actions">
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setImageResource(null)}
                disabled={uploading}
              >
                Cancel
              </button>
              <button type="submit" className="btn btn-primary" disabled={uploading || !selectedFile}>
                {uploading ? 'Storing BLOB…' : 'Upload photo'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deletingResource && (
        <div className="modal-backdrop" onClick={() => setDeletingResource(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <div>
                <p className="eyebrow" style={{ color: 'var(--clay)' }}>
                  Dangerous Action
                </p>
                <h2>Delete Resource</h2>
              </div>
            </div>

            <p className="modal-text">
              Are you sure you want to delete <strong>{deletingResource.name}</strong> (
              <span className="mono-val">{deletingResource.code}</span>)?
            </p>

            <div className="alert alert-amber" style={{ margin: '16px 0' }}>
              <AlertCircle size={16} />
              <div>
                <strong>Immediate effect:</strong> Any scheduled maintenance windows and facility photos will be removed.
                Any active or upcoming reservations will be automatically cancelled with notification sent to the student bookers.
              </div>
            </div>

            <div className="modal-actions">
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setDeletingResource(null)}
                disabled={deleting}
              >
                Keep resource
              </button>
              <button
                type="button"
                className="btn btn-primary"
                style={{ background: 'var(--clay)', borderColor: 'var(--clay)' }}
                onClick={handleConfirmDelete}
                disabled={deleting}
              >
                {deleting ? 'Deleting…' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
