import { useCallback, useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from './auth';
import './admin-bookings.css';

const labels = { new: 'Новые', scheduled: 'Мероприятие назначено', completed: 'Завершены', cancelled: 'Отменены' };
const next = { new: 'scheduled', scheduled: 'completed' };

export function AdminBookings() {
  const { user, withAuth } = useAuth();
  const [filters, setFilters] = useState({ status: '', date: '', search: '' });
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ results: [], count: 0 });
  const [counts, setCounts] = useState({});
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [selected, setSelected] = useState([]);
  const [target, setTarget] = useState('scheduled');
  const [pending, setPending] = useState(false);
  const [history, setHistory] = useState(null);
  const query = new URLSearchParams(Object.entries(filters).filter(([, value]) => value)).toString();

  const load = useCallback(async () => {
    try {
      const [list, totals] = await Promise.all([
        withAuth(`/admin/bookings/?${query}${query ? '&' : ''}page=${page}`),
        withAuth(`/admin/bookings/counts/?${query}`),
      ]);
      setData(list); setCounts(totals); setError('');
    } catch (err) { setError(err.message); }
  }, [withAuth, query, page]);
  useEffect(() => { if (user?.role === 'admin') load(); }, [load, user]);
  if (user?.role !== 'admin') return <Navigate to="/profile" replace />;

  function updateFilter(key, value) { setPage(1); setSelected([]); setFilters((old) => ({ ...old, [key]: value })); }
  async function change(booking) {
    const status = next[booking.status];
    if (!status) { setError('Для этой заявки следующий переход недоступен.'); return; }
    if (!window.confirm(`Изменить статус заявки №${booking.id} на «${labels[status]}»?`)) return;
    setPending(true); setMessage('');
    try {
      const updated = await withAuth(`/admin/bookings/${booking.id}/status/`, { method: 'PATCH', body: { status } });
      setData((old) => ({ ...old, results: old.results.map((item) => item.id === updated.id ? updated : item) }));
      setMessage(`Статус заявки №${booking.id} изменён.`); await load();
    } catch (err) { setError(err.message); }
    finally { setPending(false); }
  }
  async function bulk() {
    if (!selected.length) { setError('Выберите заявки.'); return; }
    if (!window.confirm(`Изменить статус выбранных заявок (${selected.length})?`)) return;
    setPending(true); setError('');
    try {
      const result = await withAuth('/admin/bookings/bulk-status/', { body: { ids: selected, status: target } });
      setMessage(`Изменено: ${result.updated.length}. ${result.errors.map((item) => `№${item.id}: ${item.detail}`).join(' ')}`);
      setSelected([]); await load();
    } catch (err) { setError(err.message); }
    finally { setPending(false); }
  }
  async function showHistory(id) {
    try { setHistory({ id, entries: await withAuth(`/admin/bookings/${id}/history/`) }); }
    catch (err) { setError(err.message); }
  }
  return <section className="admin-bookings">
    <div className="admin-heading"><div><p className="admin-eyebrow">ПАНЕЛЬ АДМИНИСТРАТОРА</p><h1>Заявки на мероприятия</h1><p>Просматривайте обращения и управляйте их статусом.</p></div><span className="admin-total">Найдено: {data.count}</span></div>
    <div className="admin-counters">{Object.entries(labels).map(([key, label]) => <div key={key}><span>{label}</span><strong>{counts[key] ?? '—'}</strong></div>)}</div>
    <div className="admin-filters">
      <label>Статус<select value={filters.status} onChange={(e) => updateFilter('status', e.target.value)}><option value="">Все статусы</option>{Object.entries(labels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
      <label>Дата мероприятия<input type="date" value={filters.date} onChange={(e) => updateFilter('date', e.target.value)} /></label>
      <label>Логин клиента<input type="search" placeholder="Поиск по логину" value={filters.search} onChange={(e) => updateFilter('search', e.target.value)} /></label>
      <button type="button" className="button secondary" onClick={() => { setFilters({ status: '', date: '', search: '' }); setPage(1); setSelected([]); }}>Сбросить</button>
    </div>
    {error && <p className="admin-alert" role="alert">{error}</p>}{message && <p className="admin-message" role="status">{message}</p>}
    <div className="admin-bulk"><span>Выбрано: {selected.length}</span><select aria-label="Новый статус выбранных заявок" value={target} onChange={(e) => setTarget(e.target.value)}><option value="scheduled">Мероприятие назначено</option><option value="completed">Завершено</option></select><button className="button secondary" type="button" disabled={pending || !selected.length} onClick={bulk}>Изменить выбранные</button></div>
    <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Выбор</th><th>Заявка</th><th>Клиент</th><th>Помещение</th><th>Мероприятие</th><th>Статус</th><th>Действия</th></tr></thead><tbody>
      {data.results.map((b) => <tr key={b.id}><td><input aria-label={`Выбрать заявку ${b.id}`} type="checkbox" checked={selected.includes(b.id)} onChange={(e) => setSelected(e.target.checked ? [...selected, b.id] : selected.filter((id) => id !== b.id))} /></td><td>№{b.id}</td><td><strong>{b.full_name || b.username}</strong><small>@{b.username}{b.phone && ` · ${b.phone}`}</small></td><td><strong>{b.room_name}</strong><small>{b.room_type} · до {b.room_capacity} чел.</small></td><td>{new Date(b.start_at).toLocaleString('ru-RU', { dateStyle: 'medium', timeStyle: 'short' })}</td><td><span className={`admin-status ${b.status}`}>{b.status_label}</span></td><td><div className="admin-actions"><button type="button" disabled={pending || !next[b.status]} onClick={() => change(b)}>{next[b.status] ? (b.status === 'new' ? 'Назначить' : 'Завершить') : 'Нет переходов'}</button><button type="button" onClick={() => showHistory(b.id)}>История</button></div></td></tr>)}
      {!data.results.length && <tr><td colSpan="7">Заявки не найдены.</td></tr>}</tbody></table></div>
    <div className="admin-pagination"><button type="button" className="button secondary" disabled={!data.previous} onClick={() => { setSelected([]); setPage(page - 1); }}>Назад</button><span>Страница {page}</span><button type="button" className="button secondary" disabled={!data.next} onClick={() => { setSelected([]); setPage(page + 1); }}>Далее</button></div>
    {history && <section className="admin-history"><button className="admin-close" type="button" onClick={() => setHistory(null)}>Закрыть</button><h2>История заявки №{history.id}</h2>{history.entries.length ? <ul>{history.entries.map((entry, i) => <li key={i}><strong>{labels[entry.old_status]} → {labels[entry.new_status]}</strong><br />{entry.changed_by || 'Удалённый пользователь'} · {new Date(entry.changed_at).toLocaleString('ru-RU')}</li>)}</ul> : <p>Изменений пока нет.</p>}</section>}
  </section>;
}
