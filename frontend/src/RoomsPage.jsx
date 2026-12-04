import { useCallback } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { api, ApiError } from './api';
import { useAuth } from './auth';
import { moscowInput, useResource } from './bookingData';
import { Field, FormError, SubmitButton, useSubmit } from './forms';
import { positiveInteger, useListQuery, usePageFallback } from './listQuery';
import { BackLink, CalendarIcon, ResourceFeedback } from './PortalUi';
import { Button, EmptyState, Pagination } from './Ui';

const capacityOptions = [10, 25, 50, 100];
const loadRoomTypes = (signal) => api('/rooms/options/', { signal });

export function RoomsPage() {
  const { pathname, search, state } = useLocation();
  const { params, page, update } = useListQuery();
  const roomTypes = useResource(loadRoomTypes);
  const type = roomTypes.data?.room_types.find(({ value }) => value === params.get('room_type'))?.value || '';
  const capacity = positiveInteger(params.get('min_capacity'));
  const loadRooms = useCallback((signal) => {
    const query = new URLSearchParams({ page });
    if (type) query.set('room_type', type);
    if (capacity) query.set('min_capacity', capacity);
    return api(`/rooms/?${query}`, { signal });
  }, [page, type, capacity]);
  // Wait for the dictionary only when it is needed to validate a URL filter.
  const rooms = useResource(params.has('room_type') && !roomTypes.data ? null : loadRooms);
  usePageFallback(rooms, page > 1, () => update({ page: null }, { replace: true }));
  const filtered = Boolean(type || capacity);
  const profile = state?.profile || '/profile';
  const reset = () => update({ room_type: null, min_capacity: null, page: null });

  return (
    <>
      <BackLink to={profile}>Мои заявки</BackLink>
      <div className="catalog-heading">
        <h1>Помещения</h1>
        <p>Выберите зал для вашего мероприятия.</p>
      </div>
      <section className="catalog-list" aria-label="Доступные помещения">
        <div className="catalog-filters">
          <Field name="room_type" label="Тип помещения" value={type} disabled={!roomTypes.data}
            onChange={(event) => update({ room_type: event.target.value, page: null })} options={
              <>
                <option value="">Все типы</option>
                {roomTypes.data?.room_types.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
              </>
            } />
          <Field name="min_capacity" label="Вместимость" value={capacity || ''}
            onChange={(event) => update({ min_capacity: event.target.value, page: null })} options={
              <>
                <option value="">Любая вместимость</option>
                {capacity && !capacityOptions.includes(capacity) && <option value={capacity}>От {capacity} мест</option>}
                {capacityOptions.map((value) => <option key={value} value={value}>От {value} мест</option>)}
              </>
            } />
          {filtered && <Button onClick={reset}>Сбросить фильтры</Button>}
        </div>
        <ResourceFeedback resource={roomTypes} loading="Загружаем типы помещений…" error="Не удалось загрузить типы помещений." />
        <ResourceFeedback resource={rooms} loading="Загружаем помещения…" error="Не удалось загрузить помещения." />
        {rooms.data?.results.length === 0 && (
          <EmptyState action={filtered && <Button onClick={reset}>Показать все помещения</Button>}>
            {filtered ? 'По вашим фильтрам помещения не найдены.' : 'Сейчас нет доступных помещений.'}
          </EmptyState>
        )}
        {rooms.data?.results.length > 0 && (
          <div className="room-grid">
            {rooms.data.results.map((room) => (
              <LinkRoom key={room.id} room={room} catalog={pathname + search} profile={profile} />
            ))}
          </div>
        )}
        <Pagination data={rooms.data} page={page} label="Страницы каталога"
          onPageChange={(value) => update({ page: value > 1 ? value : null })} />
      </section>
    </>
  );
}

function LinkRoom({ room, catalog, profile }) {
  return (
    <Button to={`/rooms/${room.id}/book`} state={{ catalog, profile }} variant="room-card">
      <span className={`room-illustration ${room.room_type}`} aria-hidden="true"><i /><i /><i /></span>
      <span className="room-card-content">
        <span className="room-type">{room.room_type_label}</span>
        <strong>{room.name}</strong>
        <span className="room-capacity">До {room.capacity} мест</span>
        <span className="room-arrow" aria-hidden="true">→</span>
      </span>
    </Button>
  );
}

function BookingForm({ room, options }) {
  const { withAuth } = useAuth();
  const navigate = useNavigate();
  const form = useSubmit(async (values) => {
    const start = `${values.start_at}+03:00`;
    if (new Date(start).getTime() <= Date.now()) {
      throw new ApiError(400, { start_at: ['Выберите дату и время в будущем.'] });
    }
    const booking = await withAuth('/bookings/', {
      body: { ...values, room: room.id, start_at: start },
    });
    navigate('/profile', { state: { created: booking.id } });
  });

  return (
    <form className="stack" onSubmit={form.submit} onChange={form.clear} aria-busy={form.pending}>
      <FormError errors={form.errors} message={form.errors.room?.[0] || form.errors.detail} />
      <Field name="start_at" label="Дата и время" type="datetime-local"
        min={moscowInput(new Date(Date.now() + 60000))} hint="Московское время" errors={form.errors} required />
      <Field name="duration_minutes" label="Длительность, мин." type="number" min={1}
        max={options.max_duration_minutes} defaultValue={options.default_duration_minutes}
        errors={form.errors} required />
      <Field name="payment_method" label="Способ оплаты" errors={form.errors} defaultValue="" required options={
        <>
          <option value="" disabled>Выберите способ оплаты</option>
          {options.payment_methods.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
        </>
      } />
      <SubmitButton pending={form.pending} busyLabel="Отправляем заявку…">Отправить заявку <span aria-hidden="true">→</span></SubmitButton>
    </form>
  );
}

export function BookingCreatePage() {
  const { id } = useParams();
  const { state } = useLocation();
  const { withAuth } = useAuth();
  const catalog = state?.catalog || '/rooms';
  const loadRoom = useCallback((signal) => api(`/rooms/${id}/`, { signal }), [id]);
  const loadOptions = useCallback((signal) => withAuth('/bookings/options/', { signal }), [withAuth]);
  const room = useResource(loadRoom);
  const options = useResource(room.data ? loadOptions : null);

  return (
    <>
      <BackLink to={catalog} state={{ profile: state?.profile }}>К помещениям</BackLink>
      <div className="catalog-heading"><h1>Новая заявка</h1></div>
      {room.error?.status === 404 ? (
        <EmptyState action={<Button to={catalog}>Выбрать помещение</Button>}>Это помещение больше недоступно.</EmptyState>
      ) : <ResourceFeedback resource={room} loading="Загружаем помещение…" error="Не удалось загрузить помещение." />}
      {room.data && (
        <div className="catalog-grid">
          <section className="reservation-panel" aria-labelledby="create-booking">
            <div className="reservation-heading"><CalendarIcon /><h2 id="create-booking">Параметры брони</h2></div>
            <ResourceFeedback resource={options} loading="Загружаем способы оплаты…" error="Не удалось загрузить способы оплаты." />
            {options.data && <BookingForm key={room.data.id} room={room.data} options={options.data} />}
          </section>
          <aside className="room-summary" aria-label="Выбранное помещение">
            <div className={`room-illustration ${room.data.room_type}`} aria-hidden="true"><i /><i /><i /></div>
            <div className="room-summary-body">
              <p>{room.data.room_type_label} · до {room.data.capacity} мест</p>
              <h2>{room.data.name}</h2>
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
