[Română](README.ro.md) · [English](README.md) · [Français](README.fr.md) · [Italiano](README.it.md) · [Español](README.es.md) · [Português](README.pt.md) · [Deutsch](README.de.md) · [Magyar](README.hu.md) · [Українська](README.uk.md) · [Türkçe](README.tr.md) · [Qırımtatarca](README.crh.md) · [Русский](README.ru.md) · [Српски](README.sr.md) · [Slovenčina](README.sk.md) · [Български](README.bg.md) · [Hrvatski](README.hr.md) · [Ελληνικά](README.el.md) · [ייִדיש](README.yi.md) · [Čeština](README.cs.md) · [Polski](README.pl.md) · [Հայերեն](README.hy.md) · [Русиньскый язык](README.rue.md) · [Shqip](README.sq.md) · [Македонски](README.mk.md) · [Romani čhib](README.rmy.md) · [Esperanto](README.eo.md) · [Latina](README.la.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · **中文**

# PeerTube.ro

**自由、联邦式、无广告的视频**

一个去中心化的视频平台：观看、发布和直播，没有操纵性的算法，也没有广告。

## 什么是 PeerTube？

PeerTube 是由法国非营利组织 Framasoft 创建的自由视频托管软件。它不是由一家公司拥有一切，而是每个“实例”都是一台独立的服务器，所有实例都可以相互连接。

peertube.ro 是一个门户：它把正常运行的罗马尼亚 PeerTube 实例汇集在一处，并每天展示罗马尼亚语的最新和最受欢迎的视频。

## 在线页面

- https://peertube.ro/ — PeerTube.ro：正常运行的罗马尼亚 PeerTube 实例，以及最新和最受欢迎的罗马尼亚语视频，每 6 小时刷新一次。

## 自动更新

数据（data.json）由 GitHub Action（.github/workflows/daily.yml）大约每 6 小时重建一次。每个视频或帖子还会根据其自身文本进行检查，因此无论语言标签或域名如何，非罗马尼亚语的内容都会被剔除。如果数据超过 24 小时，页面会在访问时实时获取。

## 许可证

Apache-2.0 · © Alexandru-Ionuț Chiuță (Alexio) · trade-free

_版本：1.3 · 最后更新：2026-11-30_

## 质量与安全

- 页面采用严格的 `Content-Security-Policy`（`default-src 'none'`，内联脚本和样式仅通过 SHA-256 哈希允许，`form-action 'none'`，`object-src 'none'`）。
- 不使用 Cookie，也不使用 `localStorage`/`sessionStorage`；没有统计分析、广告或第三方脚本。
- 除站点本身之外，唯一的网络访问是在 `data.json` 超过 24 小时时读取公开的 PeerTube 实例数据（以及视频缩略图）。
- 漏洞报告：请参阅 [SECURITY.md](SECURITY.zh.md) 和 `.well-known/security.txt`。质量评分见 `quality.json`。
