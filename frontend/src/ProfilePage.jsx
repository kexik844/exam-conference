import { useCallback, useLayoutEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useParams } from 'react-router-dom';
import { Brand } from './AuthPages';
import { useAuth } from './auth';
import { bookingDate, bookingTime, useResource } from './bookingData';
import { Field, FormError, SubmitButton, useSubmit } from './forms';
import { BackLink, CalendarIcon, ResourceFeedback, StatusTag } from './PortalUi';
import './portal.css';

export function Portal() {
  const { user, logout } = useAuth();
  const signOut = useSubmit(logout);
  const { pathname } = useLocation();
  useLayoutEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  return (
    <div className="portal">
      <header className="portal-header">
        <div className="portal-nav">
          <Brand href="/profile" />
          <nav aria-label="Личный кабинет" className="portal-tabs">
            <NavLink to="/profile">Мои заявки</NavLink>
            <NavLink to="/rooms">Помещения</NavLink>
          </nav>
          <div className="portal-actions">
            {user.role === 'admin' && <NavLink to="/admin/bookings">Управление заявками</NavLink>}
            <form onSubmit={signOut.submit}>
              <button type="submit" className="button secondary" disabled={signOut.pending}>
                {signOut.pending ? 'Выходим…' : 'Выйти'}
              </button>
            </form>
          </div>
        </div>
      </header>
      <main className="portal-main">
        <FormError errors={signOut.errors} />
        <Outlet />
      </main>
    </div>
  );
}

function AccountCard({ user }) {
  const name = user.full_name || user.username;
  const initials = name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase();
  return (
    <aside className="account-card" aria-label="Профиль">
      <div className="account-title"><span className="initials" aria-hidden="true">{initials}</span><span>Профиль</span></div>
      <h2>{name}</h2>
      <dl>
        <div><dt>Логин</dt><dd>{user.username}</dd></div>
        {user.email && <div><dt>Почта</dt><dd>{user.email}</dd></div>}
        {user.phone && <div><dt>Телефон</dt><dd>{user.phone}</dd></div>}
      </dl>
    </aside>
  );
}

function BookingRow({ booking }) {
  return (
    <li>
      <Link to={`/bookings/${booking.id}`} className="booking-row">
        <span className="row-icon"><CalendarIcon /></span>
        <span className="row-room">
          <strong>{booking.room_name}</strong>
          <small>Заявка №{booking.id} · {booking.payment_method_label}</small>
        </span>
        <span className="row-date">
          <strong>{bookingDate(booking.start_at)}</strong>
          <small>{bookingTime(booking.start_at)} МСК</small>
        </span>
        <span className="row-status">
          <StatusTag booking={booking} />
          {booking.review && <small className="review-indicator">★ {booking.review.rating} из 5</small>}
        </span>
        <span className="row-arrow" aria-hidden="true" />
      </Link>
    </li>
  );
}

export function ProfilePage() {
  const { user, withAuth } = useAuth();
  const { state } = useLocation();
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [ordering, setOrdering] = useState('-created_at');
  const getOptions = useCallback(() => withAuth('/bookings/options/'), [withAuth]);
  const getBookings = useCallback(() => {
    const params = new URLSearchParams({ ordering, page });
    if (status) params.set('status', status);
    return withAuth(`/bookings/?${params}`);
  }, [ordering, page, status, withAuth]);
  const options = useResource(getOptions);
  const bookings = useResource(getBookings);

  return (
    <>
      <section className="portal-hero" aria-labelledby="profile-title">
        <div className="hero-copy">
          <h1 id="profile-title">Мои заявки</h1>
          <p>Заявку можно отменить до подтверждения.</p>
          <Link className="button hero-button" to="/rooms"><span aria-hidden="true">+</span> Новая заявка</Link>
        </div>
      </section>
      {state?.created && <p className="notice success portal-notice" role="status">Заявка отправлена. <Link to={`/bookings/${state.created}`}>Открыть заявку №{state.created}</Link></p>}
      <div className="workspace-grid">
        <section className="booking-section" aria-labelledby="booking-list">
          <div className="section-bar">
            <h2 id="booking-list">Бронирования {bookings.data && <span className="booking-count">{bookings.data.count}</span>}</h2>
            <div className="booking-filters">
              <select aria-label="Статус" value={status} disabled={!options.data} onChange={(event) => { setStatus(event.target.value); setPage(1); }}>
                <option value="">Все статусы</option>
                {options.data?.statuses.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
              </select>
              <select aria-label="Сортировка по дате" value={ordering} onChange={(event) => { setOrdering(event.target.value); setPage(1); }}>
                <option value="-created_at">Сначала новые заявки</option>
                <option value="-start_at">Поздние даты</option>
                <option value="start_at">Ранние даты</option>
              </select>
            </div>
          </div>
          {options.error && <ResourceFeedback resource={options} error="Не удалось загрузить список статусов." />}
          <ResourceFeedback resource={bookings} loading="Загружаем заявки…" error="Не удалось загрузить заявки." />
          {bookings.data?.results.length > 0 && (
            <>
              <div className="booking-table-head" aria-hidden="true"><span>Помещение</span><span>Дата и время</span><span>Статус</span></div>
              <ul className="booking-rows">{bookings.data.results.map((booking) => <BookingRow key={booking.id} booking={booking} />)}</ul>
            </>
          )}
          {bookings.data && !bookings.data.results.length && (
            <div className="resource-message empty-bookings">
              <CalendarIcon />
              <p>{status ? 'Заявок с таким статусом пока нет.' : 'У вас пока нет заявок.'}</p>
              <Link to="/rooms">Выбрать помещение →</Link>
            </div>
          )}
          {(bookings.data?.previous || bookings.data?.next) && (
            <nav className="pagination" aria-label="Страницы заявок">
              <button className="button secondary" type="button" disabled={!bookings.data.previous} onClick={() => setPage(page - 1)}>Назад</button>
              <span>Страница {page}</span>
              <button className="button secondary" type="button" disabled={!bookings.data.next} onClick={() => setPage(page + 1)}>Далее</button>
            </nav>
          )}
        </section>
        <AccountCard user={user} />
      </div>
    </>
  );
}

function ReviewForm({ onSend }) {
  const form = useSubmit(onSend);
  return (
    <form className="stack" onSubmit={form.submit} onChange={form.clear}>
      <FormError errors={form.errors} />
      <Field name="rating" label="Оценка" errors={form.errors} required defaultValue="" options={
        <>
          <option value="" disabled>Выберите оценку от 1 до 5</option>
          {[5, 4, 3, 2, 1].map((rating) => <option key={rating} value={rating}>{rating} из 5</option>)}
        </>
      } />
      <Field name="text" label="Комментарий" errors={form.errors} multiline rows={4} maxLength={2000}
        placeholder="Расскажите, как прошло мероприятие" required />
      <SubmitButton pending={form.pending} busyLabel="Отправляем отзыв…">Отправить отзыв</SubmitButton>
    </form>
  );
}

function BookingDetails({ initialBooking }) {
  const { withAuth } = useAuth();
  const [booking, setBooking] = useState(initialBooking);
  const [confirming, setConfirming] = useState(false);
  const [feedback, setFeedback] = useState('');
  const cancel = useSubmit(async () => {
    try {
      setBooking(await withAuth(`/bookings/${booking.id}/cancel/`, { method: 'POST' }));
      setConfirming(false);
      setFeedback('Заявка отменена.');
    } catch (error) {
      if (error.status === 409) {
        setBooking(await withAuth(`/bookings/${booking.id}/`));
        setConfirming(false);
        setFeedback(error.message);
        return;
      }
      throw error;
    }
  });

  async function sendReview(values) {
    try {
      const review = await withAuth(`/bookings/${booking.id}/review/`, { body: values });
      setBooking((current) => ({ ...current, review }));
      setFeedback('Отзыв отправлен.');
    } catch (error) {
      if (error.status === 409) {
        setBooking(await withAuth(`/bookings/${booking.id}/`));
        setFeedback(error.message);
        return;
      }
      throw error;
    }
  }

  return (
    <>
      <div className="detail-heading">
        <p>Заявка №{booking.id}</p>
        <h1>{booking.room_name}</h1>
        <div className="detail-status">
          <StatusTag booking={booking} />
          {booking.review && <span className="review-indicator">★ {booking.review.rating} из 5 · Отзыв оставлен</span>}
          {feedback && <span role="status">{feedback}</span>}
        </div>
      </div>
      <div className="workspace-grid detail-grid">
        <section className="detail-card" aria-labelledby="event-details">
          <h2 id="event-details">Детали мероприятия</h2>
          <dl className="event-facts">
            <div><dt>Дата</dt><dd>{bookingDate(booking.start_at)}</dd></div>
            <div><dt>Начало</dt><dd>{bookingTime(booking.start_at)} МСК</dd></div>
            <div><dt>Длительность</dt><dd>{booking.duration_minutes} мин.</dd></div>
            <div><dt>Способ оплаты</dt><dd>{booking.payment_method_label}</dd></div>
          </dl>
          {booking.status === 'new' && (
            confirming ? (
              <form className="cancel-form" onSubmit={cancel.submit}>
                <p>Отменить заявку и освободить время?</p>
                <FormError errors={cancel.errors} />
                <div>
                  <button type="submit" className="button danger-button" disabled={cancel.pending}>{cancel.pending ? 'Отменяем…' : 'Да, отменить'}</button>
                  <button type="button" className="button secondary" disabled={cancel.pending} onClick={() => setConfirming(false)}>Оставить заявку</button>
                </div>
              </form>
            ) : <button type="button" className="button danger-button" onClick={() => setConfirming(true)}>Отменить заявку</button>
          )}
        </section>
        {(booking.status === 'completed' || booking.review) && (
          <section className="detail-card review-card" aria-labelledby="event-review">
            <h2 id="event-review">{booking.review ? 'Ваш отзыв' : 'Оставить отзыв'}</h2>
            {booking.review ? <p className="review-text">{booking.review.text}</p> : <ReviewForm onSend={sendReview} />}
          </section>
        )}
      </div>
    </>
  );
}

export function BookingDetailPage() {
  const { id } = useParams();
  const { withAuth } = useAuth();
  const getBooking = useCallback(() => withAuth(`/bookings/${id}/`), [id, withAuth]);
  const booking = useResource(getBooking);
  return (
    <div className="detail-page">
      <BackLink to="/profile">Мои заявки</BackLink>
      {booking.error?.status === 404
        ? <p className="resource-message" role="alert">Заявка не найдена.</p>
        : <ResourceFeedback resource={booking} loading="Загружаем заявку…" error="Не удалось загрузить заявку." />}
      {booking.data && <BookingDetails key={booking.data.id} initialBooking={booking.data} />}
    </div>
  );
}
