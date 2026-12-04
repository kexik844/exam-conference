import { useCallback, useId, useLayoutEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigationType, useParams } from 'react-router-dom';
import { Brand } from './AuthPages';
import { useAuth } from './auth';
import { bookingDate, bookingTime, useResource } from './bookingData';
import { Field, FormError, SubmitButton, useSubmit } from './forms';
import { BackLink, CalendarIcon, ResourceFeedback } from './PortalUi';
import { useListQuery, usePageFallback } from './listQuery';
import { Button, EmptyState, Input, Pagination, StatusBadge } from './Ui';
import './portal.css';

export function Portal() {
  const { user, logout } = useAuth();
  const signOut = useSubmit(logout);
  const { pathname } = useLocation();
  const navigationType = useNavigationType();
  useLayoutEffect(() => {
    if (navigationType !== 'POP') window.scrollTo(0, 0);
  }, [pathname]);
  return (
    <div className="portal">
      <a className="skip-link" href="#portal-content">К содержимому</a>
      <header className="portal-header">
        <div className="portal-nav">
          <Brand href="/profile" />
          <nav aria-label="Разделы портала" className="portal-tabs">
            <NavLink to="/profile">Мои заявки</NavLink>
            <NavLink to="/rooms">Помещения</NavLink>
            {user.role === 'admin' && <NavLink to="/admin/bookings">Управление заявками</NavLink>}
          </nav>
          <div className="portal-actions">
            <form onSubmit={signOut.submit}>
              <Button type="submit" disabled={signOut.pending}>
                {signOut.pending ? 'Выходим…' : 'Выйти'}
              </Button>
            </form>
          </div>
        </div>
      </header>
      <main className="portal-main" id="portal-content" tabIndex={-1}>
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

function BookingRow({ booking, profile }) {
  return (
    <li>
      <Link to={`/bookings/${booking.id}`} className="booking-row" state={{ profile }}>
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
          <StatusBadge booking={booking} />
          {booking.review && <small className="review-indicator">★ {booking.review.rating} из 5</small>}
        </span>
        <span className="row-arrow" aria-hidden="true" />
      </Link>
    </li>
  );
}

export function ProfilePage() {
  const { user, withAuth } = useAuth();
  const { state, pathname, search } = useLocation();
  const { params, page, update } = useListQuery();
  const profile = pathname + search;
  const getOptions = useCallback((signal) => withAuth('/bookings/options/', { signal }), [withAuth]);
  const options = useResource(getOptions);
  const status = options.data?.statuses.find(({ value }) => value === params.get('status'))?.value || '';
  const ordering = ['start_at', '-start_at', 'created_at'].includes(params.get('ordering'))
    ? params.get('ordering') : '-created_at';
  const getBookings = useCallback((signal) => {
    const query = new URLSearchParams({ ordering, page });
    if (status) query.set('status', status);
    return withAuth(`/bookings/?${query}`, { signal });
  }, [ordering, page, status, withAuth]);
  const bookings = useResource(params.has('status') && !options.data ? null : getBookings);
  usePageFallback(bookings, page > 1, () => update({ page: null }, { replace: true }));

  return (
    <>
      <section className="portal-hero" aria-labelledby="profile-title">
        <div className="hero-copy">
          <h1 id="profile-title">Мои заявки</h1>
          <p>Заявку можно отменить до подтверждения.</p>
          <Button variant="hero-button" to="/rooms" state={{ profile }}><span aria-hidden="true">+</span> Новая заявка</Button>
        </div>
      </section>
      {state?.created && <p className="notice success portal-notice" role="status">Заявка отправлена. <Link to={`/bookings/${state.created}`}>Открыть заявку №{state.created}</Link></p>}
      <div className="workspace-grid">
        <section className="booking-section" aria-labelledby="booking-list">
          <div className="section-bar">
            <h2 id="booking-list">Бронирования {bookings.data && <span className="booking-count">{bookings.data.count}</span>}</h2>
            <div className="booking-filters">
              <Field name="status" label="Статус" value={status} disabled={!options.data} onChange={(event) => update({ status: event.target.value, page: null })} options={<>
                <option value="">Все статусы</option>
                {options.data?.statuses.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
              </>} />
              <Field name="ordering" label="Сортировка по дате" value={ordering} onChange={(event) => update({ ordering: event.target.value, page: null })} options={<>
                <option value="-created_at">Сначала новые заявки</option>
                <option value="-start_at">Поздние даты</option>
                <option value="start_at">Ранние даты</option>
              </>} />
            </div>
          </div>
          {(options.error || options.loading) && <ResourceFeedback resource={options} loading="Загружаем статусы…" error="Не удалось загрузить список статусов." />}
          <ResourceFeedback resource={bookings} loading="Загружаем заявки…" error="Не удалось загрузить заявки." />
          {bookings.data?.results.length > 0 && (
            <>
              <div className="booking-table-head" aria-hidden="true"><span>Помещение</span><span>Дата и время</span><span>Статус</span></div>
              <ul className="booking-rows">{bookings.data.results.map((booking) => <BookingRow key={booking.id} booking={booking} profile={profile} />)}</ul>
            </>
          )}
          {bookings.data?.results.length === 0 && (
            <EmptyState action={status
              ? <Button onClick={() => update({ status: null, page: null })}>Показать все заявки</Button>
              : <Button to="/rooms" state={{ profile }}>Выбрать помещение</Button>}>
              {status ? 'Заявок с таким статусом пока нет.' : 'У вас пока нет заявок.'}
            </EmptyState>
          )}
          <Pagination data={bookings.data} page={page} label="Страницы заявок"
            onPageChange={(value) => update({ page: value > 1 ? value : null })} />
        </section>
        <AccountCard user={user} />
      </div>
    </>
  );
}

function StarRating({ error }) {
  const [rating, setRating] = useState(0);
  const errorId = useId();

  return (
    <fieldset className="rating-field">
      <legend>Оценка</legend>
      <div className="rating-options">
        {[1, 2, 3, 4, 5].map((value) => (
          <label key={value} className={value <= rating ? 'rating-option filled' : 'rating-option'}>
            <Input type="radio" name="rating" value={value} checked={value === rating}
              onChange={() => setRating(value)} aria-label={`${value} из 5`}
              aria-invalid={error ? true : undefined} aria-describedby={error ? errorId : undefined} required />
            <span className="rating-star" aria-hidden="true" />
          </label>
        ))}
      </div>
      {error && <span id={errorId} className="field-error" role="alert">{error}</span>}
    </fieldset>
  );
}

function ReviewForm({ onSend }) {
  const form = useSubmit(onSend);
  return (
    <form className="stack" onSubmit={form.submit} onChange={form.clear} aria-busy={form.pending}>
      <FormError errors={form.errors} />
      <StarRating error={form.errors.rating?.[0]} />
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
          <StatusBadge booking={booking} />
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
                  <Button type="submit" variant="danger-button" disabled={cancel.pending}>{cancel.pending ? 'Отменяем…' : 'Да, отменить'}</Button>
                  <Button disabled={cancel.pending} onClick={() => setConfirming(false)}>Оставить заявку</Button>
                </div>
              </form>
            ) : <Button variant="danger-button" onClick={() => setConfirming(true)}>Отменить заявку</Button>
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
  const { state } = useLocation();
  const { withAuth } = useAuth();
  const getBooking = useCallback((signal) => withAuth(`/bookings/${id}/`, { signal }), [id, withAuth]);
  const booking = useResource(getBooking);
  return (
    <div className="detail-page">
      <BackLink to={state?.profile || "/profile"}>Мои заявки</BackLink>
      {booking.error?.status === 404
        ? <p className="resource-message" role="alert">Заявка не найдена.</p>
        : <ResourceFeedback resource={booking} loading="Загружаем заявку…" error="Не удалось загрузить заявку." />}
      {booking.data && <BookingDetails key={booking.data.id} initialBooking={booking.data} />}
    </div>
  );
}
