import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Brand } from './AuthPages';
import { BookingDetail } from './BookingDetail';
import { BookingStatus, formatBookingDate, useBookingData } from './bookingData';
import { api } from './api';
import { useAuth } from './auth';
import { Field, FormError, SubmitButton, useSubmit } from './forms';

async function listRooms(path) {
  const rooms = [];
  let page = 1;
  let next = true;
  while (next) {
    const data = await api(`${path}?page=${page}`);
    rooms.push(...data.results);
    next = data.next;
    page += 1;
  }
  return rooms;
}

function BookingForm({ options, onCreated }) {
  const { withAuth } = useAuth();
  const rooms = useBookingData('/rooms/', listRooms);
  const [created, setCreated] = useState(false);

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
      {rooms.loading && <p role="status">Загружаем помещения…</p>}
      {rooms.error && (
        <div className="inline-notice" role="alert">
          <p>Не удалось загрузить помещения.</p>
          <button type="button" className="button secondary" onClick={rooms.reload}>Повторить</button>
        </div>
      )}
      {rooms.data?.length === 0 && <p>Нет доступных помещений.</p>}
      {rooms.data?.length > 0 && (
        <form className="stack" onSubmit={(event) => { setCreated(false); form.submit(event); }} onChange={form.clear} noValidate aria-busy={form.pending}>
          {created && <p className="notice success" role="status">Заявка отправлена.</p>}
          <FormError errors={form.errors} />
          <Field name="room" label="Помещение" errors={form.errors} defaultValue="" required options={
            <>
              <option value="" disabled>Выберите помещение</option>
              {rooms.data.map((room) => <option value={room.id} key={room.id}>{room.name} · до {room.capacity} мест</option>)}
            </>
          } />
          <Field name="start_at" label="Дата и время" type="datetime-local" hint="Московское время" errors={form.errors} required />
          <Field
            name="duration_minutes" label="Длительность, мин." type="number" min={1}
            max={options.max_duration_minutes} defaultValue={options.default_duration_minutes}
            errors={form.errors} required
          />
          <Field name="payment_method" label="Способ оплаты" errors={form.errors} required options={
            options.payment_methods.map(({ value, label }) => <option key={value} value={value}>{label}</option>)
          } />
          <SubmitButton pending={form.pending} busyLabel="Отправляем заявку…">Отправить заявку</SubmitButton>
        </form>
      )}
    </section>
  );
}

function MyBookings() {
  const { withAuth } = useAuth();
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [ordering, setOrdering] = useState('-created_at');
  const options = useBookingData('/bookings/options/', withAuth);
  const params = new URLSearchParams({ page, ordering });
  if (status) params.set('status', status);
  const bookings = useBookingData(`/bookings/?${params}`, withAuth);

  function refreshAfterCreate() {
    setStatus('');
    setOrdering('-created_at');
    setPage(1);
    bookings.reload();
  }

  return (
    <div className="profile-grid">
      <section aria-labelledby="booking-list" className="panel">
        <h2 id="booking-list">Мои заявки</h2>
        <div className="booking-filters">
          {options.data && (
            <Field name="booking-status" label="Статус" value={status} onChange={(event) => {
              setStatus(event.target.value);
              setPage(1);
            }} options={
              <>
                <option value="">Все статусы</option>
                {options.data.statuses.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
              </>
            } />
          )}
          <Field name="booking-ordering" label="Сортировка" value={ordering} onChange={(event) => {
            setOrdering(event.target.value);
            setPage(1);
          }} options={
            <>
              <option value="-created_at">Сначала новые заявки</option>
              <option value="start_at">По дате начала ↑</option>
              <option value="-start_at">По дате начала ↓</option>
            </>
          } />
        </div>
        {bookings.loading && <p role="status">Загружаем заявки…</p>}
        {bookings.error && (
          <div className="inline-notice" role="alert">
            <p>Не удалось загрузить заявки.</p>
            <button type="button" className="button secondary" onClick={bookings.reload}>Повторить</button>
          </div>
        )}
        {bookings.data && (
          <>
            {bookings.data.results.length ? (
              <ul className="booking-list">
                {bookings.data.results.map((booking) => (
                  <li key={booking.id}>
                    <div>
                      <Link className="booking-link" to={`/profile/bookings/${booking.id}`}>
                        {booking.room_name}
                      </Link>
                      <small>{formatBookingDate(booking.start_at)} · {booking.payment_method_label}</small>
                    </div>
                    <div className="booking-indicators">
                      <BookingStatus booking={booking} />
                      {booking.review && <span className="review-result">Отзыв · {booking.review.rating}/5</span>}
                    </div>
                  </li>
                ))}
              </ul>
            ) : <p className="empty-message">{status ? 'Заявок с этим статусом нет.' : 'Заявок пока нет.'}</p>}
            {(bookings.data.previous || bookings.data.next) && (
              <nav className="pagination" aria-label="Страницы заявок">
                <button className="button secondary" type="button" disabled={!bookings.data.previous} onClick={() => setPage(page - 1)}>Назад</button>
                <span>Страница {page}</span>
                <button className="button secondary" type="button" disabled={!bookings.data.next} onClick={() => setPage(page + 1)}>Далее</button>
              </nav>
            )}
          </>
        )}
      </section>
      {options.loading && <p role="status">Загружаем параметры бронирования…</p>}
      {options.error && (
        <section className="panel inline-notice" role="alert">
          <p>Не удалось загрузить параметры бронирования.</p>
          <button type="button" className="button secondary" onClick={options.reload}>Повторить</button>
        </section>
      )}
      {options.data && <BookingForm options={options.data} onCreated={refreshAfterCreate} />}
    </div>
  );
}

export function ProfilePage() {
  const { user, logout } = useAuth();
  const { bookingId } = useParams();
  const signOut = useSubmit(logout);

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
        {bookingId ? <BookingDetail key={bookingId} id={bookingId} /> : <MyBookings />}
      </main>
    </div>
  );
}
