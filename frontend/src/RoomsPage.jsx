import { useCallback, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from './auth';
import { listRooms, moscowInput, useResource } from './bookingData';
import { Field, FormError, SubmitButton, useSubmit } from './forms';
import { BackLink, CalendarIcon, ResourceFeedback } from './PortalUi';

function BookingForm({ room, options }) {
  const { withAuth } = useAuth();
  const navigate = useNavigate();
  const form = useSubmit(async (values) => {
    const booking = await withAuth('/bookings/', {
      body: { ...values, room: room.id, start_at: `${values.start_at}+03:00` },
    });
    navigate('/profile', { state: { created: booking.id } });
  });

  return (
    <section className="reservation-panel" aria-labelledby="create-booking">
      <div className="reservation-heading"><CalendarIcon /><h2 id="create-booking">Параметры брони</h2></div>
      <ResourceFeedback resource={options} loading="Загружаем способы оплаты…" error="Не удалось загрузить способы оплаты." />
      {!room && <p className="reservation-empty">Выберите помещение, чтобы указать время и способ оплаты.</p>}
      {room && options.data && (
        <form className="stack" onSubmit={form.submit} onChange={form.clear} aria-busy={form.pending}>
          <div className="selected-room"><span>Выбранное помещение</span><strong>{room.name}</strong></div>
          <FormError errors={form.errors.room ? { detail: 'Это помещение больше недоступно. Обновите список помещений.' } : form.errors} />
          <Field name="start_at" label="Дата и время" type="datetime-local"
            min={moscowInput(new Date(Date.now() + 60000))} hint="Московское время" errors={form.errors} required />
          <Field name="duration_minutes" label="Длительность, мин." type="number" min={1}
            max={options.data.max_duration_minutes} defaultValue={options.data.default_duration_minutes}
            errors={form.errors} required />
          <Field name="payment_method" label="Способ оплаты" errors={form.errors} defaultValue="" required options={
            <>
              <option value="" disabled>Выберите способ оплаты</option>
              {options.data.payment_methods.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
            </>
          } />
          <SubmitButton pending={form.pending} busyLabel="Отправляем заявку…">Отправить заявку <span aria-hidden="true">→</span></SubmitButton>
        </form>
      )}
    </section>
  );
}

export function RoomsPage() {
  const { withAuth } = useAuth();
  const [selectedId, setSelectedId] = useState(null);
  const getOptions = useCallback(() => withAuth('/bookings/options/'), [withAuth]);
  const rooms = useResource(listRooms);
  const options = useResource(getOptions);
  const room = rooms.data?.find(({ id }) => id === selectedId);

  return (
    <>
      <BackLink to="/profile">Мои заявки</BackLink>
      <div className="catalog-heading">
        <h1>Выберите помещение</h1>
        <p>Подберите зал по формату и вместимости.</p>
      </div>
      <div className="catalog-grid">
        <section className="catalog-list" aria-label="Доступные помещения">
          <ResourceFeedback resource={rooms} loading="Загружаем помещения…" error="Не удалось загрузить помещения." />
          {rooms.data?.length === 0 && <p className="resource-message">Сейчас нет доступных помещений.</p>}
          {rooms.data?.length > 0 && (
            <div className="room-grid">
              {rooms.data.map((item) => (
                <button key={item.id} className="room-card" type="button" aria-pressed={room?.id === item.id} onClick={() => setSelectedId(item.id)}>
                  <span className={`room-illustration ${item.room_type}`} aria-hidden="true"><i /><i /><i /></span>
                  <span className="room-card-content">
                    <span className="room-type">{item.room_type_label}</span>
                    <strong>{item.name}</strong>
                    <span className="room-capacity">До {item.capacity} мест</span>
                    <span className="room-radio" aria-hidden="true" />
                  </span>
                </button>
              ))}
            </div>
          )}
          {room && <a className="mobile-booking-link" href="#create-booking">К параметрам брони ↓</a>}
        </section>
        <BookingForm room={room} options={options} />
      </div>
    </>
  );
}
