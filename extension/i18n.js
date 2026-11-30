// English message keys with Japanese translations.
/** @type {Record<string, string>} */
const messages = {
  "Close options": "操作メニューを閉じる",
  "More options": "その他の操作",
  "Portal sections": "ポータルの画面",
  "Calendar": "カレンダー",
  "Inbox & Tasks": "Inbox & Tasks",
  "Back": "戻る",
  "Portal settings": "ポータルの設定",
  "Extension settings": "拡張機能の設定",
  "Selected": "選択中",
  "Invalid page settings.": "画面の設定が正しくありません。",
  "My Portal Extension settings": "My Portal Extension 設定",
  "Reorder page": "画面を並び替え",
  "Drag to reorder, or use the Up and Down arrow keys.": "ドラッグ、または上下キーで並び替えます。",
  "Page order updated. Save to apply.": "画面の順序を変更しました。保存すると反映されます。",
  "Chrome internal pages cannot be displayed in a side panel. Open them in a browser tab.": "Chrome内部ページはサイドパネル内に表示できません。通常のブラウザタブで開いてください。",
  "Remove": "削除",
  "You can save up to 20 pages.": "画面は20件まで登録できます。",
  "Extension ID": "拡張ID",
  "Close settings": "設定を閉じる",
  "No pages yet.": "画面が登録されていません。",
  "Open settings": "設定を開く",
  "Pages": "画面",
  "Add page": "画面を追加",
  "Remove page": "画面を削除",
  "Page name": "画面名",
  "Page URL": "画面のURL",
  "Switch page": "画面を切り替え",
  "Could not open the page.": "ページを開けませんでした。",
  "Enter an HTTPS URL or a local HTTP URL (localhost or 127.0.0.1), without a username or password.": "HTTPSのURL、またはlocalhost・127.0.0.1のHTTP URLを入力してください。ユーザー名やパスワードは含められません。",
  "Could not read the saved settings. Reload the panel to try again.": "設定を読み込めませんでした。パネルを再読み込みしてお試しください。",
  "Could not save the connection. Try again.": "接続先を保存できませんでした。もう一度お試しください。",
  "Click to hide content": "クリックで暗転",
  "Double-click to show content": "ダブルクリックで表示を戻す",
  "Press Enter or Space once to hide content, twice to show it.": "Enter または Space を1回押すと暗転、2回押すと表示を戻します。",
  "Could not save visibility. Content remains hidden. Double-click to try again.": "暗転状態を保存できませんでした。内容は非表示のままです。ダブルクリックで再試行してください。",
  "Could not restore visibility. Content remains hidden. Double-click to show it.": "暗転状態を読み込めませんでした。内容は非表示のままです。ダブルクリックで表示を戻せます。",
  "Side panel controls": "サイドパネルの操作",
  "Open tab": "タブで開く",
  "Reload": "再読み込み",
  "Save and connect": "保存して接続",
  "Cancel": "キャンセル",
  "Saved": "保存しました",
  "Automatic (browser)": "自動（ブラウザの言語）",
  "Language": "表示言語",
  "Could not save the language. Please try again.": "言語を保存できませんでした。もう一度お試しください。"
};
/** @param {unknown} language @returns {'ja' | 'en'} */
const normalize = (language) => language === 'ja' ? 'ja' : 'en';
/** @param {string} key @param {string} [language] @param {Record<string, string | number>} [values] */
function t(key, language = 'en', values = {}) {
  const text = normalize(language) === 'ja' ? messages[key] ?? key : key;
  return text.replace(/\{(\w+)\}/g, (match, name) => String(values[name] ?? match));
}
/** @param {unknown} value @returns {'auto' | 'ja' | 'en'} */
const preference = (value) => value === 'ja' || value === 'en' ? value : 'auto';
/** Respect saved choices, then the browser's ordered language preferences.
 * @param {unknown} value @param {readonly string[]} [languages] @returns {'ja' | 'en'} */
function resolve(value, languages = []) {
  const selected = preference(value);
  if (selected !== 'auto') return selected;
  for (const language of languages) {
    if (/^ja(?:-|$)/i.test(language)) return 'ja';
    if (/^en(?:-|$)/i.test(language)) return 'en';
  }
  return 'en';
}

export const i18n = { normalize, preference, resolve, t };
