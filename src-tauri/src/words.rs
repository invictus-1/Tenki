// SPDX-License-Identifier: GPL-3.0-only
// Copyright (c) 2026 invictus-1. Additional terms under section 7: see ADDITIONAL-TERMS.md

//! The few words Windows shows for Tenki and its setup while no page is there to say them, in the language Windows
//! uses. Everything else a person reads is in `src/i18n.ts`, `src/setup-words.ts` and `src/lang`. The setup takes this
//! file too, so each of the two uses only a part of it.
#![allow(dead_code)]

/// English, German, Spanish, Russian, Chinese, Japanese, Korean.
pub type Text = [&'static str; 7];

/// Where in a `Text` the language of Windows stands. The lower ten bits of its number are the language, the others where it's spoken.
fn place(id: u16) -> usize {
    match id & 0x3ff {
        0x07 => 1,
        0x0a => 2,
        0x19 => 3,
        0x04 => 4,
        0x11 => 5,
        0x12 => 6,
        _ => 0,
    }
}

pub fn say(text: &Text) -> &'static str {
    #[link(name = "kernel32")]
    extern "system" {
        fn GetUserDefaultUILanguage() -> u16;
    }
    text[place(unsafe { GetUserDefaultUILanguage() })]
}

/// Tenki was started with "Run as administrator".
pub const APP_AS_ADMIN: Text = [
    "Close this window and open Tenki normally, without Run as administrator. This also applies to setup and removal.",
    "Schließe dieses Fenster und öffne Tenki ganz normal, ohne „Als Administrator ausführen“. Das gilt auch für die Installation und die Deinstallation.",
    "Cierra esta ventana y abre Tenki normalmente, sin «Ejecutar como administrador». Esto también vale para instalarlo y desinstalarlo.",
    "Закройте это окно и запустите Tenki как обычно, не от имени администратора. Это относится и к установке, и к удалению.",
    "请关闭此窗口，然后以普通方式打开 Tenki，不要使用“以管理员身份运行”。安装和卸载时也是如此。",
    "このウィンドウを閉じて、「管理者として実行」を使わずに、通常どおり Tenki を開いてください。インストールとアンインストールのときも同じです。",
    "이 창을 닫고 ‘관리자 권한으로 실행’ 없이 평소처럼 Tenki를 여세요. 설치하거나 제거할 때도 마찬가지예요.",
];

/// So was its setup.
pub const SETUP_AS_ADMIN: Text = [
    "Close this window and open Tenki's setup normally, without Run as administrator. This also applies to Tenki and to removing it.",
    "Schließe dieses Fenster und öffne das Setup von Tenki ganz normal, ohne „Als Administrator ausführen“. Das gilt auch für Tenki selbst und für die Deinstallation.",
    "Cierra esta ventana y abre el instalador de Tenki normalmente, sin «Ejecutar como administrador». Esto también vale para Tenki y para desinstalarlo.",
    "Закройте это окно и запустите установщик Tenki как обычно, не от имени администратора. Это относится и к самому Tenki, и к его удалению.",
    "请关闭此窗口，然后以普通方式打开 Tenki 的安装程序，不要使用“以管理员身份运行”。打开和卸载 Tenki 时也是如此。",
    "このウィンドウを閉じて、「管理者として実行」を使わずに、通常どおり Tenki のセットアップを開いてください。Tenki を開くときとアンインストールするときも同じです。",
    "이 창을 닫고 ‘관리자 권한으로 실행’ 없이 평소처럼 Tenki 설치 프로그램을 여세요. Tenki를 열거나 제거할 때도 마찬가지예요.",
];

/// The PC has no WebView2. OK and Cancel stand under it.
pub const WEBVIEW_MISSING: Text = [
    "This PC is missing Microsoft WebView2, which draws the window.\n\nGet it from Microsoft now? It is free and takes about a minute.",
    "Auf diesem PC fehlt Microsoft WebView2, das das Fenster zeichnet.\n\nJetzt von Microsoft holen? Es ist kostenlos und dauert etwa eine Minute.",
    "A este equipo le falta Microsoft WebView2, que dibuja la ventana.\n\n¿Obtenerlo ahora de Microsoft? Es gratis y tarda cerca de un minuto.",
    "На этом компьютере нет компонента Microsoft WebView2, который рисует окно.\n\nСкачать его у Microsoft сейчас? Это бесплатно и займёт около минуты.",
    "此电脑缺少用于绘制窗口的 Microsoft WebView2。\n\n现在从 Microsoft 获取吗？它是免费的，大约需要一分钟。",
    "この PC には、ウィンドウの表示に必要な Microsoft WebView2 がありません。\n\n今すぐ Microsoft から入手しますか？無料で、1分ほどで終わります。",
    "이 PC에는 창을 그리는 Microsoft WebView2가 없어요.\n\n지금 Microsoft에서 받을까요? 무료이고 1분 정도 걸려요.",
];

pub const WEBVIEW_FAILED: Text = [
    "WebView2 couldn't be installed. Check your internet connection, then run this setup again.",
    "WebView2 ließ sich nicht installieren. Prüfe deine Internetverbindung und starte dieses Setup dann noch einmal.",
    "No se pudo instalar WebView2. Revisa tu conexión a internet y vuelve a ejecutar este instalador.",
    "Не удалось установить WebView2. Проверьте подключение к интернету и запустите этот установщик ещё раз.",
    "无法安装 WebView2。请检查网络连接，然后重新运行此安装程序。",
    "WebView2 をインストールできませんでした。インターネット接続を確認してから、このセットアップをもう一度実行してください。",
    "WebView2를 설치할 수 없었어요. 인터넷 연결을 확인한 뒤 이 설치 프로그램을 다시 실행하세요.",
];

/// What Windows shows under Tenki's name in the Start menu.
pub const SHORTCUT: Text = ["Tenki weather", "Tenki, das Wetter", "Tenki, el tiempo", "Погода Tenki", "Tenki 天气", "Tenki 天気予報", "Tenki 날씨"];

#[test]
fn windows_languages_are_known() {
    // de-AT, es-MX, ru-RU, zh-TW, ja-JP, ko-KR; pt-BR, en-GB and none at all are English.
    let ids = [0x0c07, 0x080a, 0x0419, 0x0404, 0x0411, 0x0412, 0x0416, 0x0809, 0];
    assert_eq!(ids.map(place), [1, 2, 3, 4, 5, 6, 0, 0, 0]);
}

#[test]
fn every_word_is_there_in_every_language() {
    for text in [APP_AS_ADMIN, SETUP_AS_ADMIN, WEBVIEW_MISSING, WEBVIEW_FAILED, SHORTCUT] {
        for (n, one) in text.iter().enumerate() {
            assert!(!one.trim().is_empty() && one.contains(if text == WEBVIEW_MISSING || text == WEBVIEW_FAILED { "WebView2" } else { "Tenki" }), "{one}");
            assert!(n == 0 || *one != text[0], "still English: {one}");
            assert_eq!(one.matches('\n').count(), text[0].matches('\n').count(), "{one}");
        }
    }
}
