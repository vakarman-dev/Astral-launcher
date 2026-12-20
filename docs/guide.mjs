// Build the standalone Russian user guide from the application's actual Linux screenshots.
// npm ci && npx playwright install chromium && node docs/guide.mjs /path/to/guide.pdf
import { chromium } from "playwright";
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const destination = process.argv[2];
assert(
  destination?.toLowerCase().endsWith(".pdf"),
  "Supply the output .pdf path",
);
const root = fileURLToPath(new URL("../", import.meta.url));
const data = (name, mime) =>
  "data:" +
  mime +
  ";base64," +
  readFileSync(resolve(root, name)).toString("base64");
const mark = data("public/astral.svg", "image/svg+xml");
const word = data("public/word.svg", "image/svg+xml");
const picture = (id) => data("docs/" + id + ".png", "image/png");
const faces = ["latin", "cyrillic"]
  .map(
    (script) => `@font-face{
 font-family:Manrope;font-style:normal;font-weight:200 800;
 src:url(${data("node_modules/@fontsource-variable/manrope/files/manrope-" + script + "-wght-normal.woff2", "font/woff2")}) format("woff2");
}`,
  )
  .join("\n");
const chapters = [
  {
    short: "Установка и вход",
    title: "Первый запуск",
    section: "Начало работы",
    lead: "Скачайте один из пакетов для своей системы и проверьте его SHA-256 по файлу SHA256SUMS. Для работы со сборками и внешним видом подойдёт локальный профиль.",
    blocks: [
      [
        "Windows 10 и 11 · x64",
        `Установите <a href="https://developer.microsoft.com/microsoft-edge/webview2/">WebView2 Evergreen Runtime</a>. Запустите <b>EXE Setup</b>, выберите область установки, ярлык и папку. Для общей установки нужны права администратора. MSI использует стандартный мастер Windows. Используйте один из двух форматов. Оба пакета собраны в Linux и не подписаны. На Windows их запуск ещё предстоит проверить.`,
      ],
      [
        "Linux · x86-64",
        `Для AppImage разрешите запуск файла в свойствах и откройте его. Без FUSE запустите файл с параметром <b>--appimage-extract-and-run</b>. На Debian 13 можно установить пакет DEB из папки загрузок.<pre>sudo apt install ./ASTRAL-Launcher-0.2.0-amd64.deb</pre>На Arch Linux и CachyOS поместите ZIP исходников и внешний PKGBUILD в одну папку. Проверьте SHA-256 и запустите <b>makepkg -si</b> от обычного пользователя. Зависимости перечислены в README.`,
      ],
      [
        "Вход для запуска игры",
        `В этом выпуске нет одобренного Client ID. Владельцу приложения нужно <a href="https://entra.microsoft.com/">зарегистрировать публичный клиент</a> для личных аккаунтов и проверить <a href="https://aka.ms/mce-reviewappid">допуск к Minecraft Services</a>. Шаги описаны в <b>docs/OAUTH.md</b>. Укажите Application (client) ID в разделе <b>Настройки → Общие</b>. В Linux для входа нужен работающий Secret Service.<br><br>Выберите <b>Аккаунты → Войти через Microsoft</b>. Вводите код из своего окна только на сайте Microsoft. Потребуется аккаунт с правом на Java Edition.`,
      ],
    ],
    note: [
      "При обновлении с 0.1.0",
      "Закройте игру и лаунчер. Сохраните копию каталога данных и обновляйте тем же типом пакета. При переходе создаётся файл settings-v0.1.0.json. Как открыть папку данных, см. на странице 6.",
    ],
  },
  {
    short: "Локальный профиль",
    title: "Свои образы и сборки",
    section: "Аккаунты",
    image: "profiles",
    lead: "Локальный профиль хранит аватар, внешний вид и последнюю выбранную сборку. Для примерки достаточно гостевого режима.",
    blocks: [
      [
        "Создайте профиль",
        "Откройте <b>Аккаунты → Создать профиль</b>. Введите никнейм, выберите скин и модель. Можно оставить лицо со скина или выбрать свой аватар с диска.",
      ],
      [
        "Переключайтесь между образами",
        "В разделе <b>Локальные профили</b> нажмите <b>Открыть</b>. Звезда закрепляет карточку, карандаш открывает редактирование. При выборе другого профиля проверьте активную сборку на главной странице.",
      ],
      [
        "Перенесите профиль",
        "Сохраните файл <b>.astralprofile</b> через меню карточки. На другом устройстве нажмите <b>Импорт</b> и перетащите файл в диалог. При совпадении имён появится отдельный профиль с номером.",
      ],
    ],
    note: [
      "Что входит в файл",
      "Никнейм, аватар и предметы образа. Сборку переносите отдельным ZIP. Данные входа Microsoft остаются на устройстве.",
    ],
  },
  {
    short: "Создание сборки",
    title: "Сборка для игры",
    section: "Библиотека",
    image: "editor",
    lead: "Каждая сборка получает свои миры, настройки игры и дополнения. Для экспериментов удобно создать отдельную сборку.",
    blocks: [
      [
        "Выберите версию и загрузчик",
        "Нажмите <b>Ctrl + N</b>. Задайте имя и выберите стабильный выпуск от 1.19.3. Для игры без модов подойдёт Vanilla. Для модов выберите Fabric, Forge или NeoForge в соответствии с их требованиями.",
      ],
      [
        "Подготовьте файлы",
        "Откройте меню сборки и выберите <b>Установить и проверить</b>. ASTRAL подберёт Java, скачает клиент и проверит ресурсы. Во вкладке <b>Загрузки</b> можно приостановить задачу или повторить её после ошибки.",
      ],
      [
        "Запустите Minecraft",
        "Проверьте сборку и игровой аккаунт на главной странице и нажмите <b>Играть</b> или <b>Ctrl + Enter</b>. Лаунчер проверяет право на игру при запуске. Для входа следуйте инструкции на странице 2.",
      ],
    ],
    note: [
      "Для ASTRAL Cosmetics",
      "Выберите Minecraft 1.21.4 и Fabric. В этой версии лаунчера перенос внешнего вида в игру поддерживает только это сочетание.",
    ],
  },
  {
    short: "Моды и ресурспаки",
    title: "Управление дополнениями",
    section: "Modrinth",
    image: "addons",
    lead: "Закройте игру и проверьте название сборки. Перед обновлением загрузчика или модов сохраните копию мира.",
    blocks: [
      [
        "Добавьте моды",
        "В <b>Каталоге</b> выберите нужную сборку и найдите проект. Уточните автора, загрузчик и зависимости. Устанавливайте только доверенные моды. Их код запускается с правами вашего пользователя.",
      ],
      [
        "Проверьте совместимость",
        "В разделе <b>Дополнения</b> изучите предупреждения и дубликаты. Нажмите <b>Проверить обновления</b>. Для поиска ASTRAL передаёт Modrinth хеши модов, версию игры и загрузчик. Старые JAR сохраняются в <b>mod-backups</b>.",
      ],
      [
        "Настройте графику",
        "Переместите нужный ресурспак вверх, чтобы его текстуры имели приоритет. Выберите один набор шейдеров. Для работы шейдеров понадобится совместимый Iris или Oculus.",
      ],
    ],
    note: [
      "Если сборка перестала запускаться",
      "Отключите последнюю группу добавленных модов и проверьте консоль. Оценка по метаданным JAR не выявляет все конфликты.",
    ],
  },

  {
    short: "Миры и диагностика",
    title: "Как сохранить прогресс",
    section: "Игровые данные",
    lead: "Перед сменой версии Minecraft или крупным обновлением сборки сохраните мир отдельно. Для переноса на другое устройство понадобится отдельный архив мира или сборки.",
    blocks: [
      [
        "Сделайте копию перед изменениями",
        "Завершите игру. Откройте <b>Копии миров</b>, проверьте сборку и выберите нужный мир. Нажмите <b>Создать копию</b>. В заметке укажите причину, например «До перехода на новую версию». Убедитесь, что в списке появился архив с текущей датой и размером.<br><br>Если мир заблокирован, дождитесь завершения игрового процесса и обновите список. Не удаляйте файл <b>session.lock</b> вручную.",
      ],
      [
        "Вернитесь к предыдущей версии",
        "Выберите копию по дате и заметке. Нажмите <b>Восстановить мир</b> и подтвердите замену. При наличии текущего мира ASTRAL сначала создаст отдельный архив с пометкой <b>Перед восстановлением</b>. Можно восстановить и мир, который остался только в копиях.",
      ],
      [
        "Отделите ошибку игры от ошибки загрузки",
        "Для прерванной загрузки повторите задачу. Если игра завершилась с ошибкой, откройте <b>Консоль</b>. Проверьте Java и совместимость модов. При анализе latest.log лаунчер показывает категории ошибок и их количество. Перед отправкой журналов кому-либо проверьте их на личные данные.",
      ],
      [
        "Посмотрите длительность сеанса",
        "Выберите сборку в разделе <b>История</b>. График показывает последние семь дней. Время включает загрузку клиента и меню. Если закрыть лаунчер раньше игры, длительность может остаться неизвестной.",
      ],
    ],
    note: [
      "Где хранятся данные",
      "Откройте <b>Настройки → Общие → Открыть папку</b>. Внутри найдите world-backups и atelier.json. Копии на том же диске не защитят от его поломки. Для важных миров храните ещё один архив на другом носителе.",
    ],
  },
  {
    short: "Косметика и комплекты",
    title: "Соберите первый образ",
    section: "Косметика",
    image: "cosmetics",
    lead: "В библиотеке есть 19 бесплатных предметов. Свои скины, плащи и аксессуары можно добавить с диска.",
    blocks: [
      [
        "Подготовьте изображение",
        "Для скина нужен PNG размером 64 × 64 или 64 × 32 пикселя. Для плаща используйте PNG 64 × 32. В разделе <b>Косметика</b> выберите нужный вид предмета в окне импорта и перетащите туда файл.",
      ],
      [
        "Сравните варианты",
        "Найдите предмет по имени или категории. Отметьте понравившиеся предметы звездой, примерьте их в Studio и проверьте вид со спины. Крылья, головные уборы, маски, очки, рюкзаки и аксессуары используют отдельные позиции.",
      ],
      [
        "Сохраните сочетание",
        "Нажмите <b>Создать комплект</b> и дайте ему название. Для переноса выберите предметы и при желании добавьте превью. Файл <b>.astraloutfit</b> содержит предметы и их положение.",
      ],
    ],
    note: [
      "Перед удалением",
      "Если удалить комплект, предметы останутся в библиотеке. Если удалить пользовательский предмет, он пропадёт из всех связанных образов.",
    ],
  },
  {
    short: "Управление Studio",
    title: "Камера, движение и свет",
    section: "ASTRAL Studio",
    image: "light-studio",
    lead: "Подберите модель, проверьте посадку аксессуаров в движении и экспортируйте портрет с прозрачным фоном.",
    blocks: [
      [
        "Выберите Classic или Slim",
        "На вкладке <b>Модель</b> подберите ширину рук под развёртку скина. Для старого формата 64 × 32 используется Classic. Во вкладке <b>Свойства</b> задайте видимость, позицию, угол и масштаб аксессуара.",
      ],
      [
        "Осмотрите образ",
        "Перетаскивайте мышью для вращения, удерживайте <b>Shift</b> для сдвига, используйте колесо для масштаба. Дважды щёлкните по сцене, чтобы вернуть камеру. Включите ходьбу или бег и отрегулируйте скорость движения.",
      ],
      [
        "Сделайте портрет",
        "На вкладке <b>Экспорт</b> выберите фон и направление света. Если нужна картинка для аватара, включите прозрачность. Укажите размер от 512 до 2048 пикселей и нажмите <b>Экспорт PNG</b>.",
      ],
    ],
    note: [
      "Какая картинка нужна для редактирования",
      "Для публикации подойдёт портрет из Studio. Для редактирования пикселей скина нужна плоская текстура. Её можно сохранить на вкладке «Текстура».",
    ],
  },
  {
    short: "Редактор текстур",
    title: "Текстура без потери слоёв",
    section: "ASTRAL Studio",
    image: "texture",
    lead: "Откройте вкладку «Текстура». Рисуйте на развёртке и сразу проверяйте на модели, где окажутся новые детали.",
    blocks: [
      [
        "Отделите детали от основы",
        "Добавьте слой для узора, включите сетку и увеличьте нужную область. Настройте размер карандаша, цвет и прозрачность. Для парных элементов попробуйте симметрию. Доступно до 12 слоёв.",
      ],
      [
        "Выберите инструмент",
        "<b>B</b> — карандаш, <b>E</b> — ластик, <b>G</b> — заливка, <b>I</b> — пипетка. Для прямоугольника и линии используйте <b>R</b> и <b>L</b>, для выделения и перемещения — <b>S</b> и <b>V</b>. Отмена и повтор доступны по <b>Ctrl + Z</b> и <b>Ctrl + Y</b>.",
      ],
      [
        "Сохраните редактируемый оригинал",
        "Выберите <b>Сохранить со слоями</b>. Позже загрузите полученный файл <b>.astraltexture</b> через команду <b>Открыть файл со слоями</b>. Для использования в библиотеке отдельно нажмите <b>Сохранить</b>.",
      ],
    ],
    note: [
      "Что сохранится в PNG",
      "PNG и копия в библиотеке объединяют видимые слои в одну картинку. Экспортируйте проект до объединения, чтобы продолжить работу со слоями.",
    ],
  },

  {
    short: "Конструктор аксессуаров",
    title: "Свой аксессуар",
    section: "ASTRAL Studio",
    image: "model",
    lead: "Начните с готового примера или нажмите плюс в Studio. Для одного предмета доступно до 96 прямоугольных блоков.",
    blocks: [
      [
        "Разберите пример",
        "В разделе <b>Косметика → Импорт</b> откройте <b>polaris.astralcosmetic</b> из папки <b>docs/examples</b> в исходниках. Примерьте головной убор и откройте модель для редактирования. В ней пять деталей.",
      ],
      [
        "Соберите форму",
        "Выберите блок, измените его размер, сдвиньте или поверните. Для второй стороны используйте отражённую копию. Проверьте в нескольких ракурсах, как детали расположены относительно головы или туловища.",
      ],
      [
        "Задайте цвет или текстуру",
        "Подойдёт квадратный PNG со стороной 16, 32, 64 или 128 пикселей. Укажите начало и размер области UV внутри изображения. Все шесть граней блока используют одну область. Белый цвет детали сохраняет цвета текстуры.",
      ],
    ],
    note: [
      "Как поделиться моделью",
      "Сохраните копию под новым именем. Экспорт одного предмета в .astralcosmetic включает геометрию и текстуру. Поля файла описаны в docs/FORMATS.md.",
    ],
  },
  {
    short: "Примерка в Fabric",
    title: "Перенос образа в игру",
    section: "ASTRAL Cosmetics",
    image: "fabric",
    lead: "Экспериментальный мод действует только на вашем устройстве. Сервер и другие игроки по-прежнему видят официальный облик.",
    blocks: [
      [
        "Проверьте сборку",
        "Нужны Minecraft <b>1.21.4</b>, Fabric Loader от <b>0.16.10</b> и Java 21. Самому моду Fabric API не требуется. Закройте игру и выберите образ в Studio.",
      ],
      [
        "Примените снимок",
        "Нажмите кнопку с геймпадом, выберите сборку и нажмите <b>Установить и применить</b>. Это сохраняет текущий образ в сборке. После изменения комплекта или переключения профиля примените его снова.",
      ],
      [
        "Проверьте результат",
        "После входа с лицензией используйте камеру от третьего лица. Для плаща проверьте настройки видимости в Minecraft. Камера, поза и фон Studio не переносятся. Для отмены выберите <b>Убрать мод из сборки</b>.",
      ],
    ],
    note: [
      "Границы проверки",
      "Проверены сборка мода, внедрение Mixin и геометрия. Полный вход Microsoft и отображение внутри игры не проверены. Если компьютером пользуются несколько человек, помните, что образ сохраняется в файлах сборки.",
    ],
  },
  {
    short: "Темы и навигация",
    title: "Настройте рабочее окно",
    section: "Оформление",
    image: "themes",
    lead: "Нажмите на палитру вверху окна или перейдите в «Настройки → Внешний вид». Результат виден сразу.",
    blocks: [
      [
        "Выберите палитру",
        "Astral Dark использует исходный чёрно-фиолетовый стиль. Для светлого рабочего места попробуйте Astral Light. У Obsidian почти чёрный фон, у Aurora тёмно-бирюзовый. Тема мастера EXE Setup остаётся прежней.",
      ],
      [
        "Добавьте фон",
        "Выберите акцент и фоновое изображение PNG или JPEG. Попробуйте тему из <b>docs/examples/borealis.astraltheme</b>. Кнопка возврата отменяет примерку.",
      ],
      [
        "Освободите место",
        "Включите компактный режим или сверните панель клавишами <b>Ctrl + B</b>. В настройках можно изменить скорость анимаций или отключить движение. Язык интерфейса переключается на вкладке <b>Общие</b> без перезапуска.",
      ],
    ],
    note: [
      "Что ещё есть в архиве",
      "README.md содержит команды сборки для Windows и Linux. В docs/VERIFICATION.md перечислены проверки и ограничения. ASTRAL — независимый проект для Minecraft Java Edition.",
    ],
  },
];

const n = (v) => String(v).padStart(2, "0");
const total = n(chapters.length + 1);
const style = `
${faces}
@page {size: 820px 1160px;margin:0}
* {box-sizing:border-box}
body {margin:0;background:#eff0fa;font:500 16px/1.38 Manrope,Arial,sans-serif;color:#363845;-webkit-print-color-adjust:exact;print-color-adjust:exact}
section {position:relative;width:820px;height:1160px;break-after:page;padding:29px 53px 32px;background:#fcfcfe}
.shot figure {max-width:692px;margin-inline:auto}
section:last-of-type {break-after:auto}
header,footer,.row {display:flex;align-items:center;justify-content:space-between}
header {height:39px;border-bottom:1px solid #d5d6e5;padding-bottom:15px;margin-bottom:17px}
header img {height:28px;width:28px}
.logo {display:flex;align-items:center;gap:12px}
.logo img+img {height:14px;width:auto}
header,footer,.meta {font-size:13px;font-weight:750;line-height:1.3}
.meta {color:#6241cb;text-transform:uppercase;letter-spacing:1.8px}
header strong {font-weight:800;font-size:15px}
header .counter {font-size:14px;font-weight:700;color:#525566}
h1,h2,h3,b {color:#151526}
h1,h2,h3,p {margin:0}
h1,h2 {font-size:41px;letter-spacing:-1.3px;font-weight:800;line-height:1.14;margin:9px 0}
h3 {font-size:19px;font-weight:800;line-height:1.3;margin-bottom:4px}
.lead {font-weight:500;font-size:18px;line-height:1.35;color:#565865;max-width:702px}
a {color:#593abf;text-underline-offset:3px}
figure {margin:16px 0 18px;line-height:0}
figure img {width:100%;height:auto;border-radius:10px;display:block;box-shadow:0 0 0 1px #9999bc4a}
.item {display:grid;grid-template-columns:42px 1fr}
.item+.item {margin-top:13px}
.num {color:#7054df;font-size:17px;font-weight:800;line-height:1.5}
b {font-weight:750}
.note {border-left:3px solid #7658e8;padding:0 0 0 17px;font-size:15.5px;line-height:1.37;position:absolute;left:53px;right:53px;bottom:81px}
.note h3 {font-size:16px;margin-bottom:4px;color:#5233b5}
footer {position:absolute;left:53px;right:53px;bottom:28px;height:37px;border-top:1px solid #d5d6e5;padding-top:16px;color:#616376;font-weight:650}
footer a {text-decoration:none;font-weight:800}
.long main {margin:30px 0 0;font-size:16.3px}
.long .item+.item {margin-top:19px;padding-top:17px;border-top:1px solid #e3e3ed}
.long h3 {font-size:22px;margin-bottom:8px}
.long .num {font-size:20px}
.long .note h3 {font-size:17px}
pre {font-family:monospace;font-size:16px;padding:13px 15px;color:#412e89;background:#efedfc;margin:11px 0;border-radius:6px}
`;

const coverCSS = `
.cover {background:#0a0a0d;color:#f2f2f5}
.cover header,.cover footer {border-color:#30303e;color:#b7b7cc}
.cover header {margin-bottom:31px;height:53px;padding-bottom:21px}
.cover h1 {font-size:52px;color:#fafaff;letter-spacing:-1.7px;margin:9px 0}
.cover .lead {color:#bdbdd0;font-size:19px}
.cover .meta {color:#b3a9ff}
.cover figure {margin:27px 0 29px}
.cover h3 {color:#f2f2f5;font-size:24px;letter-spacing:-.3px;margin:0}
.cover .row span {font-size:14px;color:#a6a6b8}
nav {display:grid;grid-template-columns:1fr 1fr;grid-template-rows:repeat(6,43px);grid-auto-flow:column;column-gap:35px;margin-top:12px}
nav a {text-decoration:none;font-size:17px;font-weight:600;display:flex;gap:14px;align-items:center;color:#fff;border-top:1px solid #25252f}
nav b {color:#b0a4ff;font-size:14px;width:23px}
`;
const cover = `<section class="cover" id="start">
<header><div class="logo"><img alt="" src="${mark}"><img alt="ASTRAL" src="${word}"></div><div>WINDOWS &nbsp; / &nbsp; LINUX &nbsp; · &nbsp; x86-64</div></header>
<div class="meta">Beyond Update &nbsp; / &nbsp; v0.2.0</div>
<h1>ASTRAL Launcher</h1>
<p class="lead">Сборки Minecraft Java Edition и мастерская ASTRAL Studio</p>
<figure><img alt="Главная страница в теме Astral Dark" src="${picture("home")}"></figure>
<div class="row"><h3>Содержание</h3><span>Выберите раздел для перехода</span></div>
<nav>${chapters.map(({ short }, i) => `<a href="#p${i + 2}"><b>${n(i + 2)}</b>${short}</a>`).join("")}</nav>
<footer><span>Тестовый выпуск &nbsp; / &nbsp; Декабрь 2026</span><span>01 &nbsp; / &nbsp; ${total}</span></footer>
</section>`;
const pages = chapters
  .map(
    ({ short, title, section, image, lead, blocks, note }, i) => `
<section id="p${i + 2}" class="${image ? "shot" : "long"}">
<header><strong>ASTRAL Launcher &nbsp; · &nbsp; 0.2.0</strong><span class="counter">${n(i + 2)} &nbsp; / &nbsp; ${total}</span></header>
<div class="meta">${section}</div>
<h2>${title}</h2><p class="lead">${lead}</p>
${image ? `<figure><img alt="${short}" src="${picture(image)}"></figure>` : ""}
<main>${blocks.map(([label, body], j) => `<div class="item"><div class="num">${n(j + 1)}</div><div><h3>${label}</h3><div>${body}</div></div></div>`).join("")}</main>
<aside class="note"><h3>${note[0]}</h3><p>${note[1]}</p></aside>
<footer><a href="#start">К содержанию</a><span>${short}</span></footer>
</section>`,
  )
  .join("\n");
const html = `<!DOCTYPE html><html lang="ru"><head><meta charset="utf-8"><title>ASTRAL Launcher 0.2.0 • Руководство</title><style>${style}${coverCSS}</style></head><body>${cover}${pages}</body></html>`;
const browser = await chromium.launch({
  executablePath:
    process.env.CHROMIUM ||
    (existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : undefined),
});
try {
  const page = await browser.newPage({
    viewport: { width: 820, height: 1160 },
  });
  await page.emulateMedia({ media: "print" });
  await page.setContent(html);
  const margins = await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].map((image) => image.decode()));
    const rect = (s, sel) => s.querySelector(sel).getBoundingClientRect();
    for (const a of document.querySelectorAll('a[href^="#"]'))
      if (!document.querySelector(a.hash)) throw Error(a.href);
    return [...document.querySelectorAll("section")].map((s) =>
      Math.floor(rect(s, "aside,footer").top - rect(s, "main,nav").bottom),
    );
  });
  console.log("Clearance before footnotes, px", margins);
  assert(
    margins.every((v) => v >= 14),
    "Check guide text for overflow",
  );
  await page.pdf({
    path: resolve(destination),
    preferCSSPageSize: true,
    printBackground: true,
    tagged: true,
    outline: true,
  });
  console.log("PDF ready", destination);
} finally {
  await browser.close();
}
