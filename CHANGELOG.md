## Booking Link Reader 1.0.1

- Разбор предупреждает о пропущенном `&` между полями и разделителях `&amp;` из HTML. Подозрительные значения скрываются в отчёте, такие ссылки исключаются из истории. Исходная строка остаётся без изменений.
- При переходе из списка адрес остаётся скрытым даже при ошибке разбора. При выходе из сравнения раскрытая копия снова закрывается.
- Расширение убирает результаты предыдущего сканирования перед новым сбором. Для замены ручного списка требуется подтверждение.
- При импорте учитываются все поддерживаемые параметры бронирования. Если несколько столбцов подходят одинаково, приложение предлагает выбрать нужный.
- Открытые вкладки сверяют версии шаблонов перед сохранением. При конфликте можно сохранить черновик под новым именем. Пользовательские шаблоны с именами встроенных отмечены отдельно.
- Запоздалый ответ буфера обмена больше не меняет новый отчёт и не переносит фокус.
- Конструктор отмечает несоответствие числа детей и возрастов прямо у полей. Конструктор и разбор одинаково проверяют календарные даты, включая год 0000.
- Имена кампаний в отчётах можно отличить от одноимённых служебных групп. На узком экране при увеличении масштаба кнопки и поля переносятся в одну колонку.

Для работы без сети распакуйте **booking-link-reader-offline-1.0.1.zip** и откройте index.html. Для Chromium загрузите распакованную папку **booking-link-reader-extension-1.0.1.zip** через chrome://extensions. Инструкции на двух языках есть в INSTALL.txt. Контрольные суммы обоих архивов находятся в SHA256SUMS.txt.

### English

This patch flags damaged separators, masks suspect values, clears stale extension scans, and asks for a column when the match is ambiguous. It also protects template edits across tabs and ignores late clipboard responses. Extract the offline ZIP and open index.html, or load the unpacked extension in Chromium.

## Booking Link Reader 1.0.0

[Открыть приложение](https://rodion-ntq-team.github.io/booking-link-reader/) · [English](https://rodion-ntq-team.github.io/booking-link-reader/?lang=en) · [Инструкция](https://github.com/Rodion-NTQ-TEAM/booking-link-reader/blob/v1.0.0/README.md)

Перед отправкой письма сравните ссылку с исходным предложением отеля. Приложение покажет потерянные условия и поможет восстановить их в копии адреса.

- Разбор и конструктор ссылок, расчёт даты выезда и проверка состава гостей.
- Сравнение двух адресов с учётом альтернативных имён параметров и повторов.
- Проверка до 10 000 строк, отчёты CSV и Excel, сводка для поддержки.
- Шаблоны кампаний для проверки тарифа, минимального срока, промокода и рекламных меток.
- Русский и английский интерфейс, локальная обработка и тёмная тема.

### Какой файл выбрать

**booking-link-reader-offline-1.0.0.zip** подходит для работы без интернета. Распакуйте и откройте index.html.

**booking-link-reader-extension-1.0.0.zip** добавляет разбор текущей вкладки и сбор ссылок по кнопке. Распакуйте и загрузите папку с manifest.json в режиме разработчика на chrome://extensions.

В обоих архивах есть инструкция на двух языках. Файл SHA256SUMS.txt содержит контрольные суммы. Цены, наличие мест и действие скидки проверяйте в модуле отеля.

### English

Inspect, compare, restore and build hotel booking links. Check up to 10,000 rows against campaign rules and export filtered CSV or Excel reports. All checks run locally. Extract the offline ZIP and open index.html, or load the unpacked extension from chrome://extensions in Developer mode. Select English before editing.
