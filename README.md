# Booking Link Reader

[Открыть демо](https://rodion-ntq-team.github.io/booking-link-reader/) · [Мобильный экран](demo-360.png) · [English](#english)

Проверка ссылки из гостиничной рассылки до отправки гостям. Вставьте адрес, проверьте параметры проживания и откройте исходное предложение в модуле отеля, чтобы подтвердить цену и доступность. Независимый проект без доступа к аккаунтам TravelLine.

![Пример отчёта](demo-1280.png)

## Разбор параметров

Отчёт обновляется при вводе. Кнопка «Проверить» переводит фокус на результат и при включённой истории сохраняет адрес. Кнопка «Очистить» сбрасывает текущий ввод. Выбранная тема сохраняется отдельно. Зелёное сообщение относится только к формату распознанных полей. Ошибки состава гостей не мешают расчёту выезда по корректным датам.

| Поля | Что показывает приложение |
|---|---|
| date, nights | Календарная дата заезда и длительность. Выезд рассчитан по ним при однозначных значениях |
| arrival-date-offset, arrival-day-of-week | Смещение и день недели в переданном виде. Для положительного смещения +2 укажите %2B2 |
| adults, children, children-age | Число гостей и возраст каждого ребёнка через запятую |
| be-offer, special-offer | Идентификатор тарифа |
| be-room, room-type | Категория номера |
| promo-code-plain | Промокод, который можно скрыть на экране |
| utm_* и прочие поля | Метки кампании и дополнительные значения отдельно от условий проживания |

Названия основаны на [документации TravelLine](https://www.travelline.ru/support/knowledge-base/kak-sozdat-ssylku-na-tarif-s-raznymi-parametrami/). Проверки положительных количеств, опечаток и согласованности полей — локальные эвристики. Прошедшая дата определяется по календарю устройства. Фрагмент после # не входит в запрос.

На [странице Ranovsky Park](https://ranovsky-park.ru/nomera) обнаружены 10 ссылок с дополнительным параметром tl-room. Для [208940](https://ranovsky-park.ru/reservation?tl-room=208940) модуль показал «Эконом». Его значения по умолчанию для гостей и дат в отчёт не включаются. Идентификаторы для воспроизведения приведены в checks.test.js.

## Как читать отчёт

Рядом с проблемным параметром появляется отметка «Ошибка» или «Проверить». При неполном составе семьи, пустых метках кампании и повторах параметров сверьте исходную ссылку. Для arrival-day-of-week приложение всегда просит проверить результат в модуле отеля, поскольку в справке нет перечня допустимых значений. Отчёт ограничен 250 параметрами, чтобы браузер не создавал тысячи элементов управления.

Кнопка «Скопировать сводку без адреса и значений» переносит вывод и рекомендации без URL, введённых значений и произвольных имён полей. При запрете доступа к буферу можно скопировать текст вручную. Кнопки отдельных строк копируют исходные декодированные значения. Маскировка на экране охватывает promo-code-plain в любом регистре, но не удаляет секреты из других полей или истории.

## Запуск и проверка

Откройте index.html или выполните **python -m http.server 8000 --bind 127.0.0.1** в папке проекта. Для буфера обмена используйте localhost или HTTPS. История по умолчанию выключена. При включении кнопка «Проверить» сохраняет до 10 полных адресов в localStorage, включая скрытые на экране промокоды. Отключение истории очищает список.

reader.js преобразует URL в список полей, ошибки и предупреждения. ui.js отвечает за экран и локальное состояние. Все данные обрабатываются в браузере. Для тестов на Node.js 22 выполните **node --test test.js checks.test.js**.

Для проверки интерфейса установите Chrome, выполните **npm ci** и **npm run browser** из каталога проекта. Тесты Playwright и axe-core проходят на ширине 360 и 1280 пикселей. В GitHub Actions используется Chromium. Для запуска самого приложения зависимости не нужны.

## English

[Live demo](https://rodion-ntq-team.github.io/booking-link-reader/) · [Mobile screenshot](demo-360.png)

Inspect a hotel booking URL before sending a campaign. Paste a link or select a sample to see dates, guest counts, room and rate IDs, promo codes and tracking tags. The Russian-language interface flags conflicting values, malformed encoding, impossible dates and likely typos. Check prices and availability with the hotel. This is an independent browser tool.

Open index.html locally. Clipboard access may require HTTPS or localhost. Optional history stores up to ten complete URLs on this device, including masked promo codes. Turning history off clears the list. The parser in reader.js is independent of the UI in ui.js. Run **node --test test.js checks.test.js** on Node 22 to verify parsing and 10,000 generated campaigns.
