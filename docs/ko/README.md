<h1 align="center"><img src="../../frontend/public/wivre-mark.png" width="48" align="center" alt=""> Wivre</h1>

<p align="center"><strong>OpenAI, Anthropic, Gemini 클라이언트를 연결하는 자체 호스팅 AI 게이트웨이입니다.</strong><br>공급업체 간에 요청을 분배하고 재시도 과정을 추적하며 프로젝트별 비용을 확인하세요.</p>

<p align="center" class="languages"><a href="../../README.md" lang="en">English</a> · <a href="../zh/README.md" lang="zh-CN">简体中文</a> · <a href="../ja/README.md" lang="ja">日本語</a> · <a href="README.md" lang="ko" aria-current="true"><strong>한국어</strong></a> · <a href="../es/README.md" lang="es">Español</a> · <a href="../zh-TW/README.md" lang="zh-TW">繁體中文</a> · <a href="../fr/README.md" lang="fr">Français</a> · <a href="../ru/README.md" lang="ru">Русский</a></p>
<p align="center" class="actions"><a href="https://github.com/tinelese/wivre/releases/tag/v1.0.0-beta32"><strong>Beta 32 다운로드</strong></a> &nbsp;·&nbsp; <a href="index.md">사용 가이드</a> &nbsp;·&nbsp; <a href="https://github.com/tinelese/wivre-plugins/blob/main/docs/ko/README.md">플러그인</a> &nbsp;·&nbsp; <a href="https://github.com/tinelese/wivre/issues/new?template=04-ko-KR.yml">문제 신고</a></p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../assets/showcase-ko-overview-dark.png">
    <img src="../assets/showcase-ko-overview-light.png" alt="Wivre 팀 작업 공간에 최근 요청과 실패한 요청, 클라이언트 연결 주소가 표시된 화면." width="100%">
  </picture>
</p>

## Wivre 설치

**[Windows x64](https://github.com/tinelese/wivre/releases/download/v1.0.0-beta32/wivre-desktop-setup-1.0.0-beta32-amd64.exe) · [macOS](https://github.com/tinelese/wivre/releases/download/v1.0.0-beta32/wivre-desktop-1.0.0-beta32-macos-universal.zip) · [Linux x64](https://github.com/tinelese/wivre/releases/download/v1.0.0-beta32/wivre-desktop-1.0.0-beta32-linux-amd64.tar.gz) · [Android 다운로드](install.md) · [CLI](cli.md)**

[전체 다운로드](https://github.com/tinelese/wivre/releases/tag/v1.0.0-beta32) · [설치 가이드](install.md) · [오프라인 설명서](https://github.com/tinelese/wivre/releases/download/v1.0.0-beta32/wivre-manual-1.0.0-beta32.zip)

> 같은 버전의 `SHA256SUMS` 로 파일을 확인하세요. 데스크톱 앱과 CLI는 서명되지 않았고 macOS 공증을 받지 않았습니다. Beta 32부터 Android 앱은 출시 서명을 사용합니다. 이전 디버그 앱에서 데이터를 내보내세요. 업데이트 전 [데이터를 백업하세요](operations.md).

## Docker Compose로 시작

빈 디렉터리에 [compose.yaml](https://github.com/tinelese/wivre/releases/download/v1.0.0-beta32/compose.yaml) 파일을 저장하고 그 안에서 다음 명령을 실행하세요.

```sh
docker compose up -d --wait
docker compose exec wivre wivre doctor --json
```

[로컬 콘솔](http://127.0.0.1:8090/)에서 소유자 계정을 만든 다음 네트워크 접근을 허용하세요. 원격 서버는 [배포 가이드](deploy.md)를 참고하세요.

## 클라이언트 연결

1. **공급업체** 에서 채널을 추가하고 사용 가능한 모델을 선택한 뒤 저장하고 활성화하세요.
2. **API 키** 에서 프로젝트 키를 만들고 **클라이언트 연결** 에서 주소를 복사하세요. OpenAI 호환 클라이언트의 기본 주소는 `http://127.0.0.1:8090/v1` 입니다.
3. 메시지를 보내고 **요청** 에서 경로를, **게이트웨이 사용량** 에서 비용을 확인하세요. 공급업체에서 요금을 부과할 수 있습니다.

[클라이언트 설정](clients.md) · [채널과 라우팅](gateway.md) · [소스 빌드](development.md) · [변경 기록](../releases/CHANGELOG.md) · [보안 신고](../../.github/SECURITY.md)

---

**감사의 글** · Wivre는 [AxonHub](https://github.com/looplj/axonhub)를 기반으로 개발되었습니다. [변경 내역](../legal/MODIFICATIONS.md) · [라이선스 및 기여자](../../NOTICE) · [LICENSE](../../LICENSE)
