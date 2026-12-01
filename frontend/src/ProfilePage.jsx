import { useCallback, useEffect, useState } from 'react';
import { Brand } from './AuthPages';
import { api } from './api';
import { useAuth } from './auth';
import { Field, FormError, SubmitButton, useSubmit } from './forms';

const dateFormat = new Intl.DateTimeFormat('ru', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Moscow',
});

async function listRooms() {
  const rooms = [];
  let page = 1;
  let next = true;
  while (next) {
    const data = await api(`/rooms/?page=${page}`);
    rooms.push(...data.results);
    next = data.next;
    page += 1;
  }
  return rooms;
}

function BookingForm({ onCreated }) {
  const { withAuth } = useAuth();
  const [rooms, setRooms] = useState([]);
  const [roomStatus, setRoomStatus] = useState('loading');
  const [created, setCreated] = useState(false);

  const load = useCallback(async () => {
    setRoomStatus('loading');
    try {
      setRooms(await listRooms());
      setRoomStatus('ready');
    } catch {
      setRoomStatus('error');
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const form = useSubmit(async (values, element) => {
    await withAuth('/bookings/', {
      body: { ...values, start_at: values.start_at ? `${values.start_at}+03:00` : '' },
    });
    element.reset();
    setCreated(true);
    onCreated();
  });

  return (
    <section className="panel" aria-labelledby="create-booking">
      <h2 id="create-booking">Новая заявка</h2>
      {roomStatus === 'loading' && <p role="status">Загружаем помещения…</p>}
      {roomStatus === 'error' && (
        <div className="inline-notice" role="alert">
          <p>Не удалось загрузить помещения.</p>
          <button type="button" className="button secondary" onClick={load}>Повторить</button>
        </div>
      )}
      {roomStatus === 'ready' && !rooms.length && <p>Нет доступных помещений.</p>}
      {roomStatus === 'ready' && rooms.length > 0 && (
        <form className="stack" onSubmit={(event) => { setCreated(false); form.submit(event); }} onChange={form.clear} noValidate aria-busy={form.pending}>
          {created && <p className="notice success" role="status">Заявка отправлена.</p>}
          <FormError errors={form.errors} />
          <Field name="room" label="Помещение" errors={form.errors} defaultValue="" required options={
            <>
              <option value="" disabled>Выберите помещение</option>
              {rooms.map((room) => <option value={room.id} key={room.id}>{room.name} · до {room.capacity} мест</option>)}
            </>
          } />
          <Field name="start_at" label="Дата и время" type="datetime-local" hint="Московское время" errors={form.errors} required />
          <Field name="payment_method" label="Способ оплаты" errors={form.errors} defaultValue="on_site" required options={
            <><option value="on_site">На месте</option><option value="sbp">СБП</option></>
          } />
          <SubmitButton pending={form.pending} busyLabel="Отправляем заявку…">Отправить заявку</SubmitButton>
        </form>
      )}
    </section>
  );
}

export function ProfilePage() {
  const { user, logout, withAuth } = useAuth();
  const [page, setPage] = useState(1);
  const [bookings, setBookings] = useState(null);
  const [listStatus, setListStatus] = useState('loading');
  const signOut = useSubmit(logout);

  const load = useCallback(async (nextPage) => {
    setListStatus('loading');
    try {
      const result = await withAuth(`/bookings/?page=${nextPage}`);
      setBookings(result);
      setPage(nextPage);
      setListStatus('ready');
    } catch {
      setListStatus('error');
    }
  }, [withAuth]);

  useEffect(() => { load(1); }, [load]);

  return (
    <div className="profile-layout">
      <header className="profile-header">
        <div className="profile-nav">
          <Brand href="/profile" />
          <div className="nav-actions">
            {user.role === 'admin' && <a className="admin-link" href="/admin/">Администрирование</a>}
            <form onSubmit={signOut.submit}>
              <button type="submit" className="button secondary" disabled={signOut.pending}>
                {signOut.pending ? 'Выходим…' : 'Выйти'}
              </button>
            </form>
          </div>
        </div>
      </header>

      <main className="profile-main">
        <FormError errors={signOut.errors} />
        <div className="profile-top">
          <div>
            <p className="profile-kicker">{user.role === 'admin' ? 'Администратор' : 'Личный кабинет'}</p>
            <h1>{user.full_name || user.username}</h1>
          </div>
          <dl className="account-details">
            <div><dt>Логин</dt><dd>{user.username}</dd></div>
            {user.email && <div><dt>Почта</dt><dd>{user.email}</dd></div>}
            {user.phone && <div><dt>Телефон</dt><dd>{user.phone}</dd></div>}
          </dl>
        </div>
        <div className="profile-grid">
          <section aria-labelledby="booking-list" className="panel">
            <h2 id="booking-list">Мои заявки</h2>
            {listStatus === 'loading' && <p role="status">Загружаем заявки…</p>}
            {listStatus === 'error' && (
              <div className="inline-notice" role="alert">
                <p>Не удалось загрузить заявки.</p>
                <button type="button" className="button secondary" onClick={() => load(page)}>Повторить</button>
              </div>
            )}
            {listStatus === 'ready' && (
              <>
                {bookings.results.length ? (
                  <ul className="booking-list">
                    {bookings.results.map((booking) => (
                      <li key={booking.id}>
                        <div>
                          <strong>{booking.room_name}</strong>
                          <small>{dateFormat.format(new Date(booking.start_at))} · {booking.payment_method_label}</small>
                        </div>
                        <span className={`status-tag ${booking.status}`}>{booking.status_label}</span>
                      </li>
                    ))}
                  </ul>
                ) : <p className="empty-message">Заявок пока нет. Оформите первую в форме бронирования.</p>}
                {(bookings.previous || bookings.next) && (
                  <nav className="pagination" aria-label="Страницы заявок">
                    <button className="button secondary" type="button" disabled={!bookings.previous} onClick={() => load(page - 1)}>Назад</button>
                    <span>Страница {page}</span>
                    <button className="button secondary" type="button" disabled={!bookings.next} onClick={() => load(page + 1)}>Далее</button>
                  </nav>
                )}
              </>
            )}
          </section>
          <BookingForm onCreated={() => load(1)} />
        </div>
      </main>
    </div>
  );
}
