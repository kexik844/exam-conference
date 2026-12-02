import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from './auth';
import { Field, FormError, SubmitButton, useSubmit } from './forms';
import { BookingStatus, formatBookingDate, useBookingData } from './bookingData';

export function BookingDetail({ id }) {
  const { withAuth } = useAuth();
  const url = `/bookings/${id}/`;
  const detail = useBookingData(url, withAuth);
  const [submitted, setSubmitted] = useState(false);
  const cancel = useSubmit(async () => {
    detail.setData(await withAuth(`${url}cancel/`, { method: 'POST' }));
  });
  const review = useSubmit(async (body) => {
    const saved = await withAuth(`${url}review/`, { body });
    detail.setData((booking) => ({ ...booking, review: saved }));
    setSubmitted(true);
  });

  return (
    <section className="panel booking-detail" aria-labelledby="booking-title">
      <Link to="/profile">← Мои заявки</Link>
      <h2 id="booking-title">Заявка №{id}</h2>
      {detail.loading && <p role="status">Загружаем заявку…</p>}
      {detail.error && (
        <div className="inline-notice" role="alert">
          <p>{detail.error.status === 404 ? 'Заявка не найдена.' : 'Не удалось загрузить заявку.'}</p>
          {detail.error.status !== 404 && (
            <button type="button" className="button secondary" onClick={detail.reload}>Повторить</button>
          )}
        </div>
      )}
      {detail.data && (
        <>
          <div className="booking-detail-summary">
            <h3>{detail.data.room_name}</h3>
            <BookingStatus booking={detail.data} />
            {detail.data.review && (
              <span className="review-result" role="status">
                {submitted ? 'Отзыв отправлен' : 'Отзыв оставлен'} · {detail.data.review.rating}/5
              </span>
            )}
          </div>
          <dl className="account-details">
            <div><dt>Начало</dt><dd>{formatBookingDate(detail.data.start_at)} МСК</dd></div>
            <div><dt>Длительность</dt><dd>{detail.data.duration_minutes} мин.</dd></div>
            <div><dt>Оплата</dt><dd>{detail.data.payment_method_label}</dd></div>
          </dl>

          {detail.data.status === 'new' && (
            <form className="stack" onSubmit={cancel.submit}>
              <FormError errors={cancel.errors} />
              <button type="submit" className="button secondary" disabled={cancel.pending}>
                {cancel.pending ? 'Отменяем заявку…' : 'Отменить заявку'}
              </button>
            </form>
          )}
          {detail.data.review && <p className="review-text">{detail.data.review.text}</p>}
          {detail.data.status === 'completed' && !detail.data.review && (
            <form className="stack review-form" onSubmit={review.submit} onChange={review.clear} noValidate>
              <h3>Отзыв о мероприятии</h3>
              <FormError errors={review.errors} />
              <Field name="rating" label="Оценка" errors={review.errors} defaultValue="" required options={
                <>
                  <option value="" disabled>Выберите оценку</option>
                  {[5, 4, 3, 2, 1].map((rating) => <option value={rating} key={rating}>{rating}</option>)}
                </>
              } />
              <Field name="text" label="Отзыв" multiline rows={4} maxLength={2000} errors={review.errors} required />
              <SubmitButton pending={review.pending} busyLabel="Отправляем отзыв…">Отправить отзыв</SubmitButton>
            </form>
          )}
        </>
      )}
    </section>
  );
}
