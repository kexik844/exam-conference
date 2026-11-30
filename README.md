# Конференции.РФ

Учебная практика УП.05, задание № 6. Сервер портала бронирования аудиторий, коворкингов и кинозалов на Django REST Framework. Посетитель оформляет заявку через API, администратор меняет её статус в Django Admin.

## Запуск

Нужен Python 3.10 или новее. Откройте терминал в папке с файлом `manage.py`.

**Windows PowerShell**

```powershell
py -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe manage.py migrate
.\.venv\Scripts\python.exe manage.py seed_demo
.\.venv\Scripts\python.exe manage.py runserver
```

**Linux и macOS**

```bash
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python manage.py migrate
.venv/bin/python manage.py seed_demo
.venv/bin/python manage.py runserver
```

После запуска откройте [API](http://127.0.0.1:8000/api/) или [панель администратора](http://127.0.0.1:8000/admin/).

SQLite входит в ZIP. При запуске из GitHub команда `migrate` создаёт базу, а `seed_demo` добавляет 8 помещений, 12 заявок, 3 посетителей, администратора и пример отзыва. Повторный запуск команды для этой базы сохраняет имеющиеся демонстрационные записи.

## Вход для проверки

| Роль | Логин | Пароль |
| --- | --- | --- |
| Администратор | `demo_admin` | `ConferenceAdmin!28` |
| Посетитель | `demo_anna`, `demo_ilya` или `demo_maria` | `ConferenceGuest!28` |

1. Откройте [список помещений](http://127.0.0.1:8000/api/rooms/) и проверьте [фильтр по кинозалам на 50 мест и больше](http://127.0.0.1:8000/api/rooms/?room_type=cinema&min_capacity=50).
2. Нажмите **Войти** в правом верхнем углу API и авторизуйтесь как `demo_anna`. В [заявках](http://127.0.0.1:8000/api/bookings/) выберите помещение, укажите дату в будущем и способ оплаты. Сервер создаст заявку со статусом «Новая».
3. В отдельном окне браузера войдите в [Django Admin](http://127.0.0.1:8000/admin/) как `demo_admin`. Откройте «Заявки», найдите созданную запись, установите «Мероприятие назначено» и нажмите «Сохранить».
4. Обновите список заявок посетителя и убедитесь, что статус изменился.

## Тесты

```text
python manage.py test
```

Используйте Python из виртуального окружения. Тесты Django используют отдельную тестовую БД.

## Материалы для сдачи

- [Матрица требований, ER-схема и маршрутная карта React](docs/design.md)
- [Эндпоинты и проверка в Postman](docs/api.md)
- `conference/` — настройки проекта и маршруты Django.
- `bookings/` — модели, миграция, API, админка, демоданные и тесты.
