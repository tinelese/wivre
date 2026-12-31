**[Wivre](../../README.ko-KR.md)**  /  [Wivre 사용 가이드](index.md)  /  12

[English](../en/development.md) · [简体中文](../zh/development.md) · [日本語](../ja/development.md) · **한국어** · [Español](../es/development.md) · [繁體中文](../zh-TW/development.md) · [Français](../fr/development.md) · [Русский](../ru/development.md)

# Wivre 개발에 참여하기

먼저 재현 가능한 작은 예제를 준비하세요. 공급자 프리셋과 요청 훅은 [확장 기능 가이드](extensions.md)를 참고하세요. 게이트웨이를 변경할 때는 클라이언트 형식, 가상 데이터로 만든 최소 요청과 예상 결과를 함께 제출하세요. 보안 문제는 [비공개로 신고](../../SECURITY.md)하세요.

## 소스에서 빌드

네이티브 의존성은 [빌드 가이드](../../BUILDING.md)를 참고하세요. 게이트웨이의 GitHub Actions 환경은 Go 1.27.5, Node.js 26.15.1, pnpm 12.31.0을 사용합니다. Git, Make, C 컴파일러가 있는 Linux에서 새로 받은 소스로 시작하세요.

```sh
git clone https://github.com/tinelese/wivre.git
cd wivre
pnpm --dir frontend install --frozen-lockfile
make build
./wivre version
```

`make build`는 서버에 콘솔을 포함합니다. [명령줄](cli.md) 가이드에 따라 새 데이터베이스로 시작하세요. 릴리스 검사는 [CI 워크플로](../../.github/workflows/)에 정의되어 있으며 게시는 프로젝트 관리자가 담당합니다.

## 변경할 위치

| Wivre | Git |
|---|---|
| CLI | [cmd/wivre](../../cmd/wivre/) · [cmd/wivre-plugin](../../cmd/wivre-plugin/) |
| HTTP · GraphQL | [internal/server](../../internal/server/) · [internal/ent/schema](../../internal/ent/schema/) |
| LLM | [llm/pipeline](../../llm/pipeline/) · [llm/transformer](../../llm/transformer/) |
| Web · Desktop · Android | [frontend/src](../../frontend/src/) · [cmd/wivre-desktop](../../cmd/wivre-desktop/) · [android](../../android/) |
| CI | [scripts/wivre](../../scripts/wivre/) · [.github/workflows](../../.github/workflows/) |

루트, `llm/`, `cmd/wivre-desktop/`는 별도의 Go 모듈입니다. 해당 모듈에서 Go 명령을 실행하세요. Ent 스키마와 GraphQL 원본 정의를 변경한 뒤 루트에서 `make generate`를 실행하고 차이를 검토하세요. 회귀 검사를 추가하고 지연 시간, 메모리, 저장 데이터에 미치는 영향을 설명하세요.

## 독자를 위한 번역

8개 언어 가이드의 작업, 예제, 링크를 맞추고 문장은 각 언어에 맞게 다듬으세요. 제품명, 경로, 플래그, 모델 ID, API 필드, 실제 UI 레이블은 그대로 유지하세요. 예를 들어 `axonhubVersion`과 `window.axonhub`는 확장 API의 일부입니다. 영어와 중국어 간체 UI 문구는 함께 수정하세요.

[Issues](https://github.com/tinelese/wivre/issues/new/choose) · [Pull requests](https://github.com/tinelese/wivre/pulls) · [LICENSE](../../LICENSE) · [NOTICE](../../NOTICE) · [MODIFICATIONS](../../MODIFICATIONS.md)

---

← [API 참조](reference.md)　 · 　[Wivre 사용 가이드](index.md) →
