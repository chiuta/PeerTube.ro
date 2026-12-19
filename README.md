[Română](README.ro.md) · **English** · [Français](README.fr.md) · [Italiano](README.it.md) · [Español](README.es.md) · [Português](README.pt.md) · [Deutsch](README.de.md) · [Magyar](README.hu.md) · [Українська](README.uk.md) · [Türkçe](README.tr.md) · [Qırımtatarca](README.crh.md) · [Русский](README.ru.md) · [Српски](README.sr.md) · [Slovenčina](README.sk.md) · [Български](README.bg.md) · [Hrvatski](README.hr.md) · [Ελληνικά](README.el.md) · [ייִדיש](README.yi.md) · [Čeština](README.cs.md) · [Polski](README.pl.md) · [Հայերեն](README.hy.md) · [Русиньскый язык](README.rue.md) · [Shqip](README.sq.md) · [Македонски](README.mk.md) · [Romani čhib](README.rmy.md) · [Esperanto](README.eo.md) · [Latina](README.la.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [中文](README.zh.md)

# PeerTube.ro

**free, federated, ad-free video**

A decentralised video platform: watch, publish and stream live with no manipulative algorithms and no advertising.

## What is PeerTube?

PeerTube is free video-hosting software created by the French non-profit Framasoft. Instead of one company owning everything, each “instance” is an independent server, and all of them can connect to each other.

peertube.ro is a portal: it gathers the working Romanian PeerTube instances in one place and shows, every day, the newest and most popular videos in Romanian.

## Live page

- https://peertube.ro/ — PeerTube.ro: working Romanian PeerTube instances and the newest and most popular Romanian-language videos, refreshed every 6 hours.

## Automatic update

The data (data.json) is rebuilt about every 6 hours by a GitHub Action (.github/workflows/daily.yml). Every video or post is also checked by its own text, so non-Romanian content is dropped whatever its language tag or domain says. If the data is older than 24 hours, the page fetches it live on visit.

## License

Apache-2.0 · © Alexandru-Ionuț Chiuță (Alexio) · trade-free

_Version: 1.3 · Last updated: 2026-11-30_

## Quality and security

- The page ships a strict `Content-Security-Policy` (`default-src 'none'`, inline scripts and styles only by SHA-256 hash, `form-action 'none'`, `object-src 'none'`).
- No cookies and no `localStorage`/`sessionStorage` are used; there are no analytics, ads or third-party scripts.
- The only network access beyond the site itself is reading public PeerTube instance data (and video thumbnails) when `data.json` is older than 24 hours.
- Vulnerability reports: see [SECURITY.md](SECURITY.md) and `.well-known/security.txt`. Quality scores are in `quality.json`.
