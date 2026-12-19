[Română](README.ro.md) · [English](README.md) · [Français](README.fr.md) · [Italiano](README.it.md) · [Español](README.es.md) · [Português](README.pt.md) · **Deutsch** · [Magyar](README.hu.md) · [Українська](README.uk.md) · [Türkçe](README.tr.md) · [Qırımtatarca](README.crh.md) · [Русский](README.ru.md) · [Српски](README.sr.md) · [Slovenčina](README.sk.md) · [Български](README.bg.md) · [Hrvatski](README.hr.md) · [Ελληνικά](README.el.md) · [ייִדיש](README.yi.md) · [Čeština](README.cs.md) · [Polski](README.pl.md) · [Հայերեն](README.hy.md) · [Русиньскый язык](README.rue.md) · [Shqip](README.sq.md) · [Македонски](README.mk.md) · [Romani čhib](README.rmy.md) · [Esperanto](README.eo.md) · [Latina](README.la.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [中文](README.zh.md)

# PeerTube.ro

**freies, föderiertes, werbefreies Video**

Eine dezentrale Videoplattform: ansehen, veröffentlichen und live streamen – ohne manipulative Algorithmen und ohne Werbung.

## Was ist PeerTube?

PeerTube ist freie Software für Video-Hosting, entwickelt vom französischen Verein Framasoft. Statt eines einzigen Unternehmens, dem alles gehört, ist jede „Instanz“ ein unabhängiger Server – und alle können sich miteinander verbinden.

peertube.ro ist ein Portal: Es bündelt die funktionierenden rumänischen PeerTube-Instanzen an einem Ort und zeigt täglich die neuesten und beliebtesten Videos auf Rumänisch.

## Live-Seite

- https://peertube.ro/ — PeerTube.ro: funktionierende rumänische PeerTube-Instanzen sowie die neuesten und beliebtesten Videos auf Rumänisch, alle 6 Stunden aktualisiert.

## Automatische Aktualisierung

Die Daten (data.json) werden etwa alle 6 Stunden von einer GitHub Action (.github/workflows/daily.yml) neu erzeugt. Jedes Video und jeder Beitrag wird zusätzlich anhand des eigenen Textes geprüft; nicht rumänische Inhalte werden aussortiert, egal was Sprach-Tag oder Domain sagen. Sind die Daten älter als 24 Stunden, holt die Seite sie beim Besuch live aus dem Netz.

## Lizenz

Apache-2.0 · © Alexandru-Ionuț Chiuță (Alexio) · trade-free

_Version: 1.3 · Zuletzt aktualisiert: 2026-11-30_
