**[Wivre](../../README.ko-KR.md)**  /  [Wivre 사용 가이드](index.md)  /  01

[English](../en/install.md) · [简体中文](../zh/install.md) · [日本語](../ja/install.md) · **한국어** · [Español](../es/install.md) · [繁體中文](../zh-TW/install.md) · [Français](../fr/install.md) · [Русский](../ru/install.md)

# 데스크톱과 Android

Beta 29는 출시 후보입니다. 공개 다운로드, Docker 예제, 서버 설치 명령은 배포된 Beta 28을 사용합니다. 아래의 새 기능을 사용하려면 Beta 29가 필요합니다.

[GitHub Releases](https://github.com/tinelese/wivre/releases)에서 운영체제에 맞는 파일을 받으세요. 그래픽 환경이 없는 서버에는 [명령줄](cli.md) 패키지를 사용하세요. 데스크톱 앱과 CLI는 각각 별도의 게이트웨이를 시작합니다.

## 패키지 선택

**Windows x64** · `wivre-desktop-setup-1.0.0-beta29-amd64.exe`를 실행하여 현재 사용자에게 설치하세요. 휴대용 버전은 이름이 `windows-amd64-portable.zip`으로 끝나는 파일에서 `Wivre.exe` 하나만 압축 해제해 실행합니다. 아이콘은 내장되어 있습니다.

**Browse**를 누르면 Windows 기본 폴더 선택 창이 열립니다. 상위 폴더를 선택하면 끝에 `Wivre`가 한 번 추가됩니다. 이미 같은 이름의 폴더를 선택했다면 그대로 사용합니다. 취소하면 원래 경로가 유지됩니다.

**macOS** · 이름이 `macos-universal.zip`으로 끝나는 파일을 풀고 `Wivre.app`을 응용 프로그램 폴더로 옮기세요. Intel과 Apple Silicon 모두 같은 패키지를 사용합니다.

**Linux x64** · 시스템 패키지 관리자로 데스크톱용 `.deb` 또는 `.rpm`을 설치하거나 `wivre-desktop` 압축 파일을 푸세요. 앱 메뉴 또는 `wivre-desktop` 명령으로 시작합니다.

**Android 7.0 이상** · 기기 ABI에 맞는 `debug.apk`를 설치하세요. 최근 휴대전화는 주로 `arm64-v8a`를 사용하며 `armeabi-v7a`, `x86_64`, `x86`도 제공됩니다. Beta29의 패키지 이름은 `io.github.tinelese.wivre.debug.beta29`이며 데이터가 별도로 저장됩니다. 새 버전을 실행하기 전에 이전 버전의 알림에서 게이트웨이를 중지하세요.

## 다운로드 확인

`FILE`을 다운로드한 파일 경로로 바꿔 운영체제에 해당하는 명령을 실행하세요. 같은 릴리스의 `SHA256SUMS`에서 정확한 파일명을 찾아 결과와 대조하세요.

| | SHA-256 |
|---|---|
| Windows · PowerShell | `Get-FileHash -LiteralPath 'FILE' -Algorithm SHA256` |
| macOS | `shasum -a 256 'FILE'` |
| Linux | `sha256sum 'FILE'` |

**베타 서명** · 데스크톱 패키지와 CLI 압축 파일에는 정식 배포용 서명이 없으며 macOS 빌드는 Apple 공증을 받지 않았습니다. Android 테스트 APK에는 디버그 인증서가 사용됩니다. `release-unsigned.apk`는 배포자가 서명해야 설치할 수 있습니다. 해시가 다르면 중단하세요.

## 로컬 및 원격 게이트웨이

**로컬** · 데스크톱과 Android는 각 기기의 `127.0.0.1:18090`을 기본으로 사용합니다. 데스크톱에서는 트레이 메뉴를 통해 브라우저로 관리 화면을 여세요. Android에서는 포그라운드 서비스로 실행되며 알림에서 중지할 수 있습니다.

**원격** · 신뢰하는 HTTPS 관리 주소에 포트와 하위 경로를 포함하세요. 예를 들어 `https://gateway.example.org/studio`를 입력하고 끝에 `/v1`을 붙이지 마세요. 로그인 전에 인스턴스를 확인하세요. 휴대전화에서 `127.0.0.1`은 휴대전화 자신을 가리킵니다.

**LAN 접근은 시작할 때 꺼져 있습니다.** 로컬 게이트웨이를 시작하세요. 데스크톱은 트레이 패널 설정에서 사설 IPv4 네트워크를 선택하고 LAN 접근을 허용하세요. Android는 실행 중인 게이트웨이 카드에서 LAN 버튼을 누르고 요청 시 로컬 네트워크 권한을 허용하세요. 같은 서브넷의 클라이언트에 표시된 주소와 전용 프로젝트 키를 설정하세요. HTTP는 키와 내용을 평문으로 보내므로 신뢰할 수 있는 네트워크에서만 공유하세요. 관리는 이 기기에서만 가능합니다.

Windows에서 차단되면 개인 네트워크 허용 버튼을 눌러 이 앱, TCP 포트, 로컬 서브넷에 한정된 규칙을 관리자 권한으로 승인하세요. 공유를 끄면 연결은 바로 종료되지만 방화벽 규칙은 별도 버튼으로 삭제해야 합니다. 다른 운영체제에서도 수신 연결 승인이 필요할 수 있습니다. 네트워크를 변경하기 전에 공유를 끄세요. Android는 네트워크 변경 시 자동으로 공유를 중지합니다.

## 업데이트 확인

**Settings → Version & updates**에서 연결된 게이트웨이 버전을 확인하세요. 미리 보기 버전은 **베타 릴리스 포함**를 켜면 표시됩니다. 자동 확인은 Wivre를 열 때 하루에 한 번까지 실행됩니다. 원격 접속 중에도 데스크톱 패널은 로컬 앱을 확인합니다. 릴리스 노트를 읽고 백업한 다음 업데이트하세요.

---

← [Wivre 사용 가이드](index.md)　 · 　[명령줄](cli.md) →
