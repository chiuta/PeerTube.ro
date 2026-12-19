[Română](README.ro.md) · [English](README.md) · [Français](README.fr.md) · [Italiano](README.it.md) · [Español](README.es.md) · [Português](README.pt.md) · [Deutsch](README.de.md) · [Magyar](README.hu.md) · [Українська](README.uk.md) · [Türkçe](README.tr.md) · [Qırımtatarca](README.crh.md) · [Русский](README.ru.md) · [Српски](README.sr.md) · [Slovenčina](README.sk.md) · [Български](README.bg.md) · [Hrvatski](README.hr.md) · [Ελληνικά](README.el.md) · [ייִדיש](README.yi.md) · [Čeština](README.cs.md) · [Polski](README.pl.md) · [Հայերեն](README.hy.md) · [Русиньскый язык](README.rue.md) · [Shqip](README.sq.md) · [Македонски](README.mk.md) · [Romani čhib](README.rmy.md) · [Esperanto](README.eo.md) · [Latina](README.la.md) · **日本語** · [한국어](README.ko.md) · [中文](README.zh.md)

# PeerTube.ro

**自由で、連合型で、広告のない動画**

分散型の動画プラットフォームです。操作的なアルゴリズムも広告もなしで、動画の視聴、公開、ライブ配信ができます。

## PeerTube とは？

PeerTube は、フランスの非営利団体 Framasoft が作った自由な動画ホスティングソフトウェアです。1 つの企業がすべてを所有する代わりに、各「インスタンス」は独立したサーバーであり、すべてのインスタンスが互いに接続できます。

peertube.ro はポータルです。稼働中のルーマニアの PeerTube インスタンスを 1 か所に集め、ルーマニア語の最新動画と人気動画を毎日表示します。

## 公開ページ

- https://peertube.ro/ — PeerTube.ro：稼働中のルーマニアの PeerTube インスタンスと、ルーマニア語の最新動画・人気動画。6 時間ごとに更新されます。

## 自動更新

データ（data.json）は、GitHub Action（.github/workflows/daily.yml）によって約 6 時間ごとに再構築されます。すべての動画や投稿は、その本文でも確認されるため、言語タグやドメインにかかわらず、ルーマニア語以外のコンテンツは除外されます。データが 24 時間より古い場合は、ページが訪問時にライブで取得します。

## ライセンス

Apache-2.0 · © Alexandru-Ionuț Chiuță (Alexio) · trade-free

_バージョン: 1.3 · 最終更新: 2026-11-30_

## 品質とセキュリティ

- このページは、厳格な `Content-Security-Policy`（`default-src 'none'`、インラインのスクリプトとスタイルは SHA-256 ハッシュによるもののみ、`form-action 'none'`、`object-src 'none'`）を配信します。
- Cookie も `localStorage`/`sessionStorage` も使用しません。アクセス解析、広告、サードパーティのスクリプトもありません。
- サイト自体以外へのネットワークアクセスは、`data.json` が 24 時間より古い場合に、公開されている PeerTube インスタンスのデータ（と動画のサムネイル）を読み込むことだけです。
- 脆弱性の報告: [SECURITY.md](SECURITY.ja.md) と `.well-known/security.txt` をご覧ください。品質スコアは `quality.json` にあります。
