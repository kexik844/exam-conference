import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { api } from './api';
import { useAuth } from './auth';
import { Field, FormError, SubmitButton, useSubmit } from './forms';
import { maskPhoneInput } from './phone';

export function Brand({ href = '/login' }) {
  return (
    <Link to={href} className="brand">
      <span className="brand-mark" aria-hidden="true"><i /><i /><i /></span>
      <span>Конференции<span className="brand-dot">.</span>РФ</span>
    </Link>
  );
}

function AuthLayout({ title, description, children }) {
  return (
    <div className="auth-layout">
      <aside className="auth-aside">
        <Brand />
        <div className="aside-copy">
          <p>Портал бронирования</p>
          <div className="aside-title">Пространство для&nbsp;вашей встречи</div>
        </div>
        <div className="floor-plan" aria-hidden="true">
          <div className="floor-grid" />
          <div className="stage" />
          <i /><i /><i /><i /><i />
        </div>
        <ul className="room-types" aria-label="Типы помещений">
          <li>Аудитории</li><li>Коворкинги</li><li>Кинозалы</li>
        </ul>
      </aside>

      <main className="auth-main">
        <section className="auth-content" aria-labelledby="page-title">
          <h1 id="page-title">{title}</h1>
          <p className="intro">{description}</p>
          {children}
        </section>
      </main>
    </div>
  );
}

export function RegisterPage() {
  const navigate = useNavigate();
  const { state } = useLocation();
  const form = useSubmit(async (values) => {
    const account = await api('/register/', { body: values });
    navigate('/login', { state: { ...state, username: account.username, registered: true }, replace: true });
  }, { trackCooldown: true });

  return (
    <AuthLayout title="Создать аккаунт" description="Зарегистрируйтесь, чтобы бронировать помещения и отслеживать заявки.">
      <form className="stack" onSubmit={form.submit} onChange={form.clear} noValidate aria-busy={form.pending}>
        <FormError errors={form.errors} cooldown={form.cooldown} />
        <Field name="full_name" label="ФИО" autoComplete="name" placeholder="Иванов Иван Иванович" errors={form.errors} required />
        <div className="field-row">
          <Field
            name="phone" label="Телефон" type="tel" inputMode="numeric" autoComplete="tel"
            hint="Формат 8(XXX)XXX-XX-XX" placeholder="8(900)123-45-67"
            errors={form.errors} onChange={maskPhoneInput} required
          />
          <Field name="email" label="Электронная почта" type="email" autoComplete="email" placeholder="name@example.ru" errors={form.errors} required />
        </div>
        <div className="field-row">
          <Field name="username" label="Логин" autoComplete="username" autoCapitalize="none" hint="От 6 символов, латиница и цифры" errors={form.errors} required />
          <Field name="password" label="Пароль" type="password" autoComplete="new-password" hint="Не менее 8 символов" errors={form.errors} required />
        </div>
        <SubmitButton pending={form.pending} blocked={form.cooldown > 0} busyLabel="Создаём аккаунт…">Зарегистрироваться</SubmitButton>
      </form>
      <p className="auth-footer">Уже есть аккаунт? <Link to="/login" state={state}>Войти</Link></p>
    </AuthLayout>
  );
}

export function LoginPage() {
  const auth = useAuth();
  const { state } = useLocation();
  const form = useSubmit(auth.login, { trackCooldown: true });

  return (
    <AuthLayout title="Войти в кабинет" description="Введите логин и пароль, чтобы просмотреть заявки или забронировать зал.">
      {state?.registered && <p className="notice success" role="status">Аккаунт создан. Теперь можно войти.</p>}
      {state?.reset && <p className="notice success" role="status">Пароль обновлён. Войдите с новым паролем.</p>}
      <form className="stack" onSubmit={form.submit} onChange={form.clear} noValidate aria-busy={form.pending}>
        <FormError errors={form.errors} cooldown={form.cooldown} />
        <Field name="username" label="Логин" autoComplete="username" autoCapitalize="none" defaultValue={state?.username} errors={form.errors} required />
        <Field name="password" label="Пароль" type="password" autoComplete="current-password" errors={form.errors} required />
        <Link className="reset-link" to="/reset-password">Забыли пароль?</Link>
        <SubmitButton pending={form.pending} blocked={form.cooldown > 0} busyLabel="Выполняем вход…">Войти</SubmitButton>
      </form>
      <p className="auth-footer">Впервые на портале? <Link to="/register" state={state}>Зарегистрироваться</Link></p>
    </AuthLayout>
  );
}

export function ResetPage() {
  const [identity, setIdentity] = useState(null);
  const navigate = useNavigate();
  const form = useSubmit(async (values) => {
    if (!identity) {
      await api('/password-reset/request/', { body: values });
      setIdentity(values);
      return;
    }
    await api('/password-reset/confirm/', { body: { ...identity, ...values } });
    navigate('/login', { state: { username: identity.username, reset: true }, replace: true });
  });

  return (
    <AuthLayout title="Восстановить пароль" description={identity
      ? 'Если данные совпали, учебный код появился в консоли Django. Код действует 10 минут.'
      : 'Укажите логин и почту, которые вы использовали при регистрации.'}
    >
      <form className="stack" onSubmit={form.submit} onChange={form.clear} noValidate aria-busy={form.pending}>
        <FormError errors={form.errors} />
        {identity ? (
          <>
            <Field name="code" label="Код из консоли" inputMode="numeric" autoComplete="one-time-code" errors={form.errors} required />
            <Field name="password" label="Новый пароль" type="password" autoComplete="new-password" hint="Не менее 8 символов" errors={form.errors} required />
          </>
        ) : (
          <>
            <Field name="username" label="Логин" autoComplete="username" errors={form.errors} required />
            <Field name="email" label="Электронная почта" type="email" autoComplete="email" errors={form.errors} required />
          </>
        )}
        <SubmitButton pending={form.pending} busyLabel="Проверяем данные…">
          {identity ? 'Сменить пароль' : 'Получить код'}
        </SubmitButton>
      </form>
      <p className="auth-footer"><Link to="/login">Вернуться ко входу</Link></p>
    </AuthLayout>
  );
}
