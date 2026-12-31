**[Wivre](../../README.ko-KR.md)**  /  [v1.0.0-beta28](https://github.com/tinelese/wivre/releases)

[English](../en/index.md) · [简体中文](../zh/index.md) · [日本語](../ja/index.md) · **한국어** · [Español](../es/index.md) · [繁體中文](../zh-TW/index.md) · [Français](../fr/index.md) · [Русский](../ru/index.md)

# Wivre 사용 가이드

Wivre로 자주 쓰는 AI 도구를 원하는 공급자에 연결하세요. 공급자를 한 번 설정한 뒤 클라이언트마다 별도 키를 발급하고 요청이 거친 채널과 응답 시간, 기록된 비용을 확인할 수 있습니다.

## 게이트웨이 실행 위치 선택

| 할 일 | 안내 |
|---|---|
| 기기에서 실행하거나 기존 HTTPS 게이트웨이 관리 | [데스크톱과 Android](install.md) |
| 서비스 실행 및 스크립트에서 호출 | [명령줄](cli.md) |
| 서버에서 상시 운영 | [Docker 및 Kubernetes 배포](deploy.md) |

**기존 설치를 업데이트할 때**는 먼저 일관성이 보장된 백업을 만드세요. 새 버전으로 데이터베이스를 열기 전에 [백업 및 복구](operations.md)를 확인하세요.

## 첫 요청 보내기

1. **Providers**에서 공급자를 추가하고 계정에 맞는 인증 방식을 선택하세요. 사용 가능한 모델을 선택한 뒤 채널을 저장하고 활성화하세요. 테스트에도 요금이 부과될 수 있습니다.

2. 사용할 프로젝트로 전환하고 **API Keys**에서 프로젝트 키를 만드세요. 공급자 인증 정보는 채널에만 보관하세요. 개요에서 **Connect a client**를 열어 주소를 복사하세요.

3. 클라이언트에서 짧은 프롬프트를 보내세요. **Requests**에서 실제 채널과 응답, 소요 시간을 확인한 후 **Gateway usage**에서 토큰 수와 비용을 확인하세요.

## 작업별 안내

[클라이언트 연결](clients.md) · [채널, 라우팅 및 사용량](gateway.md) · [백업 및 복구](operations.md) · [API 참조](reference.md)

## 확장 기능 개발

[확장 기능 개발](extensions.md) · [훅, 페이지 및 권한](sdk.md) · [공급자 잔여 한도 조회](quota.md) · [확장 기능 서명 및 배포](publishing.md) · [Wivre 개발에 참여하기](development.md)

현재 화면은 영어와 중국어 간체를 지원합니다. 이 가이드에서는 화면 이름을 영어로 표시하며 명령어와 프로토콜, 필드 이름은 원문을 유지합니다.

---

[데스크톱과 Android](install.md) →
