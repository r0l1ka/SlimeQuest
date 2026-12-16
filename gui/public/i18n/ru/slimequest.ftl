# Строки SlimeQuest (русский). Отдельно от translation.ftl, чтобы обновления SlimeVR сливались без конфликтов.
# Файл подгружается после translation.ftl с разрешённой заменой, поэтому может переопределять и строки upstream
# (раздел «Строки upstream, переделанные под Quest» в конце).

navbar-slimequest = SlimeQuest

slimequest-demo = Вы открыли SlimeQuest не в приложении на шлеме, поэтому root, раздача и модули показаны для примера.
slimequest-demo-short = Демо: значения для примера
slimequest-back = Назад
slimequest-title = SlimeQuest
slimequest-subtitle = SlimeVR-трекеры, подключённые прямо к вашему { $device }.
slimequest-device-unknown = шлему

## Подключение трекеров
slimequest-connection = Подключение трекеров
slimequest-connection-description = Выберите, как ваши трекеры будут подключаться к шлему.
slimequest-connection-router = Через роутер
slimequest-connection-router-description = Трекеры и шлем подключены к одной Wi-Fi сети, как и с ПК.
slimequest-connection-hotspot = Раздача со шлема (экспериментально)
slimequest-connection-hotspot-description = Шлем сам создаёт Wi-Fi сеть, роутер не нужен.

## Раздача
slimequest-hotspot = Раздача со шлема
slimequest-hotspot-settings = Настройки раздачи
slimequest-hotspot-description = Укажите те же имя сети и пароль, которые сохранены на ваших трекерах как запасная сеть.
slimequest-wifi-hotspot-description = Ваши трекеры подключатся к Wi-Fi сети, которую создаст шлем. SlimeQuest уже придумал для неё имя и пароль: оставьте их, придумайте новые или введите свои. В трекеры они записываются через SlimeQuest-Helper.
slimequest-wifi-router-description = Ваши трекеры будут подключаться к той же Wi-Fi сети, что и шлем. Убедитесь, что это сеть 2.4 ГГц, 5 ГГц трекеры не поддерживают.
slimequest-hotspot-tested = Пока это проверялось только на Quest Pro.
slimequest-hotspot-network = Сеть
slimequest-hotspot-options = Параметры раздачи
slimequest-hotspot-options-description = Сколько трекеров можно подключить, какой канал использовать и когда выключать раздачу.
slimequest-hotspot-ssid = SSID (имя сети)
slimequest-hotspot-ssid-placeholder = SlimeQuest
slimequest-hotspot-password = Пароль
slimequest-hotspot-password-placeholder = От 8 до 63 символов
slimequest-hotspot-password-saved = Сохранён, введите новый, чтобы сменить
slimequest-hotspot-generate = Сгенерировать SSID и пароль
# $ssid: сеть, на которую трекеры уже могут быть настроены
slimequest-hotspot-generate-warning = Трекеры, настроенные на прежнюю сеть («{ $ssid }»), перестанут подключаться, пока вы не запишете в них новую сеть через SlimeQuest-Helper.
slimequest-hotspot-generate-confirm = Сменить SSID и пароль сети
slimequest-hotspot-generate-cancel = Отмена
slimequest-hotspot-security = Защита
slimequest-hotspot-security-wpa2 = WPA2
slimequest-hotspot-security-wpa2-description = Рекомендуется. Работает со всеми SlimeVR-трекерами.
slimequest-hotspot-security-wpa2_wpa3 = WPA2 / WPA3
slimequest-hotspot-security-wpa2_wpa3-description = Новые устройства (трекеры) используют WPA3, трекеры на ESP8266 остаются на WPA2.
slimequest-hotspot-security-open = Открытая
slimequest-hotspot-security-open-description = Без пароля. Только для трекеров, которые не подключаются с паролем.
slimequest-hotspot-security-open-warning = К открытой сети может подключиться любой рядом и менять настройки SlimeQuest. Используйте её, только если ваши трекеры не могут подключиться с паролем.
slimequest-hotspot-max_clients = Максимум устройств (трекеров)
slimequest-hotspot-max_clients-description = Сколько устройств (трекеров) могут подключиться к раздаче одновременно.
slimequest-hotspot-max_clients-value = { $count ->
    [one] { $count } устройство (трекер)
    [few] { $count } устройства (трекера)
   *[other] { $count } устройств (трекеров)
}
slimequest-hotspot-channel = Канал
slimequest-hotspot-band = 2.4 ГГц
slimequest-hotspot-channel-auto = Автоматически
slimequest-hotspot-channel-number = Канал { $channel }
slimequest-hotspot-hidden = Скрыть SSID (имя сети)
slimequest-hotspot-auto_start = Включать раздачу после запуска SlimeQuest
slimequest-hotspot-auto_off = Автоматическое выключение
slimequest-hotspot-auto_off-description = Выключает раздачу, если к ней какое-то время не подключено ни одного устройства (трекера).
slimequest-hotspot-auto_off-never = Никогда
slimequest-hotspot-auto_off-minutes = Через { $minutes } мин
slimequest-hotspot-start = Включить раздачу
slimequest-hotspot-stop = Выключить раздачу
slimequest-hotspot-state-off = Раздача выключена.
slimequest-hotspot-state-starting = Включаем раздачу…
slimequest-hotspot-state-on = Раздача включена.
slimequest-hotspot-state-on-clients = { $count ->
    [one] Раздача включена, подключено { $count } устройство (трекер).
    [few] Раздача включена, подключено { $count } устройства (трекера).
   *[other] Раздача включена, подключено { $count } устройств (трекеров).
}
slimequest-hotspot-state-stopping = Выключаем раздачу…
slimequest-hotspot-state-failed = Не удалось включить раздачу.
slimequest-hotspot-state-unknown = Проверяем раздачу…
slimequest-hotspot-devices = Подключённые устройства
slimequest-hotspot-devices-off = Раздача выключена.
slimequest-hotspot-devices-count = { $count ->
    [0] Пока никого нет.
    [one] { $count } устройство
    [few] { $count } устройства
   *[other] { $count } устройств
}
slimequest-hotspot-devices-unknown = Неизвестное устройство
slimequest-hotspot-devices-now = меньше минуты
slimequest-hotspot-devices-minutes = { $minutes } мин
slimequest-hotspot-devices-hours = { $hours } ч { $minutes } мин
slimequest-hotspot-devices-state-online = Подключено к серверу SlimeVR
slimequest-hotspot-devices-state-lost = В сети Wi-Fi, связь с сервером SlimeVR потеряна
slimequest-hotspot-devices-state-wifi = В сети Wi-Fi, но не подключено к серверу SlimeVR
slimequest-hotspot-devices-state-other = В сети Wi-Fi, трекер неизвестен
slimequest-hotspot-devices-mac = MAC-адрес
slimequest-hotspot-devices-ip = IP-адрес
slimequest-hotspot-devices-host = Имя в сети
slimequest-hotspot-devices-time = Подключено
slimequest-hotspot-devices-security = Защита
slimequest-hotspot-devices-security-open = Нет
slimequest-hotspot-devices-security-wpa2 = WPA2
slimequest-hotspot-devices-security-wpa3 = WPA3
slimequest-hotspot-devices-security-other = Другая
slimequest-hotspot-devices-signal = Сигнал
slimequest-hotspot-devices-open = Открыть трекер
slimequest-hotspot-devices-open-main = Открыть основной трекер
slimequest-hotspot-devices-open-extension = Открыть доп. трекер
slimequest-hotspot-devices-name = "{ $tracker }" как "{ $parts }"
slimequest-hotspot-devices-wifi = Раздача шлема
slimequest-hotspot-devices-disconnect = Отключить
slimequest-hotspot-save_apply = Сохранить и применить
slimequest-hotspot-save = Сохранить
slimequest-hotspot-discard = Отменить
slimequest-hotspot-restart = Перезапустить
# Показывается красным, когда что-то пошло не так. $message: одно из сообщений ниже
slimequest-hotspot-error = ERROR: { $message }
slimequest-hotspot-error-no_network = не сохранено имя сети.
slimequest-hotspot-error-ssid_too_long = имя сети длиннее 32 байт.
slimequest-hotspot-error-password_length = пароль должен быть от 8 до 63 символов.
slimequest-hotspot-error-password_chars = в пароле можно использовать только латинские буквы, цифры и символы.
slimequest-hotspot-error-no_root = у SlimeQuest нет root-доступа.
slimequest-hotspot-error-start_failed = система не включила раздачу.
slimequest-hotspot-error-not_up = раздача так и не включилась.
slimequest-hotspot-error-stop_failed = раздача не выключилась.
slimequest-hotspot-error-keeps_stopping = раздача несколько раз выключилась сама, SlimeQuest перестал её перезапускать.

## Quick controls (меню Quest с контроллерами и их зарядом)
slimequest-system_menu = Quick controls
slimequest-system_menu-description = Показывает заряд трекеров в Quick controls: общий и самый низкий.
slimequest-show_in_system_menu = Показывать заряд трекеров в Quick controls
slimequest-system_menu-state-needs-scope = Включите SlimeQuest в Vector и откройте Quick controls.
slimequest-system_menu-state-off = Трекеры в Quick controls пока не готовы.

slimequest-display = Отображение в системе
slimequest-display-description = Модели трекеров там, где трекеры, поверх вас в Home и passthrough, как в SteamVR.
slimequest-display-trackers = Отображать трекеры в системе
slimequest-display-skeleton = Отображать скелет
slimequest-display-soft_reflections = Включить мягкие отражения
slimequest-display-place = Трекеры появляются сами, когда подключены и назначены на тело. IMU знает только поворот, поэтому место берётся из скелета: важны пропорции тела и сбросы.
slimequest-display-passthrough = Passthrough
slimequest-display-only_over_windows = Скрывать вне окон
slimequest-display-only_over_windows-description = Эффект Meta: в Passthrough руки, контроллеры и трекеры видны только поверх окон. Выключено — видны везде.

## Система
slimequest-system = Работа в фоне
slimequest-root-yes = Root есть
slimequest-root-no = Нет root-доступа
slimequest-root-unknown = Проверяем root…
slimequest-root-ask = Запросить root
# Модуль Magisk SlimeQuest: приложение ставит его само, как только получит root
slimequest-magisk-installed = Модуль Magisk установлен
slimequest-magisk-installing = Устанавливаем модуль Magisk…
slimequest-magisk-failed = Не получилось установить модуль Magisk
slimequest-magisk-reboot = Модуль Magisk: заработает после перезагрузки
slimequest-magisk-disabled = Модуль Magisk выключен в Magisk
slimequest-magisk-missing = Модуль Magisk не установлен
slimequest-magisk-unknown = Проверяем модуль Magisk…
slimequest-magisk-no_root = Для модуля Magisk нужен root
slimequest-magisk-install = Установить
slimequest-magisk-retry = Повторить
slimequest-magisk-open = Открыть Magisk
slimequest-keep_alive = Не давать системе выгружать SlimeQuest
slimequest-battery_notification = Показывать заряд в уведомлении
slimequest-system-description = Чтобы SlimeQuest работал, даже когда он не открыт.

## Дополнительные настройки (/slimequest/settings)
slimequest-settings = Дополнительные настройки
slimequest-settings-description = Quick controls, отображение в системе и работа в фоне
slimequest-settings-sidebar-headset = Шлем

## QuestFBT (/slimequest/questfbt)
slimequest-fbt = QuestFBT
slimequest-fbt-description = Передаёт ваши трекеры в приложения и игры на шлеме. Приложение получает их через сделанный для него FBT-модуль или через свою встроенную поддержку QuestFBT.
slimequest-fbt-card-description = Трекеры в приложениях и играх: FBT-модули и приложения со своей поддержкой QuestFBT.
# $modules: включённых модулей, $apps: приложений с включённой своей поддержкой
slimequest-fbt-summary = Включено: { $modules ->
    [one] { $modules } модуль
    [few] { $modules } модуля
   *[other] { $modules } модулей
} · { $apps ->
    [one] { $apps } приложение
    [few] { $apps } приложения
   *[other] { $apps } приложений
} со своей поддержкой
slimequest-fbt-open = Открыть QuestFBT
slimequest-fbt-on = QuestFBT включён
slimequest-fbt-off = QuestFBT выключен: ни одно приложение не получает трекеры
slimequest-fbt-demo = (пример данных)
slimequest-fbt-modules = FBT-модули
slimequest-fbt-modules-description = Каждый модуль передаёт трекеры в одно приложение и может иметь свои настройки.
slimequest-fbt-modules-none = Модули не установлены.
# $author: автор модуля (первая часть его id), $app: название приложения, $version: версия модуля
slimequest-fbt-module-for = { $author } · для { $app } · { $version }
slimequest-fbt-module-for-missing = { $author } · для { $package } (не установлено) · { $version }
slimequest-fbt-module-settings = Настройки
slimequest-fbt-module-no-page = У этого модуля нет настроек.
slimequest-fbt-module-missing = Модуль с таким id не установлен.
slimequest-fbt-modules-one-per-app = Для одного приложения можно установить несколько модулей, но включён может быть только один.
slimequest-fbt-repository = Репозиторий модулей
slimequest-fbt-repository-soon = Модули для любой сборки QuestFBT. Пока не работает.
slimequest-fbt-repository-open = Открыть
slimequest-fbt-apps = Приложения
slimequest-fbt-apps-description = Приложения со встроенной поддержкой QuestFBT. Если для приложения включён модуль, работает модуль.
slimequest-fbt-apps-none = Ни в одном установленном приложении нет поддержки QuestFBT.
slimequest-fbt-app-supported = Есть поддержка QuestFBT
slimequest-fbt-app-module = Своей поддержки нет · работает через модуль { $module }
slimequest-fbt-app-unsupported = Не поддерживается
slimequest-fbt-app-overridden = Своя поддержка не используется, пока включён модуль { $module }. Выключите модуль, чтобы она снова работала.
slimequest-fbt-apps-others = { $count ->
    [one] { $count } приложение
    [few] { $count } приложения
   *[other] { $count } приложений
} без поддержки QuestFBT
slimequest-fbt-phase-noroot = QuestFBT нужен root. Он установится, как только у SlimeQuest появится root.
slimequest-fbt-phase-installing = Устанавливаю QuestFBT…
# $error: почему не получилось (по-английски, от QuestFBT)
slimequest-fbt-phase-failed = Не удалось установить QuestFBT: { $error }
slimequest-fbt-phase-retry = Попробовать снова
# $app: другое приложение, которое управляет QuestFBT
slimequest-fbt-phase-conflict = QuestFBT уже управляет { $app }. Два приложения не могут управлять им одновременно: оставьте на шлеме только одно из них.
slimequest-fbt-phase-reboot = QuestFBT установлен или обновлён. Перезагрузите шлем, чтобы он заработал.
# $count: сколько трекеров SlimeQuest передаёт QuestFBT, $version: версия QuestFBT
slimequest-fbt-trackers = QuestFBT { $version } · SlimeQuest передаёт { $count ->
    [one] { $count } трекер
    [few] { $count } трекера
   *[other] { $count } трекеров
}
# $id, $author, $app, $version: о модуле
slimequest-fbt-module-about = { $id } · { $author } · для { $app } · { $version }
# $min, $max, $unit: допустимые значения числовой настройки
slimequest-fbt-setting-range = От { $min } до { $max } { $unit }
slimequest-fbt-setting-reset = По умолчанию
slimequest-fbt-setting-restart = Изменения применятся при следующем запуске приложения.

## Информация и статус (/slimequest/status)
slimequest-info = Информация и статус
slimequest-info-open = Открыть «Информация и статус»
slimequest-info-description = Приложение, его модуль QuestFBT и ваш шлем.
slimequest-info-app = Приложение
slimequest-info-app-version = Версия SlimeQuest
slimequest-info-root = Доступ к root
slimequest-info-vector = Доступ к Vector
slimequest-info-vector-on = Есть
slimequest-info-vector-no_app = Не установлен (рекомендуется для функций интерфейса и интеграций)
slimequest-info-vector-module_off = Модуль Vector в Magisk выключен
slimequest-info-vector-unknown = Ждёт root
slimequest-info-module = Модуль Magisk QuestFBT
slimequest-info-module-description = Даёт приложениям и играм на шлеме работать с вашими трекерами. Через него работают FBT-модули.
slimequest-info-module-state = Состояние
slimequest-info-module-version = Версия
slimequest-info-module-reinstall = Переустановить
slimequest-info-module-delete = Удалить
slimequest-info-module-delete-warning = Без этого модуля FBT-модули работать не смогут. Всё равно удалить? SlimeQuest поставит его снова при следующем запуске с root.
slimequest-info-module-delete-cancel = Отмена
slimequest-info-system = Система
slimequest-info-headset = Шлем
# $model: название модели, $codename: кодовое имя в системе (например, seacliff)
slimequest-info-headset-value = { $model } ({ $codename })
slimequest-info-controller-left = Левый контроллер
slimequest-info-controller-right = Правый контроллер
slimequest-info-controllers = Контроллеры
slimequest-info-controllers-none = Система не видит ни одного
# $model: номер модели контроллера в системе, если её название неизвестно
slimequest-info-controller-model = Модель { $model }

## Первоначальная настройка
slimequest-setup-welcome = Добро пожаловать в SlimeQuest
slimequest-setup-welcome-description =
    SlimeQuest — это форк SlimeVR, который позволяет пользоваться вашими трекерами вместе со шлемом.
    Давайте сначала настроим пару вещей. Всё это можно будет поменять позже.
slimequest-setup-next = Далее
slimequest-setup-back = Назад
slimequest-setup-connection = Как подключаются ваши трекеры?
slimequest-setup-streaming = Вы используете стриминг SteamVR? Если да, то через какое приложение?
slimequest-setup-streaming-vd = Virtual Desktop
slimequest-setup-streaming-steamlink = Steam Link
slimequest-setup-streaming-horizonlink = Meta Horizon Link
slimequest-setup-streaming-alvr = ALVR
slimequest-setup-streaming-none = Не использую стриминг
slimequest-setup-streaming-unsupported = Пока SlimeQuest работает только с Virtual Desktop. Поддержка { $app } может появиться позже.
slimequest-setup-vd-install = Трекеры появятся в SteamVR сами: SlimeQuest сам ставит и включает модуль Virtual Desktop.
slimequest-setup-vd-settings = В Virtual Desktop включите «Forward tracking data to PC» и «Emulate SteamVR Vive trackers».
slimequest-setup-vd-later = Ничего страшного. Если начнёте пользоваться стримингом, загляните во вкладку SlimeQuest, в раздел QuestFBT.
slimequest-setup-system_menu-vector = Чтобы это работало, включите SlimeQuest в Vector.
slimequest-setup-done = Всё готово!
slimequest-setup-done-description = SlimeVR и SlimeQuest готовы к работе.
slimequest-setup-finish = Готово

## О SlimeQuest
slimequest-about-description =
    SlimeQuest — неофициальный форк SlimeVR Server для Meta Quest. SlimeVR его не делает и не поддерживает.
    Код написан ИИ (Claude) под руководством автора. Открытый исходный код под MIT OR Apache-2.0, как у SlimeVR.

## Строки upstream, переделанные под Quest (заменяют translation.ftl)

onboarding-automatic_proportions-requirements-descriptionv2 =
    У вас достаточно трекеров, чтобы отслеживать ноги (обычно 5 трекеров).
    Трекеры и шлем надеты на вас.
    Трекеры подключены к SlimeQuest и работают правильно (нет лагов, отключений и т. д.).
    SlimeQuest получает позицию шлема (это работает само, когда у SlimeQuest есть root).
    Отслеживание работает и точно повторяет ваши движения (например, вы сделали полный сброс, и трекеры двигаются в правильную сторону, когда вы поднимаете ногу, наклоняетесь, садитесь и т. д.).
slimequest-close = Закрыть
slimequest-connect-description = Трекеры подключаются к шлему по Wi-Fi. В новый трекер сеть записывается один раз.
slimequest-connect-guide = Новый трекер
slimequest-connect-step-helper = Установите SlimeQuest-Helper на телефон Android или ПК.
slimequest-connect-step-helper-link = Ссылка на скачивание появится позже.
slimequest-connect-step-cable = Подключите трекер по USB и откройте помощник.
slimequest-connect-step-network-hotspot = Введите эту сеть:
slimequest-connect-step-network-router = Введите вашу Wi-Fi сеть 2,4 ГГц (ту же, что у шлема).
slimequest-connect-step-on = Включите трекер — он появится справа.
slimequest-connect-placeholder = Заглушка гайда: здесь будет гайд по настройке трекеров.

# На загруженном шлеме сервер чаще перестаёт отвечать, чем падает на самом деле.
websocket-connection_lost = Связь с сервером потеряна
websocket-connection_lost-desc = За 15 секунд она не вернулась. Обычно это не сбой: шлем был слишком загружен (например, стримингом на ПК), и сервер не успевал отвечать. SlimeQuest продолжает переподключаться; поможет закрыть стрим или другие приложения.
slimequest-reconnecting = Связь с сервером потеряна, переподключаемся… Скорее всего, шлем перегружен.

## Модели трекеров
slimequest-models = Модели трекеров
slimequest-models-description = Выберите, как выглядят ваши трекеры. Можно оставить трекер SlimeVR или загрузить свою модель, например напечатанный корпус.
slimequest-models-card-description = Выберите, как ваши трекеры выглядят в SlimeQuest.
slimequest-models-card-all_slimevr = Все трекеры показывают модели SlimeVR.
slimequest-models-open = Модели трекеров
slimequest-models-library = Загруженные модели
slimequest-models-builtin = Встроена в SlimeVR
slimequest-models-builtin-tracker = Трекер SlimeVR
slimequest-models-builtin-extension = Доп. трекер SlimeVR
slimequest-models-builtin-tracker-description = Её показывают основные трекеры без своей модели.
slimequest-models-builtin-extension-description = Её показывают дополнительные трекеры без своей модели.
slimequest-models-triangles = { $count ->
    [one] { $count } треугольник
    [few] { $count } треугольника
   *[other] { $count } треугольников
}
slimequest-models-parts-count = { $count ->
    [one] { $count } часть
    [few] { $count } части
   *[other] { $count } частей
}
# $parts: число частей, $triangles: число треугольников (оба уже словами)
slimequest-models-summary = { $parts } | { $triangles }
slimequest-models-rename = Переименовать
slimequest-models-parts = Части
slimequest-models-parts-description = Корпус, крышка и т. д.: поворачивайте и сдвигайте их, пока они не сойдутся.
slimequest-models-part-turn = Повернуть на 90°
# $axis: X, Y или Z
slimequest-models-part-turn-back = Повернуть на 90° обратно вокруг { $axis }
slimequest-models-part-turn-forward = Повернуть на 90° вокруг { $axis }
slimequest-models-part-move = Сдвинуть (мм)
slimequest-models-part-color = Цвет
slimequest-models-part-color-original = Исходный
slimequest-models-part-color-custom = Свой
slimequest-models-preview-hint = Перетащите, чтобы осмотреть. Оси: X красная, Y зелёная, Z синяя.
slimequest-models-size = Размер (%)
slimequest-models-size-mm = { $size } мм
slimequest-models-size-builtin = Не измерен: посчитан по ширине ремней SlimeVR. Если ваш трекер другой, измените размер.
slimequest-models-part-remove = Удалить
slimequest-models-add_part = Добавить часть
slimequest-models-delete = Удалить модель
slimequest-models-delete-warning = У этой модели меняли повороты, сдвиги или цвета. Всё равно удалить?
slimequest-models-part-remove-warning = Эту часть поворачивали, сдвигали или красили. Всё равно удалить?
slimequest-models-confirm-delete = Удалить
slimequest-models-confirm-cancel = Отмена
slimequest-battery = Индикатор заряда
slimequest-battery-description = Четыре точки, как на контроллерах Quest: зелёные, ниже 20% оранжевые, ниже 10% мигают красным.
slimequest-battery-add = Добавить
slimequest-battery-remove = Убрать
slimequest-battery-add_another = Добавить ещё
slimequest-battery-choose_hint = Трекеры могут показывать разные: выберите в «Ваши трекеры».
slimequest-battery-number = Индикатор { $number }
slimequest-battery-choice = Заряд: индикатор { $number }
slimequest-battery-click_hint = Щёлкните по модели выше, чтобы примерно поставить точки, а здесь настройте точно. 0 — середина модели.
slimequest-battery-position = Место (мм)
slimequest-battery-rotation = Повернуть (°)
slimequest-battery-height = Высота (мм)
slimequest-battery-size = Размер (%)
slimequest-battery-shape = Форма
slimequest-battery-shape-bend = По поверхности
slimequest-battery-shape-flat = Плоская
slimequest-battery-preview_charge = Проба заряда
slimequest-models-custom_count = { $count ->
    [one] У { $count } трекера своя модель.
   *[other] У { $count } трекеров своя модель.
}
slimequest-models-reset_all = Вернуть всем модели SlimeVR
slimequest-models-import = Загрузить модель
slimequest-models-import-reading = Читаем файл…
slimequest-models-import-reducing = Упрощаем модель…
slimequest-models-import-saving = Сохраняем модель…
slimequest-models-formats = GLB, glTF, STL или OBJ. Части трекера выбирайте все сразу.
slimequest-models-imported = Файл { $name } добавлен.
slimequest-models-imported-reduced = Файл { $name } добавлен и упрощён с { $from } до { $to } треугольников.
slimequest-models-error-format = Формат файла { $name } не поддерживается.
slimequest-models-error-empty = В файле { $name } нет модели.
slimequest-models-error-gltf_external = { $name } использует отдельные файлы. Экспортируйте модель в один файл GLB и попробуйте снова.
slimequest-models-error-failed = Не удалось загрузить { $name }.
slimequest-models-load_failed = Не удалось показать эту модель.
slimequest-models-trackers = Ваши трекеры
slimequest-models-trackers-description = Можно выбрать модель для отдельного трекера. «По умолчанию» — модель SlimeVR.
slimequest-models-trackers-empty = Трекеров пока нет. Включите трекеры, и они появятся здесь.
slimequest-models-kind-main = Основной трекер
slimequest-models-kind-extension = Дополнительный трекер
slimequest-models-tracker-off = Выключен
slimequest-models-tracker = Модель трекера
slimequest-models-tracker-description = 3D-модель, которую показывает этот трекер.
slimequest-models-follow_default = Модель по умолчанию
slimequest-models-follow_default-named = По умолчанию ({ $name })
