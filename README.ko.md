[Română](README.ro.md) · [English](README.md) · [Français](README.fr.md) · [Italiano](README.it.md) · [Español](README.es.md) · [Português](README.pt.md) · [Deutsch](README.de.md) · [Magyar](README.hu.md) · [Українська](README.uk.md) · [Türkçe](README.tr.md) · [Qırımtatarca](README.crh.md) · [Русский](README.ru.md) · [Српски](README.sr.md) · [Slovenčina](README.sk.md) · [Български](README.bg.md) · [Hrvatski](README.hr.md) · [Ελληνικά](README.el.md) · [ייִדיש](README.yi.md) · [Čeština](README.cs.md) · [Polski](README.pl.md) · [Հայերեն](README.hy.md) · [Русиньскый язык](README.rue.md) · [Shqip](README.sq.md) · [Македонски](README.mk.md) · [Romani čhib](README.rmy.md) · [Esperanto](README.eo.md) · [Latina](README.la.md) · [日本語](README.ja.md) · **한국어** · [中文](README.zh.md)

# PeerTube.ro

**자유롭고, 연합형이며, 광고 없는 동영상**

분산형 동영상 플랫폼입니다. 조작적인 알고리즘과 광고 없이 동영상을 시청하고, 게시하고, 실시간으로 스트리밍할 수 있습니다.

## PeerTube란?

PeerTube는 프랑스 비영리 단체 Framasoft가 만든 자유 동영상 호스팅 소프트웨어입니다. 하나의 기업이 모든 것을 소유하는 대신, 각 “인스턴스”는 독립된 서버이며 모든 인스턴스가 서로 연결될 수 있습니다.

peertube.ro는 포털입니다. 작동 중인 루마니아 PeerTube 인스턴스를 한곳에 모으고, 루마니아어로 된 최신 동영상과 인기 동영상을 매일 보여 줍니다.

## 라이브 페이지

- https://peertube.ro/ — PeerTube.ro: 작동 중인 루마니아 PeerTube 인스턴스와 루마니아어로 된 최신·인기 동영상, 6시간마다 새로 고침됩니다.

## 자동 업데이트

데이터(data.json)는 GitHub Action(.github/workflows/daily.yml)이 약 6시간마다 다시 만듭니다. 모든 동영상과 게시물은 자체 텍스트로도 검사되므로, 언어 태그나 도메인과 관계없이 루마니아어가 아닌 콘텐츠는 제외됩니다. 데이터가 24시간보다 오래된 경우 페이지는 방문할 때 실시간으로 가져옵니다.

## 라이선스

Apache-2.0 · © Alexandru-Ionuț Chiuță (Alexio) · trade-free

_버전: 1.3 · 마지막 업데이트: 2026-11-30_

## 품질과 보안

- 이 페이지는 엄격한 `Content-Security-Policy`(`default-src 'none'`, 인라인 스크립트와 스타일은 SHA-256 해시로만 허용, `form-action 'none'`, `object-src 'none'`)를 적용합니다.
- 쿠키와 `localStorage`/`sessionStorage`를 사용하지 않으며, 분석 도구, 광고, 서드파티 스크립트도 없습니다.
- 사이트 자체 외의 네트워크 접근은 `data.json`이 24시간보다 오래되었을 때 공개 PeerTube 인스턴스 데이터(와 동영상 썸네일)를 읽는 것뿐입니다.
- 취약점 신고: [SECURITY.md](SECURITY.ko.md)와 `.well-known/security.txt`를 참고하세요. 품질 점수는 `quality.json`에 있습니다.
