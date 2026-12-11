import { Link } from 'react-router-dom';
import type { AgendaItem } from '@shared/types';
import { formatIstDate, formatIstTime, isAgendaOverdue } from '@shared/ist';

interface AgendaListProps {
  items: AgendaItem[];
  showDate?: boolean;
  onEdit: (item: AgendaItem) => void;
  onDone: (item: AgendaItem) => void;
  onCancel: (item: AgendaItem) => void;
}

export default function AgendaList({
  items,
  showDate = false,
  onEdit,
  onDone,
  onCancel,
}: AgendaListProps) {
  if (items.length === 0) {
    return (
      <div className="card empty-state">
        <p>No agenda items for this day.</p>
      </div>
    );
  }

  return (
    <div className="stack-sm">
      {items.map((item) => {
        const overdue = isAgendaOverdue(item);
        const stateLabel = overdue ? 'Overdue' : item.state;
        const badgeClass =
          overdue || item.state === 'Cancelled'
            ? 'badge-danger'
            : item.state === 'Done'
              ? 'badge-success'
              : 'badge-info';

        return (
          <article key={item.id} className="card stack-sm">
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <div className="row">
                <strong>{formatIstTime(item.startTime)}</strong>
                {showDate && <span className="muted">({formatIstDate(item.date)})</span>}
                <span className="badge badge-accent">{item.type}</span>
                <span className={`badge ${badgeClass}`}>{stateLabel}</span>
              </div>
              {item.durationMinutes && (
                <span className="muted">{item.durationMinutes} min</span>
              )}
            </div>

            {item.kind === 'sales' ? (
              <div>
                <p>
                  {item.leadId ? (
                    <Link to={`/leads/${item.leadId}`}>
                      <strong>{item.leadBusinessName}</strong>
                    </Link>
                  ) : (
                    <strong>{item.leadBusinessName}</strong>
                  )}
                  {item.leadStatus && (
                    <>
                      {' '}
                      <span className="badge">{item.leadStatus}</span>
                    </>
                  )}
                </p>
                <p className="muted">
                  {item.leadContactMobile}
                  {item.location ? ` · ${item.location}` : ''}
                </p>
              </div>
            ) : (
              <div>
                <p>
                  <strong>{item.customerName}</strong>{' '}
                  {item.product && <span className="badge">{item.product}</span>}
                </p>
                <p className="muted">
                  {item.contactMobile ? `${item.contactMobile}` : 'No mobile'}
                  {item.location ? ` · ${item.location}` : ''}
                </p>
              </div>
            )}

            {item.notes && <p className="muted">{item.notes}</p>}
            {item.outcome && (
              <p>
                <strong>Outcome:</strong> {item.outcome}
              </p>
            )}

            {(item.createdByAdmin || item.updatedByAdmin) && (
              <p className="muted" style={{ fontSize: '0.8125rem' }}>
                {item.updatedByAdmin
                  ? `Changed by ${item.updatedByName}`
                  : `Created by ${item.createdByName}`}
              </p>
            )}

            {item.state === 'Pending' && (
              <div className="row">
                <button type="button" className="btn btn-primary btn-sm" onClick={() => onDone(item)}>
                  Mark Done
                </button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => onEdit(item)}>
                  Reschedule / Edit
                </button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => onCancel(item)}>
                  Cancel item
                </button>
              </div>
            )}
          </article>
        );
      })}
    </div>
  );
}
