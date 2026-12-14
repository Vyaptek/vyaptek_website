import { useCallback, useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { collection, doc, getDoc, getDocs, orderBy, query, where } from 'firebase/firestore';
import type { AgendaItem, StaffUser } from '@shared/types';
import { addDaysIst, formatIstDate, todayIst } from '@shared/ist';
import { db } from '../../lib/firebase';
import { apiFetch } from '../../lib/api';
import AgendaList from '../../components/agenda/AgendaList';
import AgendaFormDialog from '../../components/agenda/AgendaFormDialog';
import DoneOutcomeDialog from '../../components/agenda/DoneOutcomeDialog';
import { useCachedLoad } from '../../lib/queryCache';

export default function PersonAgendaPage() {
  const { uid } = useParams<{ uid: string }>();
  const [searchParams] = useSearchParams();
  const [selectedDate, setSelectedDate] = useState(
    () => searchParams.get('date') || todayIst(),
  );
  const [person, setPerson] = useState<StaffUser | null>(null);
  const [items, setItems] = useState<AgendaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editItem, setEditItem] = useState<AgendaItem | null>(null);
  const [doneItem, setDoneItem] = useState<AgendaItem | null>(null);

  const cachedLoad = useCachedLoad();
  const load = useCallback(async () => {
    if (!uid) return;
    setError(null);
    try {
      await cachedLoad(
        `person-agenda:${uid}:${selectedDate}`,
        async () => {
          const [userSnap, daySnap] = await Promise.all([
            getDoc(doc(db, 'users', uid)),
            getDocs(
              query(
                collection(db, 'agendaItems'),
                where('ownerId', '==', uid),
                where('date', '==', selectedDate),
                orderBy('startTime', 'asc'),
              ),
            ),
          ]);
          return {
            person: userSnap.exists() ? { ...(userSnap.data() as StaffUser), uid: userSnap.id } : null,
            items: daySnap.docs.map((d) => ({ ...(d.data() as AgendaItem), id: d.id })),
          };
        },
        (v) => {
          if (v.person) setPerson(v.person);
          setItems(v.items);
        },
        setLoading,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load agenda');
    } finally {
      setLoading(false);
    }
  }, [uid, selectedDate, cachedLoad]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCancelItem = async (item: AgendaItem) => {
    try {
      await apiFetch(`/api/agenda/${item.id}/cancel`, { method: 'POST' });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not cancel item');
    }
  };

  const kind: 'sales' | 'support' = person?.role === 'support' ? 'support' : 'sales';

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <Link to="/admin/team" className="muted">← Back to team</Link>
          <h1>{person ? `${person.fullName}'s Agenda` : 'Staff Agenda'}</h1>
          <p className="muted">{formatIstDate(selectedDate)} (IST)</p>
        </div>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => {
            setEditItem(null);
            setFormOpen(true);
          }}
        >
          Schedule item
        </button>
      </div>

      <section className="card row" style={{ justifyContent: 'space-between' }}>
        <div className="row">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => setSelectedDate((d) => addDaysIst(d, -1))}
          >
            Previous day
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => setSelectedDate(todayIst())}
          >
            Today
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => setSelectedDate((d) => addDaysIst(d, 1))}
          >
            Next day
          </button>
        </div>
        <input
          aria-label="Choose date"
          className="input"
          style={{ width: 'auto' }}
          type="date"
          value={selectedDate}
          onChange={(e) => {
            if (e.target.value) setSelectedDate(e.target.value);
          }}
        />
      </section>

      {error && <div className="alert alert-error" role="alert">{error}</div>}

      {loading ? (
        <p className="muted">Loading agenda...</p>
      ) : (
        <AgendaList
          items={items}
          onEdit={(it) => {
            setEditItem(it);
            setFormOpen(true);
          }}
          onDone={(it) => setDoneItem(it)}
          onCancel={(it) => void handleCancelItem(it)}
        />
      )}

      {uid && (
        <AgendaFormDialog
          open={formOpen}
          onClose={() => setFormOpen(false)}
          kind={kind}
          ownerId={uid}
          defaultDate={selectedDate}
          existingItem={editItem}
          onSaved={() => void load()}
        />
      )}

      <DoneOutcomeDialog
        item={doneItem}
        onClose={() => setDoneItem(null)}
        onSaved={() => void load()}
      />
    </div>
  );
}
