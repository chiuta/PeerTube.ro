[Română](README.ro.md) · [English](README.md) · [Français](README.fr.md) · [Italiano](README.it.md) · [Español](README.es.md) · [Português](README.pt.md) · [Deutsch](README.de.md) · **Magyar** · [Українська](README.uk.md) · [Türkçe](README.tr.md) · [Qırımtatarca](README.crh.md) · [Русский](README.ru.md) · [Српски](README.sr.md) · [Slovenčina](README.sk.md) · [Български](README.bg.md) · [Hrvatski](README.hr.md) · [Ελληνικά](README.el.md) · [ייִדיש](README.yi.md) · [Čeština](README.cs.md) · [Polski](README.pl.md) · [Հայերեն](README.hy.md) · [Русиньскый язык](README.rue.md) · [Shqip](README.sq.md) · [Македонски](README.mk.md) · [Romani čhib](README.rmy.md) · [Esperanto](README.eo.md) · [Latina](README.la.md) · [日本語](README.ja.md) · [한국어](README.ko.md) · [中文](README.zh.md)

# PeerTube.ro

**szabad, föderált, reklámmentes videó**

Decentralizált videóplatform: nézz, tölts fel és közvetíts élőben manipuláló algoritmusok és reklámok nélkül.

## Mi az a PeerTube?

A PeerTube a francia Framasoft egyesület által létrehozott szabad videótárhely-szoftver. Ahelyett, hogy egyetlen cég birtokolna mindent, minden „példány” független szerver, és mind összekapcsolódhat egymással.

A peertube.ro portál: egy helyen gyűjti a működő román PeerTube-példányokat, és naponta megmutatja a legújabb és legnépszerűbb román nyelvű videókat.

## Élő oldal

- https://peertube.ro/ — PeerTube.ro: működő román PeerTube-példányok, valamint a legújabb és legnépszerűbb román nyelvű videók, 6 óránként frissítve.

## Automatikus frissítés

Az adatokat (data.json) nagyjából 6 óránként újragenerálja egy GitHub Action (.github/workflows/daily.yml). Minden videót és bejegyzést a saját szövege alapján is ellenőriz, így a nem román tartalom kiszűrődik, bármit mond a nyelvi címke vagy a domain. Ha az adatok 24 óránál régebbiek, az oldal látogatáskor élőben kéri le őket.

## Licenc

Apache-2.0 · © Alexandru-Ionuț Chiuță (Alexio) · trade-free

_Verzió: 1.3 · Utolsó frissítés: 2026-11-30_
