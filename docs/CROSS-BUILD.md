# Кросс-сборка Windows x64 на Linux

Для сборки на Windows достаточно инструкции в [README](../README.md). Linux-сценарий пригодится для проверки переносимости Rust и подготовки неподписанных файлов на машине без Windows. Tauri считает кросс-сборку экспериментальной. Перед публичным распространением проверьте пакеты на чистой установке Windows 10 или 11 x64. Сборка сама по себе не доказывает работоспособность установщика.

## EXE Setup

Установите зависимости Node и Rust, [LLVM-MinGW](https://github.com/mstorsjo/llvm-mingw/releases) с UCRT, NSIS 3 с комплектом стандартных заголовков и плагинов, а также пакеты, указанные в инструкции Linux. Использованные при проверке версии компилятора и упаковщика — Clang 23.1.8 и MakeNSIS 3.11. Укажите фактическую папку LLVM-MinGW. Контрольные суммы скачанных инструментов сверьте с публикациями разработчиков.

```bash
npm ci
rustup target add x86_64-pc-windows-gnullvm
export PATH="/opt/llvm-mingw/bin:$PATH"
export CC_x86_64_pc_windows_gnullvm=x86_64-w64-mingw32-clang
export CARGO_TARGET_X86_64_PC_WINDOWS_GNULLVM_LINKER=x86_64-w64-mingw32-clang
export AR_x86_64_pc_windows_gnullvm=llvm-ar
export NSISDIR=/usr/share/nsis
npm run tauri build -- --target x86_64-pc-windows-gnullvm --bundles nsis
```

В каталоге `src-tauri/target/x86_64-pc-windows-gnullvm/release` должны находиться `astral.exe`, `WebView2Loader.dll` и подпапка `bundle/nsis`. Пути в `NSISDIR` должны вести к каталогам `Include` и `Plugins`. Предупреждение о недоступном `-OUTPUTCHARSET` на Linux относится к кодировке вывода компилятора NSIS. Шаблон записан в UTF‑8 с `Unicode true`.

## MSI

Tauri запускает штатный сборщик WiX на Windows. В исходниках есть дополнительный сценарий Linux с Python 3 и `wixl` 0.103 из проекта [msitools](https://gitlab.gnome.org/GNOME/msitools). Он использует конфигурацию `packaging/windows/astral.wxs`, собирает один англоязычный MSI x64 и проверяет версию пакета. При изменении версии обновляйте Version и Product Id в WXS. Сохраняйте UpgradeCode в WXS и `tauri.windows.conf.json`.

```bash
bash packaging/windows/build-msi.sh
msi='src-tauri/target/x86_64-pc-windows-gnullvm/release/bundle/msi/ASTRAL-Launcher-0.2.0-x64.msi'
msiinfo suminfo "$msi"
msiinfo export "$msi" File
msiinfo export "$msi" LaunchCondition
mkdir -p msi-check
msiextract -C msi-check "$msi"
```

Сценарий принимает путь к каталогу release и выходной путь MSI, если они отличаются от стандартных. Он работает с неподписанным исполняемым файлом Tauri. Временная копия получает штатную метку формата пакета MSI. Исходный файл остаётся неизменным. Подписывать продукт нужно после установки этой метки и до упаковки, а сам пакет — после сборки.

Для обоих установщиков нужен [WebView2 Evergreen Runtime](https://learn.microsoft.com/microsoft-edge/webview2/concepts/distribution). Наличие одной только WebView2Loader.dll недостаточно. MSI проверяет реестр пользователя и компьютера. Пакеты не устанавливают и не удаляют игровые миры.

## Чек-лист Windows

1. В виртуальной машине без WebView2 проверьте сообщение о недостающей среде и отмену.
2. После установки WebView2 проверьте русский и английский языки NSIS, кнопки переходов, отклонение занятого каталога и создание ярлыков. Проверьте установку для одного пользователя и общую установку отдельно.
3. Запустите приложение обычным пользователем, проверьте каталог Modrinth, установку Vanilla, сохранение настроек, экспорт и повторный импорт тестового мира. Проверьте вход с одобренным Client ID и лицензией. После выхода убедитесь, что запись исчезла из Credential Manager.
4. Удалите приложение через «Установленные приложения». Убедитесь, что папка пользовательских данных осталась на месте. Проверьте MSI на чистом снимке машины, включая установку, восстановление и удаление.
5. Не публикуйте журналы аутентификации, дампы памяти и полные командные строки Java. Проверяйте сборки на системах с нелатинским именем пользователя и пробелами в пути.

