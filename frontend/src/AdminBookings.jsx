import { useCallback, useEffect, useRef, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from './auth';
import { bookingDate, bookingTime, useResource } from './bookingData';
import { Field, FormError, SubmitButton, useSubmit } from './forms';
import { useListQuery, usePageFallback } from './listQuery';
import { ResourceFeedback } from './PortalUi';
import { Button, EmptyState, Input, Pagination, StatusBadge } from './Ui';
import './admin-bookings.css';

const labels = {
  new: 'Новая',
  scheduled: 'Мероприятие назначено',
  completed: 'Завершено',
  cancelled: 'Отменена',
};
const transitions = {
  new: { value: 'scheduled', action: 'Назначить' },
  scheduled: { value: 'completed', action: 'Завершить' },
};

export function AdminBookings() {
  const { user, withAuth } = useAuth();
  return user.role === 'admin' ? <AdminWorkspace withAuth={withAuth} /> : <Navigate to="/profile" replace />;
}

function Filters({ filters, onApply, onReset }) {
  return (
    <form className="admin-filters" onSubmit={(event) => {
      event.preventDefault();
      onApply(Object.fromEntries(new FormData(event.currentTarget)));
    }}>
      <Field name="status" label="Статус" defaultValue={filters.status} options={
        <>
          <option value="">Все статусы</option>
          {Object.entries(labels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </>
      } />
      <Field name="date" label="Дата мероприятия" type="date" defaultValue={filters.date} />
      <Field name="search" label="Логин клиента" type="search" maxLength={150}
        defaultValue={filters.search} placeholder="Поиск по логину" />
      <div className="admin-filter-actions">
        <Button type="submit" variant="primary">Применить</Button>
        <Button type="reset" onClick={onReset}>Сбросить</Button>
      </div>
    </form>
  );
}

function BookingTable({ bookings, selected, onSelect, onChange, onHistory }) {
  return (
    <table className="admin-table" role="table" aria-label="Заявки на мероприятия">
      <thead role="rowgroup">
        <tr role="row">
          {['Выбор', 'Заявка', 'Клиент', 'Помещение', 'Мероприятие', 'Статус', 'Действия'].map((title) => (
            <th key={title} scope="col" role="columnheader">{title}</th>
          ))}
        </tr>
      </thead>
      <tbody role="rowgroup">
        {bookings.map((booking) => (
          <tr role="row" key={booking.id}>
            <td role="cell">
              <Input type="checkbox" aria-label={`Выбрать заявку ${booking.id}`} checked={selected.includes(booking.id)}
                onChange={(event) => onSelect(booking.id, event.target.checked)} />
            </td>
            <th scope="row" role="rowheader">№{booking.id}</th>
            <td role="cell">
              <span className="mobile-cell-label" aria-hidden="true">Клиент</span>
              <strong>{booking.full_name || booking.username}</strong>
              <small>@{booking.username}{booking.phone && ` · ${booking.phone}`}</small>
            </td>
            <td role="cell">
              <span className="mobile-cell-label" aria-hidden="true">Помещение</span>
              <strong>{booking.room_name}</strong>
              <small>{booking.room_type} · до {booking.room_capacity} чел.</small>
            </td>
            <td role="cell">
              <span className="mobile-cell-label" aria-hidden="true">Мероприятие</span>
              {bookingDate(booking.start_at)}<small>{bookingTime(booking.start_at)} МСК</small>
            </td>
            <td role="cell"><StatusBadge booking={booking} /></td>
            <td role="cell">
              <div className="admin-row-actions">
                {transitions[booking.status] && <Button onClick={() => onChange(booking)}>{transitions[booking.status].action}</Button>}
                <Button onClick={() => onHistory(booking.id)}>История</Button>
              </div>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function ActionDialog({ dialog, withAuth, onClose, onUpdated }) {
  const ref = useRef(null);
  const { id, status, ids } = dialog;
  const isHistory = dialog.kind === 'history';
  const bulk = dialog.kind === 'bulk';
  const loadHistory = useCallback((signal) => withAuth(`/admin/bookings/${id}/history/`, { signal }), [withAuth, id]);
  const history = useResource(isHistory ? loadHistory : null);
  const close = () => {
    ref.current.close();
    onClose();
  };
  const form = useSubmit(async () => {
    const result = bulk
      ? await withAuth('/admin/bookings/bulk-status/', { body: { ids, status } })
      : await withAuth(`/admin/bookings/${id}/status/`, { method: 'PATCH', body: { status } });
    ref.current.close();
    onUpdated(bulk ? {
      text: `Обновлено заявок: ${result.updated.length}.`, errors: result.errors,
    } : { text: `Статус заявки №${id} изменён.` });
  });
  const title = isHistory ? `История заявки №${id}` : bulk ? 'Изменить статус выбранных заявок?' : `Изменить статус заявки №${id}?`;

  useEffect(() => {
    const element = ref.current;
    element.showModal();
    return () => { if (element.open) element.close(); };
  }, []);

  return (
    <dialog ref={ref} className="admin-dialog" aria-labelledby="dialog-title" onCancel={(event) => {
      event.preventDefault();
      if (!form.pending) close();
    }}>
      <h2 id="dialog-title">{title}</h2>
      {isHistory ? (
        <div className="stack">
          <ResourceFeedback resource={history} loading="Загружаем историю…" error="Не удалось загрузить историю." />
          {history.data?.length === 0 && <EmptyState>Изменений пока нет.</EmptyState>}
          {history.data?.length > 0 && (
            <ol className="admin-history">
              {history.data.map((entry, index) => (
                <li key={index}>
                  <strong>{labels[entry.old_status]} → {labels[entry.new_status]}</strong>
                  <span>{entry.changed_by || 'Удалённый пользователь'} · {bookingDate(entry.changed_at)}, {bookingTime(entry.changed_at)} МСК</span>
                </li>
              ))}
            </ol>
          )}
          <Button autoFocus onClick={close}>Закрыть</Button>
        </div>
      ) : (
        <form className="stack" onSubmit={form.submit} aria-busy={form.pending}>
          <p>Новый статус — <strong>{labels[status]}</strong>{bulk && `. Заявок выбрано: ${ids.length}`}.</p>
          <FormError errors={form.errors} />
          <div className="admin-filter-actions">
            <Button autoFocus disabled={form.pending} onClick={close}>Отмена</Button>
            <SubmitButton pending={form.pending} busyLabel="Сохраняем статус…">Подтвердить</SubmitButton>
          </div>
        </form>
      )}
    </dialog>
  );
}

function AdminWorkspace({ withAuth }) {
  const { params, page, update } = useListQuery();
  const search = params.get('search')?.trim().slice(0, 150) || '';
  const rawDate = params.get('date') || '';
  const isoDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) && !rawDate.startsWith('0000')
    ? new Date(`${rawDate}T00:00:00Z`) : null;
  const date = isoDate && Number.isFinite(isoDate.getTime()) && isoDate.toISOString().startsWith(rawDate) ? rawDate : '';
  const status = Object.hasOwn(labels, params.get('status')) ? params.get('status') : '';
  const filters = { status, date, search };
  const filterQuery = new URLSearchParams(Object.entries(filters).filter(([, value]) => value)).toString();
  const pageQuery = new URLSearchParams(filterQuery);
  pageQuery.set('page', page);
  const listQuery = pageQuery.toString();
  const loadBookings = useCallback((signal) => withAuth(`/admin/bookings/?${listQuery}`, { signal }), [withAuth, listQuery]);
  const loadCounts = useCallback((signal) => withAuth(`/admin/bookings/counts/?${filterQuery}`, { signal }), [withAuth, filterQuery]);
  const bookings = useResource(loadBookings);
  const counts = useResource(loadCounts);
  usePageFallback(bookings, page > 1, () => update({ page: null }, { replace: true }));

  const [dialog, setDialog] = useState(null);
  const [feedback, setFeedback] = useState(null);
  const [selection, setSelection] = useState(null);
  const [target, setTarget] = useState('scheduled');
  const resultsHeading = useRef(null);
  const selected = selection?.query === listQuery ? selection.ids : [];

  function applyFilters(values) {
    setSelection(null);
    setFeedback(null);
    update({ ...values, search: values.search?.trim(), page: null });
  }

  function onUpdated(result) {
    setFeedback(result);
    setDialog(null);
    setSelection(null);
    bookings.retry();
    counts.retry();
    resultsHeading.current.focus();
  }

  return (
    <section className="admin-bookings" aria-labelledby="admin-title">
      <div className="admin-heading">
        <h1 id="admin-title">Управление заявками</h1>
        {bookings.data && <span className="admin-total">Найдено: {bookings.data.count}</span>}
      </div>
      <ResourceFeedback resource={counts} loading="Подсчитываем заявки…" error="Не удалось загрузить счётчики заявок." />
      {counts.data && (
        <dl className="admin-counters">
          {Object.entries(labels).map(([key, label]) => (
            <div key={key}><dt>{label}</dt><dd>{counts.data[key]}</dd></div>
          ))}
        </dl>
      )}
      <Filters key={filterQuery} filters={filters} onApply={applyFilters}
        onReset={() => applyFilters({ status: '', date: '', search: '' })} />
      <div className="admin-results">
        <h2 ref={resultsHeading} tabIndex={-1}>Заявки</h2>
        {feedback && <p className="notice success" role="status">{feedback.text}</p>}
        {feedback?.errors?.length > 0 && (
          <ul className="notice error admin-errors" role="alert">
            {feedback.errors.map(({ id, detail }) => <li key={id}>№{id} — {detail}</li>)}
          </ul>
        )}
        <ResourceFeedback resource={bookings} loading="Загружаем заявки…" error="Не удалось загрузить заявки." />
        {bookings.data?.results.length === 0 && (
          <EmptyState action={filterQuery && <Button onClick={() => applyFilters({ status: '', date: '', search: '' })}>Показать все заявки</Button>}>
            {filterQuery ? 'По вашим фильтрам заявки не найдены.' : 'Заявок пока нет.'}
          </EmptyState>
        )}
        {bookings.data?.results.length > 0 && (
          <>
            <div className="admin-bulk">
              <Field name="target" label="Новый статус выбранных заявок" value={target} onChange={(event) => setTarget(event.target.value)} options={
                Object.values(transitions).map(({ value }) => <option key={value} value={value}>{labels[value]}</option>)
              } />
              <Button disabled={!selected.length} onClick={() => setDialog({ kind: 'bulk', ids: selected, status: target })}>Изменить выбранные ({selected.length})</Button>
            </div>
            <BookingTable bookings={bookings.data.results} selected={selected}
              onSelect={(id, checked) => setSelection({ query: listQuery, ids: checked ? [...selected, id] : selected.filter((item) => item !== id) })}
              onChange={(booking) => setDialog({ kind: 'change', id: booking.id, status: transitions[booking.status].value })}
              onHistory={(id) => setDialog({ kind: 'history', id })} />
          </>
        )}
        <Pagination data={bookings.data} page={page} label="Страницы панели администратора" onPageChange={(value) => {
          setSelection(null);
          update({ page: value > 1 ? value : null });
        }} />
      </div>
      {dialog && <ActionDialog dialog={dialog} withAuth={withAuth} onClose={() => setDialog(null)} onUpdated={onUpdated} />}
    </section>
  );
}
