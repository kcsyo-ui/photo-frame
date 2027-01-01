# フォトフレーム Ver 1.2

Chromebook で、フォルダの写真・動画をランダムに流す Web アプリ。再生時刻以外は時計。

## GitHub に置く
1. GitHub で新しいリポジトリ `photo-frame` を作る（無料プランは Public）
2. 「uploading an existing file」に、このフォルダの**中身**を全部ドラッグして「Commit changes」
3. Settings → Pages → Branch を `main`、`/(root)` にして Save
4. 1〜2分後、`https://（ユーザー名）.github.io/photo-frame/` で開ける

写真・動画、トークン、合言葉、GAS の URL はリポジトリに置かないこと。

## Chromebook の準備
1. 「ファイル」アプリで LANDISK が開けることを確かめる（読み取り専用ユーザーでの接続を推奨）
2. Chrome で上の URL を開き、アドレスバー右のインストールのボタンでアプリとして入れる
3. 画面を押す → 設定 → フォルダを選ぶ → 接続テスト → 保存
4. 次に開いたとき許可を聞かれたら「アクセスするたびに許可」を選ぶ
5. 充電器をつなぎ、ふたは開けておく

## 操作（写真の再生中）
- 左側をタップ：前へ（押した回数だけ戻る。直近50枚まで） / 右側をタップ：先へ / 中央をタップ：操作バー
- キーボードは ← → とスペース（一時停止）

## 温湿度（SwitchBot）
別に渡した `PhotoFrameSensor.gs` を Google Apps Script に置き、設定の「温湿度計」に URL と合言葉を入れる。

## 安全
- 写真・動画は読み取りだけ。通信できる相手は CSP で自分の GAS（script.google.com）だけに制限し、送るのは合言葉だけ
- 設定、写真の一覧（ファイル名と日付）、合言葉は Chromebook の中だけに保存

## 更新
ファイルを全部上書きアップロードし、Chromebook でアプリを開き直す。
