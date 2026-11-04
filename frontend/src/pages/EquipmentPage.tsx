import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, Box, CheckCircle, RotateCcw, Wrench } from 'lucide-react';
import { equipmentApi, type Equipment, type EquipmentLoan } from '../lib/api';
import { formatLongDate } from '../lib/time';

function getDefaultDueAt(): string {
  // 3 days from now at 17:00 local time
  const target = new Date();
  target.setDate(target.getDate() + 3);
  target.setHours(17, 0, 0, 0);

  const pad = (n: number) => String(n).padStart(2, '0');
  const yyyy = target.getFullYear();
  const mm = pad(target.getMonth() + 1);
  const dd = pad(target.getDate());
  const hh = pad(target.getHours());
  const min = pad(target.getMinutes());
  return `${yyyy}-${mm}-${dd}T${hh}:${min}`;
}

function getMinDueAt(): string {
  // Current time rounded forward by 5 minutes
  const now = new Date(Date.now() + 5 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  const yyyy = now.getFullYear();
  const mm = pad(now.getMonth() + 1);
  const dd = pad(now.getDate());
  const hh = pad(now.getHours());
  const min = pad(now.getMinutes());
  return `${yyyy}-${mm}-${dd}T${hh}:${min}`;
}

export function EquipmentPage() {
  const [items, setItems] = useState<Equipment[]>([]);
  const [loans, setLoans] = useState<EquipmentLoan[]>([]);
  const [selected, setSelected] = useState<Equipment | null>(null);
  const [purpose, setPurpose] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [dueAt, setDueAt] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [returningId, setReturningId] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setError(null);
      const [a, b] = await Promise.all([equipmentApi.list(), equipmentApi.mine()]);
      setItems(a);
      setLoans(b);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load equipment catalogue.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleOpenBorrow = (item: Equipment) => {
    setSelected(item);
    setQuantity('1');
    setPurpose('');
    setDueAt(getDefaultDueAt());
    setModalError(null);
    setError(null);
    setNotice(null);
  };

  const handleCloseModal = () => {
    setSelected(null);
    setModalError(null);
    setSubmitting(false);
  };

  const borrow = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;

    const q = Number(quantity);
    if (!Number.isInteger(q) || q < 1) {
      setModalError('Please specify a valid quantity of at least 1.');
      return;
    }
    if (q > selected.availableQuantity) {
      setModalError(`Only ${selected.availableQuantity} unit(s) available.`);
      return;
    }

    if (!purpose.trim()) {
      setModalError('Please state the purpose for borrowing this equipment.');
      return;
    }

    const dueDate = new Date(dueAt);
    if (Number.isNaN(dueDate.getTime()) || dueDate <= new Date()) {
      setModalError('Please choose a return date and time in the future.');
      return;
    }

    setSubmitting(true);
    setModalError(null);
    setError(null);

    try {
      await equipmentApi.borrow({
        equipmentId: selected.equipmentId,
        quantity: q,
        purpose: purpose.trim(),
        dueAt: dueDate.toISOString(),
      });
      const itemName = selected.name;
      handleCloseModal();
      setNotice(`Successfully borrowed ${q}x ${itemName}. Recorded under My Loans.`);
      await load();
    } catch (x) {
      setModalError(x instanceof Error ? x.message : 'Could not create loan. Please check your input.');
    } finally {
      setSubmitting(false);
    }
  };

  const returnLoan = async (id: number) => {
    setReturningId(id);
    setError(null);
    setNotice(null);
    try {
      await equipmentApi.returnLoan(id);
      setNotice('Equipment returned successfully and inventory stock restored.');
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not return item.');
    } finally {
      setReturningId(null);
    }
  };

  return (
    <div className="equipment-page">
      <header className="page-head">
        <div>
          <p className="eyebrow">Module C · Equipment desk</p>
          <h1>Borrow what you need.</h1>
          <p className="page-lede">
            Availability is live. Every loan is recorded, and returning an item restores its place in the inventory.
          </p>
        </div>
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
          <span className="spinner" /> Loading equipment…
        </div>
      ) : (
        <>
          <div className="equipment-grid">
            {items.map((i) => (
              <article className="equipment-card" key={i.equipmentId}>
                <span className="feature-icon">
                  <Wrench size={19} />
                </span>
                <div className="equipment-top">
                  <span className="mono-label">{i.category}</span>
                  <span className={i.availableQuantity ? 'chip chip-success' : 'chip chip-muted'}>
                    {i.availableQuantity}/{i.totalQuantity} available
                  </span>
                </div>
                <h2>{i.name}</h2>
                <p>{i.description}</p>
                <button
                  type="button"
                  className="btn btn-outline btn-small"
                  disabled={!i.availableQuantity}
                  onClick={() => handleOpenBorrow(i)}
                >
                  {i.availableQuantity ? 'Borrow item' : 'Out of stock'}
                </button>
              </article>
            ))}
          </div>

          <section className="learning-section">
            <div className="section-row">
              <h2>My loans</h2>
              <span className="mono-label">{loans.length}</span>
            </div>
            {loans.length === 0 ? (
              <p className="section-empty">Nothing on loan. Equipment you borrow will be tracked here.</p>
            ) : (
              <div className="compact-list">
                {loans.map((l) => (
                  <article className="compact-card" key={l.loanId}>
                    <div>
                      <h3>
                        {l.equipment.name}{' '}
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
                      </h3>
                      <p>
                        {l.quantity} item{l.quantity === 1 ? '' : 's'} · due {formatLongDate(l.dueAt)}
                      </p>
                    </div>
                    {l.status !== 'returned' && (
                      <button
                        type="button"
                        className="btn btn-outline btn-small"
                        disabled={returningId === l.loanId}
                        onClick={() => void returnLoan(l.loanId)}
                      >
                        {returningId === l.loanId ? (
                          <>
                            <span className="spinner" style={{ width: 12, height: 12 }} /> Returning…
                          </>
                        ) : (
                          <>
                            <RotateCcw size={14} /> Return
                          </>
                        )}
                      </button>
                    )}
                  </article>
                ))}
              </div>
            )}
          </section>
        </>
      )}

      {selected && (
        <div className="modal-backdrop" onClick={handleCloseModal}>
          <form className="modal" onSubmit={borrow} onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <div>
                <p className="eyebrow">Equipment loan</p>
                <h2>{selected.name}</h2>
                <span className="mono-label">{selected.category} · {selected.availableQuantity} in stock</span>
              </div>
            </div>

            {modalError && (
              <div className="alert alert-error" style={{ marginBottom: '16px' }}>
                <AlertCircle size={16} /> {modalError}
              </div>
            )}

            <label className="field">
              <span>Quantity to borrow</span>
              <input
                className="input"
                type="number"
                min="1"
                max={selected.availableQuantity}
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                required
              />
            </label>

            <label className="field">
              <span>Purpose / Activity</span>
              <textarea
                className="input textarea"
                required
                rows={3}
                value={purpose}
                onChange={(e) => setPurpose(e.target.value)}
                placeholder="e.g. Microcontroller debugging for embedded robotics project"
              />
            </label>

            <label className="field">
              <span>Return by date &amp; time</span>
              <input
                className="input"
                type="datetime-local"
                min={getMinDueAt()}
                required
                value={dueAt}
                onChange={(e) => setDueAt(e.target.value)}
              />
            </label>

            <div className="modal-actions">
              <button type="button" className="btn btn-ghost" onClick={handleCloseModal} disabled={submitting}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary" disabled={submitting}>
                {submitting ? (
                  <>
                    <span className="spinner" style={{ width: 14, height: 14 }} /> Processing…
                  </>
                ) : (
                  <>
                    <Box size={15} /> Confirm loan
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
