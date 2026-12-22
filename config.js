/**
 * フロントエンド設定。
 * デプロイ後に、GAS WebアプリのURL（.../exec）をここへ設定してください。
 * それ以外の店舗設定（通知先メール・初回フォームURL・締切・定員など）は
 * スプレッドシートの Config シートで管理します（コード変更不要）。
 *
 * このファイルは公開リポジトリ（GitHub Pages）に置く前提です。
 * API_URL は誰でもアクセスできる公開用の実行URLであり、秘密情報ではありません。
 * 管理用キー等の秘密情報はフロント側に絶対に置かないでください
 * （管理はスプレッドシートとGAS側だけで完結する設計です）。
 */
window.BOOKING_CONFIG = {
  API_URL: 'https://script.google.com/macros/s/AKfycbyvxKVGAjQuLtgkXw1UWosaSs4aIK5d5bSTD-GMow5YRLgdK5ls8NX_SZGuLhALLVZVlw/exec',
  SHOP_NAME: 'THEパーソナルトレーニング新潟'
};
