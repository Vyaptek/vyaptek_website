import { useCallback, useEffect, useState } from 'react';
import { collection, getDocs, orderBy, query, where } from 'firebase/firestore';
import type { AgendaItem } from '@shared/types';
import { addDaysIst, formatIstDate, todayIst } from '@shared/ist';
import { db } from '../../lib/firebase';
import { apiFetch, isOfflineError } from '../../lib/api';
import { useAuth } from '../../auth/AuthContext';
import AgendaList from '../../components/agenda/AgendaList';
import AgendaFormDialog from '../../components/agenda/AgendaFormDialog';
import DoneOutcomeDialog from '../../components/agenda/DoneOutcomeDialog';
import { useCachedLoad } from '../../lib/queryCache';

export default function MyAgendaPage() {
  const { user, handleSessionExpired } = useAuth();
  const [selectedDate, setSelectedDate] = useState(() => todayIst());
  const [items, setItems] = useState<AgendaItem[]>([]);
  const [earlierOverdue, setEarlierOverdue] = useState<AgendaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editItem, setEditItem] = useState<AgendaItem | null>(null);
  const [doneItem, setDoneItem] = useState<AgendaItem | null>(null);

  const today = todayIst();
  const kind: 'sales' | 'support' = user?.role === 'support' ? 'support' : 'sales';

  const cachedLoad = useCachedLoad();
  const loadAgenda = useCallback(async () => {
    if (!user) return;
    setError(null);
    try {
      const isToday = selectedDate === todayIst();
      await cachedLoad(
        `agenda:${user.uid}:${selectedDate}:${isToday ? 'today' : 'day'}`,
        async () => {
          // Day items and (for today) earlier overdue items, fetched in parallel.
          const [daySnap, overdueSnap] = await Promise.all([
            getDocs(
              query(
                collection(db, 'agendaItems'),
                where('ownerId', '==', user.uid),
                where('date', '==', selectedDate),
                orderBy('startTime', 'asc'),
              ),
            ),
            isToday
              ? getDocs(
                  query(
                    collection(db, 'agendaItems'),
                    where('ownerId', '==', user.uid),
                    where('state', '==', 'Pending'),
                    where('date', '<', selectedDate),
                    orderBy('date', 'asc'),
                    orderBy('startTime', 'asc'),
                  ),
                )
              : null,
          ]);
          return {
            items: daySnap.docs.map((d) => ({ ...(d.data() as AgendaItem), id: d.id })),
            overdue: overdueSnap
              ? overdueSnap.docs.map((d) => ({ ...(d.data() as AgendaItem), id: d.id }))
              : [],
          };
        },
        (v) => {
          setItems(v.items);
          setEarlierOverdue(v.overdue);
        },
        setLoading,
      );
    } catch (err) {
      if (isOfflineError(err)) {
        setError('No connection. Could not load agenda.');
      } else if (err && typeof err === 'object' && 'code' in err && (err as { code: string }).code === 'permission-denied') {
        handleSessionExpired();
      } else {
        setError('Could not load agenda.');
      }
    } finally {
      setLoading(false);
    }
  }, [user, selectedDate, handleSessionExpired, cachedLoad]);

  useEffect(() => {
    void loadAgenda();
  }, [loadAgenda]);

  const handleCancelItem = async (item: AgendaItem) => {
    setError(null);
    try {
      await apiFetch(`/api/agenda/${item.id}/cancel`, {
        method: 'POST',
        offlineMessage: 'No connection. Could not cancel agenda item.',
      });
      await loadAgenda();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not cancel agenda item');
    }
  };

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1>My Agenda</h1>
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
          Add item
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
            onClick={() => setSelectedDate(today)}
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
        <div className="field" style={{ minWidth: 170 }}>
          <label htmlFor="agenda-date-pick" className="sr-only" style={{ position: 'absolute', left: -9999 }}>
            Choose date
          </label>
          <input
            id="agenda-date-pick"
            className="input"
            type="date"
            value={selectedDate}
            onChange={(e) => {
              if (e.target.value) setSelectedDate(e.target.value);
            }}
          />
        </div>
      </section>

      {error && <div className="alert alert-error" role="alert">{error}</div>}

      {loading ? (
        <p className="muted">Loading agenda...</p>
      ) : (
        <div className="stack">
          {earlierOverdue.length > 0 && (
            <section className="stack-sm">
              <h2 style={{ fontSize: '1.0625rem', color: 'var(--danger)' }}>
                Overdue from earlier days ({earlierOverdue.length})
              </h2>
              <AgendaList
                items={earlierOverdue}
                showDate
                onEdit={(it) => {
                  setEditItem(it);
                  setFormOpen(true);
                }}
                onDone={(it) => setDoneItem(it)}
                onCancel={(it) => void handleCancelItem(it)}
              />
            </section>
          )}

          <section className="stack-sm">
            <h2 style={{ fontSize: '1.0625rem' }}>
              {selectedDate === today ? "Today's schedule" : formatIstDate(selectedDate)}
            </h2>
            <AgendaList
              items={items}
              onEdit={(it) => {
                setEditItem(it);
                setFormOpen(true);
              }}
              onDone={(it) => setDoneItem(it)}
              onCancel={(it) => void handleCancelItem(it)}
            />
          </section>
        </div>
      )}

      <AgendaFormDialog
        open={formOpen}
        onClose={() => setFormOpen(false)}
        kind={kind}
        ownerId={user?.uid ?? ''}
        defaultDate={selectedDate}
        existingItem={editItem}
        onSaved={() => void loadAgenda()}
      />

      <DoneOutcomeDialog
        item={doneItem}
        onClose={() => setDoneItem(null)}
        onSaved={() => void loadAgenda()}
      />
    </div>
  );
}
